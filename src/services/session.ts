/**
 * Session: unlock/lock, the key holder, auto-lock, biometric re-auth policy, brute-force throttle.
 * The only place VK / FK / DBK live while the vault is open.
 */
import { TijoriError, isTijoriError } from '@/core/crypto/errors';
import { fromBase64, toBase64, wipe } from '@/core/crypto/encoding';
import { calibrateKdf, type CalibrationResult } from '@/core/crypto/kdf';
import * as keys from '@/core/crypto/keys';
import type { CryptoProvider } from '@/core/crypto/provider';
import type { RecoveryKey } from '@/core/crypto/recoveryKey';
import { purgeTrash } from '@/core/db/itemsRepo';
import type { SqlDb } from '@/core/db/sql';
import { readHeader, writeHeader, deleteVaultFiles, type VaultHeader, type VaultPrefs } from '@/core/header/header';
import { KeyHolder } from './keyHolder';
import { MAX_PIN_TRIES, isPinShape, isWeakPin } from '@/features/lock/pin';

export type LockReason =
  | 'cold'
  | 'manual'
  | 'screenOff'
  | 'background'
  | 'reauthDays'
  | 'reboot'
  | 'keyInvalidated';

export type BiometricBlock = 'none' | 'noSlot' | 'reauthDays' | 'reboot' | 'unavailable';

export interface BiometricApi {
  getBiometricStatus(): Promise<string>;
  createKey(alias: string): Promise<{ strongBox: boolean }>;
  deleteKey(alias: string): Promise<void>;
  encrypt(alias: string, plaintextB64: string, prompt: PromptText): Promise<{ ivB64: string; ciphertextB64: string }>;
  decrypt(alias: string, ivB64: string, ciphertextB64: string, prompt: PromptText): Promise<string>;
  createDeviceKey(alias: string): Promise<{ strongBox: boolean }>;
  deviceEncrypt(alias: string, plaintextB64: string): Promise<{ ivB64: string; ciphertextB64: string }>;
  deviceDecrypt(alias: string, ivB64: string, ciphertextB64: string): Promise<string>;
}
export type PromptText = { title: string; subtitle?: string; negative: string };

export interface SessionDeps {
  provider: CryptoProvider;
  openDb(dbk: Uint8Array): Promise<SqlDb>;
  now(): number;
  bootCount(): Promise<number>;
  biometric: BiometricApi;
  /** Override Argon2 calibration (tests). Defaults to timing real derivations. */
  calibrate?: (p: CryptoProvider) => Promise<CalibrationResult>;
}

export const BIO_ALIAS = 'tijori_bio_v1';
export const PIN_ALIAS = 'tijori_pin_v1';
const DAY = 86_400_000;
const TRASH_TTL = 30 * DAY;

export interface SessionSnapshot {
  hasVault: boolean;
  unlocked: boolean;
  lockReason: LockReason;
  prefs: VaultPrefs | null;
  biometricEnabled: boolean;
  pinEnabled: boolean;
  /** After a recovery-key unlock the user must set a new master password. */
  mustChangePassword: boolean;
  lastBackupAt: number | null;
  lastBackupItemCount: number | null;
}

let deps: SessionDeps | null = null;
let header: VaultHeader | null = null;
let db: SqlDb | null = null;
const holder = new KeyHolder();
let lockReason: LockReason = 'cold';
let mustChangePassword = false;
let clockOffsetMs = 0; // debug-only time travel (re-auth policy testing)
const listeners = new Set<(s: SessionSnapshot) => void>();
const lockListeners = new Set<() => void>();
let writeChain: Promise<void> = Promise.resolve();

export function configureSession(d: SessionDeps): void {
  deps = d;
}

function D(): SessionDeps {
  if (!deps) {
    throw new Error('Session not configured');
  }
  return deps;
}

export function now(): number {
  return D().now() + clockOffsetMs;
}

/** Debug builds only (wired from the self-test screen). */
export function setClockOffsetForDebug(ms: number): void {
  clockOffsetMs = ms;
}

