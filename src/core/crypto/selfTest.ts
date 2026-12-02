import {
  AES_GCM_VECTORS,
  ARGON2ID_RFC9106,
  ARGON2ID_TIJORI_KAT,
  HKDF_RFC5869,
  SHA256_VECTORS,
} from '../../test/vectors';
import { fromHex, toHex } from './encoding';
import type { CryptoProvider } from './provider';

export interface SelfTestResult {
  name: string;
  ok: boolean;
  ms: number;
}

/** Runs every published vector against a provider. Outputs only pass/fail — never key material. */
export async function runCryptoSelfTest(p: CryptoProvider, now: () => number = () => Date.now()): Promise<SelfTestResult[]> {
  const results: SelfTestResult[] = [];
  const check = async (name: string, fn: () => boolean | Promise<boolean>) => {
    const t0 = now();
    let ok = false;
    try {
      ok = await fn();
    } catch {
      ok = false;
    }
    results.push({ name, ok, ms: now() - t0 });
  };

  await check('Argon2id RFC 9106 §5.3', async () => {
    const v = ARGON2ID_RFC9106;
    const out = await p.argon2id(fromHex(v.password), fromHex(v.salt), v.params, {
      secret: fromHex(v.secret),
      associatedData: fromHex(v.ad),
    });
    return toHex(out) === v.tag;
  });
  await check('Argon2id Tijori KAT', async () => {
    const v = ARGON2ID_TIJORI_KAT;
    const out = await p.argon2id(fromHex(v.password), fromHex(v.salt), v.params);
    return toHex(out) === v.tag;
  });
  for (const v of AES_GCM_VECTORS) {
    await check(`AES-256-GCM ${v.name} encrypt`, () => {
      const out = p.aesGcmEncrypt(fromHex(v.key), fromHex(v.iv), fromHex(v.pt), fromHex(v.aad));
      return toHex(out) === v.ct + v.tag;
    });
    await check(`AES-256-GCM ${v.name} decrypt`, () => {
      const out = p.aesGcmDecrypt(fromHex(v.key), fromHex(v.iv), fromHex(v.ct + v.tag), fromHex(v.aad));
      return toHex(out) === v.pt;
    });
    await check(`AES-256-GCM ${v.name} tamper rejected`, () => {
      const bad = fromHex(v.ct + v.tag);
      bad[bad.length - 1] = bad[bad.length - 1]! ^ 1;
      try {
        p.aesGcmDecrypt(fromHex(v.key), fromHex(v.iv), bad, fromHex(v.aad));
        return false;
      } catch (e) {
        return (e as { code?: string }).code === 'AUTH_FAILED';
      }
    });
  }
  for (const v of HKDF_RFC5869) {
    await check(`HKDF-SHA256 ${v.name}`, () => toHex(p.hkdfSha256(fromHex(v.ikm), fromHex(v.salt), fromHex(v.info), v.len)) === v.okm);
  }
  for (const v of SHA256_VECTORS) {
    await check(`SHA-256 "${v.msg}"`, () => toHex(p.sha256(fromHex(v.msg))) === v.digest);
  }
  await check('randomBytes length + non-constant', () => {
    const a = p.randomBytes(32);
    const b = p.randomBytes(32);
    return a.length === 32 && toHex(a) !== toHex(b);
  });
  return results;
}
