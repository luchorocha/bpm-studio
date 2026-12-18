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

### GitHub Pages (Automated)

The repository includes [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml).
Every push to `main` and each manual workflow run builds and deploys `dist/` to GitHub Pages.
The workflow runs the type-check and test suite before deploying. It sets `GITHUB_PAGES=true`
so Vite emits project-relative asset, PWA manifest, and offline navigation paths for
`https://luchorocha.github.io/bpm-studio/`; local and native builds continue to use `/`.

#### One-time repository setup

1. Push the workflow to the repository's `main` branch.
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**. Do not select
   **Deploy from a branch**; the workflow publishes the built artifact.
4. Open **Actions → Deploy to GitHub Pages** and confirm the first workflow run succeeds.
   The deployed site URL is shown in the `github-pages` environment and in the Pages
   settings. On this repository it is `https://luchorocha.github.io/bpm-studio/`.

The workflow uses the repository's `GITHUB_TOKEN` with only `contents: read`, `pages: write`,
and `id-token: write` permissions. No personal access token or deployment secret is required.

#### Deploying future changes

1. Make and test the change locally:
   ```bash
   npm ci
   npm run typecheck
   npm test
   npm run build
   ```
2. Commit and push changes to `main`. A push automatically starts **Deploy to GitHub Pages**.
   For review, work on a branch first; only changes merged or pushed to `main` are published.
3. In **Actions**, open the run and wait for both the `build` and `deploy` jobs to pass. A
   failed type-check or test prevents deployment. The `github-pages` environment links to
   the deployed URL.
4. To redeploy the current `main` revision without a new commit, use **Actions → Deploy to
   GitHub Pages → Run workflow**, select `main`, and start the run.
5. After deployment, open the Pages URL and smoke-test the landing page, install prompt /
   platform instructions, and each of the four tools. For PWA/offline changes, also verify
   the **Offline ready** status and reload with the browser offline.

To change the default deployment branch, update the `push.branches` filter in the workflow.
If the repository name or Pages URL changes, update the `/bpm-studio/` base path in
`vite.config.ts` and the URL in this guide together.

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
