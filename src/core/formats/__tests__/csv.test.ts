import { ITEM_TYPES, type ItemType, type PlainField } from '@/core/model';
import { TEMPLATES } from '@/features/vault/templates';
import { CSV_COLUMNS, CSV_ENABLED, parseCsv, serializeCsv, type CsvItem } from '../csv';

function item(type: ItemType, title: string, values: Record<string, string>, extras: PlainField[] = []): CsvItem {
  return {
    type,
    title,
    favorite: false,
    fields: [
      ...TEMPLATES[type].fields.map(d => ({
        key: d.key,
        label: d.label,
        kind: d.kind,
        sensitive: d.sensitive,
        value: values[d.key] ?? '',
      })),
      ...extras,
    ],
  };
}

const custom = (key: string, label: string, value: string): PlainField => ({
  key,
  label,
  kind: value.includes('\n') ? 'multiline' : 'text',
  sensitive: true,
  value,
  custom: true,
});

const SAMPLES: Record<ItemType, CsvItem> = {
  login: {
    ...item('login', 'Netflix, family', {
      username: 'test.user@example.com',
      password: 'p"a,s\ns\\nword',
      notes: 'Shared\nwith "family", mostly',
    }),
    favorite: true,
  },
  bank: item('bank', 'HDFC savings', {
    details: 'HDFC Bank\nA/c: 50100123456789\nIFSC: HDFC0001234\nNet banking: Fake: Net@123',
    notes: 'Joint with spouse',
  }),
  card: item('card', 'Regalia', {
    nameOnCard: 'TEST USER',
    cardNumber: '4111111111111111',
    expiry: '12/27',
    cvv: '123',
  }),
  upi: item('upi', 'GPay', { upiId: 'testuser@okhdfcbank', app: 'Google Pay', upiPin: '1234', linkedAccount: 'HDFC' }),
  id: item('id', 'PAN', { docType: 'PAN', number: 'ABCDE1234F', nameOnDoc: 'TEST USER', dob: '01/01/1990' }),
  wifi: item('wifi', 'Home', { ssid: 'TestNet_5G', password: 'fake,wifi"pass', security: 'WPA2' }),
  note: item('note', 'Recovery phrase', { body: 'line one\nline "two", with comma\n\nline four' }),
  custom: {
    type: 'custom',
    title: 'Locker',
    favorite: false,
    fields: [custom('custom_0', 'Locker number', '42'), custom('custom_1', 'Combination', 'L 10\nR 20\nL 30')],
  },
};

function nonEmpty(fields: PlainField[]) {
  return fields.filter(f => f.value !== '').map(f => ({ label: f.label, value: f.value, custom: !!f.custom }));
}

