import type { FieldKind, ItemType, PlainField } from '@/core/model';

export type MaskRule = 'last4' | 'aadhaar' | 'pan' | 'idByType' | 'lengthBullets' | 'bullets';

export interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  sensitive: boolean;
  options?: string[];
  mask?: MaskRule;
  primaryCopy?: boolean;
  /** Normalise before save/copy (card number without spaces, IFSC/PAN uppercase). */
  normalize?: 'digits' | 'upper' | 'upperNoSpace';
  placeholder?: string;
  keyboard?: 'default' | 'number-pad' | 'email-address' | 'url' | 'visible-password';
  /** Show an inline "Generate" button (password-type fields). */
  generator?: boolean;
  /** Multiline box sized for pasting a whole block of text. */
  tall?: boolean;
}

export interface Template {
  type: ItemType;
  label: string;
  /** Chip / plural label */
  chip: string;
  hint: string;
  fields: FieldDef[];
  /** Field history is kept for these types (spec §6.7 #10). */
  history: boolean;
}

const notes: FieldDef = { key: 'notes', label: 'Notes', kind: 'multiline', sensitive: false };

export const TEMPLATES: Record<ItemType, Template> = {
  login: {
    type: 'login',
    label: 'Login',
    chip: 'Logins',
    hint: 'Websites and apps',
    history: true,
    fields: [
      { key: 'username', label: 'Username or email', kind: 'email', sensitive: false, keyboard: 'email-address' },
      { key: 'password', label: 'Password', kind: 'secret', sensitive: true, primaryCopy: true, generator: true, keyboard: 'visible-password' },
      notes,
    ],
  },
  bank: {
    type: 'bank',
    label: 'Bank account',
    chip: 'Bank',
    hint: 'Paste from your bank app',
    history: true,
    // One free-text box (owner's request, D-037). Bank items saved before that keep their old
    // keys (accountNumber, ifsc, mpin…); the validators and subtitle below still read them.
    fields: [
      {
        key: 'details',
        label: 'Account details',
        kind: 'multiline',
        sensitive: true,
        primaryCopy: true,
        tall: true,
        placeholder: 'Paste from your bank app: account number, IFSC, net banking ID, MPIN…',
      },
      notes,
    ],
  },
  card: {
    type: 'card',
    label: 'Card',
    chip: 'Cards',
    hint: 'Debit and credit',
    history: false,
    fields: [
      { key: 'nameOnCard', label: 'Name on card', kind: 'text', sensitive: false },
      { key: 'cardNumber', label: 'Card number', kind: 'number', sensitive: true, primaryCopy: true, mask: 'last4', normalize: 'digits', keyboard: 'number-pad' },
      { key: 'expiry', label: 'Expiry (MM/YY)', kind: 'text', sensitive: false, placeholder: 'MM/YY', keyboard: 'number-pad' },
      { key: 'cvv', label: 'CVV', kind: 'number', sensitive: true, mask: 'lengthBullets', normalize: 'digits', keyboard: 'number-pad' },
      { key: 'frontImage', label: 'Front of card', kind: 'image', sensitive: true },
      { key: 'backImage', label: 'Back of card', kind: 'image', sensitive: true },
    ],
  },
  upi: {
    type: 'upi',
    label: 'UPI',
    chip: 'UPI',
    hint: 'UPI ID and PIN',
    history: false,
    fields: [
      { key: 'upiId', label: 'UPI ID', kind: 'text', sensitive: false, primaryCopy: true, placeholder: 'name@okbank', keyboard: 'email-address' },
      { key: 'app', label: 'App', kind: 'text', sensitive: false, placeholder: 'GPay, PhonePe, Paytm…' },
      { key: 'upiPin', label: 'UPI PIN', kind: 'number', sensitive: true, mask: 'lengthBullets', normalize: 'digits', keyboard: 'number-pad' },
      { key: 'linkedAccount', label: 'Linked account', kind: 'text', sensitive: false },
      notes,
    ],
  },
  id: {
    type: 'id',
    label: 'ID document',
    chip: 'IDs',
    hint: 'Aadhaar, PAN, passport',
    history: false,
    fields: [
      { key: 'docType', label: 'Document type', kind: 'enum', sensitive: false, options: ['Aadhaar', 'PAN', 'Passport', 'Driving licence', 'Voter ID', 'Other'] },
      { key: 'number', label: 'Number', kind: 'text', sensitive: true, primaryCopy: true, mask: 'idByType', normalize: 'upperNoSpace' },
      { key: 'nameOnDoc', label: 'Name on document', kind: 'text', sensitive: false },
      { key: 'dob', label: 'Date of birth', kind: 'date', sensitive: false, placeholder: 'DD/MM/YYYY' },
      { key: 'issueDate', label: 'Issue date', kind: 'date', sensitive: false, placeholder: 'DD/MM/YYYY' },
      { key: 'expiryDate', label: 'Expiry date', kind: 'date', sensitive: false, placeholder: 'DD/MM/YYYY' },
      notes,
    ],
  },
  wifi: {
    type: 'wifi',
    label: 'Wi-Fi',
    chip: 'Wi-Fi',
    hint: 'Network and password',
    history: false,
    fields: [
      { key: 'ssid', label: 'Network name (SSID)', kind: 'text', sensitive: false },
      { key: 'password', label: 'Password', kind: 'secret', sensitive: true, primaryCopy: true, generator: true, keyboard: 'visible-password' },
      { key: 'security', label: 'Security', kind: 'enum', sensitive: false, options: ['WPA3', 'WPA2', 'WEP', 'Open'] },
      notes,
    ],
  },
  note: {
    type: 'note',
    label: 'Secure note',
    chip: 'Notes',
    hint: 'Anything private',
    history: false,
    fields: [{ key: 'body', label: 'Note', kind: 'multiline', sensitive: true, primaryCopy: true }],
  },
  custom: {
    type: 'custom',
    label: 'Custom',
    chip: 'Custom',
    hint: 'Your own fields',
    history: false,
    fields: [],
  },
};

