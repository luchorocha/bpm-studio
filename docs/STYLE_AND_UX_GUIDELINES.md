# BPM Studio Style & User Experience Guidelines

This document defines the visual design system, mobile-first ergonomics, navigation restraint, and accessibility rules for **BPM Studio**. All UI components and stylesheets must follow these guidelines.

---

## 1. Design Philosophy

1. **Mobile-First Thumb Ergonomics**: Primary musical controls (tap pads, play/stop toggles, tempo steppers, beat cells) must be reachable and comfortably sized for touch use without pinching, zooming, or accidental double-taps.
2. **Eye-to-Finger Proximity**: When a user performs rhythmic input (such as Tap Tempo), the primary readout (BPM) and the interactive tap surface must occupy the same focal area rather than sitting at opposite ends of the screen.
3. **One Primary Action**: Each module screen centers on a single hero surface (BPM readout + primary control). Exactly one `.btn-primary` is visible per view; every other action is `.btn`, `.btn-sm`, `.segmented-btn`, or an `.icon-btn`.
4. **Progressive Disclosure**: Secondary content (tempo bounds, meter/sound options, detection tuning, confidence breakdowns, history) lives behind the module's single gear button in the shared `SettingsDrawer`, never stacked on the main screen.
5. **Quiet Metadata**: Live status uses muted text (`.metronome-meta`, `.live-meta`, `.analyzer-meta`) rather than pill badges. Reserve `.badge-*` for true state (locked, error, warning) and at most one supporting value per hero.
6. **Offline-Complete Independence**: Zero external CSS frameworks and zero external font CDNs. All styling relies on modular CSS and custom properties in [`src/styles/tokens.css`](../src/styles/tokens.css) and [`src/styles/global.css`](../src/styles/global.css) with system sans and monospace stacks.
7. **High-Contrast Studio Legibility**: Dark mode is the default (`:root`) for low-light rehearsal/stage environments, paired with a high-contrast light theme (`[data-theme='light']`).

---

## 2. Design Tokens & Theming

All colors, typography, radii, shadows, and shell dimensions are defined as CSS custom properties in [`src/styles/tokens.css`](../src/styles/tokens.css). **Never hardcode raw hex/rgba theme colors in component CSS or TSX**—always use tokens so dark and light themes stay synchronized.

### Surface & Border Hierarchy
- `--bg-canvas`: Page background behind all cards.
- `--bg-surface`: Top header, sidebar, mobile bottom nav, popover menus, and `.studio-card` containers.
- `--bg-elevated`: Recessed panels, readouts, form inputs, segmented controls, and interval chips inside cards.
- `--bg-interactive` / `--bg-interactive-hover`: Default and hovered button surfaces.
- `--border-subtle` / `--border-strong`: Hairline card/input borders and emphasized hover/popover borders.

### Accent & Semantic Colors
- `--accent-primary` (`#00d2b4` dark / `#00826f` light): Primary brand accent, active navigation state, active segmented toggles, and primary action buttons (`.btn-primary`).
- `--accent-amber` (`#ffb020` dark / `#b86c00` light): Transient rhythmic feedback—used for tap-pad active flash (`.tap-pad-btn[data-active='true']`), accented beats (`.beat-cell[data-accent='true']`), and live onset LED pulses (`.onset-led[data-pulse='true']`).
- `--status-success`, `--status-warning`, `--status-danger` (and their `*-soft` counterparts): Reserved strictly for `.badge-*`, `.status-banner`, and stop/cancel actions (`.btn-danger`).
- `--focus-ring`: Keyboard focus outline (`2px solid var(--focus-ring)`, `outline-offset: 2px`).

### Typography & Numeric Stability
- **UI copy**: `--font-sans` (native system UI stack).
- **Numeric readouts, timers, & interval chips**: `--font-mono` paired with `.tabular-nums` (`font-variant-numeric: tabular-nums`). **Every dynamic BPM number, counter, timer, or millisecond value must use `.tabular-nums`** so digits do not horizontally jitter during live updates.
- **Hero BPM numbers**: Large, tight-tracked bold display (`font-weight: 800`, `line-height: 1`, `letter-spacing: -0.04em`), scaled fluidly with `clamp(...)`.

---

## 3. Layout, Header & Navigation Restraint

The application shell ([`AppShell.tsx`](../src/app/layouts/AppShell.tsx)) uses a single responsive breakpoint at **`768px`**.

