/** Google Keep Takeout import (spec §10.4). Reads JSON notes from a folder the user picks. */
import { suggestItem, type Suggestion } from '@/core/formats/heuristics';
import { filterNotes, parseKeepNote, type KeepNote } from '@/core/formats/keepTakeout';
import { customNoteFields } from '@/features/vault/templates';
import NativeSafDocuments from '@/native/NativeSafDocuments';
import { withoutAutoLock } from './autoLock';
import * as vault from './vault';

const MAX_NOTE_BYTES = 5 * 1024 * 1024;

export interface KeepEntry {
  note: KeepNote;
  suggestion: Suggestion;
}

export async function pickKeepFolder(opts: { includeTrashed: boolean }): Promise<KeepEntry[]> {
  const tree = await withoutAutoLock(() => NativeSafDocuments.openDocumentTree());
  const files = await NativeSafDocuments.listFiles(tree, '.json');
  const notes: KeepNote[] = [];
  for (const f of files) {
    try {
      const text = await NativeSafDocuments.readText(f.uri, MAX_NOTE_BYTES);
      const n = parseKeepNote(text, f.name);
      if (n) {
        notes.push(n);
      }
    } catch {
      // unreadable file: skip
    }
  }
  return filterNotes(notes, { includeTrashed: opts.includeTrashed, includeArchived: true })
    .sort((a, b) => (b.editedAt ?? 0) - (a.editedAt ?? 0))
    .map(note => ({ note, suggestion: suggestItem(note) }));
}

export async function saveSuggestion(s: Suggestion): Promise<string> {
  return vault.saveItem({ id: null, type: s.type, title: s.title, favorite: false, fields: s.fields });
}

export async function saveAsNote(note: KeepNote, title: string): Promise<string> {
  // Secure notes are retired (D-039): the text goes into a custom item's secret "Note" field.
  return vault.saveItem({ id: null, type: 'custom', title: title || note.title || 'Keep note', favorite: false, fields: customNoteFields(note.text) });
}
