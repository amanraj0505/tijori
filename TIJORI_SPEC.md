# Tijori — Build Specification for Claude Code

> Offline, encrypted password & personal-ID vault for Android.
> React Native CLI (no Expo) · New Architecture · TypeScript · Kotlin native modules.
> Spec version 1.0 · 2026-12-01

---

## 0. How to use this spec (read first, Claude Code)

You are building **Tijori** from an empty folder. This document is the single source of truth.

**Working rules**

1. Build **one phase at a time** (Section 14). Do not start the next phase until every gate item of the current phase passes. At each gate, stop and summarise what was built, what was tested, and anything you had to decide.
2. **Never add a network dependency.** No analytics, crash reporting, remote config, OTA updates, fonts from a CDN, or any `fetch`. If a library pulls in networking at runtime, do not use it.
3. **Security code lives in `src/core/` and `src/services/` only.** Screens never call crypto or SQL directly.
4. **Never log secrets.** No `console.log` of item data, keys, passwords, or decrypted fields — in any build. Add the lint rule in Phase 1.
5. **Secrets are bytes, not strings**, wherever the API allows (`Uint8Array`). Convert to a string only at the last moment (copy, reveal) and drop the reference right after.
6. If something in this spec is technically impossible or a library API differs from what's written here, **pick the closest safe alternative, note it in `DECISIONS.md`, and continue.** Never silently weaken a security requirement; if you must, stop and ask.
7. Pin exact dependency versions in `package.json` (no `^`/`~`) once the app builds.
8. Prefer small, reviewable commits per task, with the phase number in the message (`P2: add AES-GCM wrapper + vectors`).

**Definition of "done" for any task:** code compiles (`tsc --noEmit`), lints clean, its unit tests pass, and the app still builds and launches on a physical Android device or emulator.

---

## 1. Product summary

Tijori replaces passwords and personal details kept in plain-text notes (Google Keep). It stores logins, bank accounts, cards, UPI details, ID documents (Aadhaar, PAN, passport…), Wi-Fi passwords and secure notes — fully offline, encrypted, unlocked by master password or fingerprint, with one-tap copy and an encrypted backup file for moving to a new phone.

**Brand line:** *The family tijori, now in your pocket.*

**Principles (use them to break ties):**
- **Quiet** — dark, calm, one accent colour. Nothing shouts except what the user came for.
- **Instant** — unlock, find and copy in under 3 seconds.
- **Yours alone** — no internet permission, no account, no cloud. Keys never leave the phone.

**Non-goals for v1:** cloud sync, browser extension, sharing items, iOS build, Android Autofill service (v2), attachments/photos of documents (v2).

---

## 2. Hard constraints (non-negotiable)

| Constraint | Value |
|---|---|
| Framework | React Native CLI, latest stable (0.88.x as of Dec 2026; 0.89 if stable when you start). **No Expo.** |
| Architecture | New Architecture (Fabric + TurboModules, bridgeless), Hermes |
| Language | TypeScript `strict: true`, Kotlin for native code |
| Platform | Android only for v1. `minSdk 28` (Android 9), `targetSdk`/`compileSdk` = latest the RN template ships |
| Network | Release build has **no `android.permission.INTERNET`** |
| Backup | `android:allowBackup="false"`, data-extraction rules exclude everything |
| Screen | `FLAG_SECURE` on the main activity at all times |
| Crypto | Argon2id, AES-256-GCM, HKDF-SHA256, CSPRNG only. No custom primitives |
| Storage | SQLCipher-encrypted DB + one header file. Nothing else persisted |
| Package id | `app.tijori` (placeholder — the owner may change it before release) |

---

## 3. Tech stack

Install the latest versions compatible with the chosen RN version. Check each library's README for New Architecture support before adding it.

| Library | Purpose |
|---|---|
| `react-native` (CLI template) | Runtime |
| `@op-engineering/op-sqlite` with `"sqlcipher": true` and `"fts5": true` in the app's `package.json` `"op-sqlite"` block | Encrypted SQLite + full-text search |
| `react-native-quick-crypto` (+ its peer `react-native-nitro-modules`) | Argon2id, AES-256-GCM, HKDF, `randomBytes` in C++ via JSI |
| `@react-navigation/native` + `@react-navigation/native-stack` | Navigation |
| `react-native-screens`, `react-native-safe-area-context` | Navigation peers |
| `react-native-reanimated` (v4) + `react-native-worklets` + `react-native-gesture-handler` | Animation, press-and-hold, bottom sheets |
| `react-native-svg` + `lucide-react-native` | Icons and logo |
| `zustand` | UI + session state (never persisted) |
| `react-hook-form` + `zod` | Item forms and validation |
| `@zxcvbn-ts/core` + `@zxcvbn-ts/language-common` + `@zxcvbn-ts/language-en` | Password strength (offline) |
| `react-native-haptic-feedback` | Haptic ticks |
| Dev: `jest`, `@testing-library/react-native`, `@noble/hashes` (Argon2id reference in tests), `eslint`, `prettier` | Tests and lint |
| E2E: Maestro (installed on the dev machine, flows in `e2e/`) | End-to-end flows |

**Do not add:** AsyncStorage (no plaintext storage), any Firebase/Sentry/analytics SDK, `react-native-keychain` (we write our own Keystore module), Expo modules.

---

## 4. Project setup (Phase 1)

```bash
npx @react-native-community/cli@latest init Tijori --package-name app.tijori --pm npm
cd Tijori
```

If `--package-name` isn't supported by the CLI version, init with the default id and rename the Android package to `app.tijori` manually.

`package.json` additions:

```json
{
  "op-sqlite": { "sqlcipher": true, "fts5": true },
  "codegenConfig": {
    "name": "TijoriSpecs",
    "type": "modules",
    "jsSrcsDir": "src/native",
    "android": { "javaPackageName": "app.tijori.specs" }
  }
}
```

`tsconfig.json`: `"strict": true`, `"noUncheckedIndexedAccess": true`, path alias `@/*` → `src/*` (mirror it in `babel.config.js` with `babel-plugin-module-resolver`).

ESLint rules to add: `no-console` (error, allow nothing in `src/`), `no-restricted-imports` banning `src/core/**` and `src/services/**` from `src/features/**/components/**` (components go through hooks), and banning `fetch`/`XMLHttpRequest`/`WebSocket` globals via `no-restricted-globals`.

**Fonts (bundled, offline):** download these TTFs from Google Fonts once and commit them to `assets/fonts/`:
`Inter-Regular.ttf`, `Inter-Medium.ttf`, `Inter-SemiBold.ttf`, `Manrope-SemiBold.ttf`, `Manrope-Bold.ttf`, `Manrope-ExtraBold.ttf`, `JetBrainsMono-Regular.ttf`, `JetBrainsMono-Medium.ttf`.
Link with `react-native.config.js` (`assets: ['./assets/fonts']`) and `npx react-native-asset`. Reference by file name (`fontFamily: 'Manrope-ExtraBold'`).

---

## 5. Folder structure