### Shell Structure
- **Top Header (`.app-header`, `--header-height: 58px` + `--safe-area-top`)**: Sticky top bar whose surface extends edge-to-edge behind the status bar while keeping interactive content inset by `--safe-area-top`, `--safe-area-left`, and `--safe-area-right`. Keep it uncluttered across all viewports:
  - **Left (`.app-brand`)**: Brand mark + `BPM Studio` title (`.app-brand-subtitle` visible only at `>= 768px`).
  - **Right (`.header-menu-wrapper`)**: A single `44×44px` burger menu button (`.header-menu-btn`) opening `#header-menu-popover`.
  - **Rule**: Do not place inline status badges, theme toggles, or install buttons directly in `.app-header`. Secondary/utility header items (`Online`/`Offline` status, `Light`/`Dark` theme toggle, and `Install app`) live inside the burger menu popover, which must dismiss on `Escape`, outside `pointerdown`, and item activation.
- **Module Navigation**:
  - **Mobile (`< 768px`)**: Fixed bottom navigation bar (`.app-bottom-nav`, `--nav-mobile-height: 68px` + `--safe-area-bottom`, horizontally inset by `--safe-area-left`/`--safe-area-right`) displaying the 4 modules with `shortLabel`.
  - **Desktop (`>= 768px`)**: Left sidebar (`.app-sidebar`, `--sidebar-width: 228px` + `--safe-area-left`, bottom inset by `--safe-area-bottom`) displaying full module labels plus the local-processing summary.
- **Main Workspace (`.app-main`)**:
  - Mobile padding: `14px calc(12px + var(--safe-area-right)) calc(var(--nav-mobile-height) + 18px + var(--safe-area-bottom)) calc(12px + var(--safe-area-left))` with `14px` gap.
  - Desktop (`>= 768px`) padding: `24px calc(28px + var(--safe-area-right)) calc(36px + var(--safe-area-bottom)) 28px`, centered up to `max-width: 1040px`.
  - Cards (`.studio-card`): `14px` padding on mobile, `18px` on desktop (`>= 768px`).
- **Module Header**: A single `.module-header` line containing only the `.module-title` (`h2`). Do not re-add static module descriptions; navigation labels and the hero surface already orient the user.
- **Sidebar Footer**: `.sidebar-meta` is one short line (`100% Local Processing`) with a status dot, not a paragraph block.

### Settings Drawer Pattern
Every module exposes exactly one gear trigger (shared `SettingsButton`, `.icon-btn`, 44×44) in its hero card's `headerAction` and hosts all secondary controls in the shared [`SettingsDrawer`](../src/shared/components/SettingsDrawer.tsx):
- Mobile renders a bottom sheet; desktop (`>= 768px`) a right-side panel. Background uses `--overlay`, surfaces use `--bg-surface`.
- Must be a `role="dialog"` with `aria-modal="true"`, an accessible title, focus moved into the panel on open, Tab/Shift+Tab wrapping, `Escape` and backdrop dismissal, body scroll lock, and focus restored to the trigger on close.
- Group content with `SettingsSection` (uppercase muted heading + optional description). Reuse `.settings-stack`, `.settings-grid-2`, and `.settings-empty` instead of one-off layout styles.

---

## 4. Touch Targets, Button Hierarchy & Sizing Rules

Buttons must be comfortable to tap on mobile without wasting vertical screen space or dwarfing adjacent controls.

### Standardized Control Heights

| Control / Class | Min Height | Use Case |
| --- | --- | --- |
| `.btn-sm` | `40px` | Secondary compact actions (`Play/Pause`, `Cancel`, analyzer `-1/+1 BPM`, `Half-time`, `Double-time`, `Update now`, `Dismiss`) |
| `.segmented-btn` | `42px` | Mutual-exclusion option groups (`/2 Half`, `×1 Normal`, `×2 Double`, time signatures, subdivisions, tempo candidates) |
| `.btn`, `.input-control`, `.select-control` | `44px` | Standard actions (`Reset`, `Choose Audio File`, `Open in Metronome`), inputs, selects, and header menu controls (`.header-menu-btn`, `.header-menu-item`) |
| `.icon-btn` | `44×44px` | Icon-only controls such as each module's settings gear (`SettingsButton`) |
| `.metronome-bpm-controls .btn-sm` | `44px` (`min-width: 44px`) | Tempo stepper buttons (`-5`, `-1`, `+1`, `+5`) flanking the `44px` `.metronome-bpm-input` |
| `.metronome-play-btn`, `.live-toggle-btn` | `48px` | Primary full-width start/stop transport CTAs |
| `.beat-cell` | `54px` mobile / `60px` desktop | Interactive beat-accent grid cells in Metronome |

