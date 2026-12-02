/// <reference types="node" />
import {
  constantTimeEqual,
  crockfordDecode,
  crockfordEncode,
  fromBase64,
  fromHex,
  passwordBytes,
  toBase64,
  toHex,
  utf8Decode,
  utf8Encode,
} from '../encoding';
import { generateRecoveryKey, normalizeRecoveryInput, parseRecoveryKey, formatRecoveryKey } from '../recoveryKey';
import { nodeCryptoProvider as p } from '../../../test/nodeCryptoProvider';

describe('encoding', () => {
  it('base64 matches Node for random lengths', () => {
    for (let n = 0; n < 70; n++) {
      const b = p.randomBytes(n);
      const s = toBase64(b);
      expect(s).toBe(Buffer.from(b).toString('base64'));
      expect(toHex(fromBase64(s))).toBe(toHex(b));
    }
  });
  it('rejects bad base64', () => {
    expect(() => fromBase64('ab$c')).toThrow();
  });
  it('hex round trips', () => {
    expect(toHex(fromHex('00ff10'))).toBe('00ff10');
    expect(() => fromHex('0g')).toThrow();
  });
  it('utf8 matches Node incl. emoji and Devanagari', () => {
    for (const s of ['', 'abc', 'पासवर्ड', '🔐 tijori', 'naïve ﬁ', '\u{1F600}x']) {
      expect(Buffer.from(utf8Encode(s)).toString('hex')).toBe(Buffer.from(s, 'utf8').toString('hex'));
      expect(utf8Decode(utf8Encode(s))).toBe(s);
    }
  });
  it('NFKC-normalises passwords', () => {
    // "ﬁ" ligature (U+FB01) → "fi"; full-width A → A
    expect(toHex(passwordBytes('ﬁＡ'))).toBe(toHex(utf8Encode('fiA')));
    // composed vs decomposed é are the same password
    expect(toHex(passwordBytes('café'))).toBe(toHex(passwordBytes('café')));
  });
  it('constant-time compare', () => {
    expect(constantTimeEqual(fromHex('0102'), fromHex('0102'))).toBe(true);
    expect(constantTimeEqual(fromHex('0102'), fromHex('0103'))).toBe(false);
    expect(constantTimeEqual(fromHex('01'), fromHex('0102'))).toBe(false);
  });
  it('Crockford base32 round trips 15 bytes → 24 chars', () => {
    for (let i = 0; i < 200; i++) {
      const b = p.randomBytes(15);
      const s = crockfordEncode(b);
      expect(s).toMatch(/^[0-9A-HJKMNP-TV-Z]{24}$/);
      expect(toHex(crockfordDecode(s, 15))).toBe(toHex(b));
    }
  });
});

describe('recovery key', () => {
  it('generates 6 groups of 4', () => {
    const rk = generateRecoveryKey(p);
    expect(rk.bytes.length).toBe(15);
    expect(rk.groups).toHaveLength(6);
    rk.groups.forEach(g => expect(g).toHaveLength(4));
  });
  it('normalises O→0, I/L→1, spaces, dashes, case', () => {
    expect(normalizeRecoveryInput('ab-cd o i l')).toBe('ABCD011');
  });
  it('parses its own formatting and sloppy input', () => {
    const rk = generateRecoveryKey(p);
    const formatted = formatRecoveryKey(rk.groups);
    expect(toHex(parseRecoveryKey(formatted))).toBe(toHex(rk.bytes));
    const sloppy = formatted.toLowerCase().replace(/-/g, ' ').replace(/0/g, 'o').replace(/1/g, 'l');
    expect(toHex(parseRecoveryKey(sloppy))).toBe(toHex(rk.bytes));
  });
  it('rejects wrong length or U', () => {
    expect(() => parseRecoveryKey('ABCD')).toThrow(expect.objectContaining({ code: 'INVALID_RECOVERY_KEY' }));
    expect(() => parseRecoveryKey('U'.repeat(24))).toThrow(expect.objectContaining({ code: 'INVALID_RECOVERY_KEY' }));
  });
});
