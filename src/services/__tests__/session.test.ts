import { setupHarness } from '../../test/harness';
import * as session from '../session';
import { KeyHolder } from '../keyHolder';
import { nodeCryptoProvider } from '../../test/nodeCryptoProvider';
import { formatRecoveryKey } from '../../core/crypto/recoveryKey';

const DAY = 86_400_000;

describe('KeyHolder', () => {
  it('zero-fills vk, fk and dbk on wipe', () => {
    const h = new KeyHolder();
    const vk = nodeCryptoProvider.randomBytes(32);
    h.set(nodeCryptoProvider, vk);
    const refs = [h.vk!, h.fk!, h.dbk!];
    expect(refs.every(r => r.some(b => b !== 0))).toBe(true);
    h.wipe();
    expect(refs.every(r => r.every(b => b === 0))).toBe(true);
    expect(h.vk).toBeNull();
    expect(h.fk).toBeNull();
    expect(h.dbk).toBeNull();
  });
});

describe('session', () => {
  it('lock() wipes the live keys', async () => {
    setupHarness();
    await session.createVault('a strong master password');
    const refs = [session.__test.holder.vk!, session.__test.holder.fk!, session.__test.holder.dbk!];
    session.lock('manual');
    expect(refs.every(r => r.every(b => b === 0))).toBe(true);
    expect(session.isUnlocked()).toBe(false);
    expect(() => session.requireDb()).toThrow(expect.objectContaining({ code: 'LOCKED' }));
  });

  it('create → lock → password / recovery unlock', async () => {
    setupHarness();
    const { recoveryKey } = await session.createVault('pw-1');
    session.lock('manual');
    await expect(session.unlockWithPassword('nope')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    await session.unlockWithPassword('pw-1');
    expect(session.isUnlocked()).toBe(true);
    session.lock('manual');
    await session.unlockWithRecovery(formatRecoveryKey(recoveryKey.groups));
    expect(session.snapshot().mustChangePassword).toBe(true);
    await session.changePassword('pw-2');
    session.lock('manual');
    await expect(session.unlockWithPassword('pw-1')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    await session.unlockWithPassword('pw-2');
  });

  it('throttles from the 4th failure: min(2^(n-3), 60) s, reset on success', async () => {
    const h = setupHarness();
    await session.createVault('right');
    session.lock('manual');
    for (let i = 0; i < 3; i++) {
      await expect(session.unlockWithPassword('wrong')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
      expect(session.lockoutRemainingMs()).toBe(0);
    }
    await expect(session.unlockWithPassword('wrong')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    expect(session.lockoutRemainingMs()).toBe(2000);
    await expect(session.unlockWithPassword('right')).rejects.toMatchObject({ code: 'LOCKED_OUT' });
    h.state.now += 2001;
    await expect(session.unlockWithPassword('wrong')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    expect(session.lockoutRemainingMs()).toBe(4000);
    expect(session.lockoutSecondsFor(20)).toBe(60);
    h.state.now += 5000;
    await session.unlockWithPassword('right');
    expect(session.getHeader().security.failedAttempts).toBe(0);
  });

  it('biometric policy: 7 days, reboot, invalidation', async () => {
    const h = setupHarness();
    await session.createVault('pw');
    await session.enableBiometric();
    session.lock('manual');
    expect(await session.biometricBlock()).toBe('none');
    await session.unlockWithBiometric();
    expect(session.isUnlocked()).toBe(true);
    session.lock('manual');

    h.state.now += 8 * DAY; // clock injection
    expect(await session.biometricBlock()).toBe('reauthDays');
    await expect(session.unlockWithBiometric()).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    await session.unlockWithPassword('pw');
    session.lock('manual');
    expect(await session.biometricBlock()).toBe('none');

    h.state.boot += 1; // reboot
    expect(await session.biometricBlock()).toBe('reboot');
    await session.unlockWithPassword('pw');
    session.lock('manual');
    expect(await session.biometricBlock()).toBe('none');

    h.state.invalidated = true; // new fingerprint enrolled
    await expect(session.unlockWithBiometric()).rejects.toMatchObject({ code: 'KEY_INVALIDATED' });
    expect(session.getHeader().slots.biometric).toBeNull();
    expect(session.snapshot().lockReason).toBe('keyInvalidated');
    expect(await session.biometricBlock()).toBe('noSlot');
    await session.unlockWithPassword('pw');
    h.state.invalidated = false;
    await session.enableBiometric(); // re-enable works
    session.lock('manual');
    await session.unlockWithBiometric();
  });

  it('verifyPassword is throttled and does not unlock', async () => {
    setupHarness();
    await session.createVault('pw');
    expect(await session.verifyPassword('pw')).toBe(true);
    expect(await session.verifyPassword('x')).toBe(false);
    expect(session.getHeader().security.failedAttempts).toBe(1);
  });
});

describe('PIN quick unlock', () => {
  const DAY_MS = 86_400_000;

  it('rejects weak PINs', async () => {
    setupHarness();
    await session.createVault('pw');
    for (const weak of ['123456', '000000', '654321', '121212', '123123', '12345', 'abcdef']) {
      await expect(session.enablePin(weak)).rejects.toMatchObject({ code: 'WEAK_PIN' });
    }
    expect(session.snapshot().pinEnabled).toBe(false);
  });

  it('unlocks with the PIN; master password still works; wrong PIN counts down', async () => {
    const h = setupHarness();
    await session.createVault('pw');
    await session.enablePin('482915');
    expect(session.snapshot().pinEnabled).toBe(true);
    expect(session.getHeader().slots.pin?.wrappedVk).toBeTruthy();
    session.lock('manual');
    expect(await session.pinBlock()).toBe('none');
    await expect(session.unlockWithPin('111112')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    expect(session.pinRemainingTries()).toBe(4);
    await session.unlockWithPin('482915');
    expect(session.isUnlocked()).toBe(true);
    expect(session.pinRemainingTries()).toBe(5);
    session.lock('manual');
    await session.unlockWithPassword('pw');
    expect(h.state.deviceKeys.has(session.PIN_ALIAS)).toBe(true);
  });

  it('5 wrong PINs delete the slot and the device key', async () => {
    const h = setupHarness();
    await session.createVault('pw');
    await session.enablePin('482915');
    session.lock('manual');
    for (let i = 0; i < 4; i++) {
      await expect(session.unlockWithPin('000001')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    }
    await expect(session.unlockWithPin('000001')).rejects.toMatchObject({ code: 'PIN_DISABLED' });
    expect(session.getHeader().slots.pin).toBeNull();
    expect(h.state.deviceKeys.has(session.PIN_ALIAS)).toBe(false);
    expect(await session.pinBlock()).toBe('noSlot');
    await expect(session.unlockWithPin('482915')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    await session.unlockWithPassword('pw');
  });

  it('follows the 7-day and reboot rules like fingerprint', async () => {
    const h = setupHarness();
    await session.createVault('pw');
    await session.enablePin('482915');
    session.lock('manual');
    h.state.now += 8 * DAY_MS;
    expect(await session.pinBlock()).toBe('reauthDays');
    await expect(session.unlockWithPin('482915')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    await session.unlockWithPassword('pw');
    session.lock('manual');
    h.state.boot += 1;
    expect(await session.pinBlock()).toBe('reboot');
    await session.unlockWithPassword('pw');
    session.lock('manual');
    await session.unlockWithPin('482915');
  });

  it('survives a master password change (VK is the same)', async () => {
    setupHarness();
    await session.createVault('old');
    await session.enablePin('482915');
    await session.changePassword('new');
    session.lock('manual');
    await session.unlockWithPin('482915');
    expect(session.isUnlocked()).toBe(true);
  });

  it('a lost device key disables the PIN cleanly', async () => {
    const h = setupHarness();
    await session.createVault('pw');
    await session.enablePin('482915');
    session.lock('manual');
    h.state.deviceKeys.clear();
    await expect(session.unlockWithPin('482915')).rejects.toMatchObject({ code: 'PIN_DISABLED' });
    expect(session.getHeader().slots.pin).toBeNull();
  });
});