### Sizing & Composition Rules
1. **No tiny touch targets**: Never introduce interactive mobile buttons shorter than `40px` (avoid legacy `36px` mobile buttons).
2. **No oversized standard buttons**: Keep full-width transport CTAs at `48px` rather than `>= 50px`–`56px`, and keep multi-beat cells compact (`54px` on mobile) so controls stay above the fold.
3. **Height parity in shared rows**: Controls sitting in the same horizontal row (such as `.metronome-bpm-controls` or `.tap-controls-row`) must align in height (`42px`–`44px`).
4. **No nested interactive elements**: Never place clickable `<button>` elements inside another `<button>`. When a hero box is a button (such as `.tap-pad-btn`), place its action buttons directly below it in the same `<Card>`.

### Tactile & Rhythmic Input Rules
- **Low-latency taps**: Rhythm-critical pads (`.tap-pad-btn`) trigger on `onPointerDown` (ignoring non-primary mouse buttons) rather than waiting for `onClick`.
- **Touch behavior**: Apply `touch-action: manipulation`, `user-select: none`, and `-webkit-user-select: none` on rapid-tap surfaces so double-tapping never zooms or highlights text.
- **Immediate visual feedback**: Flash `--accent-amber` border/radial background (`data-active="true"`, ~`110ms`) on each registered tap.

---

## 5. CSS Architecture & Shared Primitives

- **Shared primitives**: Reuse [`Card`](../src/shared/components/Card.tsx), [`BpmReadout`](../src/shared/components/BpmReadout.tsx), [`StatusBanner`](../src/shared/components/StatusBanner.tsx), [`SettingsDrawer`](../src/shared/components/SettingsDrawer.tsx) (including `SettingsButton` and `SettingsSection`), and [`Icons`](../src/shared/components/Icons.tsx) instead of creating duplicate card/banner/readout/drawer markup.
- **Colocated module CSS**: Module-specific layout rules belong in `<ModuleName>View.css` next to `<ModuleName>View.tsx` (e.g., `TapTempoView.css`, `MetronomeView.css`, `LiveDetectorView.css`, `AudioAnalyzerView.css`).
- **Avoid inline layout styles**: Use named CSS classes in shared or module stylesheets rather than inline `style={{ ... }}` for spacing, sizing, and layout. Inline styles are acceptable only for genuinely dynamic values such as progress-bar widths and level-meter fills.

---

## 6. Accessibility & Live Audio UX

1. **ARIA Live Regions Outside Buttons**: Screen readers treat `<button>` descendants as presentational. Keep `role="status"` / `aria-live="polite"` BPM announcements (such as the `.sr-only` status node in `TapTempoView`) **outside** `<button>` elements so dynamic tempo changes are announced reliably.
2. **Keyboard Parity**:
   - Preserve visible `:focus-visible` outlines.
   - Support `Escape` to close popovers/menus.
   - Guard global shortcuts (such as `Spacebar` tap tempo) with `isEditableElement(event.target)` so typing into `<input>`, `<textarea>`, or `<select>` never triggers accidental taps.
3. **Reduced Motion**: Do not override the global `@media (prefers-reduced-motion: reduce)` rule in [`src/styles/global.css`](../src/styles/global.css).
4. **Local-Processing Transparency**: Microphone and audio-file workflows must display clear local-only privacy messaging via `StatusBanner`.
5. **Active Audio Protection**: Never interrupt an active audio or detection session for PWA updates ([`PwaUpdateBanner.tsx`](../src/shared/components/PwaUpdateBanner.tsx) disables `Update now` while `isAudioActive` is true), and surface clear recovery notices if the mobile OS suspends `AudioContext`.

---

## 7. Verification Checklist for UI Changes

Before finishing any UI or styling change:
1. Run `npm run typecheck`, `npm test`, and `npm run build`.
2. Update or add unit/integration tests (`src/test/`) asserting accessible roles, labels, keyboard interactions, and state updates.
3. Inspect both mobile (`~390×844`) and desktop (`>= 768px`) viewports in both `dark` and `light` themes.
4. Confirm the module gear opens the settings drawer, that focus enters the dialog and returns to the gear on close, and that `Escape` and backdrop taps dismiss it.
