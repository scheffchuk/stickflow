import { buildPolyrhythmScore } from "./generators";
import { buildRudimentScore, getRudimentById } from "./rudiments";
import { getCountSyllable, type DrumNote, type DrumPiece, type DrumScore, type Hand } from "./score";

export interface CurriculumLesson {
  id: string;
  unitNumber: number;
  lessonNumber: number;
  title: string;
  summary: string;
  focus: string;
  targetBpm: number;
  minAccuracy: number;
  score: DrumScore;
}

export interface CurriculumUnit {
  unitNumber: number;
  title: string;
  subtitle: string;
  unlocksSummary: string;
  lessons: readonly CurriculumLesson[];
}

export interface LessonProgressRecord {
  bestAccuracy: number;
  bestBpm: number;
  mastered: boolean;
  attempts: number;
}

export interface PlacementStage {
  stage: 1 | 2 | 3;
  title: string;
  description: string;
  unlocksUpToUnit: number;
  targetBpm: number;
  minAccuracy: number;
  score: DrumScore;
}

function groove(
  id: string,
  title: string,
  subtitle: string,
  bpm: number,
  bars: number,
  hitsPerBar: readonly {
    beat: number;
    piece: DrumPiece;
    hand?: Hand;
    accent?: boolean;
    ghost?: boolean;
    duration?: number;
  }[],
  options?: { mode?: "snare" | "kit"; swing?: number; enforceSticking?: boolean },
): DrumScore {
  const notes: DrumNote[] = [];
  let idx = 0;
  for (let bar = 0; bar < bars; bar++) {
    for (const h of hitsPerBar) {
      notes.push({
        id: `${id}-${idx++}`,
        beat: Number((bar * 4 + h.beat).toFixed(4)),
        duration: h.duration ?? 0.5,
        piece: h.piece,
        hand: h.hand,
        accent: h.accent,
        ghost: h.ghost,
        syllable: getCountSyllable(h.beat),
      });
    }
  }
  notes.sort((a, b) => a.beat - b.beat);
  return {
    id,
    title,
    subtitle,
    mode: options?.mode ?? "kit",
    timeSignature: { beats: 4, beatValue: 4 },
    bars,
    bpm,
    swing: options?.swing,
    enforceSticking: options?.enforceSticking ?? false,
    notes,
    tags: ["curriculum"],
  };
}

const paradiddleRudiment = getRudimentById("single-paradiddle")!;
const flamRudiment = getRudimentById("flam")!;
const doubleStrokeRudiment = getRudimentById("double-stroke-open-roll")!;

