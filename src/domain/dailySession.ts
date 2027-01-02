import {
  ALL_CURRICULUM_LESSONS,
  CURRICULUM_UNITS,
  type LessonCoaching,
  type UnlockState,
} from "./curriculum";
import { computeBpmMedal, type UserProgressSnapshot } from "./gamification";
import {
  buildPolyrhythmScore,
  generateSightReadingScore,
  type RhythmLevel,
} from "./generators";
import {
  buildEightOnAHandScore,
  buildEightsIntoSinglesScore,
  buildFiveStrokeFlowScore,
  buildMoellerTripletsScore,
  buildSixteenthGridScore,
  type MetronomeSubdivision,
} from "./routines";
import { buildRudimentScore, PAS_40_RUDIMENTS } from "./rudiments";
import type { DrumScore } from "./score";

export type DailySessionPreset = 5 | 10 | 15;
type DailySessionStepRole = "warmup" | "core" | "technique" | "reading";

interface CompletedSessionStepSnapshot {
  title: string;
  subtitle: string;
}

export interface DailySessionPinnedTargets {
  coreLessonId?: string;
  coreRudimentId?: string;
  techniqueRudimentId?: string;
}

export interface DailySessionRecord {
  dateKey: string;
  presetMinutes: DailySessionPreset;
  completedStepIds: string[];
  completedSteps?: Record<string, CompletedSessionStepSnapshot>;
  pinnedTargets?: DailySessionPinnedTargets;
  sessionXpEarned: number;
  completedAtDate: string | null;
}

interface DailySessionStep {
  id: DailySessionStepRole;
  roleLabel: string;
  title: string;
  subtitle: string;
  minutes: number;
  targetDurationSec?: number;
  warmUp?: boolean;
  score: DrumScore;
  focusCue: string;
  checkpoints: readonly string[];
  steadyTempoRule: string;
  recommendedSubdivision: MetronomeSubdivision;
  recommendCountSyllables?: boolean;
  lessonMeta?: {
    lessonId: string;
    targetBpm: number;
    minAccuracy: number;
  };
  coaching?: LessonCoaching;
  rudimentId?: string;
}

export interface DailySessionPlan {
  dateKey: string;
  presetMinutes: DailySessionPreset;
  totalMinutes: number;
  steps: readonly DailySessionStep[];
  nextUnlockSummary: string;
}

export const DAILY_SESSION_PRESETS: readonly {
  minutes: DailySessionPreset;
  label: string;
}[] = [
  { minutes: 5, label: "5 min" },
  { minutes: 10, label: "10 min" },
  { minutes: 15, label: "15 min" },
];

export function defaultSessionPresetForGoal(
  dailyGoalMinutes: 5 | 10 | 15 | 30,
): DailySessionPreset {
  if (dailyGoalMinutes <= 5) return 5;
  if (dailyGoalMinutes <= 10) return 10;
  return 15;
}

export function resolveDailySessionPreset(
  record: DailySessionRecord | undefined,
  todayYmd: string,
  dailyGoalMinutes: 5 | 10 | 15 | 30,
): DailySessionPreset {
  if (record && record.dateKey === todayYmd) {
    return record.presetMinutes;
  }
  return defaultSessionPresetForGoal(dailyGoalMinutes);
}

