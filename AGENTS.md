# StickFlow Agent Guide

Read [PRINCIPLES.md](./PRINCIPLES.md), [DESIGN.md](./DESIGN.md), and [SECURITY.md](./SECURITY.md) before making architectural or UI changes.

## Path Conventions

- `src/domain/**` — Pure, deterministic TypeScript domain logic (canonical `DrumScore` IR, 40 PAS rudiments, 8-level generators, `.mid`/MusicXML parsers, timing grader, curriculum hard-lock engine, gamification). Zero DOM/React/Node imports.
- `src/audio/*.ts` — Browser-only Web Audio scheduler/samples, Web MIDI manager, microphone onset detector.
- `src/storage/*.ts` — Local guest persistence and Convex merge bridge.
- `src/components/ui/**` — Fluid Functionalism Base UI primitives (`@base-ui/react`, `@fluid` registry in `components.json`) and small in-house helpers (`progress.tsx`, `instrument-pad.tsx`).
- `convex/**` — Convex schema, Better Auth (`@convex-dev/better-auth`), and user-scoped queries/mutations.

## Verification & Quality Budgets

- Run `pnpm verify` (`tsc --noEmit`, `oxlint --deny-warnings`, `vitest run`, `vite build`, `knip`) and `pnpm run doctor` (`react-doctor -y --blocking warning`). Must exit `0`.
- **Merge policy:** Human-merge only: never auto-merge feature PRs, even via `full-send`.
- **Budgets:** Zero `knip` unused files/exports; client JS initial chunk `< 450 KB` gzipped; unit tests cover every domain invariant in `src/domain/**`.

## Verification Recipe (`agent-browser`)

1. Start dev server: `pnpm dev` and wait for `http://localhost:3000` to respond HTTP `200`.
2. Open `http://localhost:3000` in `agent-browser` at desktop (`1280x800`) and mobile (`390x844`):
   - **Home & Daily Plan (`/`):** Verify guest launch, theme toggle (`System` / `Light` / `Dark` + `D` shortcut), XP/streak HUD, and Daily Plan launch.
   - **Curriculum (`/curriculum`):** Verify Unit 1 Lesson 1 plays scrolling VexFlow notation with toggleable overlays, locked Unit 2+ blocks direct launch until earned, and Placement Test flow runs.
   - **Rudiments (`/rudiments`):** Verify all 40 PAS rudiments render with sticking, BPM medal ladder, and interactive practice stage.
   - **Drills (`/drills`):** Verify Sight-Reading (8 levels + missed bars), Dropout (SVG drift plot), Rhythm Parrot (snare + kit), and Polyrhythm (snare + kit).
   - **Library & Editor (`/library`):** Verify Grid Editor note creation/playback and `.mid`/MusicXML import panel.
   - **Settings (`/settings`):** Verify Latency Calibration wizard, Timing Strictness, MIDI Learn presets, and Auth dialog (Google OAuth default + Email).
3. Assert zero console errors and zero uncaught page errors across all routes; close browser and stop the dev server afterward.

- **Friction log:** After finishing a task that hit test, script, tooling, or doc friction, run the retro skill's log friction branch (leave repo files untouched).
