/// <reference types="node" />
import * as nodeCrypto from 'crypto';
import {
  DIGITS,
  LOOK_ALIKES,
  LOWER,
  SYMBOLS,
  UPPER,
  charsets,
  generatePassphrase,
  generatePassword,
  randomIndex,
  scoreCaption,
} from '../generator';
import { EFF_WORDS } from '../wordlist';
import { checkStrength } from '../strength';

const rng = (n: number) => new Uint8Array(nodeCrypto.randomBytes(n));

describe('generator', () => {
  it('wordlist is the full EFF large list', () => {
    expect(EFF_WORDS).toHaveLength(7776);
    expect(new Set(EFF_WORDS).size).toBe(7776);
    expect(EFF_WORDS[0]).toBe('abacus');
    expect(EFF_WORDS[7775]).toBe('zoom');
  });

  it('randomIndex is unbiased where modulo would be (n = 77, 100k draws, chi-square)', () => {
    const n = 77; // 256 % 77 = 25 → naive modulo over-weights 0..24 by ~33%
    const N = 100_000;
    const counts = new Array(n).fill(0);
    for (let i = 0; i < N; i++) {
      counts[randomIndex(n, rng)]++;
    }
    const exp = N / n;
    const chi = counts.reduce((s, c) => s + (c - exp) ** 2 / exp, 0);
    // df = 76; p=0.001 critical value ≈ 117.
    expect(chi).toBeLessThan(117);
    const low = counts.slice(0, 25).reduce((a, b) => a + b, 0) / 25;
    const high = counts.slice(25).reduce((a, b) => a + b, 0) / (n - 25);
    expect(Math.abs(low / high - 1)).toBeLessThan(0.05);
  });

  it('100k generated characters are uniform over the charset (chi-square)', () => {
    const o = { length: 50, upper: true, digits: true, symbols: true, avoidLookAlikes: false };
    const all = charsets(o).join('');
    const counts = new Map<string, number>([...all].map(c => [c, 0]));
    let total = 0;
    while (total < 100_000) {
      // Measure the fill (positions after the guaranteed one-per-set picks are shuffled in,
      // so count every char: the guarantee adds a tiny, known bias toward small sets → use long length).
      for (const c of generatePassword(o, rng)) {
        counts.set(c, counts.get(c)! + 1);
        total++;
      }
    }
    const exp = total / all.length;
    const chi = [...counts.values()].reduce((s, c) => s + (c - exp) ** 2 / exp, 0);
    // df = 74; generous bound also absorbs the guaranteed-per-set picks (4 of every 50 chars).
    expect(chi).toBeLessThan(400);
  });

  it('every enabled set is present, disabled sets absent', () => {
    for (let i = 0; i < 2000; i++) {
      const o = { length: 8, upper: i % 2 === 0, digits: i % 3 !== 0, symbols: i % 5 !== 0, avoidLookAlikes: false };
      const pw = generatePassword(o, rng);
      expect(pw).toHaveLength(8);
      expect([...pw].some(c => LOWER.includes(c))).toBe(true);
      expect([...pw].some(c => UPPER.includes(c))).toBe(o.upper);
      expect([...pw].some(c => DIGITS.includes(c))).toBe(o.digits);
      expect([...pw].some(c => SYMBOLS.includes(c))).toBe(o.symbols);
    }
  });

  it('look-alike exclusion removes l 1 I O 0 o', () => {
    const o = { length: 64, upper: true, digits: true, symbols: true, avoidLookAlikes: true };
    for (let i = 0; i < 500; i++) {
      const pw = generatePassword(o, rng);
      expect([...pw].some(c => LOOK_ALIKES.includes(c))).toBe(false);
    }
  });

  it('clamps length to 8–64', () => {
    expect(generatePassword({ length: 3, upper: false, digits: false, symbols: false, avoidLookAlikes: false }, rng)).toHaveLength(8);
    expect(generatePassword({ length: 99, upper: false, digits: false, symbols: false, avoidLookAlikes: false }, rng)).toHaveLength(64);
  });

  it('passphrase: N words, one capitalised, one trailing digit', () => {
    // The EFF list has a few hyphenated words ("yo-yo"), so check structure on a hyphen-free list…
    const plain = EFF_WORDS.filter(w => !w.includes('-'));
    for (let i = 0; i < 300; i++) {
      const p = generatePassphrase({ words: 5 }, rng, plain);
      expect(p).toMatch(/\d$/);
      const parts = p.slice(0, -1).split('-');
      expect(parts).toHaveLength(5);
      expect(parts.filter(w => /^[A-Z]/.test(w))).toHaveLength(1);
      parts.forEach(w => expect(plain).toContain(w.toLowerCase()));
    }
    // …and on the real list: trailing digit, at least 5 hyphen-separated parts.
    for (let i = 0; i < 300; i++) {
      const p = generatePassphrase({ words: 5 }, rng);
      expect(p).toMatch(/^[a-zA-Z-]+\d$/);
      expect(p.split('-').length).toBeGreaterThanOrEqual(5);
    }
  });

  it('strength captions and zxcvbn work offline', () => {
    expect(scoreCaption(4)).toBe('Very strong');
    expect(scoreCaption(3)).toBe('Strong');
    expect(scoreCaption(2)).toBe('Fair');
    expect(scoreCaption(0)).toBe('Weak');
    expect(checkStrength('password').score).toBeLessThanOrEqual(1);
    expect(checkStrength('Tr0ub4dor&3-correct-horse-battery').score).toBe(4);
  });
});
