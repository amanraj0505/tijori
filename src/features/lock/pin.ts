/** PIN rules for quick unlock. Pure. */
export const PIN_LENGTH = 6;
export const MAX_PIN_TRIES = 5;

export function isPinShape(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
}

/** Rejects PINs that are trivially guessed: one digit, straight runs, repeated pairs/triples. */
export function isWeakPin(pin: string): boolean {
  if (!isPinShape(pin)) {
    return true;
  }
  if (/^(\d)\1+$/.test(pin)) {
    return true;
  }
  const d = [...pin].map(Number);
  const steps = d.slice(1).map((x, i) => (x - d[i]! + 10) % 10);
  if (steps.every(st => st === 1) || steps.every(st => st === 9)) {
    return true;
  }
  if (/^(\d\d)\1\1$/.test(pin) || /^(\d{3})\1$/.test(pin)) {
    return true;
  }
  return ['123123', '112233', '121212', '102030', '696969', '147258', '159753', '789456', '456123'].includes(pin);
}
