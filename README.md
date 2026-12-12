# BPM Studio

An offline-first, installable Progressive Web Application (PWA) for analyzing, detecting, calculating, and reproducing musical tempos locally in the browser.

## Core Modules

1. **Audio Analyzer (`src/modules/audio-analyzer/`)**
   - Local file decoding via File API and `AudioContext.decodeAudioData()` (MP3, WAV, OGG, and browser-supported M4A/AAC).
   - Downmixes to mono and decimates to ~11,025 Hz before transferring the buffer (`Transferable`) to a dedicated Web Worker (`analyzer.worker.ts`).
   - Multi-band log-compressed spectral flux onset detection, energy-normalized autocorrelation, comb-harmonic scoring, half/double-time interpretation, and transparent confidence scoring.
   - Local `<audio>` preview transport via `URL.createObjectURL` with full cleanup and manual BPM adjustment.
2. **Live BPM Detector (`src/modules/live-detector/`)**
   - Explicit microphone capture via `navigator.mediaDevices.getUserMedia()` with local-only processing.
   - Real-time `AudioWorkletProcessor` (`public/worklets/onset-processor.js`) with graceful `AnalyserNode` fallback.
   - Rolling onset history, adaptive noise-floor tracking, refractory double-trigger suppression, sensitivity tuning, configurable BPM bounds, and `requestAnimationFrame` DOM-ref meter updates.
3. **Tap Tempo (`src/modules/tap-tempo/`)**
   - High-resolution `performance.now()` timestamps via touch (`onPointerDown`), mouse, and Spacebar (ignoring editable inputs and preventing page scroll).
   - Rolling window median + MAD outlier rejection, rapid tempo-shift detection, automatic inactivity reset, and `/2` / `×2` multipliers.
4. **Metronome (`src/modules/metronome/`)**
   - Precision look-ahead Web Audio scheduler anchored to `AudioContext.currentTime` (25 ms wake interval, 120 ms look-ahead).
   - Presets for `2/4`, `3/4`, `4/4`, `5/4`, `6/8`, `7/8`, `9/8`, and `12/8` with explicit tempo basis labeling (`♩`, `♩.`, `♪`) and configurable compound grouping.
   - Per-beat accent toggles, subdivisions (`1×`, `2×`, `3× triplet`, `4× sixteenth`), 5 synthesized click sounds, count-in, fixed-measure playback, and live configuration updates.

## Dependency Decisions

- **React + Vite + TypeScript**: Pure client-side SPA/PWA stack; no SSR or backend required.
- **`vite-plugin-pwa`**: Used to generate a deterministic Workbox Service Worker precaching every hashed chunk, Web Worker, AudioWorklet, icon, and `manifest.webmanifest`, with `registerType: 'prompt'` so updates never interrupt an active audio session.
- **Zero CSS framework / zero external font CDNs**: Modular CSS with custom properties (`src/styles/tokens.css`, `src/styles/global.css`) and system/monospace font stacks keep the app offline-complete.
- **Vitest + React Testing Library + `fake-indexeddb`**: Unit, DSP algorithm, scheduler timing, and IndexedDB persistence verification.

## Style & UX Guidelines

- [`docs/STYLE_AND_UX_GUIDELINES.md`](./docs/STYLE_AND_UX_GUIDELINES.md) — Canonical reference for color/theme tokens, mobile-first touch targets, button sizing hierarchy, header burger menu restraint, and accessibility/audio UX rules.
- [`AGENTS.md`](./AGENTS.md) & [`.agents/rules/style-and-ux.md`](./.agents/rules/style-and-ux.md) — Project-level instructions and enforced UI/UX rules for AI coding agents.

## Development & Build

See [`BUILD.md`](./BUILD.md) and [`DEPLOY.md`](./DEPLOY.md) for complete **debug/developer** and **release/production** instructions across Web/PWA, Android, and iOS.

```bash
npm install
npm run dev         # Local dev server (http://localhost:5173)
npm run typecheck   # Strict TypeScript check
npm test            # Run Vitest suite
npm run build       # Type-check + production bundle + Service Worker in dist/
npm run preview     # Serve production dist/ locally
```

### Android APK (CLI)

Build a debug APK from the command line without opening Android Studio:

```bash
npm run native:android:apk
```

This builds `dist/`, syncs web assets into `android/`, and runs `./gradlew assembleDebug`, producing:

- `android/app/build/outputs/apk/debug/app-debug.apk`

Install and launch the built debug APK directly onto a USB-connected device or emulator (with USB debugging enabled):

```bash
npm run native:android:run
```

Pass `--build` to rebuild the debug APK before installing and launching:

```bash
npm run native:android:run -- --build
```

For a signed release APK (requires a `.jks` / `.keystore` file kept outside version control):

```bash
npm run build && npx cap sync android
npx cap build android \
  --androidreleasetype APK \
  --keystorepath /absolute/path/to/release.jks \
  --keystorepass "<store-password>" \
  --keystorealias "<key-alias>" \
  --keystorealiaspass "<key-password>" \
  --signing-type apksigner
```

### iOS (xtool on Linux)

Build, package, or run the iOS wrapper app (`ios-xtool/`) without Xcode using [xtool](https://xtool.sh):

```bash
npm run native:ios:xtool:build   # Build dist/ -> sync ios-xtool/Resources/WebApp -> build bpm_studio.app
npm run native:ios:xtool:ipa     # Package ios-xtool/xtool/bpm_studio.ipa
npm run native:ios:xtool:run     # Build, sign, install, and launch on a connected iOS device
```

Pass `-- --no-web-build` to reuse an existing `dist/` build without re-running Vite.

## PWA Installation & Offline Verification

1. Build and serve the production output over `localhost` or HTTPS:
   ```bash
   npm run build && npm run preview -- --port 4173
   ```
2. Open `http://localhost:4173` in Chrome/Edge (or Safari on iOS).
3. Wait for the **"Offline ready"** banner (confirming Workbox precached the shell, JS chunks, `analyzer.worker`, `onset-processor.js`, icons, and `manifest.webmanifest`).
4. Install via the browser's Install icon or the in-app **Install** button (or *Add to Home Screen* on iOS Safari).
5. In DevTools **Network** tab, switch to **Offline** (or disconnect Wi-Fi) and reload: the app starts, navigates all four modules, analyzes local audio files, calculates tap tempos, plays the metronome, and persists settings in IndexedDB (`bpm-studio-db`).

## Known Limitations & Platform Notes

- **Mobile Background Audio**: iOS Safari and Android Chrome may suspend `AudioContext` or throttle timers when the screen locks or the app is backgrounded. BPM Studio listens for `statechange` / `visibilitychange` and surfaces a clear resume notice when suspended.
- **Microphone Secure Context**: `getUserMedia()` and Service Workers require HTTPS or `localhost`.
- **M4A/AAC Decoding**: Decoding `.m4a`/`.aac` depends on the host browser/OS native media decoders.
- **Global Tempo Estimation**: The Audio Analyzer estimates one representative global BPM; songs with large rubato sections or intentional tempo changes trigger a stability warning rather than generating a variable tempo map.
