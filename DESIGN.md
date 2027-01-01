# StickFlow Design System

## Visual Direction

StickFlow uses a dual-theme **"Light Sheet-Music + Dark Studio"** visual language (`src/styles/app.css`) inspired by modern music-engraving practice apps:

- **Typography:** Warm, legible geometric UI typography (`Nunito`, 500–900) paired with `JetBrains Mono` for BPM, timing offsets (`±ms`), and sticking notation. Minimum UI body/caption size is `12px`.
- **Light Sheet-Music (Default, `data-theme="light"`):** Cool paper-blue workspace (`#edf1f6`), crisp pure-white cards and engraving sheet (`#ffffff`) with soft elevation shadows, deep ink (`#18213a`), muted slate (`#5a6782`), and warm brass gold (`#f7c100`) reserved for primary Play/Continue CTAs and the playhead.
- **Dark Studio (`data-theme="dark"`):** Midnight slate stage (`#131824`), elevated rail (`#1a2132`), studio panels (`#1e2638`), dedicated sheet surface (`#171e2d`), crisp ink (`#edf1f9`), and gold playhead/CTA accent (`#f7c100`).
- **Pre-paint Theme Hydration:** An inline head script (`src/routes/__root.tsx`) reads saved theme preferences before first paint to eliminate dark/light flash on load.

## Section Color Identities

Every top-level destination owns a signature hero banner with bespoke inline SVG musical artwork (`src/components/SectionArt.tsx`):

- **Home:** Golden Sun (`--sf-banner-home`) with 5-line staff stripes and rising sun
- **Curriculum:** Royal Indigo (`--sf-banner-curriculum`)
- **40 PAS Rudiments:** Forest Emerald (`--sf-banner-rudiments`) with `RLRR / LRLL` graphic
- **Sight-Reading & Drills:** Deep Violet (`--sf-banner-drills`) + Crimson Sight-Reading, Midnight Dropout, Emerald Parrot, and Teal Polyrhythm cards
- **Daily Challenge:** Deep Teal (`--sf-banner-daily`)
- **Groove Studio:** Warm Terracotta (`--sf-banner-library`)
- **Settings:** Cool Slate (`--sf-banner-settings`)

## Kit-Piece Color Tokens (Color Overlay & Live Kit)

- **Kick:** `#f43f5e` (Rose)
- **Snare (center / ghost / rimshot):** `#f5b700` (Amber)
- **Hi-Hat (closed / open / pedal):** `#38bdf8` (Sky)
- **Toms (high / mid / floor):** `#a855f7` (Violet)
- **Cymbals (crash / ride / bell):** `#14b8a6` (Teal)
- **Sticking:** `R` (`--sf-accent-text` / `#f7c100`) / `L` (`--sf-early` / `#38bdf8`)

## Component & Layout Architecture

- **Primitives:** Interactive controls (buttons, dialogs, switches, sliders, segmented controls, progress meters) wrap headless **Vercel UI SDK** primitives (`@ui-sdk/react/*`) in `src/components/ui/primitives.tsx`.
- **Browse vs. Focus Play Separation:** Catalog routes (`/`, `/curriculum`, `/rudiments`, `/drills`, `/daily`, `/library`) stay clean and scannable with live VexFlow previews (`NotationPreview`) and launch into the dedicated `/play` Focus Play Stage (`PracticeStage`).
- **Stage-First Practice Layout (`/play`):** A single-row top bar (`← Back`, Title, BPM stepper, `Customize` dialog, Metronome, Settings) leaves 80%+ of the viewport to the enlarged scrolling VexFlow engraving (`NotationStage`, 2-voice kit engraving, tuplets, dots, piecewise-linear measured playhead, live notehead coloring) and the illustrated inline-SVG Snare Drum or top-down 8-piece Drum Kit (`KitMonitor`).
- **Responsive Viewports:** Desktop uses a quiet `200px` left rail with color-coded section icons and a bottom player/streak footer; mobile (`<768px`) uses a minimal top header and 5-tab bottom bar that automatically hides inside `/play` so notation and touch pads fit in a single `100dvh` viewport.

## UX Non-Negotiables

- Zero-friction first load: land directly on Home with Today's 10-Minute Practice Plan and one-click `Continue` into `/play`.
- Instant visual and audio feedback (`<15 ms` SVG drumstick/pad animation + live notehead verdict coloring + floating `±ms` offset pill) with an above-the-fold post-take Results Card and one-time latency-calibration hint when average drift exceeds `25 ms`.
- Every locked curriculum lesson, rudiment tier, and drill level states its exact unlock requirement and links directly to the prerequisite lesson or Placement Test.
