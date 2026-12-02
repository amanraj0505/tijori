/// <reference types="node" />
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { ItemType } from '@/core/model';
import { TEMPLATES } from '@/features/vault/templates';
import { suggestItem, type Confidence, type Suggestion } from '../heuristics';
import { filterNotes, parseKeepNote, type KeepNote } from '../keepTakeout';

const DIR = join(__dirname, '../../../test/fixtures/keep');

function load(file: string): KeepNote | null {
  return parseKeepNote(readFileSync(join(DIR, file), 'utf8'), file);
}

function loadNote(file: string): KeepNote {
  const n = load(file);
  if (!n) {
    throw new Error(`${file} did not parse`);
  }
  return n;
}

function values(s: Suggestion): Record<string, string> {
  return Object.fromEntries(s.fields.map(f => [f.key, f.value]));
}

interface Case {
  file: string;
  type: ItemType;
  confidence: Confidence;
  title: string;
  fields: Record<string, string>;
}

const CASES: Case[] = [
  {
    file: 'login-netflix.json',
    type: 'login',
    confidence: 'high',
    title: 'Netflix',
    fields: {
      username: 'test.user@example.com',
      password: 'Hunter2!fake',
      // Logins have no website field; the URL line stays in the notes.
      notes: 'netflix.com\nShared with family',
    },
  },
  {
    file: 'login-website-only.json',
    type: 'login',
    confidence: 'medium',
    title: 'Amazon',
    fields: { username: '', password: 'FakeAmz#2024', notes: 'amazon.in' },
  },
  {
    file: 'trashed-login.json',
    type: 'login',
    confidence: 'high',
    title: 'Old Gmail',
    fields: { username: 'old.test@gmail.com', password: 'fake-old-pass' },
  },
  {
    file: 'bank-hdfc.json',
    type: 'bank',
    confidence: 'high',
    title: 'HDFC savings',
    fields: {
      // The bank form is one free-text box; the note text is kept as written.
      details: 'A/c no: 50100123456789\nIFSC: HDFC0001234\nBranch: Koramangala\nCustomer ID: 12345678\nPassword: FakeNet@123\nMPIN: 4321',
      notes: '',
    },
  },
  {
    file: 'card-visa.json',
    type: 'card',
    confidence: 'high',
    title: 'HDFC Regalia credit card',
    fields: {
      cardNumber: '4111111111111111',
      expiry: '12/27',
      cvv: '123',
      nameOnCard: 'TEST USER',
    },
  },
  {
    file: 'card-plain-number.json',
    type: 'card',
    confidence: 'medium',
    title: 'Spare',
    fields: { cardNumber: '5555555555554444', expiry: '' },
  },
  {
    // UPI, Wi-Fi and secure notes are retired (D-039): the text goes into one secret field.
    file: 'upi-gpay.json',
    type: 'custom',
    confidence: 'low',
    title: 'GPay',
    fields: { custom_0: 'UPI ID: testuser@okhdfcbank\nUPI PIN: 1234\nLinked to savings' },
  },

  {
    // ID documents are retired (D-040): the text goes into one secret field.
    file: 'aadhaar-grouped.json',
    type: 'custom',
    confidence: 'low',
    title: 'Aadhaar',
    fields: { custom_0: '2345 6789 0123\nDOB: 01/01/1990\nName: Test User' },
  },

  {
    // ID documents are retired (D-040): the text goes into one secret field.
    // The first line holds the number, so it must not become the (listed) title.
    file: 'aadhaar-plain.json',
    type: 'custom',
    confidence: 'low',
    title: 'Keep note',
    fields: { custom_0: 'Aadhaar 234567890123' },
  },

  {
    // ID documents are retired (D-040): the text goes into one secret field.
    file: 'pan.json',
    type: 'custom',
    confidence: 'low',
    title: 'PAN card',
    fields: { custom_0: 'ABCDE1234F\nName: TEST USER\nDOB: 01/01/1990' },
  },

  {
    // ID documents are retired (D-040): the text goes into one secret field.
    file: 'passport.json',
    type: 'custom',
    confidence: 'low',
    title: 'Passport',
    fields: { custom_0: 'Passport no: K1234567\nExpiry: 31/12/2030\nName: TEST USER' },
  },

  {
    // UPI, Wi-Fi and secure notes are retired (D-039): the text goes into one secret field.
    file: 'wifi-home.json',
    type: 'custom',
    confidence: 'low',
    title: 'Home WiFi',
    fields: { custom_0: 'SSID: TestNet_5G\nPassword: fake-wifi-pass\nWPA2' },
  },

  {
    // UPI, Wi-Fi and secure notes are retired (D-039): the text goes into one secret field.
    file: 'wifi-archived.json',
    type: 'custom',
    confidence: 'low',
    title: 'Office Wi-Fi',
    fields: { custom_0: 'Network: FakeOffice\nPass: guest-pass-123\nSecurity: WPA3\nAsk reception for the guest card' },
  },

  {
    // UPI, Wi-Fi and secure notes are retired (D-039): the text goes into one secret field.
    file: 'note-plain.json',
    type: 'custom',
    confidence: 'low',
    title: 'Gift ideas',
    fields: { custom_0: 'Books for mom\nHeadphones\nCall plumber on Monday' },
  },

  {
    // UPI, Wi-Fi and secure notes are retired (D-039): the text goes into one secret field.
    file: 'checklist.json',
    type: 'custom',
    confidence: 'low',
    title: 'Groceries',
    fields: { custom_0: '☐ Milk\n☑ Eggs\n☐ Bread' },
  },

];

