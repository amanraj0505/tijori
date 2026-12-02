import type { CryptoProvider, KdfParams } from './provider';

export const DEFAULT_KDF: KdfParams = { memoryKiB: 65536, iterations: 3, parallelism: 2 };
/** Never go below this (spec §7.2, §17). */
export const FLOOR_KDF: KdfParams = { memoryKiB: 32768, iterations: 3, parallelism: 2 };
export const MAX_MEMORY_KIB = 262144;
export const SALT_BYTES = 16;

export interface CalibrationResult {
  params: KdfParams;
  /** Every timed run, for DECISIONS.md / the self-test screen. Never logged. */
  trials: Array<{ memoryKiB: number; ms: number }>;
  finalMs: number;
}

export function isAtLeastFloor(p: KdfParams): boolean {
  return (
    p.memoryKiB >= FLOOR_KDF.memoryKiB &&
    p.iterations >= FLOOR_KDF.iterations &&
    p.parallelism >= 1
  );
}

/**
 * Time one derivation with the defaults; if it's under 400 ms, double memory (max 256 MiB) and
 * retry until it lands in 400–1000 ms. If it's over 1500 ms, drop to the floor. (spec §7.2)
 */
export async function calibrateKdf(
  provider: CryptoProvider,
  now: () => number = () => Date.now(),
): Promise<CalibrationResult> {
  const pw = provider.randomBytes(16);
  const salt = provider.randomBytes(SALT_BYTES);
  const trials: CalibrationResult['trials'] = [];
  const time = async (p: KdfParams) => {
    const t0 = now();
    const out = await provider.argon2id(pw, salt, p);
    out.fill(0);
    const ms = now() - t0;
    trials.push({ memoryKiB: p.memoryKiB, ms });
    return ms;
  };

  let params: KdfParams = { ...DEFAULT_KDF };
  let ms = await time(params);
  while (ms < 400 && params.memoryKiB < MAX_MEMORY_KIB) {
    const next = { ...params, memoryKiB: Math.min(params.memoryKiB * 2, MAX_MEMORY_KIB) };
    const nextMs = await time(next);
    if (nextMs > 1000) {
      // Doubling overshot the window; the smaller setting is the better fit.
      break;
    }
    params = next;
    ms = nextMs;
  }
  if (ms > 1500) {
    params = { ...FLOOR_KDF };
    ms = await time(params);
  }
  return { params, trials, finalMs: ms };
}
