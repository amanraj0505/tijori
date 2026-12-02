/** Offline password strength (zxcvbn-ts, bundled dictionaries — no network matcher). */
import { ZxcvbnFactory } from '@zxcvbn-ts/core';
import * as common from '@zxcvbn-ts/language-common';
import * as en from '@zxcvbn-ts/language-en';

let factory: ZxcvbnFactory | null = null;

function z(): ZxcvbnFactory {
  if (!factory) {
    factory = new ZxcvbnFactory({
      translations: en.translations,
      graphs: common.adjacencyGraphs,
      dictionary: { ...common.dictionary, ...en.dictionary },
    });
  }
  return factory;
}

export interface Strength {
  score: number; // 0–4
  warning: string;
  suggestion: string;
}

export function checkStrength(password: string, userInputs: string[] = []): Strength {
  if (!password) {
    return { score: 0, warning: '', suggestion: '' };
  }
  const r = z().check(password.slice(0, 128), userInputs);
  return {
    score: r.score,
    warning: r.feedback.warning ?? '',
    suggestion: r.feedback.suggestions[0] ?? '',
  };
}

/** For generated values, combine zxcvbn with the generator's real entropy. */
export function generatedScore(password: string, entropyBits: number): number {
  const s = checkStrength(password).score;
  if (entropyBits >= 80) {
    return 4;
  }
  if (entropyBits >= 60) {
    return Math.max(s, 3);
  }
  return s;
}