```text
Tijori/
├── android/app/src/main/java/app/tijori/
│   ├── MainActivity.kt                 # FLAG_SECURE set in onCreate
│   ├── MainApplication.kt              # registers TijoriPackage
│   ├── TijoriPackage.kt                # BaseReactPackage for all modules below
│   ├── keystore/VaultKeystoreModule.kt
│   ├── clipboard/SecureClipboardModule.kt
│   ├── screen/ScreenSecurityModule.kt
│   ├── files/SafDocumentsModule.kt
│   └── integrity/DeviceIntegrityModule.kt
├── android/app/src/release/AndroidManifest.xml   # removes INTERNET
├── android/app/src/main/res/xml/data_extraction_rules.xml
├── android/app/src/main/res/xml/backup_rules.xml
├── assets/fonts/
├── e2e/                                # Maestro flows
├── src/
│   ├── app/            # App.tsx, navigation, LockGate, providers, ThemeProvider
│   ├── features/
│   │   ├── onboarding/ # Welcome, CreatePassword, RecoveryKey, EnableFingerprint, Restore entry
│   │   ├── lock/       # LockScreen, PasswordUnlock
│   │   ├── vault/      # Home, Search, ItemDetail, ItemEdit, TypePickerSheet, templates.ts
│   │   ├── generator/  # GeneratorScreen + generator.ts (pure)
│   │   ├── backup/     # BackupScreen, ExportFlow, RestoreFlow, KeepImportWizard
│   │   └── settings/   # SettingsScreen, SecuritySettings, ChangePassword, About
│   ├── services/
│   │   ├── session.ts  # unlock/lock, key holder, auto-lock, reauth policy
│   │   ├── vault.ts    # item CRUD, field encrypt/decrypt, search, trash
│   │   └── backup.ts   # export/import pipeline
│   ├── core/
│   │   ├── crypto/     # provider.ts (interface), quickCryptoProvider.ts, kdf.ts, aead.ts, keys.ts, encoding.ts, recoveryKey.ts
│   │   ├── db/         # open.ts (+ cipher self-check), schema.ts, migrations/, itemsRepo.ts, foldersRepo.ts, historyRepo.ts
│   │   ├── header/     # header.ts (types, read, atomic write)
│   │   └── formats/    # tijoriBackup.ts, csv.ts, keepTakeout.ts, heuristics.ts
│   ├── native/         # TurboModule TS specs (codegen source)
│   ├── ui/             # tokens.ts, theme.ts, components/*
│   └── test/           # nodeCryptoProvider.ts, vectors/, fixtures/
├── DECISIONS.md
└── TIJORI_SPEC.md      # this file
```

---

## 6. Design system

The visual reference is the **Tijori — Brand & App Design** canvas (8 artboards: brand board + 7 screens). Everything needed to build it is restated here.

### 6.1 Colour tokens (`src/ui/tokens.ts`)

```ts
export const color = {
  ink:     '#0C0D10', // app background
  surface: '#15171B', // cards, sheets, inputs
  raised:  '#1D2026', // rows inside cards, tiles
  line:    '#2A2E36', // borders, dividers, inactive track
  divider: '#1D2026', // row separators inside cards
  text:    '#F2EFE8', // primary text (warm white)
  textSoft:'#C9CDD6', // body copy on cards
  muted:   '#9A9FAA', // labels, secondary text, idle icons
  brass:   '#E2B65C', // THE accent: primary buttons, copy-confirm, unlock ring, active chip
  brassSoft: 'rgba(226,182,92,0.14)',
  alert:   '#F07167', // destructive + plaintext export only
  alertSoft: 'rgba(240,113,103,0.10)',
  onBrass: '#0C0D10', // text/icons on brass
  toastBg: '#F2EFE8', toastText: '#0C0D10',
} as const;

// Item-type tints: icon colour + 14% tile background
export const typeTint = {
  login:  '#8FB8FF',
  bank:   '#E2B65C',
  card:   '#F2A65A',
  upi:    '#7FD38F',
  id:     '#B79CFF',
  wifi:   '#6FD3C4',
  note:   '#C9CDD6',
  custom: '#E2B65C',
} as const;
```

Dark theme only in v1. (Light theme is v1.1: same structure, ink `#F7F5F0`, surface `#FFFFFF`, text `#121316`, brass darkened to `#A87A1E` for contrast.)

**Usage rules:** brass appears only on: primary buttons, the active filter chip, toggles in the "on" state, the copy-confirmed button, strength bar, progress segments, the fingerprint ring, the FAB, and the logo dial. Never for decoration.

### 6.2 Typography

| Token | Font | Size / line height | Use |
|---|---|---|---|
| `display` | Manrope-ExtraBold, letter-spacing −3% | 30 / 35 | Screen titles on onboarding |
| `title` | Manrope-ExtraBold, −3% | 24–28 / 32 | Screen titles, item name |
| `heading` | Manrope-Bold | 18–20 / 26 | Card titles, lock prompt |
| `body` | Inter-Regular | 16 / 24 | Field values, body copy |
| `bodyStrong` | Inter-SemiBold | 15–16 / 22 | Row titles, buttons |
| `label` | Inter-Regular | 12–13 / 18 | Field labels, subtitles |
| `overline` | Inter-SemiBold, uppercase, +10% tracking | 13 / 18 | Section headers ("FAVORITES") |
| `secret` | JetBrainsMono-Medium | 16 (fields), 26–27 (generator, recovery key) | Every secret, number, IFSC, masked value |
| `wordmark` | Manrope-ExtraBold, lowercase, −4.5% | 24 (header), 40 (lock) | "tijori" |

Respect the system font scale up to 200%: no fixed heights on text containers.

### 6.3 Spacing, radius, motion

- 8 px grid; screen padding 20; gaps 8/10/12/16/20/24.
- Radius: inputs & icon buttons 14, cards 20–22, tiles 18, chips 999, bottom sheet 28 (top corners), item icon tile 12 (40 px) / 18 (60 px).
- Touch targets ≥ 44 × 44; primary buttons 56 tall, radius 16.
- Motion: Reanimated springs ≤ 250 ms. Respect `AccessibilityInfo.isReduceMotionEnabled()` (cross-fade instead).
- Haptics: `impactLight` on copy, unlock success, save; `notificationError` on wrong password.

### 6.4 Logo (React component `src/ui/components/Logo.tsx`)

A safe door with its dial set to twelve. SVG, viewBox `0 0 64 64`, no fill:

```xml
<rect x="5" y="5" width="54" height="54" rx="15" stroke="{text}" stroke-width="3.5"/>
<circle cx="32" cy="32" r="13" stroke="{brass}" stroke-width="3.5"/>
<line x1="32" y1="19" x2="32" y2="26" stroke="{brass}" stroke-width="3.5" stroke-linecap="round"/>
<circle cx="32" cy="32" r="2.6" fill="{brass}"/>
```

Props: `size`, `variant: 'default' | 'mono'` (mono = all ink, used on brass background). At sizes < 40 px use stroke-width 5 and drop the centre dot.

**Launcher icon:** adaptive icon. Foreground = the mark (default variant) at 60% of the safe zone; background = `#0C0D10`. Monochrome layer (Android 13 themed icons) = the mark in a single colour. Generate densities with Android Studio's Image Asset tool from an exported SVG; commit the generated `mipmap-*` files.

