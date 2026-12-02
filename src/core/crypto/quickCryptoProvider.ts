import QuickCrypto, { Buffer } from 'react-native-quick-crypto';
import { TijoriError } from './errors';
import type { Argon2Extra, CryptoProvider, KdfParams } from './provider';

/** Zero-copy Buffer view over a Uint8Array (OpenSSL wrappers want Buffer). */
const B = (u: Uint8Array) => Buffer.from(u.buffer as ArrayBuffer, u.byteOffset, u.byteLength);

/** Copies a Buffer into a plain Uint8Array and zeroes the Buffer. */
function take(buf: { length: number; fill(v: number): unknown } & ArrayLike<number>): Uint8Array {
  const out = Uint8Array.from(buf);
  buf.fill(0);
  return out;
}

/** react-native-quick-crypto (OpenSSL via JSI/Nitro). Argon2 runs on a native worker thread. */
export const quickCryptoProvider: CryptoProvider = {
  name: 'react-native-quick-crypto',

  randomBytes(n) {
    return take(QuickCrypto.randomBytes(n));
  },

  argon2id(password: Uint8Array, salt: Uint8Array, p: KdfParams, extra?: Argon2Extra) {
    return new Promise((resolve, reject) => {
      QuickCrypto.argon2(
        'argon2id',
        {
          message: password,
          nonce: salt,
          parallelism: p.parallelism,
          tagLength: 32,
          memory: p.memoryKiB,
          passes: p.iterations,
          version: 0x13,
          secret: extra?.secret,
          associatedData: extra?.associatedData,
        },
        (err, result) => {
          if (err) {
            reject(new TijoriError('BAD_INPUT', 'Argon2 failed'));
          } else {
            resolve(take(result));
          }
        },
      );
    });
  },

  aesGcmEncrypt(key, nonce, plaintext, aad) {
    const c = QuickCrypto.createCipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
    c.setAAD(B(aad));
    const a = c.update(B(plaintext));
    const b = c.final();
    const tag = c.getAuthTag();
    const out = new Uint8Array(a.length + b.length + tag.length);
    out.set(a, 0);
    out.set(b, a.length);
    out.set(tag, a.length + b.length);
    a.fill(0);
    return out;
  },

  aesGcmDecrypt(key, nonce, ctAndTag, aad) {
    if (ctAndTag.length < 16) {
      throw new TijoriError('AUTH_FAILED');
    }
    try {
      const d = QuickCrypto.createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
      d.setAuthTag(B(ctAndTag.subarray(ctAndTag.length - 16)));
      d.setAAD(B(aad));
      const a = d.update(B(ctAndTag.subarray(0, ctAndTag.length - 16)));
      const b = d.final();
      const out = new Uint8Array(a.length + b.length);
      out.set(a, 0);
      out.set(b, a.length);
      a.fill(0);
      b.fill(0);
      return out;
    } catch {
      throw new TijoriError('AUTH_FAILED');
    }
  },

  hkdfSha256(ikm, salt, info, len) {
    return take(QuickCrypto.hkdfSync('sha256', ikm, salt, info, len));
  },

  sha256(data) {
    return take(QuickCrypto.createHash('sha256').update(data).digest());
  },
};
