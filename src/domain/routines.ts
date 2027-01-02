import {
  getCountSyllable,
  type DrumNote,
  type DrumScore,
  type Hand,
} from "./score";

export type MetronomeSubdivision = 1 | 2 | 3 | 4;
export type RoutineScale = "quick" | "standard" | "deep";

export interface RoutineStep {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  exerciseSource: string;
  focusCue: string;
  checkpoints: readonly string[];
  steadyTempoRule: string;
  defaultMinutes: number;
  recommendedSubdivision: MetronomeSubdivision;
  recommendCountSyllables?: boolean;
  score: DrumScore;
}

export interface PracticeRoutine {
  id: string;
  title: string;
  subtitle: string;
  level: "Beginner" | "All Levels" | "Intermediate";
  focusArea: string;
  sourceNote: string;
  steps: readonly RoutineStep[];
}

export interface RoutineProgressRecord {
  completions: number;
  completedStepIds: string[];
  lastCompletedDate: string | null;
}

export const ROUTINE_SCALE_OPTIONS: readonly {
  scale: RoutineScale;
  label: string;
  multiplier: number;
}[] = [
  { scale: "quick", label: "Quick", multiplier: 0.5 },
  { scale: "standard", label: "Standard", multiplier: 1 },
  { scale: "deep", label: "Deep", multiplier: 1.5 },
];

export function scaleStepDurationSeconds(
  defaultMinutes: number,
  scale: RoutineScale,
): number {
  const mult =
    scale === "quick" ? 0.5 : scale === "deep" ? 1.5 : 1;
  return Math.max(60, Math.round((defaultMinutes * mult * 60) / 30) * 30);
}

export function getRoutineTotalMinutes(
  routine: PracticeRoutine,
  scale: RoutineScale,
): number {
  const totalSec = routine.steps.reduce(
    (sum, step) => sum + scaleStepDurationSeconds(step.defaultMinutes, scale),
    0,
  );
  return Math.round(totalSec / 60);
}

export function buildEightOnAHandScore(bpm = 80): DrumScore {
  const notes: DrumNote[] = [];
  let idx = 0;
  for (let i = 0; i < 8; i++) {
    const beat = i * 0.5;
    notes.push({
      id: `ex1-8s-${idx++}`,
      beat,
      duration: 0.5,
      piece: "snare",
      hand: "R",
      syllable: getCountSyllable(beat),
    });
  }
  for (let i = 0; i < 8; i++) {
    const beatInBar = i * 0.5;
    notes.push({
      id: `ex1-8s-${idx++}`,
      beat: 4 + beatInBar,
      duration: 0.5,
      piece: "snare",
      hand: "L",
      syllable: getCountSyllable(beatInBar),
    });
  }

  return {
    id: "routine-eight-on-a-hand",
    title: "8 on a Hand (Rebound Control)",
    subtitle: "8 right, 8 left · Even wrist rebound",
    mode: "snare",
    timeSignature: { beats: 4, beatValue: 4 },
    bars: 2,
    bpm,
    enforceSticking: true,
    notes,
    tags: ["routine", "rebound", "fundamentals"],
  };
}

