export const ITEM_TYPES = ['login', 'bank', 'card', 'upi', 'id', 'wifi', 'note', 'custom'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

/** `image` holds a base64 JPEG (card photos); always sensitive, never copied or exported to CSV. */
export type FieldKind = 'text' | 'secret' | 'number' | 'date' | 'multiline' | 'url' | 'email' | 'enum' | 'image';

/** A field as stored in items.fields (JSON). Sensitive values are "v1:…" ciphertext. */
export interface StoredField {
  key: string;
  label: string;
  kind: FieldKind;
  sensitive: boolean;
  value: string;
  /** Non-secret display mask computed from plaintext at save time ("•••• 1234"). */
  mask?: string;
  custom?: boolean;
}

/** A field with its plaintext value — exists only in memory inside Edit/backup flows. */
export interface PlainField {
  key: string;
  label: string;
  kind: FieldKind;
  sensitive: boolean;
  value: string;
  custom?: boolean;
}

/** What lists, search and Zustand hold. Never field values. */
export interface ItemSummary {
  id: string;
  type: ItemType;
  title: string;
  subtitle: string | null;
  favorite: boolean;
  lastUsedAt: number | null;
  updatedAt: number;
}

export interface ItemRecord extends ItemSummary {
  folderId: string | null;
  tags: string;
  fields: StoredField[];
  createdAt: number;
  deletedAt: number | null;
}

export interface Folder {
  id: string;
  name: string;
  sort: number;
}

export function isItemType(t: string): t is ItemType {
  return (ITEM_TYPES as readonly string[]).includes(t);
}
