import { z } from 'zod';
import { TijoriError } from '../crypto/errors';

export type B64 = string;

const b64 = z.string().regex(/^[A-Za-z0-9+/]*={0,2}$/);

const slotSchema = z.object({ salt: b64, nonce: b64, wrappedVk: b64 });

export const DEFAULT_PREFS = {
  autoLockSeconds: 30,
  clipboardClearSeconds: 30,
  passwordReauthDays: 7,
  backupReminderDays: 30 as number | null,
};

export const headerSchema = z.object({
  format: z.literal('tijori-vault'),
  version: z.literal(1),
  createdAt: z.number().int().nonnegative(),
  kdf: z.object({
    alg: z.literal('argon2id'),
    version: z.literal(19),
    memoryKiB: z.number().int().min(8),
    iterations: z.number().int().min(1),
    parallelism: z.number().int().min(1),
  }),
  slots: z.object({
    password: slotSchema,
    recovery: slotSchema,
    biometric: z
      .object({ keyAlias: z.string().min(1), iv: b64, wrappedVk: b64, enabledAt: z.number() })
      .nullable(),
    /** PIN quick unlock: Argon2(PIN)-wrapped VK, then wrapped again by a hardware-bound device key. */
    pin: z
      .object({ keyAlias: z.string().min(1), salt: b64, nonce: b64, iv: b64, wrappedVk: b64, enabledAt: z.number() })
      .nullable()
      .optional(),
  }),
  security: z.object({
    failedAttempts: z.number().int().nonnegative(),
    lockoutUntil: z.number(),
    lastPasswordUnlockAt: z.number(),
    lastPasswordBootCount: z.number(),
    pinFailedAttempts: z.number().int().nonnegative().optional(),
  }),
  prefs: z.object({
    autoLockSeconds: z.number().int().nonnegative(),
    clipboardClearSeconds: z.number().int().positive(),
    passwordReauthDays: z.number().int().positive(),
    backupReminderDays: z.number().int().positive().nullable(),
  }),
  lastBackupAt: z.number().nullable(),
  lastBackupItemCount: z.number().int().nullable(),
});

export type VaultHeader = z.infer<typeof headerSchema>;
export type VaultPrefs = VaultHeader['prefs'];
export type SlotName = 'password' | 'recovery' | 'pin';

export function parseHeader(json: string): VaultHeader {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new TijoriError('HEADER_INVALID', 'Vault header is not valid JSON');
  }
  const r = headerSchema.safeParse(raw);
  if (!r.success) {
    throw new TijoriError('HEADER_INVALID', 'Vault header has an unexpected shape');
  }
  return r.data;
}

export function serializeHeader(h: VaultHeader): string {
  return JSON.stringify(h);
}

/** Where the header lives. The app uses VaultFiles (atomic tmp→fsync→rename); tests use memory. */
export interface HeaderStorage {
  read(): Promise<string | null>;
  write(json: string): Promise<void>;
  deleteVault(): Promise<void>;
}

let storage: HeaderStorage | null = null;

export function setHeaderStorage(s: HeaderStorage): void {
  storage = s;
}

function store(): HeaderStorage {
  if (!storage) {
    throw new Error('Header storage not installed');
  }
  return storage;
}

export async function readHeader(): Promise<VaultHeader | null> {
  const json = await store().read();
  return json == null ? null : parseHeader(json);
}

export async function writeHeader(h: VaultHeader): Promise<void> {
  headerSchema.parse(h);
  await store().write(serializeHeader(h));
}

export async function deleteVaultFiles(): Promise<void> {
  await store().deleteVault();
}

export function memoryHeaderStorage(): HeaderStorage & { value: string | null } {
  const s = {
    value: null as string | null,
    async read() {
      return s.value;
    },
    async write(json: string) {
      s.value = json;
    },
    async deleteVault() {
      s.value = null;
    },
  };
  return s;
}