export function buildEightsIntoSinglesScore(bpm = 70): DrumScore {
  const notes: DrumNote[] = [];
  let idx = 0;

  for (let i = 0; i < 8; i++) {
    const b = i * 0.5;
    notes.push({
      id: `ex2-s-${idx++}`,
      beat: b,
      duration: 0.5,
      piece: "snare",
      hand: "R",
      syllable: getCountSyllable(b),
    });
  }

  for (let i = 0; i < 16; i++) {
    const b = i * 0.25;
    notes.push({
      id: `ex2-s-${idx++}`,
      beat: 4 + b,
      duration: 0.25,
      piece: "snare",
      hand: i % 2 === 0 ? "L" : "R",
      syllable: getCountSyllable(b),
    });
  }

  for (let i = 0; i < 8; i++) {
    const b = i * 0.5;
    notes.push({
      id: `ex2-s-${idx++}`,
      beat: 8 + b,
      duration: 0.5,
      piece: "snare",
      hand: "L",
      syllable: getCountSyllable(b),
    });
  }

  for (let i = 0; i < 16; i++) {
    const b = i * 0.25;
    notes.push({
      id: `ex2-s-${idx++}`,
      beat: 12 + b,
      duration: 0.25,
      piece: "snare",
      hand: i % 2 === 0 ? "R" : "L",
      syllable: getCountSyllable(b),
    });
  }

  return {
    id: "routine-eights-into-singles",
    title: "8s into Opposite-Lead Singles",
    subtitle: "8ths to L-lead 16ths, then 8ths to R-lead 16ths",
    mode: "snare",
    timeSignature: { beats: 4, beatValue: 4 },
    bars: 4,
    bpm,
    enforceSticking: true,
    notes,
    tags: ["routine", "singles", "subdivision"],
  };
}

export function buildSixteenthGridScore(options?: {
  lead?: Hand;
  variant?: "hands" | "kick-hat";
  bpm?: number;
}): DrumScore {
  const lead: Hand = options?.lead ?? "R";
  const movingHand: Hand = lead === "R" ? "L" : "R";
  const variant = options?.variant ?? "hands";
  const bpm = options?.bpm ?? 68;
  const movingPiece = variant === "kick-hat" ? "kick" : "snare";

  const notes: DrumNote[] = [];
  let idx = 0;
  const partials = [0, 0.25, 0.5, 0.75] as const;

  partials.forEach((partial, barIndex) => {
    const barStart = barIndex * 4;
    for (let beat = 0; beat < 4; beat++) {
      const anchorBeat = barStart + beat;
      if (variant === "kick-hat") {
        notes.push({
          id: `ex3-g-${idx++}`,
          beat: anchorBeat,
          duration: 1,
          piece: "hihat-closed",
          hand: lead,
          syllable: String(beat + 1),
        });
        notes.push({
          id: `ex3-g-${idx++}`,
          beat: Number((anchorBeat + partial).toFixed(4)),
          duration: partial === 0 ? 1 : partial === 0.5 ? 0.5 : 0.25,
          piece: "kick",
          syllable: getCountSyllable(beat + partial),
        });
        continue;
      }

      if (partial === 0) {
        notes.push({
          id: `ex3-g-${idx++}`,
          beat: anchorBeat,
          duration: 1,
          piece: "hihat-closed",
          hand: lead,
          syllable: String(beat + 1),
        });
        notes.push({
          id: `ex3-g-${idx++}`,
          beat: anchorBeat,
          duration: 1,
          piece: movingPiece,
          hand: movingHand,
        });
      } else {
        const firstDur = partial;
        const secondDur = Number((1 - partial).toFixed(4));
        notes.push({
          id: `ex3-g-${idx++}`,
          beat: anchorBeat,
          duration: firstDur,
          piece: "hihat-closed",
          hand: lead,
          syllable: String(beat + 1),
        });
        notes.push({
          id: `ex3-g-${idx++}`,
          beat: Number((anchorBeat + partial).toFixed(4)),
          duration: secondDur,
          piece: movingPiece,
          hand: movingHand,
          syllable: getCountSyllable(beat + partial),
        });
      }
    }
  });

  notes.sort((a, b) => a.beat - b.beat);

  const idSuffix = variant === "kick-hat" ? "kick-hat" : lead === "R" ? "r-lead" : "l-lead";
  const title =
    variant === "kick-hat"
      ? "16th-Note Grid (Kick vs. Hi-Hat)"
      : lead === "R"
        ? "16th-Note Grid (R Lead)"
        : "16th-Note Grid (L Lead Flipped)";
  const subtitle =
    variant === "kick-hat"
      ? "Steady hat quarters while kick shifts 1 → e → & → a"
      : `${lead} steady quarters on hat · ${movingHand} shifts 1 → e → & → a on snare`;

  return {
    id: `routine-16th-grid-${idSuffix}`,
    title,
    subtitle,
    mode: "kit",
    timeSignature: { beats: 4, beatValue: 4 },
    bars: 4,
    bpm,
    enforceSticking: false,
    notes,
    tags: ["routine", "grid", "sixteenths"],
  };
}