describe('CSV', () => {
  it('is behind a disabled feature flag', () => {
    expect(CSV_ENABLED).toBe(false);
  });

  it('writes the Bitwarden header', () => {
    const csv = serializeCsv([]);
    expect(csv).toBe(
      'folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\r\n',
    );
    expect(CSV_COLUMNS).toHaveLength(11);
  });

  it.each(ITEM_TYPES)('round-trips a %s item', type => {
    const original = SAMPLES[type];
    const [back, ...rest] = parseCsv(serializeCsv([original]));
    expect(rest).toEqual([]);
    expect(back?.type).toBe(type);
    expect(back?.title).toBe(original.title);
    expect(back?.favorite).toBe(original.favorite);
    expect(nonEmpty(back?.fields ?? [])).toEqual(nonEmpty(original.fields));
  });

  it('returns template fields in template order with template metadata', () => {
    const [back] = parseCsv(serializeCsv([SAMPLES.bank]));
    expect(back?.fields).toEqual(SAMPLES.bank.fields);
  });

  it('round-trips all types in one file', () => {
    const items = ITEM_TYPES.map(t => SAMPLES[t]);
    const back = parseCsv(serializeCsv(items));
    expect(back.map(i => i.type)).toEqual([...ITEM_TYPES]);
    back.forEach((b, i) => expect(nonEmpty(b.fields)).toEqual(nonEmpty(items[i]?.fields ?? [])));
  });

  it('maps logins onto login_* columns and other types onto type=note', () => {
    const csv = serializeCsv([SAMPLES.login, SAMPLES.wifi]);
    const lines = csv.split('\r\n');
    expect(lines[1]?.startsWith(',1,login,"Netflix, family",')).toBe(true);
    expect(csv).toContain(',,test.user@example.com,');
    expect(csv).toContain(',,note,Home,,"tijori_type: wifi\nNetwork name (SSID): TestNet_5G');
  });

  it('leaves card photos out of the CSV', () => {
    const withPhoto = item('card', 'Photo card', { cardNumber: '4111111111111111', frontImage: '/9j/4AAQSkZJRgABAQ==' });
    const csv = serializeCsv([withPhoto]);
    expect(csv).not.toContain('/9j/4AAQ');
    expect(csv).not.toContain('Front of card');
    const [back] = parseCsv(csv);
    expect(back?.fields.find(f => f.key === 'cardNumber')?.value).toBe('4111111111111111');
  });

  it('quotes commas, quotes and newlines (RFC 4180)', () => {
    const csv = serializeCsv([SAMPLES.wifi]);
    expect(csv).toContain('Password: fake,wifi""pass');
    const tricky = item('note', 'He said "hi", then\nleft', { body: '"quoted"\r\n,comma' });
    const [back] = parseCsv(serializeCsv([tricky]));
    expect(back?.title).toBe('He said "hi", then\nleft');
    expect(back?.fields[0]?.value).toBe('"quoted"\r\n,comma');
  });

  it('keeps backslashes and literal \\n sequences intact inside fields', () => {
    const it2 = item('wifi', 'x', { password: 'a\\nb\\\\c\nd' });
    const [back] = parseCsv(serializeCsv([it2]));
    expect(back?.fields.find(f => f.key === 'password')?.value).toBe('a\\nb\\\\c\nd');
  });

  it('imports foreign Bitwarden notes and logins', () => {
    const csv = [
      '﻿folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp',
      'Work,,note,Wiki,"Some\nmulti-line note",,0,,,,',
      ',1,login,GitHub,,"Recovery email: x@example.com",0,https://github.com,octo,fake-pass,JBSWY3DPEHPK3PXP',
      '',
    ].join('\n');
    const [noteItem, login] = parseCsv(csv);
    // Secure notes are retired (D-039): a foreign note becomes a custom item.
    expect(noteItem?.type).toBe('custom');
    expect(noteItem?.fields).toEqual([
      { key: 'custom_0', label: 'Notes', kind: 'multiline', sensitive: true, value: 'Some\nmulti-line note', custom: true },
    ]);
    expect(login?.type).toBe('login');
    expect(login?.favorite).toBe(true);
    const v = Object.fromEntries((login?.fields ?? []).map(f => [f.label, f.value]));
    expect(v.Website).toBe('https://github.com');
    expect(v['Username or email']).toBe('octo');
    expect(v.Password).toBe('fake-pass');
    expect(v['Recovery email']).toBe('x@example.com');
    expect(v['TOTP secret']).toBe('JBSWY3DPEHPK3PXP');
    expect(login?.fields.find(f => f.label === 'TOTP secret')).toMatchObject({ kind: 'secret', sensitive: true, custom: true });
  });

  it('keeps the website of a login saved before the Website field was removed', () => {
    const legacy: CsvItem = {
      ...item('login', 'Old', { username: 'u', password: 'p' }),
      fields: [
        ...item('login', 'Old', { username: 'u', password: 'p' }).fields,
        { key: 'website', label: 'Website', kind: 'url', sensitive: false, value: 'old.example' },
      ],
    };
    const csv = serializeCsv([legacy]);
    expect(csv).toContain(',old.example,u,p,');
    const [back] = parseCsv(csv);
    expect(back?.fields.find(f => f.label === 'Website')).toMatchObject({ value: 'old.example', sensitive: false, custom: true });
    expect(back?.fields.some(f => f.key === 'website' && !f.custom)).toBe(false);
  });

  it('ignores an unknown tijori_type and treats the row as a custom item', () => {
    const csv = 'name,type,notes,fields\nX,note,body text,"tijori_type: spaceship\nFoo: bar"\n';
    const [back] = parseCsv(csv);
    expect(back?.type).toBe('custom');
    expect(back?.fields.find(f => f.label === 'Notes')?.value).toBe('body text');
    expect(back?.fields.find(f => f.label === 'Foo')?.value).toBe('bar');
  });

  it("still restores retired types from Tijori's own CSV", () => {
    for (const t of ['upi', 'wifi', 'note'] as const) {
      const [back] = parseCsv(serializeCsv([SAMPLES[t]]));
      expect(back?.type).toBe(t);
    }
  });

  it('handles empty input and missing headers', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('a,b,c\n1,2,3\n')).toEqual([]);
    expect(parseCsv('name\n\n\n')).toEqual([]);
  });

  it('uses the type label when the name is blank', () => {
    const [back] = parseCsv('name,type\n,login\n');
    expect(back?.title).toBe(TEMPLATES.login.label);
  });
});