describe('parseKeepNote', () => {
  it('reads Keep metadata', () => {
    const n = loadNote('bank-hdfc.json');
    expect(n.fileName).toBe('bank-hdfc.json');
    expect(n.title).toBe('HDFC savings');
    expect(n.labels).toEqual(['Bank', 'Finance']);
    expect(n.trashed).toBe(false);
    expect(n.archived).toBe(false);
    expect(n.editedAt).toBe(1700000000000);
  });

  it('renders checklists as ☐/☑ lines', () => {
    expect(loadNote('checklist.json').text).toBe('☐ Milk\n☑ Eggs\n☐ Bread');
  });

  it('flags trashed and archived notes', () => {
    expect(loadNote('trashed-login.json').trashed).toBe(true);
    expect(loadNote('wifi-archived.json').archived).toBe(true);
  });

  it('returns null for non-Keep JSON and invalid JSON', () => {
    expect(load('not-keep.json')).toBeNull();
    expect(load('broken.json')).toBeNull();
    expect(parseKeepNote('[]', 'a.json')).toBeNull();
    expect(parseKeepNote('null', 'a.json')).toBeNull();
    expect(parseKeepNote('"text"', 'a.json')).toBeNull();
  });

  it('tolerates missing optional fields', () => {
    const n = parseKeepNote('{"textContent":"hi","isTrashed":false}', 'x.json');
    expect(n).toEqual({
      fileName: 'x.json',
      title: '',
      text: 'hi',
      labels: [],
      trashed: false,
      archived: false,
      editedAt: null,
    });
  });
});

describe('filterNotes', () => {
  const all = readdirSync(DIR)
    .filter(f => f.endsWith('.json'))
    .map(load)
    .filter((n): n is KeepNote => n !== null);

  it('parses every Keep fixture and rejects the two non-notes', () => {
    expect(all).toHaveLength(CASES.length);
  });

  it('skips trashed notes by default and keeps archived ones', () => {
    const names = filterNotes(all).map(n => n.fileName);
    expect(names).not.toContain('trashed-login.json');
    expect(names).toContain('wifi-archived.json');
    expect(names).toHaveLength(CASES.length - 1);
  });

  it('honours the options', () => {
    expect(filterNotes(all, { includeTrashed: true })).toHaveLength(CASES.length);
    const names = filterNotes(all, { includeArchived: false }).map(n => n.fileName);
    expect(names).not.toContain('wifi-archived.json');
    expect(names).not.toContain('trashed-login.json');
  });
});