export function buildFiveStrokeFlowScore(options?: {
  variant?: "spaced" | "squished-3-4";
  bpm?: number;
}): DrumScore {
  const variant = options?.variant ?? "squished-3-4";
  const bpm = options?.bpm ?? 75;
  const notes: DrumNote[] = [];
  let idx = 0;

  if (variant === "spaced") {
    const seq: readonly { beat: number; duration: number; hand: Hand; accent?: boolean }[] = [
      { beat: 0, duration: 0.25, hand: "R" },
      { beat: 0.25, duration: 0.25, hand: "R" },
      { beat: 0.5, duration: 0.25, hand: "L" },
      { beat: 0.75, duration: 0.25, hand: "L" },
      { beat: 1, duration: 1, hand: "R", accent: true },
      { beat: 2, duration: 0.25, hand: "L" },
      { beat: 2.25, duration: 0.25, hand: "L" },
      { beat: 2.5, duration: 0.25, hand: "R" },
      { beat: 2.75, duration: 0.25, hand: "R" },
      { beat: 3, duration: 1, hand: "L", accent: true },
    ];
    for (let bar = 0; bar < 2; bar++) {
      for (const s of seq) {
        notes.push({
          id: `ex4-sp-${idx++}`,
          beat: Number((bar * 4 + s.beat).toFixed(4)),
          duration: s.duration,
          piece: "snare",
          hand: s.hand,
          accent: s.accent,
          syllable: getCountSyllable(s.beat),
        });
      }
    }
    return {
      id: "routine-five-stroke-spaced",
      title: "Alternating 5-Stroke Roll Prep",
      subtitle: "R R L L >R · L L R R >L with breathing room",
      mode: "snare",
      timeSignature: { beats: 4, beatValue: 4 },
      bars: 2,
      bpm,
      enforceSticking: true,
      notes,
      tags: ["routine", "doubles", "five-stroke"],
    };
  }

  const barSeq: readonly { beat: number; duration: number; hand: Hand; accent?: boolean }[] = [
    { beat: 0, duration: 0.25, hand: "R" },
    { beat: 0.25, duration: 0.25, hand: "R" },
    { beat: 0.5, duration: 0.25, hand: "L" },
    { beat: 0.75, duration: 0.25, hand: "L" },
    { beat: 1.0, duration: 0.5, hand: "R", accent: true },
    { beat: 1.5, duration: 0.25, hand: "L" },
    { beat: 1.75, duration: 0.25, hand: "L" },
    { beat: 2.0, duration: 0.25, hand: "R" },
    { beat: 2.25, duration: 0.25, hand: "R" },
    { beat: 2.5, duration: 0.5, hand: "L", accent: true },
  ];

  for (let bar = 0; bar < 2; bar++) {
    for (const s of barSeq) {
      notes.push({
        id: `ex4-34-${idx++}`,
        beat: Number((bar * 3 + s.beat).toFixed(4)),
        duration: s.duration,
        piece: "snare",
        hand: s.hand,
        accent: s.accent,
        syllable: getCountSyllable(s.beat),
      });
    }
  }

  return {
    id: "routine-five-stroke-3-4",
    title: "Continuous 5-Stroke Roll (3/4)",
    subtitle: "Squished R R L L >R L L R R >L alternating doubles",
    mode: "snare",
    timeSignature: { beats: 3, beatValue: 4 },
    bars: 2,
    bpm,
    enforceSticking: true,
    notes,
    tags: ["routine", "doubles", "five-stroke", "3/4"],
  };
}