**Splash:** Android 12+ `SplashScreen` API — background ink, icon = the mark. No animated splash.

### 6.5 Icons per item type (`lucide-react-native`)

`login → UserRound`, `bank → Landmark`, `card → CreditCard`, `upi → Zap`, `id → IdCard`, `wifi → Wifi`, `note → FileText`, `custom → LayoutGrid`. UI icons: `Copy`, `Check`, `Eye`, `EyeOff`, `Search`, `SlidersHorizontal` (settings), `Lock`, `Plus`, `ChevronLeft`, `ChevronRight`, `Star`, `RefreshCw`, `Upload`, `Download`, `TriangleAlert`, `ShieldCheck`, `WifiOff`, `Fingerprint`, `AlarmClock`. Stroke width 1.75, size 20 (rows) / 22 (buttons).

### 6.6 Core components (`src/ui/components/`)

| Component | Spec |
|---|---|
| `Screen` | Ink background, safe-area padding, 20 px horizontal padding |
| `Text` | Variant prop mapped to the type tokens above |
| `Button` | Variants `primary` (brass bg, onBrass text, Manrope-Bold 17), `secondary` (surface bg, 1 px line border, Inter-SemiBold 16), `danger` (alertSoft bg, alert border 35%, alert title). Height 56, radius 16, optional leading icon |
| `IconButton` | 44 × 44, radius 14, surface bg + line border; `ghost` variant has no bg/border (muted icon). Required `accessibilityLabel` |
| `Card` | Surface bg, 1 px line border, radius 20 |
| `FieldRow` | Inside a Card. Label (12, muted) over value (16; `secret` font for sensitive/number fields). Trailing: optional reveal `IconButton(ghost)` + `CopyButton`. 1 px divider between rows. Tapping the row = copy. Long-press (≥ 350 ms) = reveal while held |
| `CopyButton` | Idle: ghost, `Copy` icon, muted. On press: morphs (150 ms) to brass bg + `Check` icon in onBrass, haptic, triggers `CopyToast`; returns to idle after 2 s. The row gets a 6% brass tint while confirmed |
| `CopyToast` | Pill, bottom-centred 36 px above the bottom inset, toastBg, `role=status`. Left: 24 px countdown ring (track `#D8D4CB`, progress ink) that empties over the clipboard timeout. Text: "Password copied · clears in 24s" (field label + live seconds) |
| `ItemIconTile` | 40 px (list) / 36 (favorite card) / 60 (detail header), radius 12/11/18, bg = tint @ 14%, icon = tint |
| `ItemRow` | Tile + title (16 SemiBold) + subtitle (13 muted; masked values in `secret` font) + trailing ghost `CopyButton` that copies the item's primary secret. Divider `divider` colour |
| `FavoriteCard` | Surface card, radius 18, padding 14: tile on top, title (15 SemiBold), subtitle (12) |
| `Chip` | Height 36, radius 999. Active: brass bg, onBrass text SemiBold. Idle: transparent, line border, text Medium |
| `SearchField` | Height 52, radius 16, surface bg, line border, leading `Search` icon (muted), placeholder "Search logins, banks, IDs…" (`#8C919C`) |
| `Switch` | 48 × 28 track, 22 px knob. On: brass track, ink knob, right. Off: line track, muted knob, left. `accessibilityRole="switch"` |
| `SegmentedControl` | Surface container with line border, radius 14, padding 4; selected segment `line` bg + text; others transparent + muted |
| `StrengthBar` | 4 segments, 5 px tall, gap 6; filled segments brass, empty line. Caption below |
| `ProgressSteps` | N segments, 4 px tall; done = brass, todo = line; "3 of 4" caption |
| `BottomSheet` | Surface bg, top radius 28, grab handle 40 × 5 `#3A3F49`; scrim `rgba(5,6,8,0.62)` |
| `Fab` | 60 × 60, radius 20, brass, `Plus` icon 26 onBrass, shadow `0 10 30 rgba(0,0,0,0.45)`, bottom-right 20/28 |
| `Banner` | `alertSoft` bg, radius 16, `TriangleAlert` icon in alert, 14 px text |
| `MaskedText` | Renders masks per Section 8.3 |

### 6.7 Screens (match the design canvas)

1. **Welcome** — logo (64) + wordmark (40) centred, tagline "The family tijori, now in your pocket.", buttons: primary "Create my vault", secondary "Restore from backup".
2. **Create master password** — `ProgressSteps` 1 of 4, title "Create a master password", body explaining it can't be reset, password input with show/hide, `StrengthBar` (zxcvbn score 0–4 → 0–4 segments) + feedback text, confirm field. Continue disabled until score ≥ 3 and both match. Show "Deriving key…" state (spinner on button) while Argon2 runs.
3. **Recovery key** — step 3 of 4 (step 2 is the calibration/derivation, shown as a short progress screen or merged into step 1 — your call, keep 4 steps visible). Title "Your recovery key"; body "If you ever forget your master password, this key is the only way back in. Nobody can reset it for you, not even Tijori." Key in a 2 × 3 grid of 4-char groups (`secret` font 26, each group on a raised tile). Caption "Write it on paper and keep it somewhere safe, like your real tijori at home." Alert banner "Don't photograph it or save it in Notes, Keep or WhatsApp." Checkbox "I've written it down and stored it safely". Continue (enabled only when checked). **No copy button** for the recovery key. Then a confirm step: ask for groups 2 and 5 to be typed back.
4. **Enable fingerprint** — step 4 of 4. Big fingerprint button, "Unlock with your fingerprint", "Skip for now" link. Hidden entirely if no strong biometric is enrolled.
5. **Lock** — logo + wordmark top third; centre: 136 px circular button, 2 px brass border, surface fill, two soft brass halo rings (8% and 4%), `Fingerprint` icon 60 px brass; "Touch to unlock" (heading) + "Use your fingerprint to open your vault" (muted). Bottom: secondary button "Use master password"; caption with lock icon showing why it locked ("Locked when the screen turned off" / "Locked after 30 seconds in the background" / "Your master password is needed every 7 days" / "Restarted — enter your master password"). Biometric prompt opens automatically on mount when allowed.
6. **Password unlock** — password field, primary "Unlock", "Use recovery key" link; wrong attempts show alert text + lockout countdown.
7. **Home** — header: small logo (30) + wordmark (24) left; right: `IconButton` Lock now, `IconButton` Settings. `SearchField`. Filter chips (All, Logins, Bank, Cards, IDs, UPI, Wi-Fi, Notes) horizontally scrollable. "FAVORITES" overline + 3-column grid of `FavoriteCard` (hide section when empty). "RECENT" overline (or "ALL ITEMS" when a chip other than All is active) + list of `ItemRow` sorted by `last_used_at` desc. `Fab` → TypePickerSheet. Empty state: logo, "Your tijori is empty", primary "Add your first item", secondary "Import from Google Keep".
8. **Search** — typing in `SearchField` filters live (debounce 80 ms) using FTS5 prefix query; results replace both sections. No results: "Nothing matches “{q}”".
9. **Type picker (bottom sheet)** — title "What are you saving?", subtitle "Pick a template. You can add your own fields to any of them." 2-column grid of 8 tiles (tile icon, name, one-line hint): Login "Websites and apps", Bank account "Account, IFSC, MPIN", Card "Debit and credit", UPI "UPI ID and PIN", ID document "Aadhaar, PAN, passport", Wi-Fi "Network and password", Secure note "Anything private", Custom "Your own fields" (dashed border).
10. **Item detail** — header: back `IconButton`; right: favorite star `IconButton` (filled brass when on), secondary "Edit" button. Hero: 60 px tile + title (28) + "{Type label} · edited {relative time}". One `Card` of `FieldRow`s in template order (empty fields hidden). Sensitive rows: masked + reveal + copy. Footer caption "Tap the eye, or press and hold a field, to reveal it". Overflow actions (in Edit screen): Move to trash, Duplicate, Password history (logins/bank).
11. **Item edit** — template form (react-hook-form + zod), sensitive inputs with show/hide, password fields have an inline "Generate" button that opens the generator as a sheet and fills the field. "+ Add field" → name, type (text / secret / number / date / multiline). Save (primary), discard confirm on back if dirty.
12. **Generator** — title "Generate password". Card: generated value in `secret` font 27, digits coloured brass, symbols `#8FB8FF`, letters text; `StrengthBar` + caption ("Very strong · 20 characters"). `SegmentedControl` Random | Passphrase. Length slider (8–64, default 20; passphrase: 3–10 words, default 5). Switches: Uppercase, Numbers, Symbols, Avoid look-alikes (`l 1 I O 0`). Bottom: secondary "New" (RefreshCw) + primary "Copy password" (or "Use this password" when opened from a form).
13. **Settings** — groups: Security (Auto-lock delay, Clipboard clear time, Fingerprint unlock, Change master password, Show recovery key → requires master password and regenerates it), Backup & move (→ Backup screen), Appearance (v1.1), About (version, "No internet permission" statement, open-source licences).
14. **Backup & move** — status card: `ShieldCheck` tile, "Last backup verified" + "12 days ago · 38 items · test-decrypted" (or "No backup yet" in alert colours), primary "Export encrypted backup", caption "One .tijori file, locked with your password. Safe to keep on a pendrive, a laptop or even Drive." List card: Restore from backup, Import from Google Keep, Backup reminder switch ("Every 30 days"). Danger button "Export as CSV — Unencrypted. Only for moving to another app." Footer: `WifiOff` "No internet permission · nothing leaves this phone".

