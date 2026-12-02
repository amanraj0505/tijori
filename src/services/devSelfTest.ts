/**
 * Debug-only on-device checks (spec §12, §14 gates): crypto vectors on the app provider, Argon2
 * calibration timing, SQLCipher presence + marker test + wrong key, FTS search timing.
 * Results contain only pass/fail and timings — never key material.
 */
import { calibrateKdf, type CalibrationResult } from '@/core/crypto/kdf';
import { runCryptoSelfTest, type SelfTestResult } from '@/core/crypto/selfTest';
import { assertCipher, openVaultDb } from '@/core/db/open';
import { insertItem, search } from '@/core/db/itemsRepo';
import { uuidv7 } from '@/core/ids';
import NativeVaultFiles from '@/native/NativeVaultFiles';
import * as session from './session';

export function runVectors(): Promise<SelfTestResult[]> {
  return runCryptoSelfTest(session.provider());
}

export function runCalibration(): Promise<CalibrationResult> {
  return calibrateKdf(session.provider());
}

export interface DbCheck {
  name: string;
  ok: boolean;
  detail: string;
}

const TEST_DB = 'tijori-selftest.db';

export async function runDbChecks(): Promise<DbCheck[]> {
  const p = session.provider();
  const out: DbCheck[] = [];
  const key = p.randomBytes(32);
  const marker = 'TIJORI_MARKER_' + Date.now();
  let db = await openVaultDb(key, TEST_DB);
  try {
    const v = await assertCipher(db);
    out.push({ name: 'SQLCipher compiled in', ok: true, detail: `cipher_version ${v}` });
    const now = Date.now();
    await db.execute('DELETE FROM items');
    await insertItem(db, {
      id: uuidv7(p),
      type: 'login',
      title: marker,
      subtitle: marker,
      favorite: false,
      folderId: null,
      tags: '',
      fields: [],
      createdAt: now,
      updatedAt: now,
      lastUsedAt: now,
      deletedAt: null,
    });
    // 1,000 seeded items → FTS prefix search timing.
    await db.transaction(async tx => {
      for (let i = 0; i < 1000; i++) {
        await insertItem(tx, {
          id: uuidv7(p),
          type: i % 2 ? 'login' : 'bank',
          title: `Seed account ${i} ${['alpha', 'bravo', 'charlie', 'delta'][i % 4]}`,
          subtitle: `user${i}@example.com`,
          favorite: false,
          folderId: null,
          tags: '',
          fields: [],
          createdAt: now,
          updatedAt: now,
          lastUsedAt: now - i,
          deletedAt: null,
        });
      }
    });
    const t0 = Date.now();
    const hits = await search(db, 'cha seed');
    const ms = Date.now() - t0;
    out.push({ name: 'FTS5 prefix search, 1,001 items', ok: hits.length === 250 && ms < 50, detail: `${hits.length} hits in ${ms} ms` });
  } finally {
    db.close();
  }
  const leaked = await NativeVaultFiles.debugDbContains(TEST_DB, marker);
  out.push({ name: 'Raw DB file has no plaintext title', ok: !leaked, detail: leaked ? 'MARKER FOUND' : 'marker absent' });

  const wrong = p.randomBytes(32);
  try {
    db = await openVaultDb(wrong, TEST_DB);
    db.close();
    out.push({ name: 'Wrong key fails cleanly', ok: false, detail: 'opened with the wrong key' });
  } catch (e) {
    out.push({ name: 'Wrong key fails cleanly', ok: (e as { code?: string }).code === 'DB_OPEN_FAILED', detail: String((e as { code?: string }).code) });
  }
  key.fill(0);
  wrong.fill(0);
  return out;
}

export const setClockOffsetDays = (days: number) => session.setClockOffsetForDebug(days * 86_400_000);
