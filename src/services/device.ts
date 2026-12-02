import NativeCardScanner, { type ScannedCard } from '@/native/NativeCardScanner';
import NativeDeviceIntegrity from '@/native/NativeDeviceIntegrity';
import { withoutAutoLock } from './autoLock';
import NativeScreenSecurity from '@/native/NativeScreenSecurity';
import NativeSecureClipboard from '@/native/NativeSecureClipboard';
import NativeVaultFiles from '@/native/NativeVaultFiles';
import * as session from './session';

export async function isRooted(): Promise<boolean> {
  try {
    return (await NativeDeviceIntegrity.isCompromised()).rooted;
  } catch {
    return false;
  }
}

export function integrityReport() {
  return NativeDeviceIntegrity.isCompromised();
}

export function appVersion(): Promise<string> {
  return NativeVaultFiles.getAppVersion();
}

export function isDebugBuild(): Promise<boolean> {
  return NativeVaultFiles.isDebugBuild();
}

/** CSPRNG bytes for the generator (generator.ts stays pure). */
export function secureRandom(n: number): Uint8Array {
  return session.provider().randomBytes(n);
}

/** Copies a generated password with the user's clipboard timeout. */
export async function copyGenerated(value: string): Promise<{ label: string; seconds: number }> {
  const seconds = session.snapshot().prefs?.clipboardClearSeconds ?? 30;
  await NativeSecureClipboard.copy(value, seconds, true);
  return { label: 'Password', seconds };
}

/** Debug-only FLAG_SECURE toggle (native side ignores `false` in release). */
export function setScreenSecure(on: boolean): Promise<void> {
  return NativeScreenSecurity.setSecure(on);
}

export async function cardScannerAvailable(): Promise<boolean> {
  try {
    return (await NativeCardScanner.getStatus()) === 'available';
  } catch {
    return false;
  }
}

/** Opens the on-device scanner. The camera screen pauses the app, so auto-lock is suspended. */
export function scanCard(side: 'front' | 'back'): Promise<ScannedCard> {
  return withoutAutoLock(() => NativeCardScanner.scan(side));
}

/** Camera photo for a custom item (base64 JPEG). Same camera screen, plain photo mode. */
export async function takePhoto(): Promise<string> {
  const r = await withoutAutoLock(() => NativeCardScanner.scan('photo'));
  if (!r.image) {
    throw Object.assign(new Error('No photo'), { code: 'FAILED' });
  }
  return r.image;
}

/** Gallery photo via the system photo picker (base64 JPEG, metadata stripped). */
export function pickPhoto(): Promise<string> {
  return withoutAutoLock(() => NativeCardScanner.pickPhoto());
}
