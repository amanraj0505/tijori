import { TijoriError } from './errors';
import { concatBytes, fromBase64, toBase64, utf8Decode, utf8Encode } from './encoding';
import type { CryptoProvider } from './provider';

export const NONCE_BYTES = 12;
export const TAG_BYTES = 16;

export interface Sealed {
  nonce: Uint8Array;
  ct: Uint8Array; // ciphertext||tag
}

export function seal(p: CryptoProvider, key: Uint8Array, plaintext: Uint8Array, aad: Uint8Array): Sealed {
  const nonce = p.randomBytes(NONCE_BYTES);
  return { nonce, ct: p.aesGcmEncrypt(key, nonce, plaintext, aad) };
}

export function open(p: CryptoProvider, key: Uint8Array, nonce: Uint8Array, ct: Uint8Array, aad: Uint8Array): Uint8Array {
  if (nonce.length !== NONCE_BYTES || ct.length < TAG_BYTES) {
    throw new TijoriError('AUTH_FAILED');
  }
  return p.aesGcmDecrypt(key, nonce, ct, aad);
}

// ---- field format: "v1:" + base64(nonce12 || ciphertext || tag16)  (spec §7.3) ---------------

const FIELD_PREFIX = 'v1:';

export function isPackedField(v: string): boolean {
  return v.startsWith(FIELD_PREFIX);
}

export function fieldAad(itemId: string, fieldKey: string): Uint8Array {
  return utf8Encode(itemId + ':' + fieldKey);
}

export function sealField(p: CryptoProvider, fk: Uint8Array, itemId: string, fieldKey: string, value: string): string {
  const plain = utf8Encode(value);
  try {
    const { nonce, ct } = seal(p, fk, plain, fieldAad(itemId, fieldKey));
    return FIELD_PREFIX + toBase64(concatBytes(nonce, ct));
  } finally {
    plain.fill(0);
  }
}

export function openFieldBytes(p: CryptoProvider, fk: Uint8Array, itemId: string, fieldKey: string, packed: string): Uint8Array {
  if (!isPackedField(packed)) {
    throw new TijoriError('AUTH_FAILED');
  }
  let raw: Uint8Array;
  try {
    raw = fromBase64(packed.slice(FIELD_PREFIX.length));
  } catch {
    throw new TijoriError('AUTH_FAILED');
  }
  return open(p, fk, raw.subarray(0, NONCE_BYTES), raw.subarray(NONCE_BYTES), fieldAad(itemId, fieldKey));
}

/** Converts to a string at the last moment (copy/reveal); the byte buffer is wiped. */
export function openField(p: CryptoProvider, fk: Uint8Array, itemId: string, fieldKey: string, packed: string): string {
  const bytes = openFieldBytes(p, fk, itemId, fieldKey, packed);
  try {
    return utf8Decode(bytes);
  } finally {
    bytes.fill(0);
  }
}
