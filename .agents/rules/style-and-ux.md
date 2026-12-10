---
description: Enforce BPM Studio style tokens, mobile-first touch targets, header burger menu restraint, and accessibility/live-audio UX rules on all UI changes.
---

# Style & UX Rules

When creating or modifying components, views, or stylesheets in `src/`, follow [`docs/STYLE_AND_UX_GUIDELINES.md`](../../docs/STYLE_AND_UX_GUIDELINES.md):

1. **Tokens & Themes Only**: Use CSS variables from `src/styles/tokens.css` (`:root` dark default and `[data-theme='light']`). Never hardcode raw theme hex colors or add external CSS/font CDNs.
2. **Header Restraint**: Keep `.app-header` in `src/app/layouts/AppShell.tsx` limited to `.app-brand` and the `.header-menu-btn` burger menu. Place utility items (network status, theme toggle, install action) inside `#header-menu-popover` with `Escape` and outside-click dismissal.
3. **Mobile Button Sizing & Touch Targets**:
   - Minimum heights: `.btn-sm` `40px`, `.segmented-btn` `42px`, `.btn` / inputs / menu controls `44px`, `.metronome-bpm-controls .btn-sm` `44×44px`, primary transport CTAs (`.metronome-play-btn`, `.live-toggle-btn`) `48px`, `.beat-cell` `54px` mobile / `60px` desktop.
   - Maintain height parity across controls in the same horizontal row, and avoid inline `style` sizing for primary buttons.
4. **Tap & Hero Ergonomics**: Keep rhythmic readouts and tap surfaces unified when the user actively taps (`TapTempoView`). Trigger taps on `onPointerDown` with `touch-action: manipulation` and `user-select: none`. Never nest `<button>` elements inside another `<button>`.
5. **Typography & Live Accessibility**:
   - Apply `.tabular-nums` to all dynamic BPM values, timers, counters, and interval readouts.
   - Place `role="status"` / `aria-live="polite"` announcements outside `<button>` elements.
   - Guard global keyboard shortcuts (`Spacebar`) with `isEditableElement(event.target)` and preserve `@media (prefers-reduced-motion: reduce)`.
6. **Audio UX & Verification**: Preserve local-processing privacy banners and active-audio protection (`isAudioActive` in `PwaUpdateBanner`). Verify UI changes with `npm run typecheck`, `npm test`, and `npm run build`.
7. **Minimal Screens & Settings Drawer**: Keep one primary action per module (one `.btn-primary`). Place secondary controls, diagnostics, and history behind the single gear `SettingsButton` in the shared `SettingsDrawer` (`role="dialog"`, focus trap, `Escape`/backdrop close, focus restore). Do not stack settings cards on the main screen or re-add a module description line.
