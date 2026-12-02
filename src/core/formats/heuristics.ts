/**
 * Keep-note → vault item suggestion (spec §10.4). The user always confirms, so these rules aim
 * for "usually right" and never drop text: anything not mapped to a field lands in `notes`.
 * Pure: no I/O, no logging.
 */
import type { ItemType, PlainField } from '@/core/model';
import { TEMPLATES, customNoteFields, luhnValid, normalizeValue } from '@/features/vault/templates';
import type { KeepNote } from './keepTakeout';

export type Confidence = 'high' | 'medium' | 'low';

export interface Suggestion {
  type: ItemType;
  confidence: Confidence;
  reason: string;
  title: string;
  fields: PlainField[];
}

// ---- text scanning ----------------------------------------------------------------------------

interface Kv {
  key: string;
  value: string;
  line: number;
}

interface DigitRun {
  line: number;
  /** Each digit group with its [start, end) offset inside the line. */
  groups: { digits: string; start: number; end: number }[];
}

interface Found {
  value: string;
  line: number;
  start: number;
  end: number;
}

const LINE_PREFIX_RE = /^[\s\-*•·☐☑]+/;
const KV_RE = /^([A-Za-z][A-Za-z0-9 ./#'()_-]{0,30}?)\s*[:=]\s*(.+?)\s*$/;

function normKey(k: string): string {
  return k
    .toLowerCase()
    .replace(/[._#()'-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function digitRunsIn(line: string, lineNo: number): DigitRun[] {
  const out: DigitRun[] = [];
  const re = /\d+(?:[ -]\d+)*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const start = m.index;
    const end = start + m[0].length;
    // Digits glued to letters (IFSC "HDFC0001234", passport "K1234567") are not numbers.
    if (/[A-Za-z]/.test(line.charAt(start - 1)) || /[A-Za-z]/.test(line.charAt(end))) {
      continue;
    }
    const groups: DigitRun['groups'] = [];
    const g = /\d+/g;
    let gm: RegExpExecArray | null;
    while ((gm = g.exec(m[0])) !== null) {
      groups.push({ digits: gm[0], start: start + gm.index, end: start + gm.index + gm[0].length });
    }
    out.push({ line: lineNo, groups });
  }
  return out;
}

/** Mutable view of a note: lines shrink as values are taken, leftovers become `notes`. */
class Scan {
  readonly orig: string[];
  readonly lines: string[];
  readonly kvs: Kv[] = [];
  /** Title + text, for keyword checks. */
  readonly all: string;

  constructor(note: KeepNote) {
    this.orig = note.text.split(/\r?\n/);
    this.lines = [...this.orig];
    this.all = `${note.title}\n${note.text}`;
    this.lines.forEach((raw, i) => {
      const line = raw.replace(LINE_PREFIX_RE, '');
      const m = KV_RE.exec(line);
      if (m && m[1] !== undefined && m[2] !== undefined && !m[2].startsWith('//')) {
        this.kvs.push({ key: normKey(m[1]), value: m[2], line: i });
      }
    });
  }

  hasKey(re: RegExp): boolean {
    return this.kvs.some(kv => re.test(kv.key));
  }

  keyOfLine(line: number): string | null {
    return this.kvs.find(kv => kv.line === line)?.key ?? null;
  }

  /** Takes the first still-present `key: value` line whose key matches, clearing that line. */
  take(re: RegExp, accept: (v: string) => boolean = () => true): string {
    for (const kv of this.kvs) {
      if (this.lines[kv.line] !== '' && re.test(kv.key) && accept(kv.value)) {
        this.lines[kv.line] = '';
        return kv.value;
      }
    }
    return '';
  }

  /** First regex match (capture group `group`) in the remaining lines. */
  find(re: RegExp, group = 0, skipLine: (line: number) => boolean = () => false): Found | null {
    for (let i = 0; i < this.lines.length; i++) {
      const line = this.lines[i] ?? '';
      if (!line || skipLine(i)) {
        continue;
      }
      const m = new RegExp(re.source, re.flags.replace('g', '')).exec(line);
      const v = m?.[group];
      if (m && v !== undefined) {
        const start = m.index + m[0].indexOf(v);
        return { value: v, line: i, start, end: start + v.length };
      }
    }
    return null;
  }

  runs(): DigitRun[] {
    return this.lines.flatMap((l, i) => digitRunsIn(l, i));
  }

  remove(f: { line: number; start: number; end: number }): void {
    const line = this.lines[f.line] ?? '';
    this.lines[f.line] = line.slice(0, f.start) + line.slice(f.end);
  }

  leftovers(title: string): string {
    const t = title.trim().toLowerCase();
    return this.lines
      .map(l => l.trim())
      .filter(l => meaningful(l) && l.toLowerCase() !== t)
      .join('\n');
  }

  /**
   * Title from the first non-empty line — but only what is left of it after extraction, so a
   * first line like "Aadhaar 2345 6789 0123" never puts the number into the (listed) title.
   */
  derivedTitle(): string {
    const i = this.orig.findIndex(l => l.trim().length > 0);
    const line = (this.lines[i] ?? '').replace(/^[\s☐☑]+/, '').trim();
    return meaningful(line) ? line.slice(0, 40).trim() : '';
  }
}

/** A line reduced to just a label once its value was taken ("Exp", "Passport no:"). */
const LABEL_ONLY_RE =
  /^[\s:#.,=\-–]*(?:(?:exp(?:iry)?|valid(?: thru| till| upto)?|card(?: no| number)?|a\/?c(?: no)?|account(?: no| number)?|ifsc(?: code)?|pan(?: no| number)?|aadhaa?r(?: no| number)?|uid|passport(?: no| number)?|upi(?: id)?|vpa|ssid|security|no|number)[\s:#.,=\-–]*)+$/i;

function looksLikeIdNumber(l: string): boolean {
  return l.replace(/\D/g, '').length >= 6 || /\b[A-Z]{5}\d{4}[A-Z]\b|\b[A-Z]\d{7}\b/i.test(l);
}

function meaningful(l: string): boolean {
  return /[A-Za-z0-9]/.test(l) && !LABEL_ONLY_RE.test(l);
}

// ---- keys -------------------------------------------------------------------------------------

const USER_KEY = /^(user ?name|user ?id|user|login(?: id| email)?|id|e ?mail(?: id| address)?|mobile(?: no| number)?|phone(?: no| number)?)$/;
const PASS_KEY = /^(pass ?word|pass|pwd|passwd|pw|pass ?code)$/;
const WEBSITE_KEY = /^(website|site|url|link|web|login url)$/;

const CVV_KEY = /^(cvv2?|cvc2?|security code)$/;
const CARD_EXP_KEY = /^(exp|expiry|exp date|expiry date|valid thru|valid through|valid till|valid upto|expires)$/;
const CARD_NAME_KEY = /^(name|name on card|card ?holder|card ?holder name|holder name)$/;

const ACCT_KEY = /^(a\/?c(?: no| number| num)?|acc(?: no| number)?|acct(?: no| number)?|account(?: no| number| num)?|savings account|bank account)$/;
const IFSC_KEY = /^ifsc(?: code)?$/;
const PHONE_KEY = /^(mobile|phone|ph|tel|contact)(?: no| number)?$/;

// ---- patterns ---------------------------------------------------------------------------------

const IFSC_SCAN_RE = /\b([A-Z]{4}0[A-Z0-9]{6})\b/;
const EMAIL_SCAN_RE = /([\w.+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/;
const URL_SCAN_RE =
  /(?:^|[^\w@./-])((?:https?:\/\/)?(?:[a-z0-9-]+\.)+(?:com|in|org|net|io|co|app|dev|gov|edu|me|info|ai|uk|us|tv|xyz|bank)(?:\/[^\s]*)?)(?![\w@-])/i;
const EXPIRY_SCAN_RE = /(?:^|[^\d/])((0[1-9]|1[0-2])\s?\/\s?(\d{4}|\d{2}))(?![\d/])/;

const CARD_HINT_RE = /\b(card|visa|master ?card|rupay|amex|american express|diners|cvv|cvc|debit|credit|expiry|exp|valid thru)\b/i;

// ---- card ---------------------------------------------------------------------------------------

interface CardHit {
  digits: string;
  found: Found;
}

function findCard(s: Scan): CardHit | null {
  for (const run of s.runs()) {
    const key = s.keyOfLine(run.line);
    if (key && (ACCT_KEY.test(key) || PHONE_KEY.test(key))) {
      continue;
    }
    const n = run.groups.length;
    for (let i = 0; i < n; i++) {
      for (let j = n - 1; j >= i; j--) {
        const parts = run.groups.slice(i, j + 1);
        const digits = parts.map(p => p.digits).join('');
        const first = parts[0];
        const last = parts[parts.length - 1];
        if (first && last && digits.length >= 13 && digits.length <= 19 && luhnValid(digits)) {
          return { digits, found: { value: digits, line: run.line, start: first.start, end: last.end } };
        }
      }
    }
  }
  return null;
}

// ---- detection ----------------------------------------------------------------------------------

type Values = Record<string, string>;

interface Draft {
  type: ItemType;
  confidence: Confidence;
  reason: string;
  values: Values;
}

function suggestCard(s: Scan): Draft | null {
  const hit = findCard(s);
  if (!hit) {
    return null;
  }
  const hinted = CARD_HINT_RE.test(s.all) || EXPIRY_SCAN_RE.test(s.all);
  if (!hinted && IFSC_SCAN_RE.test(s.all)) {
    return null; // a long, accidentally Luhn-valid account number
  }
  s.remove(hit.found);
  const v: Values = { cardNumber: hit.digits };
  v.cvv = s.take(CVV_KEY);
  v.nameOnCard = s.take(CARD_NAME_KEY);
  const expKv = s.take(CARD_EXP_KEY, x => EXPIRY_SCAN_RE.test(x));
  const exp = expKv ? EXPIRY_SCAN_RE.exec(expKv) : null;
  const expFound = exp ? null : s.find(EXPIRY_SCAN_RE, 1);
  if (expFound) {
    s.remove(expFound);
  }
  const em = exp ?? (expFound ? EXPIRY_SCAN_RE.exec(` ${expFound.value}`) : null);
  if (em && em[2] !== undefined && em[3] !== undefined) {
    v.expiry = `${em[2]}/${em[3].slice(-2)}`;
  }
  const extra = v.expiry ? ' and an expiry date was found' : '';
  return {
    type: 'card',
    confidence: hinted ? 'high' : 'medium',
    reason: `Found a card number that passes the Luhn check${extra}`,
    values: v,
  };
}

function suggestBank(s: Scan): Draft | null {
  const ifsc =
    s.take(IFSC_KEY, x => IFSC_SCAN_RE.test(x.toUpperCase())) || (s.find(IFSC_SCAN_RE, 1)?.value ?? '');
  const isAcct = (x: string) => /^\d{9,18}$/.test(x.replace(/[\s-]/g, ''));
  const accountLine = Boolean(s.take(ACCT_KEY, isAcct));
  if (!ifsc && !accountLine) {
    return null;
  }
  const account =
    accountLine ||
    s.runs().some(r => {
      const key = s.keyOfLine(r.line);
      const digits = r.groups.map(g => g.digits).join('');
      return !(key && PHONE_KEY.test(key)) && digits.length >= 9 && digits.length <= 18;
    });
  // The bank form is one free-text box (D-037): keep the note text exactly as written.
  const details = s.orig.join('\n').trim();
  s.lines.fill('');
  const both = Boolean(ifsc && account);
  return {
    type: 'bank',
    confidence: both ? 'high' : 'medium',
    reason: both
      ? 'Found an account number and an IFSC code'
      : ifsc
        ? 'Found an IFSC code'
        : 'Found an account number line',
    values: { details },
  };
}

function suggestLogin(s: Scan): Draft | null {
  if (!s.hasKey(PASS_KEY)) {
    return null;
  }
  const hasUser = s.hasKey(USER_KEY);
  const v: Values = {};
  v.username = s.take(USER_KEY);
  v.password = s.take(PASS_KEY);
  // Logins have no website / 2FA fields; those lines stay in the note text.
  const hasWebsite = s.hasKey(WEBSITE_KEY) || s.find(URL_SCAN_RE, 1) !== null;
  if (!v.username) {
    const f = s.find(EMAIL_SCAN_RE, 1);
    if (f) {
      s.remove(f);
      v.username = f.value;
    }
  }
  if (!hasUser && !v.username && !hasWebsite) {
    return null;
  }
  return {
    type: 'login',
    confidence: hasUser ? 'high' : 'medium',
    reason: hasUser ? 'Found username and password lines' : 'Found a password line and a website or email',
    values: v,
  };
}

// ---- public API ---------------------------------------------------------------------------------

function buildFields(type: ItemType, values: Values): PlainField[] {
  return TEMPLATES[type].fields.map(def => ({
    key: def.key,
    label: def.label,
    kind: def.kind,
    sensitive: def.sensitive,
    value: normalizeValue(def, (values[def.key] ?? '').trim()),
  }));
}

/** Suggests an item type and pre-filled fields for one Keep note. */
export function suggestItem(note: KeepNote): Suggestion {
  // Order matters: card before bank (card numbers are long digit strings), bank before login
  // (net-banking notes carry user/password lines), wifi before login, ID last.
  const rules = [suggestCard, suggestBank, suggestLogin];
  for (const rule of rules) {
    const s = new Scan(note);
    const draft = rule(s);
    if (draft) {
      const title = note.title.trim() || s.derivedTitle();
      const rest = s.leftovers(title);
      const hasNotes = TEMPLATES[draft.type].fields.some(d => d.key === 'notes');
      if (hasNotes) {
        draft.values.notes = rest;
      }
      const fields = buildFields(draft.type, draft.values);
      if (!hasNotes && rest) {
        // Types without a Notes field (cards) keep the rest of the note as a secret custom field.
        fields.push({ key: 'custom_0', label: 'Notes', kind: 'multiline', sensitive: true, value: rest, custom: true });
      }
      return {
        type: draft.type,
        confidence: draft.confidence,
        reason: draft.reason,
        title: title || TEMPLATES[draft.type].label,
        fields,
      };
    }
  }
  // Titles are listed and searchable in plaintext, so a first line that looks like an ID or
  // account number (Aadhaar, PAN, passport, long digit runs) never becomes one.
  const derived = new Scan(note).derivedTitle();
  const title = note.title.trim() || (looksLikeIdNumber(derived) ? '' : derived);
  return {
    type: 'custom',
    confidence: 'low',
    reason: 'No known pattern; keeping the whole text in one secret field',
    title: title || 'Keep note',
    fields: customNoteFields(note.text),
  };
}
