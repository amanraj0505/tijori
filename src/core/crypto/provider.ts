export interface KdfParams {
  memoryKiB: number;
  iterations: number;
  parallelism: number;
}

/** Only for RFC 9106 test vectors; app code never passes these. */
export interface Argon2Extra {
  secret?: Uint8Array;
  associatedData?: Uint8Array;
}

/**
 * Every primitive Tijori uses. The app uses react-native-quick-crypto (C++/OpenSSL via JSI);
 * tests use Node crypto + @noble/hashes. Both must pass the same vectors (src/test/vectors).
 */
export interface CryptoProvider {
  readonly name: string;
  randomBytes(n: number): Uint8Array;
  /** Argon2id v1.3, 32-byte output. Runs off the JS thread in the app. */
  argon2id(password: Uint8Array, salt: Uint8Array, p: KdfParams, extra?: Argon2Extra): Promise<Uint8Array>;
  /** AES-256-GCM, 12-byte nonce. Returns ciphertext||tag(16). */
  aesGcmEncrypt(key: Uint8Array, nonce: Uint8Array, plaintext: Uint8Array, aad: Uint8Array): Uint8Array;
  /** Throws TijoriError('AUTH_FAILED') on any authentication failure. */
  aesGcmDecrypt(key: Uint8Array, nonce: Uint8Array, ctAndTag: Uint8Array, aad: Uint8Array): Uint8Array;
  hkdfSha256(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, len: number): Uint8Array;
  sha256(data: Uint8Array): Uint8Array;
}

let current: CryptoProvider | null = null;

export function setCryptoProvider(p: CryptoProvider): void {
  current = p;
}

export function crypto(): CryptoProvider {
  if (!current) {
    throw new Error('Crypto provider not installed');
  }
  return current;
}