/**
 * Types offered for new items. UPI, Wi-Fi, secure note (D-039) and ID document (D-040) were
 * retired at the owner's request: their templates stay so existing items, old backups and
 * Tijori CSVs still open and edit, but nothing new is created as those types.
 */
export const TYPE_ORDER: ItemType[] = ['login', 'bank', 'card', 'custom'];
export const RETIRED_TYPES: ItemType[] = ['upi', 'id', 'wifi', 'note'];
/** Home filter chips (spec §6.7 #7). */
export const CHIP_TYPES: ItemType[] = ['login', 'bank', 'card'];

export function fieldDef(type: ItemType, key: string): FieldDef | undefined {
  return TEMPLATES[type].fields.find(f => f.key === key);
}

export function primaryCopyKey(type: ItemType, fields: { key: string; sensitive: boolean; custom?: boolean }[]): string | null {
  const def = TEMPLATES[type].fields.find(f => f.primaryCopy);
  if (def && fields.some(f => f.key === def.key)) {
    return def.key;
  }
  // custom items: first secret field, else first field
  return fields.find(f => f.sensitive)?.key ?? fields[0]?.key ?? null;
}

// ---- normalisation, validation, masks ---------------------------------------------------------

export function normalizeValue(def: Pick<FieldDef, 'normalize'> | undefined, value: string): string {
  switch (def?.normalize) {
    case 'digits':
      return value.replace(/[\s-]/g, '');
    case 'upper':
      return value.trim().toUpperCase();
    case 'upperNoSpace':
      return value.replace(/\s/g, '').toUpperCase();
    default:
      return value;
  }
}

export function luhnValid(digits: string): boolean {
  if (!/^\d{12,19}$/.test(digits)) {
    return false;
  }
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) {
        d -= 9;
      }
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const UPI_RE = /^[\w.-]{2,}@[A-Za-z]{2,}$/;
export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const PASSPORT_RE = /^[A-Z][0-9]{7}$/;
export const AADHAAR_RE = /^\d{12}$/;

/** Returns a warning (never a blocker) or null. `values` holds the other plaintext values. */
export function validateField(type: ItemType, key: string, raw: string, values: Record<string, string>): string | null {
  const def = fieldDef(type, key);
  const v = normalizeValue(def, raw);
  if (!v) {
    return null;
  }
  switch (`${type}.${key}`) {
    case 'bank.ifsc':
      return IFSC_RE.test(v) ? null : 'IFSC is usually 4 letters, 0, then 6 letters or digits';
    case 'bank.accountNumber':
      return /^\d{9,18}$/.test(v) ? null : 'Account numbers are usually 9–18 digits';
    case 'bank.mpin':
      return /^\d{4,6}$/.test(v) ? null : 'MPIN is usually 4 or 6 digits';
    case 'card.cardNumber':
      return luhnValid(v) ? null : "This doesn't look like a valid card number";
    case 'card.expiry':
      return /^(0[1-9]|1[0-2])\/\d{2}$/.test(v.trim()) ? null : 'Use MM/YY';
    case 'card.cvv':
      return /^\d{3,4}$/.test(v) ? null : 'CVV is 3 or 4 digits';
    case 'card.pin':
    case 'upi.upiPin':
      return /^\d{4,6}$/.test(v) ? null : 'PINs are usually 4 or 6 digits';
    case 'upi.upiId':
      return UPI_RE.test(v.trim()) ? null : 'UPI IDs look like name@bank';
    case 'id.number': {
      const t = values.docType;
      if (t === 'Aadhaar') {
        return AADHAAR_RE.test(v) ? null : 'Aadhaar is 12 digits';
      }
      if (t === 'PAN') {
        return PAN_RE.test(v) ? null : 'PAN looks like ABCDE1234F';
      }
      if (t === 'Passport') {
        return PASSPORT_RE.test(v) ? null : 'Passport numbers look like A1234567';
      }
      return null;
    }
    default:
      if (def?.kind === 'url') {
        return /^\S+\.\S+$/.test(v.trim()) ? null : "This doesn't look like a web address";
      }
      return null;
  }
}

