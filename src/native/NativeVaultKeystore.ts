import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type PromptText = { title: string; subtitle?: string; negative: string };
export type EncryptResult = { ivB64: string; ciphertextB64: string };
export type CreateKeyResult = { strongBox: boolean };

export interface Spec extends TurboModule {
  /** 'available' | 'none_enrolled' | 'no_hardware' | 'unavailable' */
  getBiometricStatus(): Promise<string>;
  createKey(alias: string): Promise<CreateKeyResult>;
  deleteKey(alias: string): Promise<void>;
  encrypt(alias: string, plaintextB64: string, prompt: PromptText): Promise<EncryptResult>;
  /** Resolves with the plaintext as base64. */
  decrypt(alias: string, ivB64: string, ciphertextB64: string, prompt: PromptText): Promise<string>;
  /**
   * PIN quick unlock: a hardware-bound AES key that needs no user auth (the PIN is checked by
   * Argon2 in JS). It never leaves the TEE/StrongBox, so a copied vault file can't be
   * brute-forced off the phone. Only usable while the phone is unlocked.
   */
  createDeviceKey(alias: string): Promise<CreateKeyResult>;
  deviceEncrypt(alias: string, plaintextB64: string): Promise<EncryptResult>;
  deviceDecrypt(alias: string, ivB64: string, ciphertextB64: string): Promise<string>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('VaultKeystore');
