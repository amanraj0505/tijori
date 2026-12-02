import { nodeCryptoProvider as p } from '../../../test/nodeCryptoProvider';
import { setupHarness } from '../../../test/harness';
import * as session from '../../../services/session';
import * as vault from '../../../services/vault';
import { emptyFields } from '../../../features/vault/templates';
import { fromBase64, toBase64 } from '../../crypto/encoding';
import {
  backupFileName,
  buildBackup,
  canonicalJson,
  decryptBackup,
  parseBackupEnvelope,
  type BackupItem,
} from '../tijoriBackup';
import type { ItemType } from '../../model';

const KDF = { memoryKiB: 256, iterations: 2, parallelism: 1 };

const item = (type: ItemType, title: string, v: Record<string, string>): BackupItem => ({
  id: title,
  type,
  title,
  favorite: false,
  folderId: null,
  tags: '',
  fields: emptyFields(type).map(f => ({ ...f, value: v[f.key] ?? '' })),
  createdAt: 1,
  updatedAt: 2,
  lastUsedAt: null,
});

const ITEMS = [
  item('login', 'Gmail', { username: 'a@b.c', password: 'pässwörd 🔑' }),
  item('card', 'Visa', { cardNumber: '4111111111111111', cvv: '123' }),
];

async function make() {
  return buildBackup(p, 'backup pw', { items: ITEMS, folders: [] }, { kdf: KDF, app: '1.0.0', now: new Date('2026-12-01T10:00:00Z') });
}

describe('.tijori backup', () => {
  it('has the spec envelope and round trips', async () => {
    const text = await make();
    const env = parseBackupEnvelope(text);
    expect(Object.keys(env).sort()).toEqual(['app', 'cipher', 'createdAt', 'format', 'kdf', 'payload', 'version']);
    expect(env.createdAt).toBe('2026-12-01T10:00:00Z');
    expect(text).not.toContain('Gmail');
    expect(text).not.toContain('4111');
    const payload = await decryptBackup(p, env, 'backup pw');
    expect(payload.items).toEqual(ITEMS);
    expect(payload.itemCount).toBe(2);
  });

  it('wrong password → AUTH_FAILED (retry allowed)', async () => {
    const env = parseBackupEnvelope(await make());
    await expect(decryptBackup(p, env, 'nope')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
    await expect(decryptBackup(p, env, 'backup pw')).resolves.toBeTruthy();
  });

  it('one flipped payload byte → AUTH_FAILED', async () => {
    const env = parseBackupEnvelope(await make());
    const b = fromBase64(env.payload);
    b[10] = b[10]! ^ 0x01;
    await expect(decryptBackup(p, { ...env, payload: toBase64(b) }, 'backup pw')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
  });

  it.each([
    ['createdAt', (e: any) => ({ ...e, createdAt: '2026-12-02T10:00:00Z' })],
    ['app', (e: any) => ({ ...e, app: '9.9.9' })],
    ['kdf.salt', (e: any) => ({ ...e, kdf: { ...e.kdf, salt: toBase64(new Uint8Array(16)) } })],
    ['cipher.nonce', (e: any) => ({ ...e, cipher: { ...e.cipher, nonce: toBase64(new Uint8Array(12)) } })],
  ])('edited header value (%s) → AUTH_FAILED', async (_n, edit) => {
    const env = parseBackupEnvelope(await make());
    await expect(decryptBackup(p, edit(env), 'backup pw')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
  });

  it('rejects non-backup files and unknown keys', async () => {
    expect(() => parseBackupEnvelope('hello')).toThrow(expect.objectContaining({ code: 'BACKUP_INVALID' }));
    const env = JSON.parse(await make());
    expect(() => parseBackupEnvelope(JSON.stringify({ ...env, extra: 1 }))).toThrow(expect.objectContaining({ code: 'BACKUP_INVALID' }));
    expect(() => parseBackupEnvelope(JSON.stringify({ ...env, kdf: { ...env.kdf, memoryKiB: 4194304 } }))).toThrow(
      expect.objectContaining({ code: 'BACKUP_INVALID' }),
    );
  });

  it('canonical JSON sorts keys and drops whitespace', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: 'x' } })).toBe('{"a":{"c":"x","d":[1,{"y":2,"z":1}]},"b":1}');
  });

  it('file name', () => {
    expect(backupFileName(new Date(2026, 11, 1))).toBe('tijori-backup-2026-12-01.tijori');
  });
});

describe('export → wipe → restore (deep equal on decrypted data)', () => {
  it('every item and field identical after restore into a fresh vault', async () => {
    setupHarness();
    await session.createVault('old master');
    const ty: ItemType[] = ['login', 'bank', 'card', 'upi', 'id', 'wifi', 'note'];
    for (const t of ty) {
      await vault.saveItem({
        id: null,
        type: t,
        title: 'My ' + t,
        favorite: t === 'bank',
        fields: emptyFields(t).map(f => ({ ...f, value: f.kind === 'enum' ? '' : `${t}-${f.key}-value` })),
      });
    }
    await vault.saveItem({
      id: null,
      type: 'custom',
      title: 'Locker',
      favorite: false,
      fields: [{ key: 'c1', label: 'Code', kind: 'secret', sensitive: true, value: '1 2 3', custom: true }],
    });
    const before = await vault.exportPlain();
    const text = await buildBackup(p, 'old master', { items: before, folders: [] }, { kdf: KDF, app: '1.0.0' });

    // "Uninstall, reinstall": brand-new vault with a new master password.
    setupHarness();
    await session.createVault('new master');
    const payload = await decryptBackup(p, parseBackupEnvelope(text), 'old master');
    await vault.importPlain(payload.items, 'fresh');
    const after = await vault.exportPlain();
    const strip = (xs: typeof before) =>
      xs
        .map(({ id: _id, ...rest }) => rest)
        .sort((a, b) => a.title.localeCompare(b.title));
    expect(strip(after)).toEqual(strip(before));
  });
});
