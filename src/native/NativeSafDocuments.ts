import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type PickedDocument = { uri: string; name: string; size: number };

export interface Spec extends TurboModule {
  /** Returns a content:// URI or rejects with 'CANCELLED'. */
  createDocument(suggestedName: string, mimeType: string): Promise<string>;
  writeText(uri: string, text: string): Promise<void>;
  openDocument(mimeTypes: string[]): Promise<PickedDocument>;
  /** Rejects with 'TOO_LARGE' above maxBytes. */
  readText(uri: string, maxBytes: number): Promise<string>;
  openDocumentTree(): Promise<string>;
  /** Lists files with the extension (e.g. '.json') in the tree, up to 3 folders deep. */
  listFiles(treeUri: string, extension: string): Promise<PickedDocument[]>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('SafDocuments');
