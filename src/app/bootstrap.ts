import { setCryptoProvider } from '@/core/crypto/provider';
import { quickCryptoProvider } from '@/core/crypto/quickCryptoProvider';
import { openVaultDb } from '@/core/db/open';
import { setHeaderStorage } from '@/core/header/header';
import NativeDeviceIntegrity from '@/native/NativeDeviceIntegrity';
import NativeVaultFiles from '@/native/NativeVaultFiles';
import NativeVaultKeystore from '@/native/NativeVaultKeystore';
import { startAutoLock } from '@/services/autoLock';
import * as session from '@/services/session';
import { bindStores } from './stores';

let booted = false;

/** Installs the real implementations behind the core/services interfaces. */
export async function bootstrap(): Promise<void> {
  if (booted) {
    return;
  }
  booted = true;
  setCryptoProvider(quickCryptoProvider);
  setHeaderStorage({
    read: () => NativeVaultFiles.readHeader(),
    write: json => NativeVaultFiles.writeHeader(json),
    deleteVault: () => NativeVaultFiles.deleteVault(),
  });
  session.configureSession({
    provider: quickCryptoProvider,
    openDb: dbk => openVaultDb(dbk),
    now: () => Date.now(),
    bootCount: () => NativeDeviceIntegrity.getBootCount(),
    biometric: NativeVaultKeystore,
  });
  bindStores();
  const has = await session.loadVault();
  if (has) {
    session.setLockReason(await session.coldStartReason());
  }
  startAutoLock();
}
