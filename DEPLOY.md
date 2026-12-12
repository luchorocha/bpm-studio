# Deployment Guide

This guide covers how to deploy and run **debug/developer** and **release/production** builds of BPM Studio for **Web/PWA**, **Android**, and **iOS**.

See [`BUILD.md`](./BUILD.md) for prerequisite tooling and build commands.

---

## 1. Web / PWA

### Developer / Local Staging Verification

1. Build and serve the production bundle locally:
   ```bash
   npm run build && npm run preview -- --port 4173
   ```
2. Open `http://localhost:4173` in Chrome/Edge (or Safari on iOS).
3. Wait for the **"Offline ready"** banner to confirm the Workbox Service Worker (`dist/sw.js`) has precached all chunks, workers, worklets, and icons.
4. Test offline behavior in DevTools (**Network > Offline**) and reload.

### Production Hosting

BPM Studio is a pure client-side static PWA with no backend or SSR requirements:

1. Generate the production output:
   ```bash
   npm run build
   ```
2. Deploy the contents of `dist/` to any static host or CDN (e.g., Cloudflare Pages, Netlify, Vercel, GitHub Pages, Nginx, S3 + CloudFront).
3. **Host requirements**:
   - **HTTPS required**: `navigator.mediaDevices.getUserMedia()` (Live BPM Detector) and Service Workers require a secure context (`https://` or `localhost`).
   - **SPA fallback**: Configure unknown routes to fall back to `/index.html` (matching `workbox.navigateFallback: '/index.html'` in `vite.config.ts`).
   - **Cache headers**: Serve `sw.js` and `index.html` with `Cache-Control: no-cache` (or short max-age) so browsers detect new Workbox updates promptly, while hashed files in `dist/assets/` can be cached long-term.

---

## 2. Android

### Debug / Developer Install (USB / Emulator)

Connect an Android device with **USB debugging** enabled (or start an emulator), then run:

```bash
# Install existing debug APK and launch com.bpmstudio.app/.MainActivity
npm run native:android:run
```

To rebuild the debug APK before installing and launching:

```bash
npm run native:android:run -- --build
```

Optional flags supported by `scripts/android-run.sh`:
- `-b`, `--build`: Rebuild via `npm run native:android:apk` before installing.
- `-s`, `--serial <id>`: Target a specific device serial when multiple devices are connected (or set `ANDROID_SERIAL`).

### Release / Production Distribution

1. **Bump app version** in `android/app/build.gradle`:
   - Increment `versionCode` (integer, required by Google Play for every upload).
   - Update `versionName` (e.g. `"1.1.0"`).
2. **Build and sign** the release artifact (`APK` or `AAB`) as documented in [`BUILD.md`](./BUILD.md).
3. **Verify the APK signature** (for APK releases):
   ```bash
   apksigner verify --print-certs android/app/build/outputs/apk/release/app-release-signed.apk
   ```
4. **Smoke-test the R8-minified release build** on a physical device before publishing:
   ```bash
   adb install -r android/app/build/outputs/apk/release/app-release-signed.apk
   adb shell am start -n com.bpmstudio.app/.MainActivity
   ```
   Confirm all four modules load, microphone permission works in Live Detector, and audio playback/metronome timing work cleanly.
5. **Publish**:
   - Upload the signed `.aab` to **Google Play Console** (Internal testing → Closed/Open testing → Production), or distribute the signed `.apk` directly for sideloading.

---

## 3. iOS

### Developer Device Run (`xtool` on Linux)

With an iOS device connected and configured for `xtool`:

```bash
npm run native:ios:xtool:run
```

This builds `dist/`, syncs web assets into `ios-xtool/Resources/WebApp`, signs, installs, and launches the app on the connected device. Pass `-- --no-web-build` to reuse an existing `dist/`.

### Production Distribution (TestFlight / App Store)

1. Sync the production web bundle into the Xcode project:
   ```bash
   npm run native:ios
   ```
2. In Xcode (`ios/App/App.xcworkspace`):
   - Update **Version** and **Build** number.
   - Select your Apple Developer **Team** and distribution signing profile.
   - Run **Product > Archive**, then use the **Organizer** window to upload to **App Store Connect** / **TestFlight**.
