# StickFlow Principles

StickFlow is a personal drum-kit and snare/practice-pad learning app that builds real rhythmic reading, clean sticking, steady internal time, and 4-limb coordination through short, scored daily practice.

## Core Principles

1. **Real Notation First, Training Wheels Optional:** Every exercise renders as genuine scrolling drum/percussion notation (`VexFlow`) moving toward a fixed playhead (`src/components/NotationStage.tsx`). Beginner color lanes, limb/R-L sticking markers, and counting syllables (`1 e & a`) are toggleable overlays that fade away as reading fluency grows.
2. **Audio Clock Authority:** Every scheduled click, drum sample, playhead position, and hit-timing delta (`hitTime - expectedTime - latencyOffset`) derives from `AudioContext.currentTime` (`src/audio/drumEngine.ts`). Never grade timing with `setInterval` or uncalibrated wall-clock time.
3. **Mastery Before Progression:** The guided curriculum (`src/domain/curriculum.ts`) is hard-locked sequentially (`>=85%` accuracy at target BPM with sticking enforced where applicable). Advanced drill tiers unlock behind prerequisite units or a played Placement Test so fundamentals are earned, not skipped.
4. **Honest Input Grading:** Keyboard/touch split halves and Web MIDI enforce exact kit pieces and R/L sticking deterministically (`src/domain/grader.ts`). Microphone onset detection grades single-voice timing cleanly and never fabricates L/R hand verdicts or multi-limb separations.
5. **Single Canonical Score IR:** Curriculum lessons, all 40 PAS rudiments, 8-level sight-reading passages, Polyrhythms, Rhythm Parrot phrases, Grid Editor patterns, and imported `.mid`/`.xml`/`.mxl` files compile into one `DrumScore` IR (`src/domain/score.ts`).

## Anti-References

- **Not a falling-block arcade game:** Never replace readable percussion notation with opaque Guitar-Hero-only highways.
- **Not a bloated social network:** Keep gamification focused on personal mastery (XP, ranks, streaks with freeze, BPM medals, badges) plus opt-in Daily Challenge leaderboards and link challenges.
- **Not an auth-walled SaaS:** Guest practice must work immediately on load with zero account friction and merge cleanly into Convex on Google OAuth or Email sign-in.