export const CURRICULUM_UNITS: readonly CurriculumUnit[] = [
  {
    unitNumber: 1,
    title: "Pulse, Counting & First Beat",
    subtitle: "Lock in quarter notes, eighths, and your first 3-limb rock groove.",
    unlocksSummary: "Unlocks Unit 2 (Core Rock & Pop Grooves)",
    lessons: [
      {
        id: "u1-l1-quarter-pulse",
        unitNumber: 1,
        lessonNumber: 1,
        title: "Quarter-Note Pulse & Sticking",
        summary: "Alternate R and L evenly on beats 1 2 3 4.",
        focus: "Snare / Pad · R L R L",
        targetBpm: 80,
        minAccuracy: 85,
        score: groove(
          "u1-l1-quarter-pulse",
          "Quarter-Note Pulse",
          "Unit 1 · Lesson 1 · Snare Sticking",
          80,
          4,
          [
            { beat: 0, piece: "snare", hand: "R", accent: true, duration: 1 },
            { beat: 1, piece: "snare", hand: "L", duration: 1 },
            { beat: 2, piece: "snare", hand: "R", duration: 1 },
            { beat: 3, piece: "snare", hand: "L", duration: 1 },
          ],
          { mode: "snare", enforceSticking: true },
        ),
      },
      {
        id: "u1-l2-eighth-counting",
        unitNumber: 1,
        lessonNumber: 2,
        title: "Counting Eighths (1 & 2 & 3 & 4 &)",
        summary: "Subdivide every beat cleanly with steady alternating sticking.",
        focus: "Snare / Pad · Eighth-note flow",
        targetBpm: 84,
        minAccuracy: 85,
        score: groove(
          "u1-l2-eighth-counting",
          "Counting Eighths",
          "Unit 1 · Lesson 2 · 1 & 2 & 3 & 4 &",
          84,
          4,
          [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b, i) => ({
            beat: b,
            piece: "snare" as const,
            hand: i % 2 === 0 ? ("R" as const) : ("L" as const),
            accent: b === 0 || b === 2,
            duration: 0.5,
          })),
          { mode: "snare", enforceSticking: true },
        ),
      },
      {
        id: "u1-l3-first-rock-beat",
        unitNumber: 1,
        lessonNumber: 3,
        title: "Your First Rock Groove",
        summary: "Combine Hi-Hat quarter notes with Kick on 1 & 3 and Snare on 2 & 4.",
        focus: "Full Kit · Kick + Snare + Hi-Hat",
        targetBpm: 80,
        minAccuracy: 85,
        score: groove(
          "u1-l3-first-rock-beat",
          "First Rock Groove",
          "Unit 1 · Lesson 3 · 3-Limb Coordination",
          80,
          4,
          [
            { beat: 0, piece: "hihat-closed", hand: "R", duration: 1 },
            { beat: 0, piece: "kick", duration: 1 },
            { beat: 1, piece: "hihat-closed", hand: "R", duration: 1 },
            { beat: 1, piece: "snare", hand: "L", accent: true, duration: 1 },
            { beat: 2, piece: "hihat-closed", hand: "R", duration: 1 },
            { beat: 2, piece: "kick", duration: 1 },
            { beat: 3, piece: "hihat-closed", hand: "R", duration: 1 },
            { beat: 3, piece: "snare", hand: "L", accent: true, duration: 1 },
          ],
        ),
      },
    ],
  },
  {
    unitNumber: 2,
    title: "Core Rock & Pop Grooves",
    subtitle: "Build driving 8th-note hi-hat grooves, syncopated kicks, and open hat accents.",
    unlocksSummary: "Unlocks Unit 3, Sight-Reading L3–4, Rudiments Tier 2, Parrot Kit & Dropout 8–16",
    lessons: [
      {
        id: "u2-l1-eighth-rock",
        unitNumber: 2,
        lessonNumber: 1,
        title: "Classic 8th-Note Rock Beat",
        summary: "Steady 8th-note Hi-Hat with Kick on 1 & 3 and solid backbeat Snare on 2 & 4.",
        focus: "Full Kit · Driving 8th-Note Pocket",
        targetBpm: 90,
        minAccuracy: 85,
        score: groove(
          "u2-l1-eighth-rock",
          "Classic 8th-Note Rock Beat",
          "Unit 2 · Lesson 1 · Foundation Pocket",
          90,
          4,
          [
            ...[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b) => ({
              beat: b,
              piece: "hihat-closed" as const,
              hand: "R" as const,
            })),
            { beat: 0, piece: "kick" },
            { beat: 1, piece: "snare", hand: "L", accent: true },
            { beat: 2, piece: "kick" },
            { beat: 3, piece: "snare", hand: "L", accent: true },
          ],
        ),
      },
      {
        id: "u2-l2-kick-syncopation",
        unitNumber: 2,
        lessonNumber: 2,
        title: "Syncopated Bass Drum (& of 2, 3)",
        summary: "Land the kick off-beat on the & of 2 while keeping the hi-hat rock steady.",
        focus: "Full Kit · Foot Independence",
        targetBpm: 92,
        minAccuracy: 85,
        score: groove(
          "u2-l2-kick-syncopation",
          "Syncopated Kick Groove",
          "Unit 2 · Lesson 2 · Off-Beat Bass Drum",
          92,
          4,
          [
            ...[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b) => ({
              beat: b,
              piece: "hihat-closed" as const,
              hand: "R" as const,
            })),
            { beat: 0, piece: "kick" },
            { beat: 1, piece: "snare", hand: "L", accent: true },
            { beat: 1.5, piece: "kick" },
            { beat: 2, piece: "kick" },
            { beat: 3, piece: "snare", hand: "L", accent: true },
          ],
        ),
      },
      {
        id: "u2-l3-open-hihat-lift",
        unitNumber: 2,
        lessonNumber: 3,
        title: "Open Hi-Hat Lift & Choke",
        summary: "Open the hi-hat on the & of 4 and close it cleanly on beat 1.",
        focus: "Full Kit · Hi-Hat Control",
        targetBpm: 94,
        minAccuracy: 85,
        score: groove(
          "u2-l3-open-hihat-lift",
          "Open Hi-Hat Lift",
          "Unit 2 · Lesson 3 · Dynamic Hat Choke",
          94,
          4,
          [
            ...[0, 0.5, 1, 1.5, 2, 2.5, 3].map((b) => ({
              beat: b,
              piece: "hihat-closed" as const,
              hand: "R" as const,
            })),
            { beat: 3.5, piece: "hihat-open", hand: "R", accent: true },
            { beat: 0, piece: "kick" },
            { beat: 1, piece: "snare", hand: "L", accent: true },
            { beat: 2, piece: "kick" },
            { beat: 2.5, piece: "kick" },
            { beat: 3, piece: "snare", hand: "L", accent: true },
          ],
        ),
      },
    ],
  },
  {
    unitNumber: 3,
    title: "Essential Rudiments & Sticking",
    subtitle: "Build rebound control, paradiddle flow, and clean flams.",
    unlocksSummary: "Unlocks Unit 4, Sight-Reading L5–6, Rudiments Tier 3, Polyrhythms & Dropout 32",
    lessons: [
      {
        id: "u3-l1-double-stroke",
        unitNumber: 3,
        lessonNumber: 1,
        title: "Double Stroke Rebound Control",
        summary: "Keep the second bounce equal in volume and spacing to the first.",
        focus: "Snare / Pad · R R L L",
        targetBpm: 88,
        minAccuracy: 85,
        score: buildRudimentScore(doubleStrokeRudiment, 88),
      },
      {
        id: "u3-l2-single-paradiddle",
        unitNumber: 3,
        lessonNumber: 2,
        title: "Single Paradiddle Mastery",
        summary: "Accent each downbeat as your lead hand flips every beat.",
        focus: "Snare / Pad · >R L R R >L R L L",
        targetBpm: 88,
        minAccuracy: 85,
        score: buildRudimentScore(paradiddleRudiment, 88),
      },
      {
        id: "u3-l3-flam-control",
        unitNumber: 3,
        lessonNumber: 3,
        title: "Alternating Flams",
        summary: "Low grace note into a confident primary stroke on alternating hands.",
        focus: "Snare / Pad · fR fL fR fL",
        targetBpm: 84,
        minAccuracy: 85,
        score: buildRudimentScore(flamRudiment, 84),
      },
    ],
  },
  {
    unitNumber: 4,
    title: "Toms, Fills & Crash Recovery",
    subtitle: "Move around the kit smoothly and land back on beat 1 with confidence.",
    unlocksSummary: "Unlocks Unit 5 (16th Notes, Ghost Notes & Syncopation)",
    lessons: [
      {
        id: "u4-l1-tom-descent",
        unitNumber: 4,
        lessonNumber: 1,
        title: "Four-Voice Tom Descent",
        summary: "Walk cleanly down Snare → High Tom → Mid Tom → Floor Tom in 8th notes.",
        focus: "Full Kit · Kit Navigation",
        targetBpm: 92,
        minAccuracy: 85,
        score: groove(
          "u4-l1-tom-descent",
          "Four-Voice Tom Descent",
          "Unit 4 · Lesson 1 · Snare to Floor Tom",
          92,
          2,
          [
            { beat: 0, piece: "snare", hand: "R", accent: true },
            { beat: 0.5, piece: "snare", hand: "L" },
            { beat: 1, piece: "tom-high", hand: "R" },
            { beat: 1.5, piece: "tom-high", hand: "L" },
            { beat: 2, piece: "tom-mid", hand: "R" },
            { beat: 2.5, piece: "tom-mid", hand: "L" },
            { beat: 3, piece: "tom-floor", hand: "R" },
            { beat: 3.5, piece: "tom-floor", hand: "L" },
          ],
        ),
      },
      {
        id: "u4-l2-groove-plus-fill",
        unitNumber: 4,
        lessonNumber: 2,
        title: "3-Bar Groove + 1-Bar Fill",
        summary: "Hold a rock groove for three bars, execute a tom fill on bar 4, then resolve.",
        focus: "Full Kit · Phrase Structure",
        targetBpm: 94,
        minAccuracy: 85,
        score: (() => {
          const notes: DrumNote[] = [];
          let idx = 0;
          for (let bar = 0; bar < 3; bar++) {
            for (const b of [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]) {
              notes.push({
                id: `u4l2-${idx++}`,
                beat: bar * 4 + b,
                duration: 0.5,
                piece: bar === 0 && b === 0 ? "crash" : "hihat-closed",
                hand: "R",
                syllable: getCountSyllable(b),
              });
            }
            notes.push(
              { id: `u4l2-${idx++}`, beat: bar * 4, duration: 0.5, piece: "kick" },
              { id: `u4l2-${idx++}`, beat: bar * 4 + 1, duration: 0.5, piece: "snare", hand: "L", accent: true },
              { id: `u4l2-${idx++}`, beat: bar * 4 + 2, duration: 0.5, piece: "kick" },
              { id: `u4l2-${idx++}`, beat: bar * 4 + 3, duration: 0.5, piece: "snare", hand: "L", accent: true },
            );
          }
          const fillSeq: DrumPiece[] = [
            "snare",
            "snare",
            "tom-high",
            "tom-high",
            "tom-mid",
            "tom-mid",
            "tom-floor",
            "tom-floor",
          ];
          fillSeq.forEach((piece, i) => {
            notes.push({
              id: `u4l2-${idx++}`,
              beat: 12 + i * 0.5,
              duration: 0.5,
              piece,
              hand: i % 2 === 0 ? "R" : "L",
              syllable: getCountSyllable(i * 0.5),
            });
          });
          notes.sort((a, b) => a.beat - b.beat);
          return {
            id: "u4-l2-groove-plus-fill",
            title: "3-Bar Groove + 1-Bar Fill",
            subtitle: "Unit 4 · Lesson 2 · Phrase Transition",
            mode: "kit" as const,
            timeSignature: { beats: 4, beatValue: 4 as const },
            bars: 4,
            bpm: 94,
            notes,
            tags: ["curriculum", "fill"],
          };
        })(),
      },
      {
        id: "u4-l3-crash-recovery",
        unitNumber: 4,
        lessonNumber: 3,
        title: "Crash Accent & Ride Transition",
        summary: "Hit Crash + Kick on beat 1 and immediately flow onto the Ride cymbal.",
        focus: "Full Kit · Chorus Transition",
        targetBpm: 96,
        minAccuracy: 85,
        score: groove(
          "u4-l3-crash-recovery",
          "Crash to Ride Transition",
          "Unit 4 · Lesson 3 · Chorus Energy",
          96,
          4,
          [
            { beat: 0, piece: "crash", hand: "R", accent: true },
            ...[0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b) => ({
              beat: b,
              piece: "ride" as const,
              hand: "R" as const,
            })),
            { beat: 0, piece: "kick" },
            { beat: 1, piece: "snare", hand: "L", accent: true },
            { beat: 2, piece: "kick" },
            { beat: 2.5, piece: "kick" },
            { beat: 3, piece: "snare", hand: "L", accent: true },
          ],
        ),
      },
    ],
  },
  {
    unitNumber: 5,
    title: "16th Notes, Ghost Notes & Syncopation",
    subtitle: "Unlock funk dynamics, two-handed 16th hi-hats, and crisp ghost notes.",
    unlocksSummary: "Unlocks Unit 6 & Sight-Reading Levels 7–8",
    lessons: [
      {
        id: "u5-l1-sixteenth-hat",
        unitNumber: 5,
        lessonNumber: 1,
        title: "Two-Handed 16th Hi-Hat Groove",
        summary: "Alternate R L R L on the hi-hat while dropping right hand to snare on 2 & 4.",
        focus: "Full Kit · 1 e & a Groove",
        targetBpm: 82,
        minAccuracy: 85,
        score: groove(
          "u5-l1-sixteenth-hat",
          "16th-Note Hi-Hat Groove",
          "Unit 5 · Lesson 1 · 1 e & a",
          82,
          2,
          [
            ...Array.from({ length: 16 }, (_, i) => ({
              beat: i * 0.25,
              piece: i === 4 || i === 12 ? ("snare" as const) : ("hihat-closed" as const),
              hand: i % 2 === 0 ? ("R" as const) : ("L" as const),
              accent: i === 4 || i === 12,
              duration: 0.25,
            })),
            { beat: 0, piece: "kick", duration: 0.25 },
            { beat: 2, piece: "kick", duration: 0.25 },
            { beat: 2.5, piece: "kick", duration: 0.25 },
          ],
        ),
      },
      {
        id: "u5-l2-funk-ghosts",
        unitNumber: 5,
        lessonNumber: 2,
        title: "Funk Pocket With Ghost Notes",
        summary: "Contrast crisp backbeat snares with feather-light ghost notes on the 'a' of 2 and 'e' of 3.",
        focus: "Full Kit · Dynamic Contrast",
        targetBpm: 86,
        minAccuracy: 85,
        score: groove(
          "u5-l2-funk-ghosts",
          "Funk Ghost-Note Pocket",
          "Unit 5 · Lesson 2 · Whisper vs. Backbeat",
          86,
          4,
          [
            ...[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b) => ({
              beat: b,
              piece: "hihat-closed" as const,
              hand: "R" as const,
            })),
            { beat: 0, piece: "kick" },
            { beat: 1, piece: "snare", hand: "L", accent: true },
            { beat: 1.75, piece: "snare-ghost", hand: "L", ghost: true, duration: 0.25 },
            { beat: 2.25, piece: "snare-ghost", hand: "L", ghost: true, duration: 0.25 },
            { beat: 2.5, piece: "kick" },
            { beat: 3, piece: "snare", hand: "L", accent: true },
          ],
        ),
      },
      {
        id: "u5-l3-dotted-syncopation",
        unitNumber: 5,
        lessonNumber: 3,
        title: "Dotted-Eighth Snare Syncopation",
        summary: "Nail classic rock/funk syncopated rhythms on 1, 'a' of 1, and '&' of 2.",
        focus: "Snare / Pad · Dotted-8th & 16th",
        targetBpm: 88,
        minAccuracy: 85,
        score: groove(
          "u5-l3-dotted-syncopation",
          "Dotted-Eighth Syncopation",
          "Unit 5 · Lesson 3 · Precision Counting",
          88,
          4,
          [
            { beat: 0, piece: "snare", hand: "R", accent: true, duration: 0.75 },
            { beat: 0.75, piece: "snare", hand: "L", duration: 0.25 },
            { beat: 1.5, piece: "snare", hand: "R", accent: true, duration: 0.5 },
            { beat: 2, piece: "snare", hand: "L", duration: 0.75 },
            { beat: 2.75, piece: "snare", hand: "R", duration: 0.25 },
            { beat: 3, piece: "snare", hand: "L", accent: true, duration: 1 },
          ],
          { mode: "snare", enforceSticking: true },
        ),
      },
    ],
  },
  {
    unitNumber: 6,
    title: "Musical Styles & Polyrhythms",
    subtitle: "Expand into Blues Shuffles, Jazz Swing Ride, and 3:2 kit independence.",
    unlocksSummary: "Completes Core Curriculum Mastery",
    lessons: [
      {
        id: "u6-l1-blues-shuffle",
        unitNumber: 6,
        lessonNumber: 1,
        title: "Texas Blues Shuffle",
        summary: "Swung triplet feel on the ride/hat with solid 2 & 4 snare backbeats.",
        focus: "Full Kit · Swung Triplet Feel",
        targetBpm: 100,
        minAccuracy: 85,
        score: groove(
          "u6-l1-blues-shuffle",
          "Blues Shuffle",
          "Unit 6 · Lesson 1 · Triplet Swing",
          100,
          4,
          [
            ...[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b) => ({
              beat: b,
              piece: "ride" as const,
              hand: "R" as const,
            })),
            { beat: 0, piece: "kick" },
            { beat: 1, piece: "snare", hand: "L", accent: true },
            { beat: 2, piece: "kick" },
            { beat: 3, piece: "snare", hand: "L", accent: true },
          ],
          { swing: 1 },
        ),
      },
      {
        id: "u6-l2-jazz-ride",
        unitNumber: 6,
        lessonNumber: 2,
        title: "Jazz Ride Pattern + Hi-Hat Chick",
        summary: "Play the classic spang-a-lang Ride pattern with left-foot Hi-Hat pedal on 2 & 4.",
        focus: "Full Kit · Jazz Coordination",
        targetBpm: 112,
        minAccuracy: 85,
        score: groove(
          "u6-l2-jazz-ride",
          "Jazz Ride & Pedal Chick",
          "Unit 6 · Lesson 2 · Spang-a-lang",
          112,
          4,
          [
            { beat: 0, piece: "ride", hand: "R", duration: 1 },
            { beat: 1, piece: "ride", hand: "R", accent: true, duration: 0.5 },
            { beat: 1.5, piece: "ride", hand: "R", duration: 0.5 },
            { beat: 2, piece: "ride", hand: "R", duration: 1 },
            { beat: 3, piece: "ride", hand: "R", accent: true, duration: 0.5 },
            { beat: 3.5, piece: "ride", hand: "R", duration: 0.5 },
            { beat: 1, piece: "hihat-pedal", duration: 1 },
            { beat: 3, piece: "hihat-pedal", duration: 1 },
            { beat: 0, piece: "kick", duration: 1 },
          ],
          { swing: 1 },
        ),
      },
      {
        id: "u6-l3-poly-3-2",
        unitNumber: 6,
        lessonNumber: 3,
        title: "3:2 Kit Limb Polyrhythm",
        summary: "Ride plays steady 2-pulse while Kick & Snare weave an even 3-against-2.",
        focus: "Full Kit · Polyrhythmic Independence",
        targetBpm: 84,
        minAccuracy: 85,
        score: buildPolyrhythmScore({
          ratio: "3:2",
          stage: 5,
          mode: "kit",
          lead: "R",
          bpm: 84,
          bars: 4,
        }),
      },
    ],
  },
];

