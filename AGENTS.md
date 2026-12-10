# BPM Studio — Agent Instructions

BPM Studio is an offline-first, client-side React + TypeScript + Vite PWA (with Capacitor Android/iOS shells) for local musical tempo analysis, live microphone BPM detection, manual tap tempo, and Web Audio metronome playback.

## Repository Layout
- `src/app/` — App shell (`AppShell.tsx`), module navigation (`modules.tsx`), and root state (`App.tsx`).
- `src/modules/` — Self-contained feature modules (`audio-analyzer`, `live-detector`, `tap-tempo`, `metronome`), each with `components/`, `services/`, and `types/`.
- `src/shared/` — Reusable UI primitives (`Card`, `BpmReadout`, `StatusBanner`, `PwaUpdateBanner`, `Icons`), Web Audio helpers, IndexedDB preferences store, and hooks.
- `src/styles/` — Design tokens (`tokens.css`) and shared shell/control styles (`global.css`).
- `src/test/` — Vitest + React Testing Library + `fake-indexeddb` test suites.
- `docs/STYLE_AND_UX_GUIDELINES.md` — Canonical reference for styling, mobile ergonomics, button sizing, and UX patterns.

## Core Engineering & UX Constraints
- **Offline-first & zero external UI CDNs**: Do not add CSS frameworks, external font links, or network-required UI assets.
- **Follow the Style & UX Guide**: Any UI or CSS change must conform to [`docs/STYLE_AND_UX_GUIDELINES.md`](./docs/STYLE_AND_UX_GUIDELINES.md) and `.agents/rules/style-and-ux.md`.
- **Verify every change**: Run `npm run typecheck`, `npm test`, and `npm run build` after edits.