describe('suggestItem on fixtures', () => {
  it.each(CASES)('$file → $type ($confidence)', c => {
    const s = suggestItem(loadNote(c.file));
    expect(s.type).toBe(c.type);
    expect(s.confidence).toBe(c.confidence);
    expect(s.title).toBe(c.title);
    expect(s.reason.length).toBeGreaterThan(0);
    const v = values(s);
    for (const [k, want] of Object.entries(c.fields)) {
      expect([k, v[k]]).toEqual([k, want]);
    }
  });

  it.each(CASES)('$file fields mirror the template', c => {
    const s = suggestItem(loadNote(c.file));
    const tpl = TEMPLATES[s.type].fields;
    expect(s.fields.filter(f => !f.custom).map(f => [f.key, f.label, f.kind, f.sensitive])).toEqual(
      tpl.map(f => [f.key, f.label, f.kind, f.sensitive]),
    );
  });
});

describe('suggestItem edge cases', () => {
  const note = (text: string, title = ''): KeepNote => ({
    fileName: 'x.json',
    title,
    text,
    labels: [],
    trashed: false,
    archived: false,
    editedAt: null,
  });

  it('does not treat a Luhn-valid account number as a card when an IFSC is present', () => {
    // 4111111111111111 is Luhn-valid, but the "account" key and IFSC make this a bank account.
    const s = suggestItem(note('Account no: 4111111111111111\nIFSC: SBIN0005678'));
    expect(s.type).toBe('bank');
    expect(values(s).details).toBe('Account no: 4111111111111111\nIFSC: SBIN0005678');
  });

  it('keeps the rest of a card note (PIN, bank) in a secret Notes field', () => {
    const s = suggestItem(note('Axis Ace\n4111 1111 1111 1111\nExp 11/28\nPIN: 4321'));
    expect(s.type).toBe('card');
    expect(values(s).cardNumber).toBe('4111111111111111');
    const extra = s.fields.find(f => f.custom);
    expect(extra).toMatchObject({ label: 'Notes', kind: 'multiline', sensitive: true });
    expect(extra?.value).toContain('PIN: 4321');
  });

  it('reads a card number glued to an expiry date', () => {
    const s = suggestItem(note('Visa 4111 1111 1111 1111 12/2029'));
    expect(s.type).toBe('card');
    expect(values(s).cardNumber).toBe('4111111111111111');
    expect(values(s).expiry).toBe('12/29');
  });

  it('prefers login for router admin notes without an SSID', () => {
    const s = suggestItem(note('wifi router admin\nuser: admin\npassword: fake-router'));
    expect(s.type).toBe('login');
  });

  it('keeps a note with no known pattern as one secret field', () => {
    const s = suggestItem(note('contact: someone@example.com'));
    expect(s.type).toBe('custom');
    expect(s.fields).toEqual([
      { key: 'custom_0', label: 'Note', kind: 'multiline', sensitive: true, value: 'contact: someone@example.com', custom: true },
    ]);
  });

  it('never turns an ID or account number into the title', () => {
    for (const text of ['ABCDE1234F\nName: X', 'K1234567 passport', 'Locker ref 98765432', '2345 6789 0123']) {
      expect(suggestItem(note(text)).title).toBe('Keep note');
    }
    expect(suggestItem(note('Gift ideas\nbooks')).title).toBe('Gift ideas');
  });

  it('never suggests a retired type', () => {
    for (const text of ['UPI ID: a@okaxis\nUPI PIN: 1234', 'SSID: Home\nPassword: x-y-z\nWPA2', 'Aadhaar 2345 6789 0123', 'PAN: ABCDE1234F', 'just words']) {
      expect(['upi', 'wifi', 'note', 'id']).not.toContain(suggestItem(note(text)).type);
    }
  });

  it('falls back to a generic title when there is no text at all', () => {
    const s = suggestItem(note(''));
    expect(s.type).toBe('custom');
    expect(s.title).toBe('Keep note');
  });

  it('truncates a derived title to 40 characters', () => {
    const s = suggestItem(note('A'.repeat(60)));
    expect(s.title).toHaveLength(40);
  });
});
