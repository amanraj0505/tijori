# Tijori

*The family tijori, now in your pocket.*

An offline, encrypted password and personal-ID vault for Android, built from `TIJORI_SPEC.md`. It has no INTERNET permission in release, no account and no cloud.

## Requirements

- Node **22** (`nvm use`, from `.nvmrc`), JDK 17, Android SDK 37 with NDK 27.1.12297006.
- If Gradle fails with `PKIX path building failed`, your network does TLS inspection. Add the proxy's root CA to a Java truststore and pass it with `JAVA_TOOL_OPTIONS="-Djavax.net.ssl.trustStore=… -Djavax.net.ssl.trustStorePassword=…"`. Use `--max-workers=2` if the proxy drops parallel TLS handshakes.

## Build and run

```bash
nvm use && npm install
npx react-native run-android                       # debug build with Metro
cd android && ./gradlew assembleRelease            # release APK (R8, no INTERNET)
$ANDROID_HOME/build-tools/37.0.0/aapt dump permissions app/build/outputs/apk/release/app-release.apk
```

Release signing: put `TIJORI_UPLOAD_STORE_FILE`, `TIJORI_UPLOAD_STORE_PASSWORD`, `TIJORI_UPLOAD_KEY_ALIAS` and `TIJORI_UPLOAD_KEY_PASSWORD` in `~/.gradle/gradle.properties`. Never commit them. Without them the release APK is signed with the debug key and Gradle warns you.

## Checks

```bash
npx tsc --noEmit && npm run lint && npm test      # types, lint (no console / no network APIs), 129 unit tests
maestro test e2e/                                  # end-to-end flows (device with the debug build installed)
```

On a device, open the debug build and go to **About**. Tap the version 7 times to open the **Crypto self-test**. It runs:

- the RFC 9106, NIST GCM, RFC 5869 and SHA-256 test vectors on the react-native-quick-crypto provider;
- Argon2 calibration timing;
- the SQLCipher checks: `cipher_version`, a raw-file marker search and a wrong-key open;
- an FTS5 search over 1,000 seeded items.

It also has a +8-day clock toggle for testing the re-auth policy, and a debug-only FLAG_SECURE switch.

## Layout

`src/core` (crypto, db, header, formats) and `src/services` (session, vault, backup, autoLock) hold all the security code. Screens in `src/features` call services only. `src/ui` holds the design system; the dev gallery lives at About › Component gallery. The Kotlin TurboModules are in `android/app/src/main/java/app/tijori`.

See `DECISIONS.md` for every place the implementation had to make a call.
