/// <reference types="node" />
/* Test-only provider: Node crypto for AES-GCM/HKDF/SHA-256, @noble/hashes for Argon2id. */
import * as nodeCrypto from 'crypto';
import { argon2id } from '@noble/hashes/argon2.js';
import { TijoriError } from '../core/crypto/errors';
import type { CryptoProvider } from '../core/crypto/provider';

export const nodeCryptoProvider: CryptoProvider = {
  name: 'node+noble',
  randomBytes: n => new Uint8Array(nodeCrypto.randomBytes(n)),
  async argon2id(password, salt, p, extra) {
    return argon2id(password, salt, {
      t: p.iterations,
      m: p.memoryKiB,
      p: p.parallelism,
      dkLen: 32,
      version: 0x13,
      key: extra?.secret,
      personalization: extra?.associatedData,
      maxmem: 2 ** 32 - 1,
    });
  },
  aesGcmEncrypt(key, nonce, plaintext, aad) {
    const c = nodeCrypto.createCipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
    c.setAAD(aad);
    return new Uint8Array(Buffer.concat([c.update(plaintext), c.final(), c.getAuthTag()]));
  },
  aesGcmDecrypt(key, nonce, ctAndTag, aad) {
    try {
      const d = nodeCrypto.createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
      d.setAuthTag(ctAndTag.subarray(ctAndTag.length - 16));
      d.setAAD(aad);
      return new Uint8Array(Buffer.concat([d.update(ctAndTag.subarray(0, ctAndTag.length - 16)), d.final()]));
    } catch {
      throw new TijoriError('AUTH_FAILED');
    }
  },
  hkdfSha256: (ikm, salt, info, len) => new Uint8Array(nodeCrypto.hkdfSync('sha256', ikm, salt, info, len)),
  sha256: data => new Uint8Array(nodeCrypto.createHash('sha256').update(data).digest()),
};
