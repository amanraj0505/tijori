/// <reference types="node" />
import { nodeCryptoProvider as p } from '../../../test/nodeCryptoProvider';
import {
  createVault,
  decryptField,
  deriveSubkeys,
  encryptField,
  rewrapPassword,
  rewrapRecovery,
  unlockWithPassword,
  unlockWithRecovery,
} from '../keys';
import { formatRecoveryKey } from '../recoveryKey';
import { calibrateKdf, FLOOR_KDF, DEFAULT_KDF } from '../kdf';
import { toHex, fromBase64, toBase64 } from '../encoding';
import { parseHeader, serializeHeader, type VaultHeader } from '../../header/header';
import type { CryptoProvider } from '../provider';

// Small Argon2 params keep the pure-JS reference fast; the real params are exercised on-device.
const FAST = { memoryKiB: 256, iterations: 2, parallelism: 1 };
const opts = { kdf: FAST, allowWeakKdfForTests: true };

const flipB64 = (s: string) => {
  const b = fromBase64(s);
  b[0] = b[0]! ^ 1;
  return toBase64(b);
};

describe('vault keys', () => {
  it('create → unlock with password → unlock with recovery key → same VK', async () => {
    const { header, vk, recoveryKey } = await createVault(p, 'correct horse battery staple', opts);
    const a = await unlockWithPassword(p, header, 'correct horse battery staple');
    const b = await unlockWithRecovery(p, header, formatRecoveryKey(recoveryKey.groups));
    expect(toHex(a)).toBe(toHex(vk));
    expect(toHex(b)).toBe(toHex(vk));
    // header survives JSON + zod validation
    const reparsed = parseHeader(serializeHeader(header));
    expect(toHex(await unlockWithPassword(p, reparsed, 'correct horse battery staple'))).toBe(toHex(vk));
  });

  it('wrong password / wrong recovery key → AUTH_FAILED', async () => {
    const { header } = await createVault(p, 'pw-one', opts);
    await expect(unlockWithPassword(p, header, 'pw-two')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    const other = await createVault(p, 'x', opts);
    await expect(
      unlockWithRecovery(p, header, formatRecoveryKey(other.recoveryKey.groups)),
    ).rejects.toMatchObject({ code: 'AUTH_FAILED' });
  });

  it.each<[string, (h: VaultHeader) => VaultHeader]>([
    ['password salt', h => ({ ...h, slots: { ...h.slots, password: { ...h.slots.password, salt: flipB64(h.slots.password.salt) } } })],
    ['password nonce', h => ({ ...h, slots: { ...h.slots, password: { ...h.slots.password, nonce: flipB64(h.slots.password.nonce) } } })],
    ['password wrappedVk', h => ({ ...h, slots: { ...h.slots, password: { ...h.slots.password, wrappedVk: flipB64(h.slots.password.wrappedVk) } } })],
    ['kdf memory', h => ({ ...h, kdf: { ...h.kdf, memoryKiB: h.kdf.memoryKiB * 2 } })],
    ['kdf iterations', h => ({ ...h, kdf: { ...h.kdf, iterations: h.kdf.iterations + 1 } })],
    ['slot swap (recovery blob in password slot)', h => ({ ...h, slots: { ...h.slots, password: h.slots.recovery } })],
  ])('tampered header field (%s) → AUTH_FAILED', async (_n, tamper) => {
    const { header } = await createVault(p, 'pw', opts);
    await expect(unlockWithPassword(p, tamper(header), 'pw')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
  });

  it('tampered recovery slot → AUTH_FAILED', async () => {
    const { header, recoveryKey } = await createVault(p, 'pw', opts);
    const t = { ...header, slots: { ...header.slots, recovery: { ...header.slots.recovery, wrappedVk: flipB64(header.slots.recovery.wrappedVk) } } };
    await expect(unlockWithRecovery(p, t, formatRecoveryKey(recoveryKey.groups))).rejects.toMatchObject({ code: 'AUTH_FAILED' });
  });

  it('change password re-wraps only: old fails, new works, same VK', async () => {
    const { header, vk, recoveryKey } = await createVault(p, 'old', opts);
    const h2 = await rewrapPassword(p, header, vk, 'new');
    await expect(unlockWithPassword(p, h2, 'old')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    expect(toHex(await unlockWithPassword(p, h2, 'new'))).toBe(toHex(vk));
    expect(toHex(await unlockWithRecovery(p, h2, formatRecoveryKey(recoveryKey.groups)))).toBe(toHex(vk));
  });

  it('regenerating the recovery key invalidates the old one', async () => {
    const { header, vk, recoveryKey } = await createVault(p, 'pw', opts);
    const { header: h2, recoveryKey: rk2 } = await rewrapRecovery(p, header, vk);
    await expect(unlockWithRecovery(p, h2, formatRecoveryKey(recoveryKey.groups))).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    expect(toHex(await unlockWithRecovery(p, h2, formatRecoveryKey(rk2.groups)))).toBe(toHex(vk));
  });

  it('refuses KDF params below the floor', async () => {
    await expect(createVault(p, 'pw', { kdf: FAST })).rejects.toMatchObject({ code: 'BAD_INPUT' });
  });

  it('derives distinct DB and field keys deterministically', () => {
    const vk = p.randomBytes(32);
    const a = deriveSubkeys(p, vk);
    const b = deriveSubkeys(p, vk);
    expect(toHex(a.dbk)).toBe(toHex(b.dbk));
    expect(toHex(a.dbk)).not.toBe(toHex(a.fk));
    expect(a.dbk).toHaveLength(32);
  });
});

describe('field encryption', () => {
  const fk = p.randomBytes(32);
  it('round trips with v1: format', () => {
    const packed = encryptField(p, fk, 'item-1', 'password', 'hunter2 🔑');
    expect(packed.startsWith('v1:')).toBe(true);
    expect(fromBase64(packed.slice(3)).length).toBe(12 + utf8Len('hunter2 🔑') + 16);
    expect(decryptField(p, fk, 'item-1', 'password', packed)).toBe('hunter2 🔑');
  });
  it('swapping ciphertext between fields fails (AAD)', () => {
    const pw = encryptField(p, fk, 'item-1', 'password', 'secret-a');
    const cvv = encryptField(p, fk, 'item-1', 'cvv', '123');
    expect(() => decryptField(p, fk, 'item-1', 'cvv', pw)).toThrow(expect.objectContaining({ code: 'AUTH_FAILED' }));
    expect(() => decryptField(p, fk, 'item-1', 'password', cvv)).toThrow(expect.objectContaining({ code: 'AUTH_FAILED' }));
  });
  it('moving ciphertext between items fails (AAD)', () => {
    const pw = encryptField(p, fk, 'item-1', 'password', 'secret-a');
    expect(() => decryptField(p, fk, 'item-2', 'password', pw)).toThrow(expect.objectContaining({ code: 'AUTH_FAILED' }));
  });
  it('wrong key fails', () => {
    const pw = encryptField(p, fk, 'i', 'k', 'v');
    expect(() => decryptField(p, p.randomBytes(32), 'i', 'k', pw)).toThrow(expect.objectContaining({ code: 'AUTH_FAILED' }));
  });
});

describe('KDF calibration', () => {
  const fakeProvider = (msFor: (m: number) => number): { p: CryptoProvider; clock: () => number } => {
    let t = 0;
    return {
      clock: () => t,
      p: {
        ...p,
        argon2id: async (_a, _b, params) => {
          t += msFor(params.memoryKiB);
          return new Uint8Array(32);
        },
      },
    };
  };
  it('doubles memory on a fast phone until 400–1000 ms', async () => {
    const f = fakeProvider(m => (m / 65536) * 150); // 150 ms at 64 MiB
    const r = await calibrateKdf(f.p, f.clock);
    expect(r.params.memoryKiB).toBe(262144);
    expect(r.finalMs).toBe(600);
  });
  it('keeps defaults when already 400–1000 ms', async () => {
    const f = fakeProvider(() => 700);
    const r = await calibrateKdf(f.p, f.clock);
    expect(r.params).toEqual(DEFAULT_KDF);
  });
  it('drops to the floor (never lower) on a slow phone', async () => {
    const f = fakeProvider(m => (m / 65536) * 2000);
    const r = await calibrateKdf(f.p, f.clock);
    expect(r.params).toEqual(FLOOR_KDF);
  });
  it('does not overshoot past 1000 ms when doubling', async () => {
    const f = fakeProvider(m => (m / 65536) * 390); // 390 → 780
    const r = await calibrateKdf(f.p, f.clock);
    expect(r.params.memoryKiB).toBe(131072);
  });
});

function utf8Len(s: string) {
  return Buffer.byteLength(s, 'utf8');
}
