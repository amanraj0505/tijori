import { setupHarness } from '../../test/harness';
import * as session from '../session';
import * as vault from '../vault';
import * as keys from '../../core/crypto/keys';
import { emptyFields } from '../../features/vault/templates';
import type { ItemType, PlainField } from '../../core/model';
import NativeSecureClipboard from '../../native/NativeSecureClipboard';

function fields(type: ItemType, v: Record<string, string>): PlainField[] {
  return emptyFields(type).map(f => ({ ...f, value: v[f.key] ?? '' }));
}

async function seed() {
  const login = await vault.saveItem({ id: null, type: 'login', title: 'Gmail', favorite: true, fields: fields('login', { username: 'aman@example.com', password: 'hunter2-gmail' }) });
  const bank = await vault.saveItem({ id: null, type: 'bank', title: 'SBI Savings', favorite: false, fields: fields('bank', { details: 'State Bank\nA/c 1234 5678 9012\nIFSC SBIN0001234\nMPIN 4321' }) });
  const card = await vault.saveItem({ id: null, type: 'card', title: 'HDFC Millennia', favorite: false, fields: fields('card', { cardNumber: '4111 1111 1111 1111', expiry: '09/29', cvv: '123' }) });
  const id = await vault.saveItem({ id: null, type: 'id', title: 'PAN card', favorite: false, fields: fields('id', { docType: 'PAN', number: 'abcde1234f' }) });
  const note = await vault.saveItem({ id: null, type: 'note', title: 'Locker combination', favorite: false, fields: fields('note', { body: 'left 12 right 30' }) });
  return { login, bank, card, id, note };
}

