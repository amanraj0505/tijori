/**
 * Stable error codes. Messages never contain secret material.
 */
export type TijoriErrorCode =
  | 'AUTH_FAILED'
  | 'INVALID_RECOVERY_KEY'
  | 'BAD_INPUT'
  | 'HEADER_INVALID'
  | 'NO_VAULT'
  | 'LOCKED'
  | 'LOCKED_OUT'
  | 'SQLCIPHER_MISSING'
  | 'DB_OPEN_FAILED'
  | 'BACKUP_INVALID'
  | 'BACKUP_INTEGRITY'
  | 'NOT_FOUND'
  | 'PIN_DISABLED'
  | 'WEAK_PIN';

export class TijoriError extends Error {
  readonly code: TijoriErrorCode;
  constructor(code: TijoriErrorCode, message?: string) {
    super(message ?? code);
    this.code = code;
    this.name = 'TijoriError';
  }
}

export function isTijoriError(e: unknown, code?: TijoriErrorCode): e is TijoriError {
  return e instanceof TijoriError && (code === undefined || e.code === code);
}