export function snapshot(): SessionSnapshot {
  return {
    hasVault: header !== null,
    unlocked: holder.isSet && db !== null,
    lockReason,
    prefs: header ? { ...header.prefs } : null,
    biometricEnabled: !!header?.slots.biometric,
    pinEnabled: !!header?.slots.pin,
    mustChangePassword,
    lastBackupAt: header?.lastBackupAt ?? null,
    lastBackupItemCount: header?.lastBackupItemCount ?? null,
  };
}

export function subscribe(fn: (s: SessionSnapshot) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Called right after keys are wiped (UI caches clear themselves here). */
export function onLock(fn: () => void): () => void {
  lockListeners.add(fn);
  return () => lockListeners.delete(fn);
}

function emit(): void {
  const s = snapshot();
  listeners.forEach(l => l(s));
}

async function saveHeader(h: VaultHeader): Promise<void> {
  header = h;
  const job = writeChain.then(() => writeHeader(h));
  writeChain = job.catch(() => undefined);
  await job;
}

export function isUnlocked(): boolean {
  return holder.isSet && db !== null;
}

export function getHeader(): VaultHeader {
  if (!header) {
    throw new TijoriError('NO_VAULT');
  }
  return header;
}

/** For services only (vault.ts, backup.ts). Throws LOCKED when locked. */
export function requireDb(): SqlDb {
  if (!db || !holder.isSet) {
    throw new TijoriError('LOCKED');
  }
  return db;
}

export function requireFk(): Uint8Array {
  if (!holder.fk) {
    throw new TijoriError('LOCKED');
  }
  return holder.fk;
}

export function provider(): CryptoProvider {
  return D().provider;
}

// ---- lifecycle ---------------------------------------------------------------------------------

export async function loadVault(): Promise<boolean> {
  header = await readHeader();
  emit();
  return header !== null;
}

async function openWithVk(vk: Uint8Array): Promise<void> {
  holder.set(D().provider, vk);
  try {
    db = await D().openDb(holder.dbk!);
  } catch (e) {
    holder.wipe();
    throw e;
  }
  try {
    await purgeTrash(db, now(), TRASH_TTL);
  } catch {
    // Non-fatal.
  }
}

export interface CreatedVaultInfo {
  recoveryKey: RecoveryKey;
  calibration: CalibrationResult;
}

/** Onboarding step 1→2: calibrate Argon2, create keys, write header, open the empty DB. */
export async function createVault(password: string): Promise<CreatedVaultInfo> {
  const p = D().provider;
  const calibration = D().calibrate ? await D().calibrate!(p) : await calibrateKdf(p, () => D().now());
  const created = await keys.createVault(p, password, {
    kdf: calibration.params,
    now: now(),
    allowWeakKdfForTests: !!D().calibrate,
  });
  const h: VaultHeader = {
    ...created.header,
    security: { ...created.header.security, lastPasswordUnlockAt: now(), lastPasswordBootCount: await D().bootCount() },
  };
  // A fresh vault never inherits an old database file.
  await deleteVaultFiles();
  await saveHeader(h);
  await openWithVk(created.vk);
  mustChangePassword = false;
  emit();
  return { recoveryKey: created.recoveryKey, calibration };
}

export function lockoutRemainingMs(): number {
  if (!header) {
    return 0;
  }
  return Math.max(0, header.security.lockoutUntil - now());
}

/** min(2^(n−3), 60) seconds from the 4th failure. */
export function lockoutSecondsFor(failedAttempts: number): number {
  if (failedAttempts < 4) {
    return 0;
  }
  return Math.min(2 ** (failedAttempts - 3), 60);
}

async function recordFailure(): Promise<void> {
  const h = getHeader();
  const n = h.security.failedAttempts + 1;
  await saveHeader({
    ...h,
    security: { ...h.security, failedAttempts: n, lockoutUntil: now() + lockoutSecondsFor(n) * 1000 },
  });
}

function assertNotLockedOut(): void {
  if (lockoutRemainingMs() > 0) {
    throw new TijoriError('LOCKED_OUT', 'Too many tries');
  }
}

export async function unlockWithPassword(password: string): Promise<void> {
  const h = getHeader();
  assertNotLockedOut();
  let vk: Uint8Array;
  try {
    vk = await keys.unlockWithPassword(D().provider, h, password);
  } catch (e) {
    if (isTijoriError(e, 'AUTH_FAILED')) {
      await recordFailure();
    }
    throw e;
  }
  await openWithVk(vk);
  await saveHeader({
    ...getHeader(),
    security: { failedAttempts: 0, lockoutUntil: 0, lastPasswordUnlockAt: now(), lastPasswordBootCount: await D().bootCount() },
  });
  mustChangePassword = false;
  emit();
}

/** Recovery key unlock. The user is then asked to set a new master password. */
export async function unlockWithRecovery(recoveryKey: string): Promise<void> {
  const h = getHeader();
  assertNotLockedOut();
  let vk: Uint8Array;
  try {
    vk = await keys.unlockWithRecovery(D().provider, h, recoveryKey);
  } catch (e) {
    if (isTijoriError(e, 'AUTH_FAILED')) {
      await recordFailure();
    }
    throw e;
  }
  await openWithVk(vk);
  await saveHeader({ ...getHeader(), security: { ...getHeader().security, failedAttempts: 0, lockoutUntil: 0 } });
  mustChangePassword = true;
  emit();
}

/** Re-checks the master password while unlocked (backup, show recovery key, CSV). Throttled too. */
export async function verifyPassword(password: string): Promise<boolean> {
  const h = getHeader();
  assertNotLockedOut();
  try {
    const vk = await keys.unlockWithPassword(D().provider, h, password);
    wipe(vk);
    if (h.security.failedAttempts > 0) {
      await saveHeader({ ...getHeader(), security: { ...getHeader().security, failedAttempts: 0, lockoutUntil: 0 } });
    }
    return true;
  } catch (e) {
    if (isTijoriError(e, 'AUTH_FAILED')) {
      await recordFailure();
      return false;
    }
    throw e;
  }
}

/** Re-auth policy shared by fingerprint and PIN quick unlock (spec §7.5). */
async function reauthBlock(h: VaultHeader): Promise<BiometricBlock> {
  if (now() - h.security.lastPasswordUnlockAt > h.prefs.passwordReauthDays * DAY) {
    return 'reauthDays';
  }
  const boot = await D().bootCount();
  if (boot >= 0 && h.security.lastPasswordBootCount >= 0 && boot !== h.security.lastPasswordBootCount) {
    return 'reboot';
  }
  return 'none';
}

/** Why PIN unlock is (not) allowed right now: same 7-day / reboot rules as fingerprint. */
export async function pinBlock(): Promise<BiometricBlock> {
  const h = header;
  if (!h?.slots.pin) {
    return 'noSlot';
  }
  return reauthBlock(h);
}

/** Why biometric unlock is (not) allowed right now (spec §7.5). */
export async function biometricBlock(): Promise<BiometricBlock> {
  const h = header;
  if (!h?.slots.biometric) {
    return 'noSlot';
  }
  if ((await D().biometric.getBiometricStatus()) !== 'available') {
    return 'unavailable';
  }
  if (now() - h.security.lastPasswordUnlockAt > h.prefs.passwordReauthDays * DAY) {
    return 'reauthDays';
  }
  const boot = await D().bootCount();
  if (boot >= 0 && h.security.lastPasswordBootCount >= 0 && boot !== h.security.lastPasswordBootCount) {
    return 'reboot';
  }
  return 'none';
}

export const PROMPT: PromptText = { title: 'Unlock Tijori', subtitle: 'Use your fingerprint', negative: 'Use master password' };

export async function unlockWithBiometric(): Promise<void> {
  const h = getHeader();
  const slot = h.slots.biometric;
  if (!slot || (await biometricBlock()) !== 'none') {
    throw new TijoriError('AUTH_FAILED', 'Master password needed');
  }
  let vkB64: string;
  try {
    vkB64 = await D().biometric.decrypt(slot.keyAlias, slot.iv, slot.wrappedVk, PROMPT);
  } catch (e) {
    if ((e as { code?: string }).code === 'KEY_INVALIDATED') {
      await dropBiometricSlot();
      lockReason = 'keyInvalidated';
      emit();
    }
    throw e;
  }
  const vk = fromBase64(vkB64);
  if (vk.length !== keys.VK_BYTES) {
    wipe(vk);
    throw new TijoriError('AUTH_FAILED');
  }
  await openWithVk(vk);
  mustChangePassword = false;
  emit();
}

async function dropBiometricSlot(): Promise<void> {
  const h = getHeader();
  try {
    await D().biometric.deleteKey(h.slots.biometric?.keyAlias ?? BIO_ALIAS);
  } catch {
    // key already gone
  }
  await saveHeader({ ...h, slots: { ...h.slots, biometric: null } });
}

// ---- PIN quick unlock ------------------------------------------------------------------------------
//
// slot.pin = deviceKey( AES-GCM( Argon2id(PIN), VK ) ). The device key lives in the Keystore and
// never leaves the phone, so the 10^6 PIN space can't be brute-forced from a copied vault file.
// On the phone, 5 wrong PINs delete the slot; the master password is then required.

export function pinRemainingTries(): number {
  const n = header?.security.pinFailedAttempts ?? 0;
  return Math.max(0, MAX_PIN_TRIES - n);
}

export async function enablePin(pin: string): Promise<void> {
  if (!holder.vk) {
    throw new TijoriError('LOCKED');
  }
  if (!isPinShape(pin) || isWeakPin(pin)) {
    throw new TijoriError('WEAK_PIN');
  }
  const h = getHeader();
  const inner = await keys.wrapPinInner(D().provider, h, holder.vk, pin);
  await D().biometric.createDeviceKey(PIN_ALIAS);
  const outer = await D().biometric.deviceEncrypt(PIN_ALIAS, inner.wrappedVk);
  await saveHeader({
    ...getHeader(),
    slots: {
      ...getHeader().slots,
      pin: { keyAlias: PIN_ALIAS, salt: inner.salt, nonce: inner.nonce, iv: outer.ivB64, wrappedVk: outer.ciphertextB64, enabledAt: now() },
    },
    security: { ...getHeader().security, pinFailedAttempts: 0 },
  });
  emit();
}

async function dropPinSlot(): Promise<void> {
  const h = getHeader();
  try {
    await D().biometric.deleteKey(h.slots.pin?.keyAlias ?? PIN_ALIAS);
  } catch {
    // already gone
  }
  await saveHeader({ ...h, slots: { ...h.slots, pin: null }, security: { ...h.security, pinFailedAttempts: 0 } });
}

export async function disablePin(): Promise<void> {
  await dropPinSlot();
  emit();
}

export async function unlockWithPin(pin: string): Promise<void> {
  const h = getHeader();
  const slot = h.slots.pin;
  if (!slot || (await reauthBlock(h)) !== 'none') {
    throw new TijoriError('AUTH_FAILED', 'Master password needed');
  }
  let innerB64: string;
  try {
    innerB64 = await D().biometric.deviceDecrypt(slot.keyAlias, slot.iv, slot.wrappedVk);
  } catch (e) {
    if ((e as { code?: string }).code === 'KEY_INVALIDATED') {
      await dropPinSlot();
      emit();
      throw new TijoriError('PIN_DISABLED');
    }
    throw e;
  }
  let vk: Uint8Array;
  try {
    vk = await keys.unwrapPinInner(D().provider, h, pin, { salt: slot.salt, nonce: slot.nonce, wrappedVk: fromBase64(innerB64) });
  } catch (e) {
    if (isTijoriError(e, 'AUTH_FAILED')) {
      const n = (getHeader().security.pinFailedAttempts ?? 0) + 1;
      if (n >= MAX_PIN_TRIES) {
        await dropPinSlot();
        emit();
        throw new TijoriError('PIN_DISABLED');
      }
      await saveHeader({ ...getHeader(), security: { ...getHeader().security, pinFailedAttempts: n } });
      emit();
    }
    throw e;
  }
  await openWithVk(vk);
  if ((getHeader().security.pinFailedAttempts ?? 0) > 0) {
    await saveHeader({ ...getHeader(), security: { ...getHeader().security, pinFailedAttempts: 0 } });
  }
  mustChangePassword = false;
  emit();
}

export async function biometricStatus(): Promise<string> {
  try {
    return await D().biometric.getBiometricStatus();
  } catch {
    return 'unavailable';
  }
}

/** Wraps VK with a biometric-bound Keystore key. Shows the system prompt. */
export async function enableBiometric(): Promise<void> {
  if (!holder.vk) {
    throw new TijoriError('LOCKED');
  }
  await D().biometric.createKey(BIO_ALIAS);
  const vkB64 = toBase64(holder.vk);
  const r = await D().biometric.encrypt(BIO_ALIAS, vkB64, {
    title: 'Turn on fingerprint unlock',
    subtitle: 'Touch the sensor to confirm',
    negative: 'Cancel',
  });
  const h = getHeader();
  await saveHeader({
    ...h,
    slots: { ...h.slots, biometric: { keyAlias: BIO_ALIAS, iv: r.ivB64, wrappedVk: r.ciphertextB64, enabledAt: now() } },
  });
  emit();
}

export async function disableBiometric(): Promise<void> {
  await dropBiometricSlot();
  emit();
}

export function lock(reason: LockReason): void {
  holder.wipe();
  if (db) {
    try {
      db.close();
    } catch {
      // ignore
    }
    db = null;
  }
  lockReason = reason;
  mustChangePassword = false;
  lockListeners.forEach(l => l());
  emit();
}

/** Lock caption reason for a fresh cold start (reboot / 7-day policy explain themselves). */
export async function coldStartReason(): Promise<LockReason> {
  const b = await biometricBlock();
  if (b === 'reboot') {
    return 'reboot';
  }
  if (b === 'reauthDays') {
    return 'reauthDays';
  }
  return 'cold';
}

export function setLockReason(r: LockReason): void {
  lockReason = r;
  emit();
}

// ---- changes while unlocked -------------------------------------------------------------------

export async function changePassword(newPassword: string): Promise<void> {
  if (!holder.vk) {
    throw new TijoriError('LOCKED');
  }
  const h = await keys.rewrapPassword(D().provider, getHeader(), holder.vk, newPassword);
  await saveHeader({
    ...h,
    security: { ...h.security, failedAttempts: 0, lockoutUntil: 0, lastPasswordUnlockAt: now(), lastPasswordBootCount: await D().bootCount() },
  });
  mustChangePassword = false;
  emit();
}

export async function regenerateRecoveryKey(): Promise<RecoveryKey> {
  if (!holder.vk) {
    throw new TijoriError('LOCKED');
  }
  const r = await keys.rewrapRecovery(D().provider, getHeader(), holder.vk);
  await saveHeader(r.header);
  return r.recoveryKey;
}

export async function updatePrefs(p: Partial<VaultPrefs>): Promise<void> {
  const h = getHeader();
  await saveHeader({ ...h, prefs: { ...h.prefs, ...p } });
  emit();
}

export async function recordBackup(itemCount: number): Promise<void> {
  const h = getHeader();
  await saveHeader({ ...h, lastBackupAt: now(), lastBackupItemCount: itemCount });
  emit();
}

/** Erases the vault entirely (used before restoring into a brand-new vault from Welcome). */
export async function eraseVault(): Promise<void> {
  if (header?.slots.biometric) {
    try {
      await D().biometric.deleteKey(header.slots.biometric.keyAlias);
    } catch {
      // ignore
    }
  }
  if (header?.slots.pin) {
    try {
      await D().biometric.deleteKey(header.slots.pin.keyAlias);
    } catch {
      // ignore
    }
  }
  lock('cold');
  await deleteVaultFiles();
  header = null;
  emit();
}

// ---- test hooks ----------------------------------------------------------------------------------

export const __test = {
  holder,
  reset(): void {
    holder.wipe();
    db = null;
    header = null;
    lockReason = 'cold';
    mustChangePassword = false;
    clockOffsetMs = 0;
    listeners.clear();
    lockListeners.clear();
  },
};
