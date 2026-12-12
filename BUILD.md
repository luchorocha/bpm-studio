# Build Guide

This guide covers how to create **debug/developer** and **release/production** builds for BPM Studio across **Web/PWA**, **Android**, and **iOS**.

## Prerequisites

- **All platforms**: Node.js and `npm` (`npm install`).
- **Android**:
  - JDK 25 (configured in `android/gradle/gradle-daemon-jvm.properties`)
  - Android SDK (`android/local.properties` `sdk.dir`, e.g. `platforms/android-37.0` and `build-tools/36.0.0`)
  - Gradle Wrapper (`android/gradlew`, Gradle `9.8.2`)
- **iOS (Linux via xtool)**: [`xtool`](https://xtool.sh) on `PATH` (uses `ios-xtool/`).
- **iOS (macOS via Xcode)**: Xcode and CocoaPods/Swift Package Manager (uses `ios/`).

Before creating any build, run the verification checks:

```bash
npm run typecheck
npm test
```

---

## 1. Web / PWA

### Debug / Developer Build

Start the Vite development server with hot module replacement:

```bash
npm run dev
```

- Serves at `http://localhost:5173`.
- Service Worker generation is disabled in dev mode (`devOptions.enabled: false` in `vite.config.ts`) so edits reload immediately without stale caches.

### Release / Production Build

Compile TypeScript and bundle the production PWA into `dist/`:

```bash
npm run build
```

- Runs `tsc --noEmit && vite build`.
- Outputs hashed JS/CSS chunks, `dist/manifest.webmanifest`, Workbox runtime, and `dist/sw.js` (precaching app shell, `analyzer.worker`, `public/worklets/onset-processor.js`, and icons).
- Preview the production output locally:
  ```bash
  npm run preview -- --port 4173
  ```

---

## 2. Android

Capacitor wraps the `dist/` web bundle inside `android/` (`applicationId: com.bpmstudio.app`).

### Debug / Developer Build

Build a debug APK from the CLI (without opening Android Studio):

```bash
npm run native:android:apk
```

This runs:
1. `npm run build` (`dist/`)
2. `cap sync android` (copies `dist/` to `android/app/src/main/assets/public`)
3. `cd android && ./gradlew assembleDebug`

- **Output**: `android/app/build/outputs/apk/debug/app-debug.apk` (automatically signed with the Android debug keystore).
- To open the project in Android Studio instead: `npm run native:android`.

### Release / Production Build

Release builds enable R8/ProGuard shrinking (`minifyEnabled true` in `android/app/build.gradle`) and require a signing keystore.

1. **Create a release keystore** (one-time setup; keep `.jks`/`.keystore` files outside version control):
   ```bash
   keytool -genkey -v \
     -keystore bpm-studio-release.jks \
     -keyalg RSA -keysize 2048 -validity 10000 \
     -alias bpm-studio
   ```

2. **Build and sign a Release APK** (for direct distribution or device testing):
   ```bash
   npm run build && npx cap sync android
   npx cap build android \
     --androidreleasetype APK \
     --keystorepath /absolute/path/to/bpm-studio-release.jks \
     --keystorepass "<store-password>" \
     --keystorealias bpm-studio \
     --keystorealiaspass "<key-password>" \
     --signing-type apksigner
   ```
   - **Output**: `android/app/build/outputs/apk/release/app-release-signed.apk`

3. **Build and sign a Release AAB** (for Google Play Store):
   ```bash
   npm run build && npx cap sync android
   npx cap build android \
     --androidreleasetype AAB \
     --keystorepath /absolute/path/to/bpm-studio-release.jks \
     --keystorepass "<store-password>" \
     --keystorealias bpm-studio \
     --keystorealiaspass "<key-password>" \
     --signing-type apksigner
   ```

---

## 3. iOS

### Linux (`xtool` wrapper in `ios-xtool/`)

Build the web bundle, sync it into `ios-xtool/Resources/WebApp`, and compile with `xtool`:

```bash
# Developer app bundle -> ios-xtool/xtool/bpm_studio.app
npm run native:ios:xtool:build

# Packaged IPA -> ios-xtool/xtool/bpm_studio.ipa
npm run native:ios:xtool:ipa
```

Pass `-- --no-web-build` to reuse an existing `dist/` directory without re-running `npm run build`.

### macOS (Xcode wrapper in `ios/`)

Sync `dist/` into the Capacitor iOS project and open Xcode:

```bash
npm run native:ios
```

Use **Product > Build** for developer builds or **Product > Archive** for release/distribution builds.
