/**
 * Password / passphrase generator (spec §9.4). Pure: randomness comes from an injected
 * CSPRNG byte source. Rejection sampling everywhere — no modulo bias.
 */
import { EFF_WORDS } from './wordlist';

export type RandomBytes = (n: number) => Uint8Array;

export const LOWER = 'abcdefghijklmnopqrstuvwxyz';
export const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const DIGITS = '0123456789';
export const SYMBOLS = '!@#$%^&*-_=+?';
export const LOOK_ALIKES = 'l1IO0o';

export interface RandomOptions {
  length: number; // 8–64
  upper: boolean;
  digits: boolean;
  symbols: boolean;
  avoidLookAlikes: boolean;
}

export interface PassphraseOptions {
  words: number; // 3–10
}

export const DEFAULT_RANDOM: RandomOptions = { length: 20, upper: true, digits: true, symbols: true, avoidLookAlikes: false };
export const DEFAULT_PASSPHRASE: PassphraseOptions = { words: 5 };

/** Uniform integer in [0, n) by rejection sampling on 1 or 2 random bytes. */
export function randomIndex(n: number, rng: RandomBytes): number {
  if (n <= 0 || n > 65536 || !Number.isInteger(n)) {
    throw new RangeError('n out of range');
  }
  if (n <= 256) {
    const limit = 256 - (256 % n);
    for (;;) {
      const b = rng(16);
      for (let i = 0; i < b.length; i++) {
        if (b[i]! < limit) {
          return b[i]! % n;
        }
      }
    }
  }
  const limit = 65536 - (65536 % n);
  for (;;) {
    const b = rng(16);
    for (let i = 0; i + 1 < b.length; i += 2) {
      const v = (b[i]! << 8) | b[i + 1]!;
      if (v < limit) {
        return v % n;
      }
    }
  }
}

function strip(set: string, avoid: boolean): string {
  return avoid ? [...set].filter(c => !LOOK_ALIKES.includes(c)).join('') : set;
}

export function charsets(o: RandomOptions): string[] {
  const sets = [strip(LOWER, o.avoidLookAlikes)];
  if (o.upper) {
    sets.push(strip(UPPER, o.avoidLookAlikes));
  }
  if (o.digits) {
    sets.push(strip(DIGITS, o.avoidLookAlikes));
  }
  if (o.symbols) {
    sets.push(SYMBOLS);
  }
  return sets;
}

/** At least one character from each enabled set, rest from the union, then Fisher–Yates. */
export function generatePassword(o: RandomOptions, rng: RandomBytes): string {
  const length = Math.max(8, Math.min(64, Math.floor(o.length)));
  const sets = charsets(o);
  const all = sets.join('');
  const out: string[] = sets.map(s => s[randomIndex(s.length, rng)]!);
  while (out.length < length) {
    out.push(all[randomIndex(all.length, rng)]!);
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1, rng);
    const t = out[i]!;
    out[i] = out[j]!;
    out[j] = t;
  }
  return out.join('');
}

/** EFF large wordlist, "-" separated, one word capitalised, one digit appended. */
export function generatePassphrase(o: PassphraseOptions, rng: RandomBytes, words: readonly string[] = EFF_WORDS): string {
  const n = Math.max(3, Math.min(10, Math.floor(o.words)));
  const picked = Array.from({ length: n }, () => words[randomIndex(words.length, rng)]!);
  const cap = randomIndex(n, rng);
  picked[cap] = picked[cap]!.charAt(0).toUpperCase() + picked[cap]!.slice(1);
  return picked.join('-') + DIGITS[randomIndex(10, rng)]!;
}

/** Bits of entropy of the generator's output space (not of an arbitrary string). */
export function randomEntropyBits(o: RandomOptions): number {
  return o.length * Math.log2(charsets(o).join('').length);
}

export function passphraseEntropyBits(o: PassphraseOptions, listSize = EFF_WORDS.length): number {
  return o.words * Math.log2(listSize) + Math.log2(o.words) + Math.log2(10);
}

export function scoreCaption(score: number): string {
  if (score >= 4) {
    return 'Very strong';
  }
  if (score === 3) {
    return 'Strong';
  }
  if (score === 2) {
    return 'Fair';
  }
  return 'Weak';
}

export type CharClass = 'digit' | 'symbol' | 'letter';
export function charClass(c: string): CharClass {
  if (c >= '0' && c <= '9') {
    return 'digit';
  }
  if (/[A-Za-z]/.test(c)) {
    return 'letter';
  }
  return 'symbol';
}