export function buildMoellerTripletsScore(options?: {
  variant?: "single-hand" | "right-lead" | "left-lead" | "alternating";
  bpm?: number;
}): DrumScore {
  const variant = options?.variant ?? "right-lead";
  const bpm = options?.bpm ?? 80;
  const notes: DrumNote[] = [];
  let idx = 0;

  for (let bar = 0; bar < 2; bar++) {
    for (let beat = 0; beat < 4; beat++) {
      const groupId = `moeller-${variant}-b${bar}-t${beat}`;
      for (let sub = 0; sub < 3; sub++) {
        const beatInBar = beat + sub / 3;
        const absBeat = Number((bar * 4 + beatInBar).toFixed(4));
        const globalTripletIdx = beat * 3 + sub;

        let hand: Hand;
        let accent = false;

        if (variant === "single-hand") {
          hand = bar === 0 ? "R" : "L";
          accent = sub === 0;
        } else if (variant === "right-lead") {
          hand = globalTripletIdx % 2 === 0 ? "R" : "L";
          accent = (beat === 0 || beat === 2) && sub === 0;
        } else if (variant === "left-lead") {
          hand = globalTripletIdx % 2 === 0 ? "L" : "R";
          accent = (beat === 0 || beat === 2) && sub === 0;
        } else {
          hand = globalTripletIdx % 2 === 0 ? "R" : "L";
          accent = sub === 0;
        }

        notes.push({
          id: `ex5-m-${idx++}`,
          beat: absBeat,
          duration: 1 / 3,
          piece: "snare",
          hand,
          accent,
          tuplet: { actual: 3, normal: 2, groupId },
          syllable: getCountSyllable(beatInBar),
        });
      }
    }
  }

  const meta: Record<
    NonNullable<NonNullable<typeof options>["variant"]>,
    { id: string; title: string; subtitle: string }
  > = {
    "single-hand": {
      id: "routine-moeller-single-hand",
      title: "Moeller Whip-Tap-Lift Prep",
      subtitle: "1 bar R (>R R R) · 1 bar L (>L L L)",
    },
    "right-lead": {
      id: "routine-moeller-right-lead",
      title: "Moeller Triplet Accents (R Whip)",
      subtitle: ">R L R  L R L · Right whips while left stays low",
    },
    "left-lead": {
      id: "routine-moeller-left-lead",
      title: "Moeller Triplet Accents (L Whip)",
      subtitle: ">L R L  R L R · Left whips while right stays low",
    },
    alternating: {
      id: "routine-moeller-alternating",
      title: "Moeller Alternating Triplets",
      subtitle: ">R L R  >L R L · Both hands whip on every beat",
    },
  };

  const chosen = meta[variant];
  return {
    id: chosen.id,
    title: chosen.title,
    subtitle: chosen.subtitle,
    mode: "snare",
    timeSignature: { beats: 4, beatValue: 4 },
    bars: 2,
    bpm,
    enforceSticking: true,
    notes,
    tags: ["routine", "moeller", "triplets", "dynamics"],
  };
}