function hashDateSeed(dateKey: string, salt: number): number {
  let hash = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

interface WarmUpCandidate {
  title: string;
  subtitle: string;
  focusCue: string;
  checkpoints: readonly string[];
  steadyTempoRule: string;
  recommendedSubdivision: MetronomeSubdivision;
  recommendCountSyllables?: boolean;
  buildScore: () => DrumScore;
}

function getWarmUpCandidates(maxCompletedUnit: number): readonly WarmUpCandidate[] {
  const beginnerPool: WarmUpCandidate[] = [
    {
      title: "8 on a Hand Warm-Up",
      subtitle: "Loose grip and even wrist rebound",
      focusCue: "Wrist only · Let the stick bounce freely · Match R and L volume",
      checkpoints: [
        "Keep a relaxed fulcrum and let your back fingers ride the stick.",
        "Aim for identical stick height and tone between right and left hands.",
      ],
      steadyTempoRule: "Zero tension first; stay comfortable and steady.",
      recommendedSubdivision: 2,
      buildScore: () => buildEightOnAHandScore(68),
    },
    {
      title: "Slow 8s into Singles",
      subtitle: "Easy 8th-to-16th hand wake-up",
      focusCue: "Stay relaxed on the 16th click · Keep L-lead as calm as R-lead",
      checkpoints: [
        "Breathe through the transition from 8ths into opposite-lead 16ths.",
        "Keep stick heights low and smooth rather than pushing for speed.",
      ],
      steadyTempoRule: "Flow comfortably at 60 BPM without rushing the 16ths.",
      recommendedSubdivision: 4,
      buildScore: () => buildEightsIntoSinglesScore(60),
    },
  ];

  if (maxCompletedUnit <= 1) return beginnerPool;

  const developingPool: WarmUpCandidate[] = [
    {
      ...beginnerPool[0]!,
      buildScore: () => buildEightOnAHandScore(76),
    },
    {
      ...beginnerPool[1]!,
      title: "8s into Opposite-Lead Singles",
      buildScore: () => buildEightsIntoSinglesScore(70),
    },
    {
      title: "Spaced 5-Stroke Roll Prep",
      subtitle: "Relaxed alternating doubles with breathing room",
      focusCue: "R R L L >R (breathe) · L L R R >L (breathe)",
      checkpoints: [
        "Let the second bounce of each double match the first in volume.",
        "Use the quarter-note accent to reset hand relaxation before flipping lead.",
      ],
      steadyTempoRule: "Keep every double crisp and unhurried.",
      recommendedSubdivision: 4,
      buildScore: () => buildFiveStrokeFlowScore({ variant: "spaced", bpm: 72 }),
    },
    {
      title: "Single-Hand Moeller Wake-Up",
      subtitle: "1 bar right, 1 bar left whip-tap-lift motion",
      focusCue: "Whip low · Quiet tap · Lift smoothly on beat 3",
      checkpoints: [
        "Feel one fluid wave per beat rather than three stiff wrist strokes.",
        "Match left-hand fluidity to your dominant hand.",
      ],
      steadyTempoRule: "Keep non-accented taps whisper-low.",
      recommendedSubdivision: 3,
      buildScore: () => buildMoellerTripletsScore({ variant: "single-hand", bpm: 72 }),
    },
  ];

  if (maxCompletedUnit <= 4) return developingPool;

  return [
    {
      title: "8s into Opposite-Lead Singles",
      subtitle: "Brisk symmetry warm-up across both hand leads",
      focusCue: "Lock into the 16th click · Identical tone on L-lead and R-lead",
      checkpoints: [
        "Keep shoulders dropped and fingers relaxed as tempo rises.",
        "Check that the first note of each 16th bar lands dead on the beat.",
      ],
      steadyTempoRule: "Prioritize even spacing over raw speed.",
      recommendedSubdivision: 4,
      buildScore: () => buildEightsIntoSinglesScore(80),
    },
    {
      title: "Continuous 5-Stroke Roll (3/4)",
      subtitle: "Seamless alternating R-lead and L-lead doubles",
      focusCue: "Bounce even doubles · Accent the 5th stroke · Zero pause on the flip",
      checkpoints: [
        "Keep open-close rebound loose across the 3/4 cycle.",
        "Match right-lead and left-lead accent height.",
      ],
      steadyTempoRule: "Lock clean doubles before nudging tempo up.",
      recommendedSubdivision: 4,
      buildScore: () => buildFiveStrokeFlowScore({ variant: "squished-3-4", bpm: 78 }),
    },
    {
      title: "Moeller Triplet Accents",
      subtitle: "Fluid whip-tap-lift triplet flow",
      focusCue: "Whip down on 1 & 3 · Keep fill taps whisper-low",
      checkpoints: [
        "Use a loose marionette-string wrist motion for effortless accents.",
        "Keep inner triplet strokes even and relaxed.",
      ],
      steadyTempoRule: "Exaggerate accent-to-tap contrast cleanly.",
      recommendedSubdivision: 3,
      buildScore: () => buildMoellerTripletsScore({ variant: "right-lead", bpm: 84 }),
    },
    {
      title: "16th-Note Grid Warm-Up",
      subtitle: "Steady quarters while shifting 1 → e → & → a",
      focusCue: "Count '1 e & a' out loud · Lock unison bar 1 cleanly",
      checkpoints: [
        "Keep the hi-hat anchor completely steady as the snare shifts partials.",
        "Feel the 'e' and 'a' placements without tensing up.",
      ],
      steadyTempoRule: "Never let the anchor hand drift when shifting partials.",
      recommendedSubdivision: 4,
      recommendCountSyllables: true,
      buildScore: () => buildSixteenthGridScore({ lead: "R", variant: "hands", bpm: 72 }),
    },
  ];
}

function buildWarmUpStep(
  unlocks: UnlockState,
  dateKey: string,
  minutes: number,
): DailySessionStep {
  const pool = getWarmUpCandidates(unlocks.maxCompletedUnit);
  const picked = pool[hashDateSeed(dateKey, 11) % pool.length]!;
  return {
    id: "warmup",
    roleLabel: "Warm-Up",
    title: picked.title,
    subtitle: picked.subtitle,
    minutes,
    targetDurationSec: minutes * 60,
    warmUp: true,
    score: picked.buildScore(),
    focusCue: picked.focusCue,
    checkpoints: picked.checkpoints,
    steadyTempoRule: picked.steadyTempoRule,
    recommendedSubdivision: picked.recommendedSubdivision,
    recommendCountSyllables: picked.recommendCountSyllables,
  };
}

function pickRudimentCandidate(
  snapshot: UserProgressSnapshot,
  unlocks: UnlockState,
  dateKey: string,
  salt: number,
  excludeId?: string,
) {
  const unlocked = PAS_40_RUDIMENTS.filter(
    (r) => r.tier <= unlocks.maxRudimentTier && r.id !== excludeId,
  );
  const pool = unlocked.length > 0 ? unlocked : PAS_40_RUDIMENTS;

  const nonGold = pool.filter((r) => {
    const lanes = snapshot.rudimentProgress[r.id];
    const best = Object.values(lanes ?? {}).reduce(
      (acc, l) => (l && l.bestBpm > acc.bestBpm ? l : acc),
      { bestBpm: 0, bestAccuracy: 0, attempts: 0 },
    );
    const medal = computeBpmMedal(best.bestBpm, r.targetBpm, best.bestAccuracy);
    return medal !== "gold" && medal !== "platinum";
  });

  const targetPool = nonGold.length > 0 ? nonGold : pool;
  const unattempted = targetPool.filter(
    (r) => Object.keys(snapshot.rudimentProgress[r.id] ?? {}).length === 0,
  );

  if (unattempted.length > 0) {
    const windowSize = Math.min(4, unattempted.length);
    return unattempted[hashDateSeed(dateKey, salt) % windowSize]!;
  }
  return targetPool[hashDateSeed(dateKey, salt) % targetPool.length]!;
}

function buildCoreFocusStep(
  snapshot: UserProgressSnapshot,
  unlocks: UnlockState,
  dateKey: string,
  minutes: number,
  pinnedTargets?: DailySessionPinnedTargets,
): DailySessionStep {
  const pinnedLesson = pinnedTargets?.coreLessonId
    ? ALL_CURRICULUM_LESSONS.find((l) => l.id === pinnedTargets.coreLessonId)
    : undefined;
  const allMastered = unlocks.masteredLessonIds.size >= ALL_CURRICULUM_LESSONS.length;
  if (pinnedLesson || !allMastered) {
    const lesson = pinnedLesson ?? unlocks.nextRecommendedLesson;
    return {
      id: "core",
      roleLabel: "Core Focus",
      title: lesson.title,
      subtitle: `Unit ${lesson.unitNumber}.${lesson.lessonNumber} · Target ${lesson.targetBpm} BPM (${lesson.minAccuracy}%)`,
      minutes,
      score: lesson.score,
      focusCue: lesson.coaching.focusCue,
      checkpoints: lesson.coaching.checkpoints,
      steadyTempoRule: lesson.coaching.steadyTempoRule,
      recommendedSubdivision: lesson.coaching.recommendedSubdivision,
      recommendCountSyllables: lesson.coaching.recommendCountSyllables,
      lessonMeta: {
        lessonId: lesson.id,
        targetBpm: lesson.targetBpm,
        minAccuracy: lesson.minAccuracy,
      },
      coaching: lesson.coaching,
    };
  }

  const slot = hashDateSeed(dateKey, 23) % 3;
  if (slot === 0 && !pinnedTargets?.coreRudimentId) {
    const score = buildSixteenthGridScore({ lead: "R", variant: "kick-hat", bpm: 74 });
    return {
      id: "core",
      roleLabel: "Core Focus",
      title: score.title,
      subtitle: "Mastery maintenance · Foot-to-hand 16th-note independence",
      minutes,
      targetDurationSec: minutes * 60,
      score,
      focusCue: "Keep steady hi-hat quarters while kick shifts 1 → e → & → a",
      checkpoints: [
        "Lock dead-clean unison on bar 1 before moving through e, &, and a.",
        "Keep upper body relaxed as bass drum placement shifts.",
      ],
      steadyTempoRule: "Maintain crisp pocket before pushing BPM.",
      recommendedSubdivision: 4,
      recommendCountSyllables: true,
    };
  }

  if (slot === 1 && !pinnedTargets?.coreRudimentId) {
    const score = buildPolyrhythmScore({
      ratio: hashDateSeed(dateKey, 29) % 2 === 0 ? "3:2" : "4:3",
      stage: 5,
      mode: "kit",
      lead: "R",
      bpm: 86,
    });
    return {
      id: "core",
      roleLabel: "Core Focus",
      title: score.title,
      subtitle: "Mastery maintenance · Four-limb polyrhythm pocket",
      minutes,
      score,
      focusCue: "Hear both pulse layers simultaneously rather than counting mechanically",
      checkpoints: [
        "Keep both voices balanced in volume with zero rushing on the composite hits.",
        "Lock beat 1 together cleanly on every bar.",
      ],
      steadyTempoRule: "Drop 5 BPM if either layer loses its even feel.",
      recommendedSubdivision: 1,
    };
  }

  const pinnedCoreRud = pinnedTargets?.coreRudimentId
    ? PAS_40_RUDIMENTS.find((r) => r.id === pinnedTargets.coreRudimentId)
    : undefined;
  const rud = pinnedCoreRud ?? pickRudimentCandidate(snapshot, unlocks, dateKey, 31);
  return {
    id: "core",
    roleLabel: "Core Focus",
    title: `#${rud.number} ${rud.name}`,
    subtitle: `Mastery maintenance · ${rud.stickingSummary.replaceAll(" | ", "  ")}`,
    minutes,
    score: buildRudimentScore(rud),
    focusCue: `Clean sticking (${rud.stickingSummary}) · Aim for 90%+ accuracy toward ${rud.targetBpm} BPM`,
    checkpoints: [
      "Keep alternating hands identical in height and tone.",
      "Push tempo only after locking clean sticking at 90%+ accuracy.",
    ],
    steadyTempoRule: `Target ${rud.targetBpm} BPM for Gold medal mastery.`,
    recommendedSubdivision: 2,
    rudimentId: rud.id,
  };
}

function buildTechniqueStep(
  snapshot: UserProgressSnapshot,
  unlocks: UnlockState,
  dateKey: string,
  minutes: number,
  excludeRudimentId?: string,
  pinnedTargets?: DailySessionPinnedTargets,
): DailySessionStep {
  const pinnedTechRud = pinnedTargets?.techniqueRudimentId
    ? PAS_40_RUDIMENTS.find((r) => r.id === pinnedTargets.techniqueRudimentId)
    : undefined;
  const useSkillBlock =
    !pinnedTechRud &&
    unlocks.maxCompletedUnit >= 2 &&
    hashDateSeed(dateKey, 41) % 3 === 0;

  if (useSkillBlock) {
    const useFlipped = unlocks.maxCompletedUnit >= 4 && hashDateSeed(dateKey, 43) % 2 === 1;
    const score = useFlipped
      ? buildSixteenthGridScore({ lead: "L", variant: "hands", bpm: 66 })
      : buildSixteenthGridScore({ lead: "R", variant: "hands", bpm: 68 });
    return {
      id: "technique",
      roleLabel: "Technique",
      title: score.title,
      subtitle: score.subtitle ?? "Steady quarters while shifting 16th partials",
      minutes,
      targetDurationSec: minutes * 60,
      score,
      focusCue: "Count '1 e & a' aloud · Keep the quarter-note anchor rock-solid",
      checkpoints: [
        "Nail unison bar 1 with zero accidental flamming.",
        "Keep the steady pulse hand completely immune to where the moving hand lands.",
      ],
      steadyTempoRule: "Stay relaxed until every 16th partial feels natural.",
      recommendedSubdivision: 4,
      recommendCountSyllables: true,
    };
  }

  const rud =
    pinnedTechRud ?? pickRudimentCandidate(snapshot, unlocks, dateKey, 37, excludeRudimentId);
  return {
    id: "technique",
    roleLabel: "Technique",
    title: `#${rud.number} ${rud.name}`,
    subtitle: `${rud.stickingSummary.replaceAll(" | ", "  ")} · Target ${rud.targetBpm} BPM`,
    minutes,
    score: buildRudimentScore(rud),
    focusCue: `Enforce exact sticking: ${rud.stickingSummary.replaceAll(" | ", " · ")}`,
    checkpoints: [
      "Keep dominant and weak hands matched in volume and timing.",
      "Play cleanly at 90%+ accuracy to advance your BPM medal.",
    ],
    steadyTempoRule: `Build steadily toward ${rud.targetBpm} BPM with zero tension.`,
    recommendedSubdivision: 2,
    rudimentId: rud.id,
  };
}

function buildReadingStep(
  unlocks: UnlockState,
  dateKey: string,
  minutes: number,
): DailySessionStep {
  const level = Math.min(8, Math.max(1, unlocks.maxSightReadingLevel)) as RhythmLevel;
  const mode = unlocks.maxCompletedUnit >= 5 ? "kit" : "snare";
  const bpm = unlocks.maxCompletedUnit >= 4 ? 96 : 82;
  const score = generateSightReadingScore({
    seed: hashDateSeed(dateKey, 53),
    level,
    mode,
    bars: 8,
    bpm,
    timeSignature: { beats: 4, beatValue: 4 },
    includeRests: true,
  });

  return {
    id: "reading",
    roleLabel: "Reading",
    title: `Sight-Reading · Level ${level}`,
    subtitle: `${mode === "kit" ? "Drum kit" : "Snare"} · 8 bars · ${bpm} BPM`,
    minutes,
    score,
    focusCue: "Read one beat ahead of the playhead · Keep going even after a slip",
    checkpoints: [
      "Scan the upcoming bar while your hands finish the current beat.",
      "Keep counting steady through rests so you re-enter on time.",
    ],
    steadyTempoRule: "Sight-read once through at a steady tempo before tweaking BPM.",
    recommendedSubdivision: level >= 4 ? 4 : 2,
    recommendCountSyllables: level <= 3,
  };
}

function buildNextUnlockSummary(unlocks: UnlockState): string {
  if (unlocks.masteredLessonIds.size >= ALL_CURRICULUM_LESSONS.length) {
    return "All 8 curriculum units mastered";
  }
  const lesson = unlocks.nextRecommendedLesson;
  const unit = CURRICULUM_UNITS.find((u) => u.unitNumber === lesson.unitNumber);
  if (!unit) {
    return `Unit ${lesson.unitNumber}.${lesson.lessonNumber} · ${lesson.title}`;
  }
  const masteredInUnit = unit.lessons.filter((l) =>
    unlocks.masteredLessonIds.has(l.id),
  ).length;
  const remaining = Math.max(1, unit.lessons.length - masteredInUnit);
  if (remaining === 1) {
    return `1 lesson left to finish Unit ${unit.unitNumber}`;
  }
  return `Unit ${unit.unitNumber} · ${masteredInUnit}/${unit.lessons.length} lessons mastered`;
}

export function extractSessionPinnedTargets(
  plan: DailySessionPlan,
): DailySessionPinnedTargets {
  const core = plan.steps.find((s) => s.id === "core");
  const technique = plan.steps.find((s) => s.id === "technique");
  return {
    ...(core?.lessonMeta?.lessonId ? { coreLessonId: core.lessonMeta.lessonId } : {}),
    ...(core?.rudimentId ? { coreRudimentId: core.rudimentId } : {}),
    ...(technique?.rudimentId ? { techniqueRudimentId: technique.rudimentId } : {}),
  };
}

export function buildDailySession(
  snapshot: UserProgressSnapshot,
  unlocks: UnlockState,
  dateKey: string,
  presetMinutes: DailySessionPreset,
): DailySessionPlan {
  const pinnedTargets =
    snapshot.dailySession?.dateKey === dateKey
      ? snapshot.dailySession.pinnedTargets
      : undefined;
  const warmUpMinutes = presetMinutes === 15 ? 3 : 2;
  const coreMinutes = presetMinutes === 5 ? 3 : 4;
  const warmUp = buildWarmUpStep(unlocks, dateKey, warmUpMinutes);
  const core = buildCoreFocusStep(snapshot, unlocks, dateKey, coreMinutes, pinnedTargets);

  const steps: DailySessionStep[] = [warmUp, core];

  if (presetMinutes >= 10) {
    steps.push(
      buildTechniqueStep(snapshot, unlocks, dateKey, 4, core.rudimentId, pinnedTargets),
    );
  }
  if (presetMinutes === 15) {
    steps.push(buildReadingStep(unlocks, dateKey, 4));
  }

  return {
    dateKey,
    presetMinutes,
    totalMinutes: steps.reduce((sum, s) => sum + s.minutes, 0),
    steps,
    nextUnlockSummary: buildNextUnlockSummary(unlocks),
  };
}

export function getCompletedStepIdSet(
  record: DailySessionRecord | undefined,
  todayYmd: string,
): Set<string> {
  if (!record || record.dateKey !== todayYmd) return new Set();
  return new Set(record.completedStepIds);
}

export function isDailySessionComplete(
  plan: DailySessionPlan,
  record: DailySessionRecord | undefined,
): boolean {
  const done = getCompletedStepIdSet(record, plan.dateKey);
  return plan.steps.length > 0 && plan.steps.every((s) => done.has(s.id));
}

export function formatTimerClock(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function resolveSessionTransitionKind(options: {
  hasNextStep: boolean;
  sessionCompleted: boolean;
  dailyChallengeDone: boolean;
}): "next-step" | "daily-challenge" | "finish" {
  if (options.hasNextStep) return "next-step";
  if (options.sessionCompleted && !options.dailyChallengeDone) return "daily-challenge";
  return "finish";
}
