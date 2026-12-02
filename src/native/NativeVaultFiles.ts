import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * App-private file access for the vault header (files/vault.json) — the only plaintext file Tijori
 * writes. Not in the spec's module list; see DECISIONS.md (D-004).
 */
export interface Spec extends TurboModule {
  /** Contents of files/vault.json, or null when there is no vault yet. */
  readHeader(): Promise<string | null>;
  /** Writes vault.json.tmp, fsyncs, renames over vault.json. */
  writeHeader(json: string): Promise<void>;
  /** Deletes the header and the database files (vault reset / restore into a fresh vault). */
  deleteVault(): Promise<void>;
  /** Debug builds only: does databases/<name> contain these UTF-8 bytes? Used by the self-test. */
  debugDbContains(dbName: string, needle: string): Promise<boolean>;
  /** App version name from the build. */
  getAppVersion(): Promise<string>;
  isDebugBuild(): Promise<boolean>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('VaultFiles');
