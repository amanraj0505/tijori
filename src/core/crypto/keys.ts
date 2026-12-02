import { DEFAULT_PREFS, type SlotName, type VaultHeader } from '../header/header';
import { open, seal, sealField, openField } from './aead';
import { TijoriError } from './errors';
import { fromBase64, passwordBytes, toBase64, utf8Encode, wipe } from './encoding';
import { DEFAULT_KDF, SALT_BYTES, isAtLeastFloor } from './kdf';
import type { CryptoProvider, KdfParams } from './provider';
import { generateRecoveryKey, parseRecoveryKey, type RecoveryKey } from './recoveryKey';

export const VK_BYTES = 32;
const ZERO_SALT = new Uint8Array(32);
const INFO_DB = utf8Encode('tijori:db:v1');
const INFO_FIELD = utf8Encode('tijori:field:v1');

export function slotAad(slot: SlotName): Uint8Array {
  return utf8Encode('tijori:vk:v1:' + slot);
}

interface WrappedSlot {
  salt: string;
  nonce: string;
  wrappedVk: string;
}

async function wrapSlot(p: CryptoProvider, secret: Uint8Array, vk: Uint8Array, kdf: KdfParams, slot: SlotName): Promise<WrappedSlot> {
  const salt = p.randomBytes(SALT_BYTES);
  const kek = await p.argon2id(secret, salt, kdf);
  try {
    const { nonce, ct } = seal(p, kek, vk, slotAad(slot));
    return { salt: toBase64(salt), nonce: toBase64(nonce), wrappedVk: toBase64(ct) };
  } finally {
    wipe(kek);
  }
}

async function unwrapSlot(p: CryptoProvider, header: VaultHeader, secret: Uint8Array, slot: 'password' | 'recovery'): Promise<Uint8Array> {
  const s = header.slots[slot];
  let salt: Uint8Array, nonce: Uint8Array, ct: Uint8Array;
  try {
    salt = fromBase64(s.salt);
    nonce = fromBase64(s.nonce);
    ct = fromBase64(s.wrappedVk);
  } catch {
    throw new TijoriError('AUTH_FAILED');
  }
  if (salt.length !== SALT_BYTES) {
    throw new TijoriError('AUTH_FAILED');
  }
  const kek = await p.argon2id(secret, salt, kdfOf(header));
  try {
    const vk = open(p, kek, nonce, ct, slotAad(slot));
    if (vk.length !== VK_BYTES) {
      wipe(vk);
      throw new TijoriError('AUTH_FAILED');
    }
    return vk;
  } finally {
    wipe(kek);
  }
}

export function kdfOf(h: VaultHeader): KdfParams {
  return { memoryKiB: h.kdf.memoryKiB, iterations: h.kdf.iterations, parallelism: h.kdf.parallelism };
}

export interface CreatedVault {
  header: VaultHeader;
  vk: Uint8Array;
  recoveryKey: RecoveryKey;
}

export async function createVault(
  p: CryptoProvider,
  password: string,
  opts: { kdf?: KdfParams; now?: number; allowWeakKdfForTests?: boolean } = {},
): Promise<CreatedVault> {
  const kdf = opts.kdf ?? DEFAULT_KDF;
  if (!opts.allowWeakKdfForTests && !isAtLeastFloor(kdf)) {
    throw new TijoriError('BAD_INPUT', 'KDF parameters below the floor');
  }
  const now = opts.now ?? Date.now();
  const vk = p.randomBytes(VK_BYTES);
  const rk = generateRecoveryKey(p);
  const pw = passwordBytes(password);
  try {
    const [passwordSlot, recoverySlot] = [
      await wrapSlot(p, pw, vk, kdf, 'password'),
      await wrapSlot(p, rk.bytes, vk, kdf, 'recovery'),
    ];
    const header: VaultHeader = {
      format: 'tijori-vault',
      version: 1,
      createdAt: now,
      kdf: { alg: 'argon2id', version: 19, ...kdf },
      slots: { password: passwordSlot, recovery: recoverySlot, biometric: null },
      security: { failedAttempts: 0, lockoutUntil: 0, lastPasswordUnlockAt: now, lastPasswordBootCount: -1 },
      prefs: { ...DEFAULT_PREFS },
      lastBackupAt: null,
      lastBackupItemCount: null,
    };
    return { header, vk, recoveryKey: rk };
  } finally {
    wipe(pw);
  }
}