export const ALL_CURRICULUM_LESSONS: readonly CurriculumLesson[] = CURRICULUM_UNITS.flatMap(
  (u) => u.lessons,
);

export const PLACEMENT_TEST_STAGES: readonly PlacementStage[] = [
  {
    stage: 1,
    title: "Placement Stage 1 · Rock Pocket & Eighths",
    description: "Prove steady 8th-note kit pocket to unlock Units 1–2 and Intermediate Drills.",
    unlocksUpToUnit: 2,
    targetBpm: 92,
    minAccuracy: 85,
    score: CURRICULUM_UNITS[1]!.lessons[1]!.score,
  },
  {
    stage: 2,
    title: "Placement Stage 2 · Paradiddles & Fills",
    description: "Prove sticking control and paradigms to unlock Units 3–4, Polyrhythms, and Tier 3 Rudiments.",
    unlocksUpToUnit: 4,
    targetBpm: 95,
    minAccuracy: 85,
    score: buildRudimentScore(paradiddleRudiment, 95),
  },
  {
    stage: 3,
    title: "Placement Stage 3 · Syncopation & 3:2 Independence",
    description: "Prove advanced independence to unlock Unit 6 and Sight-Reading Levels 7–8.",
    unlocksUpToUnit: 5,
    targetBpm: 88,
    minAccuracy: 85,
    score: { ...CURRICULUM_UNITS[4]!.lessons[1]!.score, bpm: 88 },
  },
];

