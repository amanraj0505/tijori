import { TijoriError } from './errors';
import { crockfordDecode, crockfordEncode } from './encoding';
import type { CryptoProvider } from './provider';

/** 120 bits → 24 Crockford Base32 chars → 6 groups of 4 (spec §7.2). */
export const RECOVERY_KEY_BYTES = 15;
export const RECOVERY_KEY_CHARS = 24;
export const RECOVERY_GROUPS = 6;

export interface RecoveryKey {
  bytes: Uint8Array;
  /** 6 groups of 4 characters. Shown once; never copied to the clipboard. */
  groups: string[];
}

export function generateRecoveryKey(p: CryptoProvider): RecoveryKey {
  const bytes = p.randomBytes(RECOVERY_KEY_BYTES);
  return { bytes, groups: toGroups(crockfordEncode(bytes)) };
}

export function toGroups(chars: string): string[] {
  const g: string[] = [];
  for (let i = 0; i < chars.length; i += 4) {
    g.push(chars.slice(i, i + 4));
  }
  return g;
}

export function formatRecoveryKey(groups: string[]): string {
  return groups.join('-');
}

/** Uppercase, strip spaces/dashes, map O→0, I→1, L→1. */
export function normalizeRecoveryInput(input: string): string {
  return input
    .toUpperCase()
    .replace(/[\s\-–—_.]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}

export function parseRecoveryKey(input: string): Uint8Array {
  const n = normalizeRecoveryInput(input);
  if (n.length !== RECOVERY_KEY_CHARS) {
    throw new TijoriError('INVALID_RECOVERY_KEY', 'Recovery key must be 24 characters');
  }
  try {
    return crockfordDecode(n, RECOVERY_KEY_BYTES);
  } catch {
    throw new TijoriError('INVALID_RECOVERY_KEY', 'Recovery key has an invalid character');
  }
}

/** For the "type back groups 2 and 5" confirmation. */
export function groupMatches(expected: string, typed: string): boolean {
  return normalizeRecoveryInput(typed) === expected;
}
