/**
 * .tijori encrypted backup (spec §10.1). UTF-8 JSON envelope; payload = AES-256-GCM over the
 * plaintext JSON with a key from Argon2id(backup password). AAD = canonical JSON of every
 * top-level key except `payload`, so editing any header value breaks decryption.
 */
import { z } from 'zod';
import { open } from '../crypto/aead';
import { TijoriError } from '../crypto/errors';
import { fromBase64, passwordBytes, toBase64, toHex, utf8Decode, utf8Encode, wipe } from '../crypto/encoding';
import { MAX_MEMORY_KIB, SALT_BYTES } from '../crypto/kdf';
import type { CryptoProvider, KdfParams } from '../crypto/provider';
import { ITEM_TYPES, type Folder, type ItemType, type PlainField } from '../model';

export const BACKUP_EXTENSION = '.tijori';
export const BACKUP_MIME = 'application/octet-stream';

export interface BackupItem {
  id: string;
  type: ItemType;
  title: string;
  favorite: boolean;
  folderId: string | null;
  tags: string;
  fields: PlainField[];
  createdAt: number;
  updatedAt: number;
  lastUsedAt: number | null;
}

export interface BackupPayload {
  items: BackupItem[];
  folders: Folder[];
  exportedAt: string;
  itemCount: number;
  sha256: string;
}

const envelopeSchema = z
  .object({
    format: z.literal('tijori-backup'),
    version: z.literal(1),
    createdAt: z.string(),
    app: z.string(),
    kdf: z.object({
      alg: z.literal('argon2id'),
      version: z.literal(19),
      memoryKiB: z.number().int().min(8).max(MAX_MEMORY_KIB),
      iterations: z.number().int().min(1).max(10),
      parallelism: z.number().int().min(1).max(8),
      salt: z.string(),
    }),
    cipher: z.object({ alg: z.literal('aes-256-gcm'), nonce: z.string() }),
    payload: z.string(),
  })
  .strict();

export type BackupEnvelope = z.infer<typeof envelopeSchema>;

const fieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  kind: z.enum(['text', 'secret', 'number', 'date', 'multiline', 'url', 'email', 'enum', 'image']),
  sensitive: z.boolean(),
  value: z.string(),
  custom: z.boolean().optional(),
});

const payloadSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      type: z.enum(ITEM_TYPES),
      title: z.string(),
      favorite: z.boolean(),
      folderId: z.string().nullable(),
      tags: z.string(),
      fields: z.array(fieldSchema),
      createdAt: z.number(),
      updatedAt: z.number(),
      lastUsedAt: z.number().nullable(),
    }),
  ),
  folders: z.array(z.object({ id: z.string(), name: z.string(), sort: z.number() })),
  exportedAt: z.string(),
  itemCount: z.number().int(),
  sha256: z.string(),
});

/** Sorted keys, no whitespace, recursively. Arrays keep their order. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') {
    return JSON.stringify(v);
  }
  if (Array.isArray(v)) {
    return '[' + v.map(x => canonicalJson(x === undefined ? null : x)).join(',') + ']';
  }
  const o = v as Record<string, unknown>;
  const keys = Object.keys(o)
    .filter(k => o[k] !== undefined)
    .sort();
  return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalJson(o[k])).join(',') + '}';
}

export function backupAad(env: Omit<BackupEnvelope, 'payload'> | BackupEnvelope): Uint8Array {
  const rest: Record<string, unknown> = { ...env };
  delete rest.payload;
  return utf8Encode(canonicalJson(rest));
}

export function itemsDigest(p: CryptoProvider, items: BackupItem[]): string {
  return toHex(p.sha256(utf8Encode(canonicalJson(items))));
}

export function backupFileName(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `tijori-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}${BACKUP_EXTENSION}`;
}

export async function buildBackup(
  p: CryptoProvider,
  password: string,
  data: { items: BackupItem[]; folders: Folder[] },
  opts: { kdf: KdfParams; app: string; now?: Date },
): Promise<string> {
  const now = opts.now ?? new Date();
  const payload: BackupPayload = {
    items: data.items,
    folders: data.folders,
    exportedAt: now.toISOString(),
    itemCount: data.items.length,
    sha256: itemsDigest(p, data.items),
  };
  const salt = p.randomBytes(SALT_BYTES);
  const pw = passwordBytes(password);
  const key = await p.argon2id(pw, salt, opts.kdf);
  wipe(pw);
  const header: Omit<BackupEnvelope, 'payload' | 'cipher'> & { cipher: { alg: 'aes-256-gcm'; nonce: string } } = {
    format: 'tijori-backup',
    version: 1,
    createdAt: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    app: opts.app,
    kdf: { alg: 'argon2id', version: 19, ...opts.kdf, salt: toBase64(salt) },
    cipher: { alg: 'aes-256-gcm', nonce: '' },
  };
  // The nonce is part of the AAD, so pick it first, then seal with it.
  const nonce = p.randomBytes(12);
  header.cipher.nonce = toBase64(nonce);
  const plain = utf8Encode(JSON.stringify(payload));
  try {
    const ct = p.aesGcmEncrypt(key, nonce, plain, backupAad(header));
    const env: BackupEnvelope = { ...header, payload: toBase64(ct) };
    return JSON.stringify(env, null, 1);
  } finally {
    wipe(key, plain);
  }
}

export function parseBackupEnvelope(text: string): BackupEnvelope {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new TijoriError('BACKUP_INVALID', "This isn't a Tijori backup file");
  }
  const r = envelopeSchema.safeParse(raw);
  if (!r.success) {
    throw new TijoriError('BACKUP_INVALID', "This isn't a Tijori backup file, or it's from a newer version");
  }
  return r.data;
}

/** Throws AUTH_FAILED (wrong password or edited file) or BACKUP_INTEGRITY. Nothing is imported on failure. */
export async function decryptBackup(p: CryptoProvider, env: BackupEnvelope, password: string): Promise<BackupPayload> {
  let salt: Uint8Array, nonce: Uint8Array, ct: Uint8Array;
  try {
    salt = fromBase64(env.kdf.salt);
    nonce = fromBase64(env.cipher.nonce);
    ct = fromBase64(env.payload);
  } catch {
    throw new TijoriError('BACKUP_INVALID', 'The backup file is damaged');
  }
  const pw = passwordBytes(password);
  const key = await p.argon2id(pw, salt, {
    memoryKiB: env.kdf.memoryKiB,
    iterations: env.kdf.iterations,
    parallelism: env.kdf.parallelism,
  });
  wipe(pw);
  let plain: Uint8Array;
  try {
    plain = open(p, key, nonce, ct, backupAad(env));
  } finally {
    wipe(key);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(utf8Decode(plain));
  } catch {
    throw new TijoriError('BACKUP_INTEGRITY', 'The backup contents are damaged');
  } finally {
    wipe(plain);
  }
  const r = payloadSchema.safeParse(parsed);
  if (!r.success) {
    throw new TijoriError('BACKUP_INTEGRITY', 'The backup contents are damaged');
  }
  const payload = r.data as BackupPayload;
  if (payload.itemCount !== payload.items.length || itemsDigest(p, payload.items) !== payload.sha256) {
    throw new TijoriError('BACKUP_INTEGRITY', 'The backup failed its integrity check');
  }
  return payload;
}
