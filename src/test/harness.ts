/// <reference types="node" />
/* Wires session + vault to Node crypto, node:sqlite and in-memory header storage. */
import { memoryHeaderStorage, setHeaderStorage } from '../core/header/header';
import { migrate } from '../core/db/schema';
import * as session from '../services/session';
import { nodeCryptoProvider } from './nodeCryptoProvider';
import { openNodeDb } from './nodeSqlite';
import type { SqlDb } from '../core/db/sql';

export const FAST_KDF = { memoryKiB: 256, iterations: 2, parallelism: 1 };

export function setupHarness(opts: { boot?: number; now?: () => number } = {}) {
  session.__test.reset();
  const headerStore = memoryHeaderStorage();
  setHeaderStorage(headerStore);
  const state = { boot: opts.boot ?? 7, now: Date.now(), bioStatus: 'available', dbs: [] as SqlDb[], bio: new Map<string, string>(), invalidated: false, deviceKeys: new Set<string>() };
  // One "file": the same node:sqlite DB survives lock/unlock like the real file does.
  const file = openNodeDb();
  let fileKeyHex: string | null = null;
  const { toHex } = require('../core/crypto/encoding');
  session.configureSession({
    provider: nodeCryptoProvider,
    now: opts.now ?? (() => state.now),
    bootCount: async () => state.boot,
    calibrate: async () => ({ params: FAST_KDF, trials: [], finalMs: 1 }),
    async openDb(dbk) {
      const hex = toHex(dbk);
      if (fileKeyHex && fileKeyHex !== hex) {
        throw Object.assign(new Error('file is not a database'), { code: 'DB_OPEN_FAILED' });
      }
      fileKeyHex = hex;
      await migrate(file);
      const wrapped: SqlDb = { ...file, close: () => {} };
      state.dbs.push(wrapped);
      return wrapped;
    },
    biometric: {
      getBiometricStatus: async () => state.bioStatus,
      createKey: async () => ({ strongBox: false }),
      deleteKey: async alias => {
        state.bio.delete(alias);
        state.deviceKeys.delete(alias);
      },
      encrypt: async (alias, b64) => {
        state.bio.set(alias, b64);
        return { ivB64: 'AAAAAAAAAAAAAAAA', ciphertextB64: 'c2VhbGVk' };
      },
      // Device key mock: "encrypt" just tags the payload with the alias; a deleted key fails.
      createDeviceKey: async alias => {
        state.deviceKeys.add(alias);
        return { strongBox: false };
      },
      deviceEncrypt: async (alias, b64) => {
        if (!state.deviceKeys.has(alias)) {
          throw Object.assign(new Error('missing'), { code: 'KEY_INVALIDATED' });
        }
        return { ivB64: 'AAAAAAAAAAAAAAAA', ciphertextB64: b64 };
      },
      deviceDecrypt: async (alias, _iv, ct) => {
        if (!state.deviceKeys.has(alias)) {
          throw Object.assign(new Error('missing'), { code: 'KEY_INVALIDATED' });
        }
        return ct;
      },
      decrypt: async alias => {
        if (state.invalidated) {
          throw Object.assign(new Error('invalidated'), { code: 'KEY_INVALIDATED' });
        }
        const v = state.bio.get(alias);
        if (!v) {
          throw Object.assign(new Error('missing'), { code: 'KEY_INVALIDATED' });
        }
        return v;
      },
    },
  });
  return { state, headerStore, file };
}