---

## 7. Security architecture

### 7.1 Threat model

Defends against: a lost/stolen phone (locked or unlocked), other apps, `adb`/USB/cloud backups reading app files, screenshots/screen recording/recents thumbnails, clipboard leaks, shoulder surfing, offline brute force of a copied vault file. Out of scope: live malware on a rooted device while the vault is unlocked (detect root, warn only).

### 7.2 Key hierarchy

```text
master password ──Argon2id(salt_pw)──► KEK_pw ──AES-GCM unwrap──┐
recovery key   ──Argon2id(salt_rk)──► KEK_rk ──AES-GCM unwrap──┼──► VK (32 random bytes)
fingerprint    ──Android Keystore AES key (biometric-bound)────┘        │
                                                         HKDF-SHA256 ───┼──► DBK  (SQLCipher raw key)
                                                                        └──► FK   (field key)
```

- **VK** (vault key): 32 bytes from CSPRNG, generated once at vault creation, never stored unwrapped.
- **KDF:** Argon2id, v1.3 (0x13), hash length 32, salt 16 random bytes per slot.
  - Default params: `memoryKiB 65536, iterations 3, parallelism 2`.
  - **Calibration** at vault creation: time one derivation with defaults. If < 400 ms, double memory (max 262144 KiB) and retry until 400–1000 ms. If > 1500 ms, drop to `memoryKiB 32768, iterations 3` (floor; never lower). Store the chosen params in the header.
  - Always run on a background thread (quick-crypto async API); show a spinner.
- **Wrapping:** AES-256-GCM, 12-byte random nonce, 16-byte tag, AAD = UTF-8 `"tijori:vk:v1:" + slotName` (`password` | `recovery`). Stored as base64 `ciphertext||tag`.
- **Derived keys:** `HKDF-SHA256(ikm = VK, salt = 32 zero bytes, info = "tijori:db:v1", L = 32)` → DBK; `info = "tijori:field:v1"` → FK.
- **Recovery key:** 120 bits from CSPRNG, encoded as 24 chars of Crockford Base32 (alphabet `0123456789ABCDEFGHJKMNPQRSTVWXYZ`), displayed as 6 groups of 4. Input is normalised: uppercase, strip spaces/dashes, map `O→0`, `I→1`, `L→1`. KEK_rk = Argon2id over the 15 raw bytes (same params, own salt).
- **Biometric slot:** see `VaultKeystore` (Section 11.1). Key alias `tijori_bio_v1`, AES-256-GCM, user-auth required per use with `BIOMETRIC_STRONG`, invalidated on new enrollment, StrongBox when available. Stores `iv` + `wrappedVk` in the header.

### 7.3 Field encryption

Sensitive fields (template `sensitive: true` and any custom field of type `secret`) are encrypted individually with FK before being written into the item's JSON:

- Format: string `"v1:" + base64(nonce12 || ciphertext || tag16)`.
- AAD = UTF-8 `itemId + ":" + fieldKey` (prevents moving ciphertext between fields/items).
- List and search never decrypt fields. Decrypt only in `vault.revealField()` / `vault.copyField()`.

### 7.4 Database encryption