export const PRACTICE_ROUTINES: readonly PracticeRoutine[] = [
  {
    id: "beginner-foundations",
    title: "Beginner Hand Foundations",
    subtitle:
      "The 5-exercise sequence covering rebound strokes, opposite-lead singles, the 16th-note grid, continuous 5-stroke doubles, and Moeller triplet accents.",
    level: "Beginner",
    focusArea: "Rebound · Singles · 16th Grid · Doubles · Moeller",
    sourceNote: "Inspired by Dimitri Fantini's Top 5 Beginner Drum Exercises",
    steps: [
      {
        id: "bf-1-eights",
        order: 1,
        title: "8 on a Hand",
        subtitle: "Pure wrist rebound & matched R/L dynamics",
        exerciseSource: "Exercise 1 · Rebound Strokes",
        focusCue: "Wrist only · Back fingers stay on the stick · Match every note's volume",
        checkpoints: [
          "Keep a relaxed gap between thumb and index finger; let the stick rebound like dribbling a basketball.",
          "Move from the wrist, not the elbow, and match stick height across all 8 right and 8 left strokes.",
          "Lower stick height naturally as tempo increases.",
        ],
        steadyTempoRule: "Stay at 70–80 BPM until all 16 eighth notes sound identical in volume.",
        defaultMinutes: 3,
        recommendedSubdivision: 2,
        score: buildEightOnAHandScore(80),
      },
      {
        id: "bf-2-singles",
        order: 2,
        title: "8s into Opposite-Lead Singles",
        subtitle: "8th-to-16th transitions leading with both L and R",
        exerciseSource: "Exercise 2 · Single-Stroke Builder",
        focusCue: "Use the 16th click · Keep 8ths and 16ths identical in stick height and tone",
        checkpoints: [
          "After 8 right-hand eighths, enter 16th notes leading with your left hand (L R L R).",
          "After 8 left-hand eighths, enter 16th notes leading with your right hand (R L R L).",
          "Start slow (40–70 BPM) with 16th-note subdivisions audible so spacing never drifts.",
        ],
        steadyTempoRule:
          "Hold one relaxed tempo for days before bumping +5 BPM; never rush the 16th bar.",
        defaultMinutes: 3,
        recommendedSubdivision: 4,
        score: buildEightsIntoSinglesScore(70),
      },
      {
        id: "bf-3-grid",
        order: 3,
        title: "16th-Note Rhythmic Checklist",
        subtitle: "Cycle 1 → e → & → a against steady quarter notes",
        exerciseSource: "Exercise 3 · 16th-Note Grid",
        focusCue: "Count '1 e & a' out loud · Lock unison bar 1 before shifting through e, &, a",
        checkpoints: [
          "Keep the hi-hat rock-solid on 1 2 3 4 while snare shifts to 1, then e, then &, then a.",
          "Count every 16th syllable out loud to internalize each partial's exact pocket.",
          "Follow with the Flipped Hands grid in the Grid Lab routine to balance both sides.",
        ],
        steadyTempoRule: "Keep the quarter-note anchor completely immune to where the snare lands.",
        defaultMinutes: 3,
        recommendedSubdivision: 4,
        recommendCountSyllables: true,
        score: buildSixteenthGridScore({ lead: "R", variant: "hands", bpm: 68 }),
      },
      {
        id: "bf-4-five-stroke",
        order: 4,
        title: "Continuous 5-Stroke Roll (3/4)",
        subtitle: "Seamless alternating R-lead and L-lead doubles",
        exerciseSource: "Exercise 4 · Alternating Doubles",
        focusCue: "Bounce even doubles · Accent the 5th stroke · Flip lead hand with zero pause",
        checkpoints: [
          "Feel two 5-stroke rolls packed back-to-back across three beats: R R L L >R | L L R R >L.",
          "Make the second stroke of each double match the first in volume and spacing.",
          "Use relaxed open-close wrist/finger bounce instead of squeezing the stick.",
        ],
        steadyTempoRule: "Nail crisp, even doubles at 65–75 BPM before pushing toward roll speed.",
        defaultMinutes: 3,
        recommendedSubdivision: 4,
        score: buildFiveStrokeFlowScore({ variant: "squished-3-4", bpm: 75 }),
      },
      {
        id: "bf-5-moeller",
        order: 5,
        title: "Moeller Whip-Tap-Lift Triplets",
        subtitle: "Effortless accent vs. tap contrast in triplet flow",
        exerciseSource: "Exercise 5 · Moeller Technique",
        focusCue: "Whip low · Quiet tap · Tap on the wrist lift · Keep non-accented strokes whisper-low",
        checkpoints: [
          "Imagine a marionette string lifting your wrist: whip down on the accent and stop low.",
          "Play the second right-hand note as a quiet low tap, and the third on the way back up (lift).",
          "Keep the left hand relaxed and low in between so the accent pops effortlessly.",
        ],
        steadyTempoRule: "Exaggerate high-vs-low dynamic contrast slowly before raising tempo.",
        defaultMinutes: 3,
        recommendedSubdivision: 3,
        score: buildMoellerTripletsScore({ variant: "right-lead", bpm: 80 }),
      },
    ],
  },
  {
    id: "rebound-speed-warmup",
    title: "Pad Rebound & Symmetry Warm-Up",
    subtitle:
      "A snare-only daily warm-up that wakes up rebound control, opposite-lead singles, spaced doubles, and single-hand Moeller motion on both hands.",
    level: "All Levels",
    focusArea: "Snare / Practice Pad · Zero Kit Needed",
    sourceNote: "Pad-focused warm-up built from Exercises 1, 2, 4 & 5",
    steps: [
      {
        id: "rw-1-eights",
        order: 1,
        title: "8 on a Hand Warm-Up",
        subtitle: "Loose grip & even rebound at relaxed tempo",
        exerciseSource: "Exercise 1 · Rebound Strokes",
        focusCue: "Loosen grip · Let the pad return the stick · Match R & L sound",
        checkpoints: [
          "Start at 68 BPM with open back fingers riding the stick through every bounce.",
          "Listen for identical pitch and volume between your dominant and weaker hand.",
        ],
        steadyTempoRule: "Focus on zero forearm tension before worrying about BPM.",
        defaultMinutes: 2,
        recommendedSubdivision: 2,
        score: buildEightOnAHandScore(68),
      },
      {
        id: "rw-2-singles",
        order: 2,
        title: "Slow 8s into Singles",
        subtitle: "Clean 8th-to-16th transitions with 16th-note click",
        exerciseSource: "Exercise 2 · Single-Stroke Builder",
        focusCue: "Lock onto the 16th click · Keep L-lead bar just as relaxed as R-lead",
        checkpoints: [
          "Notice any hesitation entering bar 2 (L-lead) and keep stick heights low and even.",
          "Stay steady on the 16th grid rather than surging forward on the transitions.",
        ],
        steadyTempoRule: "Keep it at 60 BPM for pure precision; speed follows relaxation.",
        defaultMinutes: 3,
        recommendedSubdivision: 4,
        score: buildEightsIntoSinglesScore(60),
      },
      {
        id: "rw-3-five-prep",
        order: 3,
        title: "Spaced 5-Stroke Roll Prep",
        subtitle: "Reset posture between alternating R and L doubles",
        exerciseSource: "Exercise 4 · Prep Stage",
        focusCue: "R R L L >R (breathe) · L L R R >L (breathe)",
        checkpoints: [
          "Use the quarter-note accent to reset relaxed hands before flipping lead.",
          "Check that your second stroke in every double isn't quieter or rushed.",
        ],
        steadyTempoRule: "Once clean here, graduate to the continuous 3/4 5-Stroke Roll.",
        defaultMinutes: 2,
        recommendedSubdivision: 4,
        score: buildFiveStrokeFlowScore({ variant: "spaced", bpm: 72 }),
      },
      {
        id: "rw-4-moeller-prep",
        order: 4,
        title: "Single-Hand Moeller Isolation",
        subtitle: "1 bar right hand, 1 bar left hand whip-tap-lift",
        exerciseSource: "Exercise 5 · Single-Hand Prep",
        focusCue: "Whip (stay down) · Tap (stay down) · Lift (tap on the way up)",
        checkpoints: [
          "Master the three-stroke fluid wave on each hand alone before interleaving both hands.",
          "Keep the motion small and floppy—no rigid wrist snapping.",
        ],
        steadyTempoRule: "Only move to interleaved triplets once left hand matches right hand.",
        defaultMinutes: 3,
        recommendedSubdivision: 3,
        score: buildMoellerTripletsScore({ variant: "single-hand", bpm: 72 }),
      },
    ],
  },
  {
    id: "sixteenth-grid-lab",
    title: "16th-Note Grid & Weak-Hand Lab",
    subtitle:
      "Master every 16th-note placement across both hand leads and kick-vs-hat coordination, then finish with alternating Moeller accents.",
    level: "Intermediate",
    focusArea: "Subdivision Pocket · Hand Flip · Foot Grid",
    sourceNote: "Expanded Rhythmic Checklist & Symmetry Drills (Exercises 3 & 5)",
    steps: [
      {
        id: "gl-1-r-lead",
        order: 1,
        title: "16th Grid (Right Lead)",
        subtitle: "R steady quarters · L cycles 1 → e → & → a",
        exerciseSource: "Exercise 3 · Standard Lead",
        focusCue: "Count '1 e & a' aloud · Crisp unison on bar 1, zero flamming",
        checkpoints: [
          "On bar 1, land both sticks at the exact same instant (no accidental flam).",
          "Feel the 'e' right after the click and the 'a' pulling cleanly into the next beat.",
        ],
        steadyTempoRule: "If bar 2 ('e') or bar 4 ('a') wobbles, loop that single bar first.",
        defaultMinutes: 3,
        recommendedSubdivision: 4,
        recommendCountSyllables: true,
        score: buildSixteenthGridScore({ lead: "R", variant: "hands", bpm: 70 }),
      },
      {
        id: "gl-2-l-lead",
        order: 2,
        title: "16th Grid (Flipped Left Lead)",
        subtitle: "Flip hands: L keeps steady pulse while R shifts partials",
        exerciseSource: "Exercise 3 · Hand Flip",
        focusCue: "Flip lead · Keep your weaker hand rock-steady on beats 1 2 3 4",
        checkpoints: [
          "Do not let the steady left-hand quarter notes drift when the right hand plays 'e' or 'a'.",
          "Count out loud through all four bars to keep both hemispheres aligned.",
        ],
        steadyTempoRule: "Drop 5 BPM from your R-lead tempo if needed until the flip feels natural.",
        defaultMinutes: 3,
        recommendedSubdivision: 4,
        recommendCountSyllables: true,
        score: buildSixteenthGridScore({ lead: "L", variant: "hands", bpm: 64 }),
      },
      {
        id: "gl-3-kick-hat",
        order: 3,
        title: "16th Grid (Kick vs. Hi-Hat)",
        subtitle: "Transfer the 4-position checklist to your bass drum foot",
        exerciseSource: "Exercise 3 · Foot Independence Extension",
        focusCue: "Steady hat quarters · Place kick cleanly on 1, e, &, and a",
        checkpoints: [
          "This unlocks instant groove vocabulary—syncopated 'e' and 'a' kicks stop feeling awkward.",
          "Keep your upper body relaxed while your foot moves through the four grid positions.",
        ],
        steadyTempoRule: "Prioritize dead-clean unison on bar 1 and exact 'a' placement on bar 4.",
        defaultMinutes: 3,
        recommendedSubdivision: 4,
        recommendCountSyllables: true,
        score: buildSixteenthGridScore({ lead: "R", variant: "kick-hat", bpm: 68 }),
      },
      {
        id: "gl-4-moeller-left",
        order: 4,
        title: "Moeller Triplets (Left Whip)",
        subtitle: "Balance weak-hand accents with >L R L R L R",
        exerciseSource: "Exercise 5 · Left-Hand Symmetry",
        focusCue: "Lead whip on left hand · Right hand fills whisper-quiet taps",
        checkpoints: [
          "Apply the exact whip-tap-lift motion to your left wrist on beats 1 and 3.",
          "Keep unaccented strokes low and effortless so the beat-1 and beat-3 groove breathes.",
        ],
        steadyTempoRule: "Match the ease and volume profile of your right-lead Moeller triplets.",
        defaultMinutes: 3,
        recommendedSubdivision: 3,
        score: buildMoellerTripletsScore({ variant: "left-lead", bpm: 76 }),
      },
    ],
  },
];

export function getRoutineById(id: string | undefined): PracticeRoutine | undefined {
  if (!id) return undefined;
  return PRACTICE_ROUTINES.find((r) => r.id === id);
}

export function getRoutineStep(
  routine: PracticeRoutine,
  stepIndex: number,
): RoutineStep {
  const clamped = Math.max(0, Math.min(routine.steps.length - 1, stepIndex));
  return routine.steps[clamped]!;
}
