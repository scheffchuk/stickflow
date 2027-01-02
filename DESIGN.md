# StickFlow Design System

## Visual Direction

StickFlow uses **Fluid Functionalism** (Base UI flavor, rounded corners, default 36px control ladder, Fluid Functionalism icons, emerald accent, system theme by default) paired with **Allo** (`allo-font`, by Josh Puckett, https://allo.joshpuckett.me/) variable typography:

- **Typography:** `Allo` variable sans-serif (`wght` 100–900, `opsz` 9–32, `ROND` 0–100) via `allo-font`, with `tabular-nums` for BPM, timing offsets, accuracy, and progress counts. `JetBrains Mono` is reserved for literal machine text (sticking codes, MIDI notes, code/IDs). Selection never changes font weight to prevent layout shift. Type sizes come from the 6-role Fluid type scale (`typeClass` in `src/lib/type-scale.ts`).
- **System Theme (`system` default, `D` shortcut):** Follows OS light/dark preference by default (`src/components/theme-provider.tsx`) with explicit `System`, `Light`, and `Dark` options in Settings. Pressing `D` toggles light and dark outside `/play` (where `D` triggers the left-hand snare pad). An inline pre-paint script (`src/routes/__root.tsx`) sets `.dark`, `data-theme`, and `color-scheme` before first paint to prevent theme flash.
- **Emerald Accent (`--fluid-accent`):** Set on `<html>` as `light-dark(#009966, #00D492)` — drives focus rings, switch tracks, progress indicators, accented badges, and the scrolling notation playhead.
- **Eight-Level Surface Ladder (`src/styles/app.css` + `src/lib/elevated.tsx`):** Calm neutral surfaces (`surface-1` `#FAFAFA` / `#171717` through `surface-8`) with hairline ring shadows (`--shadow-1..8`) in light and dark modes.

## Musical & Grading Color Tokens (Overlay, Kit & Verdicts)

- **Kick:** `#f43f5e` (Rose)
- **Snare (center / ghost / rimshot):** `#f5b700` (Amber)
- **Hi-Hat (closed / open / pedal):** `#38bdf8` (Sky)
- **Toms (high / mid / floor):** `#a855f7` (Violet)
- **Cymbals (crash / ride / bell):** `#14b8a6` (Teal)
- **Sticking:** `R` (`--fluid-accent` emerald) / `L` (`--sf-early` sky)
- **Timing Verdicts:** Perfect (`--sf-perfect` emerald), Early (`--sf-early` sky), Late (`--sf-late` amber), Miss/Wrong Hand (`--sf-miss` red)

## Component & Layout Architecture

- **Primitives (`src/components/ui/**`):** Installed from the `@fluid` Base UI registry (`components.json`), wrapped at the root in `<FluidRoot>` (`src/components/fluid-root.tsx`: `ThemeProvider` + `FluidProvider shape="rounded" size="default" icons={fluidIcons}` + `TooltipProvider`). Motion respects OS reduced motion via `MotionConfig reducedMotion="user"`.
- **Fluid Hover & Motion:** Navigation rows, card lists/grids (`CardGroup`), tabs (`Tabs`), tables (`Table`), and steppers share spring-driven gliding hover highlights (`src/lib/springs.ts`, `src/hooks/use-fluid-hover.ts`).
- **Guardrails:** `fluid-guardrails/oxlint.json` is extended in `.oxlintrc.json` so typography, spacing, icon stroke, surface, focus, and accessibility rules are mechanically verified by `pnpm lint`.
- **Browse vs. Focus Play Separation:** Catalog routes (`/`, `/curriculum`, `/rudiments`, `/drills`, `/daily`, `/library`, `/settings`) live inside the collapsible Base UI `Sidebar` + `SidebarInset` shell (`src/components/AppShell.tsx`) using the shared `PageContainer` and `PageHeader` (`src/components/PageHeader.tsx`), flat single-bordered surfaces (no nested borders), URL-persisted tabs and filters, one filled primary button per view, straight-line square-mark charts, and live VexFlow previews (`NotationPreview`), launching into the dedicated full-viewport `/play` Focus Play Stage (`PracticeStage`).
- **Stage-First Practice Layout (`/play`):** A single-row top bar (`← Back`, Title, BPM stepper, `Customize` dialog, Metronome, Settings) leaves 80%+ of the viewport to the crisp single-bordered scrolling VexFlow engraving (`NotationStage`, 2-voice kit engraving, tuplets, dots, piecewise-linear measured playhead, live notehead coloring) and the illustrated inline-SVG Snare Drum or top-down 8-piece Drum Kit (`KitMonitor`).

## UX Non-Negotiables

- Zero-friction first load: land directly on Home with Today's Practice Plan and one-click `Continue Practice` into `/play`.
- Instant visual and audio feedback (`<15 ms` SVG drumstick/pad animation + live notehead verdict coloring + floating `±ms` offset pill) with an above-the-fold post-take Results Card and one-time latency-calibration hint when average drift exceeds `25 ms`.
- Every locked curriculum lesson, rudiment tier, and drill level states its exact unlock requirement and links directly to the prerequisite lesson or Placement Test.