describe('vault service', () => {
  beforeEach(async () => {
    setupHarness();
    await session.createVault('pw');
  });

  it('stores sensitive fields as v1 ciphertext and derives masked subtitles', async () => {
    const ids = await seed();
    const bank = await vault.getItem(ids.bank);
    const details = bank.fields.find(f => f.key === 'details')!;
    expect(details.value.startsWith('v1:')).toBe(true);
    expect(details.mask).toBe('••••••••••••');
    expect(bank.subtitle).toBeNull(); // the details box is secret, so nothing is listed
    expect((await vault.getItem(ids.card)).subtitle).toBe('•••• 1111 · exp 09/29');
    expect((await vault.getItem(ids.id)).subtitle).toBe('ABCDE••••F');
    expect((await vault.getItem(ids.note)).subtitle).toBe('Locker combination');
    expect(await vault.revealField(ids.card, 'cardNumber')).toBe('4111111111111111');
  });

  it('keeps bank items saved with the old field-by-field form working', async () => {
    const old = (key: string, label: string, kind: PlainField['kind'], sensitive: boolean, value: string): PlainField => ({ key, label, kind, sensitive, value });
    const id = await vault.saveItem({
      id: null,
      type: 'bank',
      title: 'Old SBI',
      favorite: false,
      fields: [
        old('accountNumber', 'Account number', 'number', true, '123456789012'),
        old('ifsc', 'IFSC', 'text', false, 'SBIN0001234'),
        ...fields('bank', {}),
      ],
    });
    expect((await vault.getItem(id)).subtitle).toBe('•••• 9012 · SBIN0001234');
    const edit = await vault.decryptForEdit(id);
    expect(edit.fields.map(f => f.key)).toEqual(['details', 'notes', 'accountNumber', 'ifsc']);
    expect(edit.fields.find(f => f.key === 'accountNumber')!.value).toBe('123456789012');
    expect(await vault.revealField(id, 'accountNumber')).toBe('123456789012');
  });

  it('stores card photos encrypted, reveals them, and never copies them', async () => {
    const photo = '/9j/4AAQSkZJRgABAQAAAQABAAD' + 'A'.repeat(200_000);
    const id = await vault.saveItem({
      id: null,
      type: 'card',
      title: 'Visa •••• 1111',
      favorite: false,
      fields: fields('card', { cardNumber: '4111111111111111', frontImage: photo }),
    });
    const it = await vault.getItem(id);
    const f = it.fields.find(x => x.key === 'frontImage')!;
    expect(f.kind).toBe('image');
    expect(f.value.startsWith('v1:')).toBe(true);
    expect(f.value).not.toContain('/9j/4AAQ');
    expect(it.fields.some(x => x.key === 'backImage')).toBe(false); // empty slots aren't stored
    expect(await vault.revealField(id, 'frontImage')).toBe(photo);
    await expect(vault.copyField(id, 'frontImage')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const copy = jest.spyOn(NativeSecureClipboard, 'copy').mockResolvedValue(undefined);
    await vault.copyPrimary(id);
    expect(copy).toHaveBeenLastCalledWith('4111111111111111', 30, true);
    copy.mockRestore();
    const edit = await vault.decryptForEdit(id);
    expect(edit.fields.find(x => x.key === 'frontImage')!.value).toBe(photo);
  });

  it('list, favorites and search never decrypt fields', async () => {
    await seed();
    const spy = jest.spyOn(keys, 'decryptField');
    const all = await vault.listItems();
    const favs = await vault.listFavorites();
    const found = await vault.searchItems('gma');
    const byType = await vault.listItems('bank');
    const prefix = await vault.searchItems('hdfc mill');
    expect(spy).not.toHaveBeenCalled();
    expect(all).toHaveLength(5);
    expect(favs.map(f => f.title)).toEqual(['Gmail']);
    expect(found.map(f => f.title)).toEqual(['Gmail']);
    expect(byType.map(f => f.title)).toEqual(['SBI Savings']);
    expect(prefix.map(f => f.title)).toEqual(['HDFC Millennia']);
    // summaries carry no field data
    expect(Object.keys(all[0]!).sort()).toEqual(['favorite', 'id', 'lastUsedAt', 'subtitle', 'title', 'type', 'updatedAt']);
    spy.mockRestore();
  });

  it('search never matches secret values', async () => {
    await seed();
    expect(await vault.searchItems('hunter2')).toEqual([]);
    expect(await vault.searchItems('combination')).toHaveLength(1);
    expect(await vault.searchItems('left')).toEqual([]); // note body is secret
    expect(await vault.searchItems('"')).toEqual([]);
  });

  it('copy decrypts, normalises, uses the clipboard timeout and bumps last_used_at', async () => {
    const ids = await seed();
    const copy = jest.spyOn(NativeSecureClipboard, 'copy').mockResolvedValue(undefined);
    const r = await vault.copyField(ids.card, 'cardNumber');
    expect(copy).toHaveBeenCalledWith('4111111111111111', 30, true);
    expect(r).toEqual({ label: 'Card number', seconds: 30 });
    await vault.copyPrimary(ids.bank);
    expect(copy).toHaveBeenLastCalledWith('State Bank\nA/c 1234 5678 9012\nIFSC SBIN0001234\nMPIN 4321', 30, true);
    await vault.copyPrimary(ids.login);
    expect(copy).toHaveBeenLastCalledWith('hunter2-gmail', 30, true);
    expect((await vault.listItems())[0]!.title).toBe('Gmail');
    copy.mockRestore();
  });

  it('keeps the last 5 password versions for logins', async () => {
    const ids = await seed();
    for (let i = 0; i < 7; i++) {
      const e = await vault.decryptForEdit(ids.login);
      e.fields.find(f => f.key === 'password')!.value = 'pw-v' + i;
      await vault.saveItem(e);
    }
    const h = await vault.listFieldHistory(ids.login);
    expect(h).toHaveLength(5);
    expect(h.every(x => x.label === 'Password')).toBe(true);
  });

  it('values persist across lock/unlock; trash hides items; duplicate works', async () => {
    const ids = await seed();
    session.lock('manual');
    await session.unlockWithPassword('pw');
    expect(await vault.revealField(ids.login, 'password')).toBe('hunter2-gmail');
    await vault.moveToTrash(ids.note);
    expect(await vault.listItems()).toHaveLength(4);
    const dup = await vault.duplicateItem(ids.login);
    expect((await vault.getItem(dup)).title).toBe('Gmail (copy)');
    expect(await vault.revealField(dup, 'password')).toBe('hunter2-gmail');
  });

  it('trash lists deleted items, restores them, and deletes them for good', async () => {
    const ids = await seed();
    await vault.saveItem({ ...(await vault.decryptForEdit(ids.login)), fields: (await vault.decryptForEdit(ids.login)).fields.map(f => (f.key === 'password' ? { ...f, value: 'newer' } : f)) });
    expect(await vault.countTrash()).toBe(0);
    await vault.moveToTrash(ids.note);
    await vault.moveToTrash(ids.login);
    const trash = await vault.listTrash();
    expect(trash.map(t => t.title).sort()).toEqual(['Gmail', 'Locker combination']);
    expect(trash.every(t => typeof t.deletedAt === 'number')).toBe(true);
    expect(await vault.countTrash()).toBe(2);
    expect((await vault.searchItems('Gmail')).length).toBe(0);
    await expect(vault.getItem(ids.note)).rejects.toThrow();

    await vault.restoreFromTrash(ids.note);
    expect((await vault.getItem(ids.note)).title).toBe('Locker combination');
    expect(await vault.countTrash()).toBe(1);

    // Live items can't be deleted for good by mistake.
    await vault.deleteForever(ids.card);
    expect((await vault.getItem(ids.card)).title).toBe('HDFC Millennia');

    await vault.deleteForever(ids.login);
    expect(await vault.countTrash()).toBe(0);
    await vault.restoreFromTrash(ids.login);
    await expect(vault.getItem(ids.login)).rejects.toThrow();
    expect((await vault.searchItems('Gmail')).length).toBe(0);

    await vault.moveToTrash(ids.bank);
    await vault.moveToTrash(ids.card);
    expect(await vault.emptyTrash()).toBe(2);
    expect(await vault.listTrash()).toEqual([]);
    expect((await vault.listItems()).map(i => i.title).sort()).toEqual(['Locker combination', 'PAN card']);
  });

  it('custom items keep user fields', async () => {
    const id = await vault.saveItem({
      id: null,
      type: 'custom',
      title: 'Locker',
      favorite: false,
      fields: [
        { key: 'c1', label: 'Locker no.', kind: 'number', sensitive: false, value: '42', custom: true },
        { key: 'c2', label: 'Key code', kind: 'secret', sensitive: true, value: '9 9 1', custom: true },
      ],
    });
    const it = await vault.getItem(id);
    expect(it.fields[1]!.value.startsWith('v1:')).toBe(true);
    expect(await vault.revealField(id, 'c2')).toBe('9 9 1');
  });

  it('custom items keep photos encrypted, listed as a photo count, never copied', async () => {
    const jpeg = '/9j/' + 'A'.repeat(4000);
    const id = await vault.saveItem({
      id: null,
      type: 'custom',
      title: 'Aadhaar copy',
      favorite: false,
      fields: [
        { key: 'c1', label: 'Photo', kind: 'image', sensitive: true, value: jpeg, custom: true },
        { key: 'c2', label: 'Photo 2', kind: 'image', sensitive: true, value: jpeg + 'B', custom: true },
        { key: 'c3', label: 'Note', kind: 'multiline', sensitive: true, value: 'front and back', custom: true },
      ],
    });
    const it = await vault.getItem(id);
    expect(it.subtitle).toBe('2 photos');
    expect(it.fields.every(f => f.value.startsWith('v1:'))).toBe(true);
    expect(JSON.stringify(it)).not.toContain('AAAA');
    expect(await vault.revealField(id, 'c1')).toBe(jpeg);
    await expect(vault.copyField(id, 'c1')).rejects.toThrow();
    expect((await vault.copyPrimary(id))?.label).not.toBe('Photo');
    const plain = (await vault.exportPlain()).find(p => p.id === id)!;
    expect(plain.fields.find(f => f.key === 'c2')!.value).toBe(jpeg + 'B');
    const edit = await vault.decryptForEdit(id);
    expect(edit.fields.map(f => [f.label, f.kind])).toEqual([
      ['Photo', 'image'],
      ['Photo 2', 'image'],
      ['Note', 'multiline'],
    ]);
  });

  it('merge import skips exact duplicates and suffixes conflicts', async () => {
    await seed();
    const plain = await vault.exportPlain();
    const changed = plain.map(p => (p.title === 'Gmail' ? { ...p, fields: p.fields.map(f => (f.key === 'password' ? { ...f, value: 'different' } : f)) } : p));
    const r = await vault.importPlain(changed, 'merge');
    expect(r).toEqual({ added: 1, skipped: 4, renamed: 1 });
    expect((await vault.listItems()).map(i => i.title)).toContain('Gmail (restored)');
  });
});
