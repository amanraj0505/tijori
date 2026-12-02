import { deriveSubkeys } from '@/core/crypto/keys';
import type { CryptoProvider } from '@/core/crypto/provider';

/** Holds the unlocked keys. lock() zero-fills every buffer before dropping it (spec §7.5). */
export class KeyHolder {
  vk: Uint8Array | null = null;
  fk: Uint8Array | null = null;
  dbk: Uint8Array | null = null;

  get isSet(): boolean {
    return this.vk !== null;
  }

  set(p: CryptoProvider, vk: Uint8Array): void {
    this.wipe();
    const { dbk, fk } = deriveSubkeys(p, vk);
    this.vk = vk;
    this.fk = fk;
    this.dbk = dbk;
  }

  wipe(): void {
    this.vk?.fill(0);
    this.fk?.fill(0);
    this.dbk?.fill(0);
    this.vk = null;
    this.fk = null;
    this.dbk = null;
  }
}
