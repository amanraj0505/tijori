/** Export / verify / restore pipeline (spec §10). */
import { TijoriError } from '@/core/crypto/errors';
import { listFolders, upsertFolder } from '@/core/db/foldersRepo';
import {
  BACKUP_MIME,
  backupFileName,
  buildBackup,
  decryptBackup,
  parseBackupEnvelope,
  type BackupEnvelope,
  type BackupPayload,
} from '@/core/formats/tijoriBackup';
import { kdfOf } from '@/core/crypto/keys';
import NativeSafDocuments from '@/native/NativeSafDocuments';
import NativeVaultFiles from '@/native/NativeVaultFiles';
import { withoutAutoLock } from './autoLock';
import * as session from './session';
import * as vault from './vault';

const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export interface ExportResult {
  itemCount: number;
  fileName: string;
}

/**
 * Re-entered password → build payload → encrypt → SAF create → write → reopen and test-decrypt →
 * record lastBackupAt. `password` is the master password unless the user chose a different one.
 */
export async function exportBackup(password: string, opts: { isMasterPassword: boolean }): Promise<ExportResult> {
  if (opts.isMasterPassword && !(await session.verifyPassword(password))) {
    throw new TijoriError('AUTH_FAILED');
  }
  const items = await vault.exportPlain();
  const folders = await listFolders(session.requireDb());
  const app = await NativeVaultFiles.getAppVersion();
  const text = await buildBackup(session.provider(), password, { items, folders }, { kdf: kdfOf(session.getHeader()), app });
  const fileName = backupFileName(new Date(session.now()));
  const uri = await withoutAutoLock(() => NativeSafDocuments.createDocument(fileName, BACKUP_MIME));
  await NativeSafDocuments.writeText(uri, text);
  // Verify what actually landed on disk.
  const back = await NativeSafDocuments.readText(uri, MAX_BACKUP_BYTES);
  const payload = await decryptBackup(session.provider(), parseBackupEnvelope(back), password);
  if (payload.itemCount !== items.length) {
    throw new TijoriError('BACKUP_INTEGRITY', 'The written backup did not verify');
  }
  await session.recordBackup(payload.itemCount);
  return { itemCount: payload.itemCount, fileName };
}

export interface PickedBackup {
  name: string;
  envelope: BackupEnvelope;
}

export async function pickBackupFile(): Promise<PickedBackup> {
  const doc = await withoutAutoLock(() => NativeSafDocuments.openDocument(['*/*']));
  if (doc.size > MAX_BACKUP_BYTES) {
    throw new TijoriError('BACKUP_INVALID', 'That file is too large to be a Tijori backup');
  }
  const text = await NativeSafDocuments.readText(doc.uri, MAX_BACKUP_BYTES);
  return { name: doc.name, envelope: parseBackupEnvelope(text) };
}

export function openBackup(env: BackupEnvelope, password: string): Promise<BackupPayload> {
  return decryptBackup(session.provider(), env, password);
}

/** Inserts the decrypted items (new vault → 'fresh'; existing → merge/replace). */
export async function restorePayload(payload: BackupPayload, mode: 'fresh' | 'merge' | 'replace'): Promise<vault.ImportResult> {
  const db = session.requireDb();
  for (const f of payload.folders) {
    await upsertFolder(db, f);
  }
  return vault.importPlain(payload.items, mode);
}

// ---- CSV (v1.1 UI; behind CSV_ENABLED) -----------------------------------------------------------

export async function exportCsv(password: string): Promise<number> {
  const { serializeCsv } = await import('@/core/formats/csv');
  if (!(await session.verifyPassword(password))) {
    throw new TijoriError('AUTH_FAILED');
  }
  const items = await vault.exportPlain();
  const text = serializeCsv(items.map(i => ({ type: i.type, title: i.title, favorite: i.favorite, fields: i.fields })));
  const d = new Date(session.now());
  const name = `tijori-export-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.csv`;
  const uri = await withoutAutoLock(() => NativeSafDocuments.createDocument(name, 'text/csv'));
  await NativeSafDocuments.writeText(uri, text);
  return items.length;
}
