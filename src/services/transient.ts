/**
 * One-shot, in-memory hand-offs between screens for secret material that must not travel in
 * navigation params or Zustand (spec §17): the freshly generated recovery key, and a decrypted
 * backup waiting to be restored into a new vault. Cleared as soon as it is used.
 */
import type { BackupPayload } from '@/core/formats/tijoriBackup';

let recoveryGroups: string[] | null = null;
let pendingRestore: BackupPayload | null = null;

export function holdRecoveryKey(groups: string[]): void {
  recoveryGroups = groups;
}
export function peekRecoveryKey(): string[] | null {
  return recoveryGroups;
}
export function clearRecoveryKey(): void {
  recoveryGroups = null;
}

export function holdRestore(p: BackupPayload): void {
  pendingRestore = p;
}
export function hasPendingRestore(): boolean {
  return pendingRestore !== null;
}
export function takeRestore(): BackupPayload | null {
  const p = pendingRestore;
  pendingRestore = null;
  return p;
}
export function clearAll(): void {
  recoveryGroups = null;
  pendingRestore = null;
}