export interface UnlockState {
  unlockedLessonIds: Set<string>;
  masteredLessonIds: Set<string>;
  completedUnitNumbers: Set<number>;
  maxCompletedUnit: number;
  maxSightReadingLevel: number;
  maxRudimentTier: 1 | 2 | 3;
  polyrhythmUnlocked: boolean;
  parrotKitUnlocked: boolean;
  maxDropoutBars: number;
  nextRecommendedLesson: CurriculumLesson;
}

export function evaluateUnlocks(
  lessonProgress: Readonly<Record<string, LessonProgressRecord>>,
  placementLevel: number,
): UnlockState {
  const masteredLessonIds = new Set<string>();
  for (const [id, rec] of Object.entries(lessonProgress)) {
    if (rec.mastered) masteredLessonIds.add(id);
  }

  const placementUnlockedUnit =
    placementLevel >= 3 ? 5 : placementLevel === 2 ? 4 : placementLevel === 1 ? 2 : 0;

  const completedUnitNumbers = new Set<number>();
  for (const unit of CURRICULUM_UNITS) {
    const allMastered = unit.lessons.every((l) => masteredLessonIds.has(l.id));
    if (allMastered || unit.unitNumber <= placementUnlockedUnit) {
      completedUnitNumbers.add(unit.unitNumber);
    }
  }

  let maxCompletedUnit = 0;
  for (const unit of CURRICULUM_UNITS) {
    if (completedUnitNumbers.has(unit.unitNumber)) {
      maxCompletedUnit = Math.max(maxCompletedUnit, unit.unitNumber);
    }
  }

  const unlockedLessonIds = new Set<string>();
  for (let i = 0; i < ALL_CURRICULUM_LESSONS.length; i++) {
    const lesson = ALL_CURRICULUM_LESSONS[i]!;
    if (i === 0 || lesson.unitNumber <= placementUnlockedUnit + 1) {
      if (lesson.unitNumber <= placementUnlockedUnit) {
        unlockedLessonIds.add(lesson.id);
        continue;
      }
      if (lesson.unitNumber === placementUnlockedUnit + 1 && lesson.lessonNumber === 1) {
        unlockedLessonIds.add(lesson.id);
        continue;
      }
    }
    const prev = ALL_CURRICULUM_LESSONS[i - 1];
    if (!prev || masteredLessonIds.has(prev.id)) {
      unlockedLessonIds.add(lesson.id);
    }
  }

  const maxSightReadingLevel =
    maxCompletedUnit >= 5 ? 8 : maxCompletedUnit >= 3 ? 6 : maxCompletedUnit >= 2 ? 4 : 2;
  const maxRudimentTier: 1 | 2 | 3 =
    maxCompletedUnit >= 3 ? 3 : maxCompletedUnit >= 2 ? 2 : 1;
  const polyrhythmUnlocked = maxCompletedUnit >= 3;
  const parrotKitUnlocked = maxCompletedUnit >= 2;
  const maxDropoutBars = maxCompletedUnit >= 3 ? 32 : maxCompletedUnit >= 2 ? 16 : 4;

  const nextRecommendedLesson =
    ALL_CURRICULUM_LESSONS.find(
      (l) => unlockedLessonIds.has(l.id) && !masteredLessonIds.has(l.id),
    ) ?? ALL_CURRICULUM_LESSONS[ALL_CURRICULUM_LESSONS.length - 1]!;

  return {
    unlockedLessonIds,
    masteredLessonIds,
    completedUnitNumbers,
    maxCompletedUnit,
    maxSightReadingLevel,
    maxRudimentTier,
    polyrhythmUnlocked,
    parrotKitUnlocked,
    maxDropoutBars,
    nextRecommendedLesson,
  };
}