export async function unlockWithPassword(p: CryptoProvider, header: VaultHeader, password: string): Promise<Uint8Array> {
  const pw = passwordBytes(password);
  try {
    return await unwrapSlot(p, header, pw, 'password');
  } finally {
    wipe(pw);
  }
}

export async function unlockWithRecovery(p: CryptoProvider, header: VaultHeader, recoveryKey: string): Promise<Uint8Array> {
  const rk = parseRecoveryKey(recoveryKey);
  try {
    return await unwrapSlot(p, header, rk, 'recovery');
  } catch (e) {
    throw e instanceof TijoriError ? e : new TijoriError('AUTH_FAILED');
  } finally {
    wipe(rk);
  }
}

/** Change master password: re-wrap VK only — no item is re-encrypted (spec §14 P4). */
export async function rewrapPassword(p: CryptoProvider, header: VaultHeader, vk: Uint8Array, newPassword: string): Promise<VaultHeader> {
  const pw = passwordBytes(newPassword);
  try {
    const slot = await wrapSlot(p, pw, vk, kdfOf(header), 'password');
    return { ...header, slots: { ...header.slots, password: slot } };
  } finally {
    wipe(pw);
  }
}

/** New recovery key; the old one stops working. */
export async function rewrapRecovery(p: CryptoProvider, header: VaultHeader, vk: Uint8Array): Promise<{ header: VaultHeader; recoveryKey: RecoveryKey }> {
  const rk = generateRecoveryKey(p);
  const slot = await wrapSlot(p, rk.bytes, vk, kdfOf(header), 'recovery');
  return { header: { ...header, slots: { ...header.slots, recovery: slot } }, recoveryKey: rk };
}

/** PIN slot, inner layer: AES-GCM(Argon2id(PIN), VK). The caller wraps the result with the device key. */
export async function wrapPinInner(p: CryptoProvider, header: VaultHeader, vk: Uint8Array, pin: string): Promise<WrappedSlot> {
  const secret = passwordBytes(pin);
  try {
    return await wrapSlot(p, secret, vk, kdfOf(header), 'pin');
  } finally {
    wipe(secret);
  }
}

export async function unwrapPinInner(
  p: CryptoProvider,
  header: VaultHeader,
  pin: string,
  inner: { salt: string; nonce: string; wrappedVk: Uint8Array },
): Promise<Uint8Array> {
  const secret = passwordBytes(pin);
  let salt: Uint8Array, nonce: Uint8Array;
  try {
    salt = fromBase64(inner.salt);
    nonce = fromBase64(inner.nonce);
  } catch {
    throw new TijoriError('AUTH_FAILED');
  }
  const kek = await p.argon2id(secret, salt, kdfOf(header));
  wipe(secret);
  try {
    const vk = open(p, kek, nonce, inner.wrappedVk, slotAad('pin'));
    if (vk.length !== VK_BYTES) {
      wipe(vk);
      throw new TijoriError('AUTH_FAILED');
    }
    return vk;
  } finally {
    wipe(kek);
  }
}

export function deriveSubkeys(p: CryptoProvider, vk: Uint8Array): { dbk: Uint8Array; fk: Uint8Array } {
  return {
    dbk: p.hkdfSha256(vk, ZERO_SALT, INFO_DB, 32),
    fk: p.hkdfSha256(vk, ZERO_SALT, INFO_FIELD, 32),
  };
}

export function encryptField(p: CryptoProvider, fk: Uint8Array, itemId: string, fieldKey: string, value: string): string {
  return sealField(p, fk, itemId, fieldKey, value);
}

export function decryptField(p: CryptoProvider, fk: Uint8Array, itemId: string, fieldKey: string, packed: string): string {
  return openField(p, fk, itemId, fieldKey, packed);
}