export const BULLETS = '••••••••••••';

function last4(v: string): string {
  return v.replace(/\s/g, '').slice(-4);
}

/** Non-secret mask computed from plaintext at save time. */
export function computeMask(type: ItemType, key: string, value: string, values: Record<string, string>): string {
  const def = fieldDef(type, key);
  const v = normalizeValue(def, value);
  switch (def?.mask) {
    case 'last4':
      return v.length > 4 ? '•••• ' + last4(v) : BULLETS;
    case 'lengthBullets':
      return v.length > 0 && v.length <= 6 ? '•'.repeat(v.length) : BULLETS;
    case 'idByType':
      return maskIdNumber(values.docType ?? '', v);
    default:
      return BULLETS;
  }
}

export function maskIdNumber(docType: string, v: string): string {
  const n = v.replace(/\s/g, '').toUpperCase();
  if (n.length < 5) {
    return BULLETS;
  }
  if (docType === 'Aadhaar') {
    return '•••• •••• ' + n.slice(-4);
  }
  if (docType === 'PAN') {
    return n.slice(0, 5) + '••••' + n.slice(-1);
  }
  return '•••• ' + n.slice(-4);
}

/** Subtitle stored in items.subtitle (spec §8.4). Non-secret; may contain masks. */
export function deriveSubtitle(type: ItemType, title: string, values: Record<string, string>): string | null {
  const g = (k: string) => (values[k] ?? '').trim();
  switch (type) {
    case 'login':
      // `website` was a template field before 1.0.1; older items may still carry it.
      return g('username') || g('website') || null;
    case 'bank': {
      const acct = normalizeValue({ normalize: 'digits' }, g('accountNumber'));
      const parts = [acct ? '•••• ' + last4(acct) : '', normalizeValue({ normalize: 'upperNoSpace' }, g('ifsc'))].filter(Boolean);
      return parts.join(' · ') || g('bankName') || null;
    }
    case 'card': {
      const num = normalizeValue({ normalize: 'digits' }, g('cardNumber'));
      const parts = [num ? '•••• ' + last4(num) : '', g('expiry') ? 'exp ' + g('expiry') : ''].filter(Boolean);
      return parts.join(' · ') || null;
    }
    case 'upi':
      return g('upiId') || null;
    case 'id':
      return g('number') ? maskIdNumber(g('docType'), g('number')) : g('docType') || null;
    case 'wifi':
      return (g('security') || 'Wi-Fi') + ' · tap to copy password';
    case 'note':
      return title.slice(0, 40);
    case 'custom':
      return null;
  }
}

/** Builds the full plaintext field list for a new item of this type (empty values). */
export function emptyFields(type: ItemType): PlainField[] {
  return TEMPLATES[type].fields.map(f => ({ key: f.key, label: f.label, kind: f.kind, sensitive: f.sensitive, value: '' }));
}

/** Card numbers shown in groups of 4 when revealed. */
export function formatRevealed(type: ItemType, key: string, value: string): string {
  if (type === 'card' && key === 'cardNumber') {
    return value.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim();
  }
  if (type === 'id' && key === 'number' && /^\d{12}$/.test(value)) {
    return value.replace(/(.{4})/g, '$1 ').trim();
  }
  return value;
}

/** Card network from the number's prefix (IIN ranges). Returns '' when unknown. */
export function detectNetwork(number: string): string {
  const n = number.replace(/\D/g, '');
  if (/^4/.test(n)) {
    return 'Visa';
  }
  if (/^3[47]/.test(n)) {
    return 'Amex';
  }
  if (/^3(0[0-5]|[68])/.test(n)) {
    return 'Diners';
  }
  if (/^(508|60|65|81|82|353|356)/.test(n)) {
    return 'RuPay';
  }
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(n)) {
    return 'Mastercard';
  }
  return '';
}

/** Free text that used to become a secure note: a custom item's single secret "Note" field. */
export function customNoteFields(text: string): PlainField[] {
  return [{ key: 'custom_0', label: 'Note', kind: 'multiline', sensitive: true, value: text, custom: true }];
}
