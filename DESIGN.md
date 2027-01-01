# StickFlow Design System

## Visual Direction

StickFlow uses a dual-theme **"Dark Studio + Light Sheet-Music"** visual language (`src/styles/app.css`):

- **Dark Studio (Default, `data-theme="dark"`):** Warm charcoal stage (`#0d0f14`), elevated studio panels (`#151923` / `#1c2230`), crisp ink (`#eef2f8`), muted slate (`#96a1b5`), amber metronome/playhead accent (`#f5b700`), emerald on-time (`#22c55e`), sky early (`#38bdf8`), coral late/miss (`#f97316` / `#ef4444`).
- **Light Sheet-Music (`data-theme="light"`):** Paper-white score surface (`#fafaf7`), subtle warm surface (`#f1efe8`), deep engraving ink (`#141821`), warm brass accent (`#c28500`).

## Kit-Piece Color Tokens (Beginner Overlay & Live Kit Monitor)

- **Kick:** `#f43f5e` (Rose)
- **Snare (center / ghost / rimshot):** `#f5b700` (Amber)
- **Hi-Hat (closed / open / pedal):** `#38bdf8` (Sky)
- **Toms (high / mid / floor):** `#a855f7` (Violet)
- **Cymbals (crash / ride / bell):** `#14b8a6` (Teal)
- **Sticking:** `R` (`#f5b700`) / `L` (`#38bdf8`)

## Component & Layout Conventions

- **Primitives:** Build interactive controls (buttons, tabs, dialogs, switches, sliders, selects, segmented controls, progress meters) using headless **Vercel UI SDK** primitives (`@ui-sdk/react/*`) wrapped cleanly in `src/components/ui/` and styled with Tailwind CSS utility classes and `data-*` state selectors.
- **Stage-First Practice Layout:** During active play, the scrolling VexFlow notation stage (`NotationStage`) and live interactive kit/pad monitor (`KitMonitor`) hold primary viewport focus with minimal chrome; transport controls (Play/Space, Restart/R, BPM, Speed Trainer, Timing Strictness, Loop Range, Overlays) stay accessible in a single compact bar.
- **Responsive Viewports:** Desktop uses a fixed left navigation rail (`220px`) + main workspace; mobile (`<768px`) collapses navigation to a compact top header + bottom tab bar with touch-friendly split L/R pads and kit triggers.

## UX Non-Negotiables

- Zero-friction first load: land directly on the interactive Home & Daily Practice Plan without modal walls.
- Instant visual and audio feedback (`<15 ms` UI flash on key/MIDI/touch hit) with clear `±ms` offset badges and post-take latency-calibration hints when average drift exceeds `25 ms`.
- Every locked curriculum unit and gated drill tier clearly states the exact unlock requirement and offers a direct link to the prerequisite lesson or Placement Test.