- Open op-sqlite with `encryptionKey = "x'" + hex(DBK) + "'"` (SQLCipher raw-key syntax, skips SQLCipher's own PBKDF2).
- **Self-check (mandatory):** immediately after opening run `PRAGMA cipher_version;`. If it returns no row/empty → throw `SQLCIPHER_MISSING` and refuse to continue (op-sqlite silently ignores the key when SQLCipher isn't compiled in).
- Add a unit/integration test that writes a known marker string into an item title, closes the DB, reads the raw file bytes, and asserts the marker is absent.
- Run `PRAGMA cipher_memory_security = ON;` if supported.

### 7.5 Session, locking, re-authentication

`src/services/session.ts` owns a single `KeyHolder { vk, fk, dbk: Uint8Array | null }`.

- `lock()` → `fill(0)` on all three, set to null, close DB, clear Zustand item caches, navigate to Lock.
- Lock triggers:
  - Screen off (`ScreenSecurity` emits `screenOff`) → immediate.
  - App backgrounded → after `prefs.autoLockSeconds` (0, 15, 30 default, 60, 300; "Immediately" = 0). Use a native-side timestamp (`SystemClock.elapsedRealtime`) on `AppState` change rather than a JS timer, so it holds if JS is paused.
  - "Lock now" button.
- **Password re-auth policy:** biometric unlock is refused (show password unlock) when any of: `now − lastPasswordUnlockAt > prefs.passwordReauthDays` (default 7), boot count changed since last password unlock (`DeviceIntegrity.getBootCount()`), biometric key invalidated, or biometrics disabled.
- **Brute-force throttle:** on a wrong password, increment `security.failedAttempts`; enforce `lockoutUntil = now + min(2^(n−3), 60) s` from the 4th failure. Reset on success. (The header is plaintext; this is a UI throttle — Argon2 cost is the real defence. Note this in `DECISIONS.md`.)
- Optional "erase after 10 failed attempts" is **v1.1** and off by default.

### 7.6 Android hardening

- `src/release/AndroidManifest.xml`:
  ```xml
  <manifest xmlns:android="http://schemas.android.com/apk/res/android"
            xmlns:tools="http://schemas.android.com/tools">
    <uses-permission android:name="android.permission.INTERNET" tools:node="remove"/>
  </manifest>
  ```
  Debug keeps INTERNET for Metro.
- `<application android:allowBackup="false" android:fullBackupContent="@xml/backup_rules" android:dataExtractionRules="@xml/data_extraction_rules" …>` with rules excluding `root`, `file`, `database`, `sharedpref`, `external` for both cloud-backup and device-transfer.
- `MainActivity.onCreate`: `window.setFlags(FLAG_SECURE, FLAG_SECURE)` before `super.onCreate`. Also `setRecentsScreenshotEnabled(false)` on API 33+.
- R8 enabled for release (`minifyEnabled true`, `shrinkResources true`) with keep rules required by RN, op-sqlite, quick-crypto, nitro.
- No `android:debuggable` in release; no `usesCleartextTraffic`.
- `DeviceIntegrity.isCompromised()` (root heuristics) → show a dismissible warning banner on Home; never block.

---

## 8. Data model

### 8.1 Files on disk (app internal storage only)

- `files/vault.json` — header (plaintext, below). Atomic write: write `vault.json.tmp` → fsync → rename.
- `databases/tijori.db` — SQLCipher DB.

### 8.2 Header schema (`src/core/header/header.ts`)

```ts
type B64 = string;
interface VaultHeader {
  format: 'tijori-vault';
  version: 1;
  createdAt: number;                         // epoch ms
  kdf: { alg: 'argon2id'; version: 19; memoryKiB: number; iterations: number; parallelism: number };
  slots: {
    password: { salt: B64; nonce: B64; wrappedVk: B64 };
    recovery: { salt: B64; nonce: B64; wrappedVk: B64 };
    biometric: { keyAlias: string; iv: B64; wrappedVk: B64; enabledAt: number } | null;
  };
  security: { failedAttempts: number; lockoutUntil: number; lastPasswordUnlockAt: number; lastPasswordBootCount: number };
  prefs: {
    autoLockSeconds: number;      // default 30
    clipboardClearSeconds: number;// default 30 (options 15/30/60/120)
    passwordReauthDays: number;   // default 7
    backupReminderDays: number | null; // default 30
  };
  lastBackupAt: number | null;
  lastBackupItemCount: number | null;
}
```

### 8.3 SQL schema (migration `001_init`)

```sql
CREATE TABLE items (
  id TEXT PRIMARY KEY,               -- UUID v7
  type TEXT NOT NULL,                -- login|bank|card|upi|id|wifi|note|custom
  title TEXT NOT NULL,
  subtitle TEXT,                     -- derived, non-secret, may contain masked values
  favorite INTEGER NOT NULL DEFAULT 0,
  folder_id TEXT,
  tags TEXT NOT NULL DEFAULT '',     -- space-separated, for FTS
  fields TEXT NOT NULL,              -- JSON: Field[] (sensitive values encrypted per 7.3)
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_used_at INTEGER,
  deleted_at INTEGER                 -- trash; purge after 30 days on unlock
);
CREATE INDEX idx_items_recent ON items(deleted_at, last_used_at DESC);
CREATE INDEX idx_items_type ON items(deleted_at, type);

CREATE TABLE folders (id TEXT PRIMARY KEY, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0);

CREATE TABLE field_history (
  item_id TEXT NOT NULL, field_key TEXT NOT NULL, value TEXT NOT NULL, changed_at INTEGER NOT NULL
); -- keep last 5 per (item_id, field_key); value encrypted like a field

CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);  -- schema_version etc.

CREATE VIRTUAL TABLE items_fts USING fts5(title, subtitle, tags, content='items', content_rowid='rowid', tokenize='unicode61 remove_diacritics 2');
-- + AFTER INSERT/UPDATE/DELETE triggers to keep items_fts in sync
```

Search: `SELECT … FROM items_fts JOIN items … WHERE items_fts MATCH ? AND deleted_at IS NULL` with each user token turned into `"token"*` (escape quotes). Secrets are never indexed.

### 8.4 Item types and templates (`src/features/vault/templates.ts`)

```ts
type FieldKind = 'text' | 'secret' | 'number' | 'date' | 'multiline' | 'url' | 'email' | 'enum';
interface FieldDef { key: string; label: string; kind: FieldKind; sensitive: boolean; options?: string[]; validate?: ZodType; mask?: MaskRule; primaryCopy?: boolean }
interface Field { key: string; label: string; kind: FieldKind; sensitive: boolean; value: string; custom?: boolean }
```

| Type | Fields in order (**bold** = sensitive; ★ = copied by the list's copy button) |
|---|---|
| login | title, username (email/text), **password** ★, website (url), **2FA backup codes** (multiline), notes (multiline) |
| bank | title, bank name, account holder, **account number** ★ (mask last 4), IFSC (uppercase; `^[A-Z]{4}0[A-Z0-9]{6}$`), branch, account type (Savings/Current/Salary/NRE/NRO/Other), net banking user ID, **net banking password**, **MPIN** (digits), notes |
| card | title, name on card, **card number** ★ (Luhn check, groups of 4, mask last 4), expiry (MM/YY), **CVV** (3–4 digits), **PIN**, issuer, network (Visa/Mastercard/RuPay/Amex/Diners/Other), notes |
| upi | title, UPI ID ★ (`^[\w.\-]{2,}@[A-Za-z]{2,}$`), app, **UPI PIN**, linked account, notes |
| id | title, document type (Aadhaar/PAN/Passport/Driving licence/Voter ID/Other), **number** ★ (validation by type: Aadhaar 12 digits; PAN `^[A-Z]{5}[0-9]{4}[A-Z]$`; Passport `^[A-Z][0-9]{7}$`), name on document, date of birth, issue date, expiry date, notes |
| wifi | title, network name (SSID), **password** ★, security (WPA3/WPA2/WEP/Open), notes |
| note | title, **body** ★ (multiline) |
| custom | title + user-defined fields |

Validation failures are warnings (yellow text under the field), never blockers — people store odd formats.

**Subtitle derivation** (stored in `subtitle`, never decrypted data except masks computed at save time from plaintext in memory):
- login → username
- bank → `"•••• " + last4(accountNumber) + " · " + IFSC`
- card → `"•••• " + last4 + " · exp " + expiry`
- upi → UPI ID
- id → masked number: Aadhaar `"•••• •••• " + last4`; PAN `first5 + "••••" + last1`; others `"•••• " + last4`
- wifi → `security + " · tap to copy password"`
- note → first 40 chars of the title only (never body)

**Masks in Detail:** sensitive values render as 12 bullets (`••••••••••••`) unless a mask rule applies (account/card/ID as above, MPIN/PIN/CVV as bullets matching length ≤ 6).

---

## 9. Feature behaviour

### 9.1 Copy

- `vault.copyField(itemId, fieldKey)` → decrypt → `SecureClipboard.copy(value, prefs.clipboardClearSeconds, isSensitive)` → update `last_used_at` → haptic → toast.
- Non-sensitive fields copy too (no sensitive flag, same auto-clear).
- Card numbers copy without spaces; IFSC/PAN uppercase.

### 9.2 Reveal

Eye toggle reveals until toggled, the screen blurs, or 30 s pass. Press-and-hold reveals only while held. Revealed value uses the `secret` font; card numbers shown in groups of 4.

### 9.3 Trash

Delete = soft delete (`deleted_at`). "Recently deleted" list in Settings (v1.1 UI; data model in v1). Purge items older than 30 days on each unlock.

### 9.4 Password generator (`generator.ts`, pure)

- Random: CSPRNG via `randomBytes`, rejection sampling (no modulo bias). Charsets: lower always on; upper, digits, symbols `!@#$%^&*-_=+?` toggles; ensure ≥ 1 char from each enabled set. Look-alike exclusion removes `l 1 I O 0 o`.
- Passphrase: bundled EFF large wordlist (7,776 words, CC BY 3.0 US — include the attribution in About), words separated by `-`, one word capitalised, one digit appended.
- Strength: zxcvbn score + entropy estimate; caption maps score 4 → "Very strong", 3 → "Strong", 2 → "Fair", 0–1 → "Weak".

### 9.5 Backup reminder

On unlock, if `backupReminderDays` set and `now − lastBackupAt > days` (or never and vault has ≥ 5 items), show a dismissible card at the top of Home: "Back up your tijori — last backup {n} days ago" with "Back up now". No OS notifications in v1 (avoids POST_NOTIFICATIONS permission).

---

## 10. Backup, restore and import

### 10.1 `.tijori` encrypted backup (`src/core/formats/tijoriBackup.ts`)

File (UTF-8 JSON, MIME `application/octet-stream`, extension `.tijori`, name `tijori-backup-YYYY-MM-DD.tijori`):

```json
{
  "format": "tijori-backup",
  "version": 1,
  "createdAt": "2026-12-01T10:00:00Z",
  "app": "1.0.0",
  "kdf": { "alg": "argon2id", "version": 19, "memoryKiB": 65536, "iterations": 3, "parallelism": 2, "salt": "<b64>" },
  "cipher": { "alg": "aes-256-gcm", "nonce": "<b64>" },
  "payload": "<b64 ciphertext||tag>"
}
```

- AAD = canonical JSON of every top-level key except `payload` (sorted keys, no whitespace). Any edit to the header → decryption fails.
- Plaintext payload (JSON, then gzip if a zlib implementation is available without network; otherwise raw):
  ```ts
  { items: Array<ItemPlain>, folders: Folder[], exportedAt: string, itemCount: number, sha256: string }
  ```
  where `ItemPlain` has **all fields decrypted** (the backup has its own key) and `sha256` is over the canonical JSON of `items`.
- Backup password: defaults to the master password (user re-enters it); option "Use a different password" with strength check.
- Flow: re-enter password → build payload → encrypt → `SafDocuments.createDocument(suggestedName)` → stream write → **reopen and test-decrypt** → show "Backup verified · N items" → update `lastBackupAt`, `lastBackupItemCount`.

### 10.2 Restore

- Entry points: Welcome screen (new vault) and Backup screen (existing vault).
- `SafDocuments.openDocument(['*/*'])` → parse → ask backup password → decrypt → verify sha256 + count.
- New vault: run onboarding password + recovery steps first (the restored vault gets fresh VK/keys), then insert items.
- Existing vault: choose **Merge** (skip exact duplicates by type+title+primary field hash; on conflict keep both, suffix " (restored)") or **Replace** (confirm with master password; wipes items first).

### 10.3 CSV (v1.1, but write the parser/serializer in v1 behind a flag)

Bitwarden-compatible columns: `folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp`. Non-login types export as `type=note` with fields serialised into `fields` as `Label: value` lines. Export requires master password + a red confirmation sheet.

### 10.4 Google Keep import (`keepTakeout.ts` + `heuristics.ts`)

- User exports Keep via Google Takeout and copies the unzipped `Takeout/Keep/` folder to the phone. Use `SafDocuments.openDocumentTree()` and list `*.json` files (ignore `.html`).
- Keep JSON fields used: `title`, `textContent`, `listContent[] {text, isChecked}`, `isTrashed`, `isArchived`, `labels[].name`, `userEditedTimestampUsec`. Skip trashed notes by default.
- Heuristic type suggestion per note (show confidence; user always confirms):
  - Lines like `user(name)?:`, `id:`, `email:` + `pass(word)?:`/`pwd:` → login.
  - 9–18 digit number + IFSC pattern → bank. Luhn-valid 13–19 digits → card. `@upi`-style handle → upi. 12-digit with spaces in 4s → Aadhaar; PAN pattern → id. "wifi"/"ssid" → wifi. Else → secure note (whole text as body).
- Wizard UI: one note per screen — original text on top (monospace, scrollable), suggested item below (editable form), actions: "Save as suggested", "Save as secure note", "Skip". Progress "12 of 37". Summary at end.
- **Final screen (mandatory):** "Now remove the plaintext copies" checklist: delete these notes in Keep, empty Keep's trash, delete the Takeout zip and folder from phone/laptop/Drive. The app cannot do this for the user; say so.

---

## 11. Native modules (Kotlin TurboModules)

All five modules are app-level TurboModules registered through one `TijoriPackage` (`BaseReactPackage`). TS specs live in `src/native/Native<Name>.ts` and use `TurboModuleRegistry.getEnforcing<Spec>('<Name>')`. Bytes cross the bridge as base64 strings (TurboModules don't pass `ArrayBuffer`); decode to `Uint8Array` immediately on the JS side. Every method returns a Promise and rejects with a stable error `code` string.

### 11.1 `VaultKeystore`

```ts
export interface Spec extends TurboModule {
  getBiometricStatus(): Promise<'available' | 'none_enrolled' | 'no_hardware' | 'unavailable'>;
  createKey(alias: string): Promise<{ strongBox: boolean }>;
  deleteKey(alias: string): Promise<void>;
  encrypt(alias: string, plaintextB64: string, prompt: PromptText): Promise<{ ivB64: string; ciphertextB64: string }>;
  decrypt(alias: string, ivB64: string, ciphertextB64: string, prompt: PromptText): Promise<string>; // plaintext b64
}
type PromptText = { title: string; subtitle?: string; negative: string };
```

Implementation notes:
- `KeyGenParameterSpec.Builder(alias, PURPOSE_ENCRYPT or PURPOSE_DECRYPT)`, `BLOCK_MODE_GCM`, `ENCRYPTION_PADDING_NONE`, key size 256, `setUserAuthenticationRequired(true)`, API 30+: `setUserAuthenticationParameters(0, AUTH_BIOMETRIC_STRONG)`; API 28–29: `setUserAuthenticationValidityDurationSeconds(-1)`. `setInvalidatedByBiometricEnrollment(true)`. Try `setIsStrongBoxBacked(true)`, catch `StrongBoxUnavailableException` → retry without.
- Use `androidx.biometric.BiometricPrompt` with `CryptoObject(cipher)`; authenticators `BIOMETRIC_STRONG` only (no device credential — the master password is the fallback). Run on the current `FragmentActivity` (`reactApplicationContext.currentActivity`); `MainActivity` must extend `ReactActivity` (which is a `FragmentActivity`).
- Error codes: `CANCELLED`, `LOCKOUT`, `LOCKOUT_PERMANENT`, `KEY_INVALIDATED` (from `KeyPermanentlyInvalidatedException`), `NO_ACTIVITY`, `NOT_AVAILABLE`, `FAILED`.
- On `KEY_INVALIDATED` the JS side deletes the biometric slot, shows "Fingerprints changed — enter your master password", and offers to re-enable after unlock.

### 11.2 `SecureClipboard`

```ts
copy(text: string, clearAfterSeconds: number, sensitive: boolean): Promise<void>;
clearNow(): Promise<void>;
```
- `ClipData.newPlainText("tijori", text)`; API 33+: `clip.description.extras = PersistableBundle().apply { putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true) }` when `sensitive`.
- Schedule clear with `Handler(Looper.getMainLooper()).postDelayed`. Also enqueue a `OneTimeWorkRequest` (WorkManager) with the same delay as a backup in case the process dies; cancel it if the handler fires first.
- At clear time: if the app is in the foreground, clear only if the primary clip's label is `"tijori"` and its timestamp (API 26+ `ClipDescription.getTimestamp()`) matches the one we set. If in the background (Android blocks reading the clipboard there), call `clearPrimaryClip()` unconditionally. Document this trade-off in `DECISIONS.md`.

### 11.3 `ScreenSecurity`

```ts
setSecure(enabled: boolean): Promise<void>;           // default true; never disabled in release
getElapsedRealtime(): Promise<number>;                 // ms since boot, for auto-lock timing
addListener(eventName: string): void; removeListeners(count: number): void; // events: 'screenOff'
```
Registers a `BroadcastReceiver` for `ACTION_SCREEN_OFF` while the app process lives and emits `screenOff` via `RCTDeviceEventEmitter`.

### 11.4 `SafDocuments`

```ts
createDocument(suggestedName: string, mimeType: string): Promise<string>;   // returns content:// URI or rejects 'CANCELLED'
writeText(uri: string, text: string): Promise<void>;
openDocument(mimeTypes: string[]): Promise<{ uri: string; name: string; size: number }>;
readText(uri: string, maxBytes: number): Promise<string>;                    // reject 'TOO_LARGE' above maxBytes (default 50 MB)
openDocumentTree(): Promise<string>;                                         // tree URI
listFiles(treeUri: string, extension: string): Promise<Array<{ uri: string; name: string; size: number }>>;
```
Use `ActivityResultLauncher`-equivalents via `ActivityEventListener` (`ACTION_CREATE_DOCUMENT`, `ACTION_OPEN_DOCUMENT`, `ACTION_OPEN_DOCUMENT_TREE`). Use `DocumentFile` for tree listing. No storage permissions requested.

### 11.5 `DeviceIntegrity`

```ts
getBootCount(): Promise<number>;    // Settings.Global.BOOT_COUNT
isCompromised(): Promise<{ rooted: boolean; debuggerAttached: boolean; emulator: boolean }>;
```
Root heuristics: `su` binary in common paths, `test-keys` in `Build.TAGS`, known root-manager packages. Warning only.

---

## 12. Crypto module API (`src/core/crypto/`)

Write against an interface so tests can run in Node:

```ts
export interface CryptoProvider {
  randomBytes(n: number): Uint8Array;
  argon2id(password: Uint8Array, salt: Uint8Array, p: KdfParams): Promise<Uint8Array>; // 32 bytes
  aesGcmEncrypt(key: Uint8Array, nonce: Uint8Array, plaintext: Uint8Array, aad: Uint8Array): Uint8Array; // ct||tag
  aesGcmDecrypt(key: Uint8Array, nonce: Uint8Array, ctAndTag: Uint8Array, aad: Uint8Array): Uint8Array;   // throws AUTH_FAILED
  hkdfSha256(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, len: number): Uint8Array;
  sha256(data: Uint8Array): Uint8Array;
}
```

- App: `quickCryptoProvider.ts` (react-native-quick-crypto).
- Tests: `src/test/nodeCryptoProvider.ts` (Node `crypto` for AES-GCM/HKDF/SHA-256, `@noble/hashes/argon2` for Argon2id).
- `keys.ts` exposes: `createVault(password) → { header, vk, recoveryKey }`, `unlockWithPassword(header, password) → vk`, `unlockWithRecovery(header, rk) → vk`, `rewrapPassword(header, vk, newPassword)`, `deriveSubkeys(vk) → { dbk, fk }`, `encryptField(fk, itemId, key, value)`, `decryptField(...)`.
- Password input: UTF-8 bytes after NFKC normalisation.
- Constant-time compare for any secret comparison.
- A dev-only "Crypto self-test" screen (hidden behind 7 taps on the version in About, debug builds only) runs the same vectors on-device to prove the app provider matches the test provider.

---

## 13. State & navigation

- Stacks: `OnboardingStack` (no vault yet) → `LockStack` (vault exists, locked) → `AppStack` (unlocked). `LockGate` at the root picks the stack from `header exists` + `session.isUnlocked`.
- AppStack screens: Home, ItemDetail, ItemEdit, Generator (also presented as a modal from ItemEdit), Settings, SecuritySettings, ChangePassword, Backup, ExportFlow, RestoreFlow, KeepImportWizard. TypePicker is a bottom sheet on Home.
- Zustand stores: `useSession` (status, lockReason), `useVaultList` (item summaries only: id, type, title, subtitle, favorite, last_used_at — never field values), `useSettings` (mirrors header prefs).
- Decrypted field values live only in component state of Detail/Edit and are cleared on unmount and on lock.

---

## 14. Phases and gates

Each gate is a checklist. All items must pass before moving on.

### Phase 1 — Scaffold, design system, hardening
Tasks: init project (Section 4); folder structure; lint/format/test tooling; fonts; `tokens.ts`; all Section 6.6 components with a dev-only **Storybook-lite screen** listing every component; Logo + adaptive launcher icon + splash; navigation skeleton with placeholder screens; `MainActivity` FLAG_SECURE; manifest hardening (7.6); `TijoriPackage` with empty module stubs.
Gate:
- [ ] `npx tsc --noEmit`, `npm run lint`, `npm test` pass.
- [ ] Debug build runs; component gallery matches the design tokens.
- [ ] `./gradlew assembleRelease` succeeds; `aapt dump permissions app-release.apk` shows **no INTERNET**.
- [ ] Screenshot attempt shows black; recents thumbnail is blank.

### Phase 2 — Crypto core and header
Tasks: `CryptoProvider` + both implementations; `kdf.ts` with calibration; `aead.ts`; `keys.ts`; `recoveryKey.ts` (generate, format, normalise, parse); `encoding.ts` (base64, hex, Crockford, UTF-8/NFKC); `header.ts` (types, validation with zod, atomic read/write).
Gate:
- [ ] Argon2id matches RFC 9106 test vector; AES-256-GCM matches NIST vectors; HKDF matches RFC 5869 vectors.
- [ ] Round trips: create vault → unlock with password → unlock with recovery key → same VK.
- [ ] Wrong password / wrong recovery key / tampered header field each throw `AUTH_FAILED`.
- [ ] Field encryption: swapping ciphertext between two fields fails (AAD).
- [ ] On-device crypto self-test passes on a physical phone; Argon2 calibration lands in 400–1000 ms (log the result to `DECISIONS.md`, not to console).

### Phase 3 — Encrypted database
Tasks: op-sqlite with SQLCipher + FTS5; `open.ts` with raw key + `cipher_version` self-check; migrations runner using `meta.schema_version`; repositories; FTS triggers; trash purge.
Gate:
- [ ] Self-check throws when built without the SQLCipher flag (verify once by toggling the flag, then restore it).
- [ ] Marker-string test: raw DB file contains no plaintext title.
- [ ] Opening with a wrong key fails cleanly.
- [ ] CRUD + FTS prefix search tests pass; 1,000 seeded items search in < 50 ms on device.

### Phase 4 — Session, onboarding, lock
Tasks: `ScreenSecurity`, `VaultKeystore`, `DeviceIntegrity` native modules; `session.ts`; onboarding screens 1–4; Lock + Password unlock; auto-lock; re-auth policy; throttle; Settings › Security (auto-lock, fingerprint toggle, change master password, show/regenerate recovery key).
Gate:
- [ ] Fresh install → create vault → recovery key confirm → enable fingerprint → Home.
- [ ] Kill app → reopen → fingerprint unlocks; "Use master password" works; recovery key unlock works.
- [ ] Screen off → locked instantly; background 30 s → locked; reboot → master password required; 8 days later (simulate via clock injection) → master password required.
- [ ] Enrolling a new fingerprint → `KEY_INVALIDATED` handled → master password → re-enable works.
- [ ] Change master password: old password fails, new works, items intact (only re-wrap, no re-encryption).
- [ ] Keys zero-filled on lock (unit test on `KeyHolder`).

### Phase 5 — Vault UI
Tasks: templates; Home (search, chips, favorites, recent, empty state, FAB); TypePicker sheet; ItemEdit with validation, custom fields, generator integration; ItemDetail with reveal/copy; `SecureClipboard` module + CopyButton/CopyToast; Generator screen; field history; root warning banner.
Gate:
- [ ] Add one item of every type; values persist across lock/unlock.
- [ ] List and search never decrypt fields (spy test on `decryptField`).
- [ ] Copy: toast counts down; clipboard cleared at timeout in foreground and after backgrounding; sensitive flag set on API 33+ (keyboard clipboard preview hidden).
- [ ] Reveal: eye toggle and press-and-hold both work; auto-hide after 30 s.
- [ ] Generator: no modulo bias (statistical unit test over 100k chars), each enabled set present, look-alike exclusion honoured.
- [ ] TalkBack labels on every icon button; text scales to 200% without clipping on Home and Detail.
- [ ] Cold start → unlocked Home < 1.5 s on the target phone (excluding the biometric prompt).

### Phase 6 — Backup, restore, Keep import
Tasks: `SafDocuments` module; `tijoriBackup.ts`; Export flow with verify; Restore (new + existing, merge/replace); Keep Takeout parser, heuristics, wizard, cleanup checklist; CSV serializer/parser behind a feature flag; backup reminder card.
Gate:
- [ ] Export → uninstall → reinstall → restore → every item and field identical (deep-equal test on decrypted data).
- [ ] Tampered backup (one byte flipped in payload, or a header value edited) → clear error, nothing imported.
- [ ] Wrong backup password → clear error, retry allowed.
- [ ] Keep fixtures (at least 10 sample Takeout JSON notes covering each heuristic) produce the expected suggestions.
- [ ] **Restore verified on a second physical phone.**

### Phase 7 — Hardening and release
Tasks: run the full checklist (Section 15); Maestro flows; R8/ProGuard rules; release signing config (keystore file and passwords **not** committed — read from `~/.gradle/gradle.properties`); `About` screen with licences; app version 1.0.0.
Gate: every item in Section 15 ticked.

### Backlog (v1.1+)
Light theme · trash UI · folders & tags UI · CSV export/import UI · weak/reused password report · erase-after-N-attempts · raise Argon2 params from Settings · home-screen widget · Android Autofill service · phone-to-phone transfer via QR · iOS.

---

## 15. Release checklist

**Crypto & data**
- [ ] All Phase 2/3 vector and tamper tests green.
- [ ] `adb shell run-as app.tijori` (debug) → pull `tijori.db` → `strings` shows no item titles or field values.
- [ ] Export → wipe → import on another phone restores everything.
- [ ] Killing the app during save and during export leaves a readable vault (header atomic write, DB transactions).

**Device & OS**
- [ ] Release APK has no INTERNET permission; `usesCleartextTraffic` absent.
- [ ] FLAG_SECURE: screenshots/recordings black, recents blank.
- [ ] Clipboard cleared on timer; sensitive flag on API 33+.
- [ ] New fingerprint enrollment disables biometric unlock.
- [ ] Screen-off and background auto-lock; reboot and 7-day password re-auth.
- [ ] `adb backup` and Android cloud backup contain no vault data.

**Quality**
- [ ] Maestro flows pass: onboarding, add login, copy password, lock/unlock, export, restore, Keep import.
- [ ] No `console.*` in `src/` (lint), no network APIs referenced (grep `fetch(`, `XMLHttpRequest`, `WebSocket`).
- [ ] `npm audit --omit=dev` reviewed; licences of bundled fonts and wordlist included in About.
- [ ] Tested on at least: one Android 14+ phone with StrongBox, one Android 9–11 phone.

---

## 16. Copy (UI strings)

Keep all strings in `src/app/strings.ts` (English only for v1, structure ready for Hindi later). Tone: short, warm, plain; no exclamation marks; never blame the user.

Key strings: "The family tijori, now in your pocket." · "Create my vault" · "Restore from backup" · "Create a master password" · "This is the only password you'll need to remember. Nobody can reset it." · "Your recovery key" · "I've written it down and stored it safely" · "Touch to unlock" · "Use master password" · "Use recovery key" · "That's not it. Try again." · "Too many tries. Wait {n}s." · "Search logins, banks, IDs…" · "What are you saving?" · "{Label} copied · clears in {n}s" · "Tap the eye, or press and hold a field, to reveal it" · "Back up your tijori" · "Backup verified · {n} items" · "Now remove the plaintext copies" · "No internet permission · nothing leaves this phone".

---

## 17. Things you must not do

- Don't store anything in AsyncStorage, SharedPreferences (except what Android itself writes), or files other than the two in Section 8.1.
- Don't put secrets in navigation params, Zustand stores, logs, error messages, or crash dialogs.
- Don't add "forgot password" flows that imply recovery without the recovery key.
- Don't request storage, notification, camera, or network permissions.
- Don't disable FLAG_SECURE, even in debug, without an explicit dev toggle that compiles out of release.
- Don't weaken KDF parameters below the floor in 7.2 for speed.
