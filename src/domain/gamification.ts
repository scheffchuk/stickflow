import type { LessonProgressRecord, UnlockState } from "./curriculum";
import {
  ALL_DIMITRI_LESSONS,
  evaluateDimitriUnlocks,
} from "./dimitriCurriculum";
import type { PerformanceResult, TakeGrade } from "./grader";
import type { RoutineProgressRecord } from "./routines";
import { PAS_40_RUDIMENTS } from "./rudiments";
import type { InputLane } from "./score";

export type MedalTier = "none" | "bronze" | "silver" | "gold" | "platinum";

export function computeBpmMedal(
  bestBpm: number,
  targetBpm: number,
  bestAccuracy: number,
): MedalTier {
  if (bestAccuracy < 90 || bestBpm <= 0) return "none";
  const ratio = bestBpm / targetBpm;
  if (ratio >= 1.2) return "platinum";
  if (ratio >= 1.0) return "gold";
  if (ratio >= 0.8) return "silver";
  if (ratio >= 0.6) return "bronze";
  return "none";
}

export interface DrummerRank {
  level: number;
  title: string;
  minXp: number;
  nextXp: number;
}

const DRUMMER_RANKS: readonly DrummerRank[] = [
  { level: 1, title: "Novice", minXp: 0, nextXp: 300 },
  { level: 2, title: "Timekeeper", minXp: 300, nextXp: 900 },
  { level: 3, title: "Pocket Builder", minXp: 900, nextXp: 2000 },
  { level: 4, title: "Groove Architect", minXp: 2000, nextXp: 4000 },
  { level: 5, title: "Session Pro", minXp: 4000, nextXp: 7500 },
  { level: 6, title: "Virtuoso", minXp: 7500, nextXp: 15000 },
];

export function getDrummerRank(xp: number): {
  rank: DrummerRank;
  progressPct: number;
  xpToNext: number;
} {
  let current = DRUMMER_RANKS[0]!;
  for (const r of DRUMMER_RANKS) {
    if (xp >= r.minXp) current = r;
  }
  const span = Math.max(1, current.nextXp - current.minXp);
  const progressPct = Math.min(100, Math.round(((xp - current.minXp) / span) * 100));
  const xpToNext = Math.max(0, current.nextXp - xp);
  return { rank: current, progressPct, xpToNext };
}

export function calculateTakeXp(result: PerformanceResult, isFirstMastery: boolean): number {
  const gradeBonus: Record<TakeGrade, number> = {
    S: 75,
    A: 55,
    B: 38,
    C: 24,
    TRY_AGAIN: 12,
  };
  const comboBonus = Math.min(30, Math.floor(result.maxCombo / 4) * 3);
  const masteryBonus = isFirstMastery ? 60 : 0;
  return gradeBonus[result.grade] + comboBonus + masteryBonus;
}

export interface StreakState {
  currentStreak: number;
  bestStreak: number;
  streakFreezes: number;
  lastPracticeDate: string | null;
  todayDate?: string | null;
  todayMinutes: number;
  dailyGoalMinutes: 5 | 10 | 15 | 30;
}

function diffDaysUtc(earlierYmd: string, laterYmd: string): number {
  const a = Date.parse(`${earlierYmd}T00:00:00Z`);
  const b = Date.parse(`${laterYmd}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function recordPracticeMinutes(
  streak: StreakState,
  minutesAdded: number,
  todayYmd: string,
): StreakState {
  const activeDay = streak.todayDate ?? streak.lastPracticeDate;
  const sameDay = activeDay === todayYmd;
  const prevTodayMinutes = sameDay ? streak.todayMinutes : 0;
  const nextTodayMinutes = Number((prevTodayMinutes + minutesAdded).toFixed(2));
  const alreadyHitGoalToday = streak.lastPracticeDate === todayYmd;
  const justHitGoal =
    !alreadyHitGoalToday && nextTodayMinutes >= streak.dailyGoalMinutes;

  if (!justHitGoal) {
    return {
      ...streak,
      todayDate: todayYmd,
      todayMinutes: nextTodayMinutes,
    };
  }

  let nextStreak = streak.currentStreak;
  let nextFreezes = streak.streakFreezes;

  if (!streak.lastPracticeDate) {
    nextStreak = 1;
  } else {
    const gap = diffDaysUtc(streak.lastPracticeDate, todayYmd);
    if (gap === 0 && streak.currentStreak === 0) {
      nextStreak = 1;
    } else if (gap === 1) {
      nextStreak = streak.currentStreak + 1;
    } else if (gap === 2 && streak.streakFreezes > 0) {
      nextFreezes -= 1;
      nextStreak = streak.currentStreak + 1;
    } else if (gap > 1) {
      nextStreak = 1;
    }
  }

  if (nextStreak > 0 && nextStreak % 7 === 0) {
    nextFreezes = Math.min(5, nextFreezes + 1);
  }

  return {
    ...streak,
    currentStreak: nextStreak,
    bestStreak: Math.max(streak.bestStreak, nextStreak),
    streakFreezes: nextFreezes,
    lastPracticeDate: todayYmd,
    todayDate: todayYmd,
    todayMinutes: nextTodayMinutes,
  };
}

interface RudimentLaneStats {
  bestBpm: number;
  bestAccuracy: number;
  attempts: number;
}

export interface UserProgressSnapshot {
  xp: number;
  streak: StreakState;
  placementLevel: number;
  lessonProgress: Record<string, LessonProgressRecord>;
  rudimentProgress: Record<string, Partial<Record<InputLane, RudimentLaneStats>>>;
  routineProgress?: Record<string, RoutineProgressRecord>;
  completedDailyDates: string[];
  dropoutBestBars: number;
  parrotClears: number;
  polyrhythmStagesCleared: number;
  customPatternsCreated: number;
  importedScoresCount: number;
  totalTakes: number;
  sGradeTakes: number;
  maxComboEver: number;
  speedTrainerBumps: number;
}

export interface MilestoneBadge {
  id: string;
  title: string;
  description: string;
  category: "curriculum" | "rudiments" | "timing" | "consistency" | "creativity";
  earned: boolean;
}

export function evaluateBadges(
  snapshot: UserProgressSnapshot,
  unlocks: UnlockState,
): MilestoneBadge[] {
  const rudimentMedals = PAS_40_RUDIMENTS.map((r) => {
    const lanes = snapshot.rudimentProgress[r.id];
    const best = Object.values(lanes ?? {}).reduce(
      (acc, l) => (l && l.bestBpm > acc.bestBpm ? l : acc),
      { bestBpm: 0, bestAccuracy: 0, attempts: 0 },
    );
    return computeBpmMedal(best.bestBpm, r.targetBpm, best.bestAccuracy);
  });

  const bronzePlus = rudimentMedals.filter((m) => m !== "none").length;
  const goldPlus = rudimentMedals.filter((m) => m === "gold" || m === "platinum").length;
  const platinumCount = rudimentMedals.filter((m) => m === "platinum").length;
  const paradiddleBest = Math.max(
    0,
    ...Object.values(snapshot.rudimentProgress["single-paradiddle"] ?? {}).map((l) => l?.bestBpm ?? 0),
  );
  const routineRecords = Object.values(snapshot.routineProgress ?? {});
  const totalRoutineCompletions = routineRecords.reduce((acc, rec) => acc + rec.completions, 0);
  const foundationsCompleted =
    (snapshot.routineProgress?.["beginner-foundations"]?.completions ?? 0) >= 1;
  const dimitriUnlocks = evaluateDimitriUnlocks(snapshot.lessonProgress, snapshot.placementLevel);
  const dimitriMasteredCount = ALL_DIMITRI_LESSONS.filter((l) =>
    dimitriUnlocks.masteredLessonIds.has(l.id),
  ).length;

  return [
    { id: "first-take", title: "First Groove", description: "Complete your very first scored take.", category: "consistency", earned: snapshot.totalTakes >= 1 },
    { id: "ten-takes", title: "Warming Up", description: "Log 10 scored practice takes.", category: "consistency", earned: snapshot.totalTakes >= 10 },
    { id: "fifty-takes", title: "Woodshedder", description: "Log 50 scored practice takes.", category: "consistency", earned: snapshot.totalTakes >= 50 },
    { id: "streak-3", title: "3-Day Pulse", description: "Hit your daily goal 3 days in a row.", category: "consistency", earned: snapshot.streak.bestStreak >= 3 },
    { id: "streak-7", title: "Weekly Pocket", description: "Reach a 7-day streak and earn a Streak Freeze.", category: "consistency", earned: snapshot.streak.bestStreak >= 7 },
    { id: "streak-30", title: "Iron Metronome", description: "Hold a 30-day practice streak.", category: "consistency", earned: snapshot.streak.bestStreak >= 30 },
    { id: "daily-1", title: "Daily Challenger", description: "Complete a Daily Challenge.", category: "consistency", earned: snapshot.completedDailyDates.length >= 1 },
    { id: "daily-7", title: "Seven Dailies", description: "Complete 7 Daily Challenges.", category: "consistency", earned: snapshot.completedDailyDates.length >= 7 },
    { id: "unit-1", title: "Pulse Locked", description: "Master Unit 1 (Pulse, Counting & First Beat).", category: "curriculum", earned: unlocks.completedUnitNumbers.has(1) },
    { id: "unit-2", title: "Rock Foundation", description: "Master Unit 2 (Core Rock & Pop Grooves).", category: "curriculum", earned: unlocks.completedUnitNumbers.has(2) },
    { id: "unit-3", title: "Stick Control", description: "Master Unit 3 (Essential Rudiments & Sticking).", category: "curriculum", earned: unlocks.completedUnitNumbers.has(3) },
    { id: "unit-4", title: "Fill Navigator", description: "Master Unit 4 (Toms, Fills & Crash Recovery).", category: "curriculum", earned: unlocks.completedUnitNumbers.has(4) },
    { id: "unit-5", title: "Funk Pocket", description: "Master Unit 5 (16th Notes & Ghost Notes).", category: "curriculum", earned: unlocks.completedUnitNumbers.has(5) },
    { id: "unit-6", title: "Complete Drummer", description: "Master all 6 core curriculum units.", category: "curriculum", earned: unlocks.completedUnitNumbers.has(6) },
    { id: "rudiment-5", title: "Pad Apprentice", description: "Earn Bronze+ on 5 PAS rudiments.", category: "rudiments", earned: bronzePlus >= 5 },
    { id: "rudiment-20", title: "Half the 40", description: "Earn Bronze+ on 20 PAS rudiments.", category: "rudiments", earned: bronzePlus >= 20 },
    { id: "rudiment-gold-10", title: "Gold Hands", description: "Earn Gold+ on 10 PAS rudiments.", category: "rudiments", earned: goldPlus >= 10 },
    { id: "rudiment-plat-1", title: "Blazing Chops", description: "Earn a Platinum BPM medal on any rudiment.", category: "rudiments", earned: platinumCount >= 1 },
    { id: "paradiddle-120", title: "120 BPM Paradiddle", description: "Play the Single Paradiddle cleanly at 120+ BPM.", category: "rudiments", earned: paradiddleBest >= 120 },
    { id: "s-grade", title: "Laser Precision", description: "Score an S grade (97%+) on any exercise.", category: "timing", earned: snapshot.sGradeTakes >= 1 },
    { id: "combo-32", title: "In The Zone", description: "Hit a 32-note streak without a miss.", category: "timing", earned: snapshot.maxComboEver >= 32 },
    { id: "dropout-8", title: "Internal Clock", description: "Survive 8 silent bars in Dropout.", category: "timing", earned: snapshot.dropoutBestBars >= 8 },
    { id: "dropout-16", title: "Human Click Track", description: "Survive 16+ silent bars in Dropout.", category: "timing", earned: snapshot.dropoutBestBars >= 16 },
    { id: "speed-ramp", title: "Tempo Climber", description: "Trigger 3 automatic BPM bumps in Speed Trainer.", category: "timing", earned: snapshot.speedTrainerBumps >= 3 },
    { id: "routine-first", title: "Routine Builder", description: "Complete a full guided practice routine.", category: "consistency", earned: totalRoutineCompletions >= 1 },
    { id: "routine-foundations", title: "Solid Foundation", description: "Complete the Beginner Hand Foundations routine.", category: "consistency", earned: foundationsCompleted },
    { id: "dimitri-u1", title: "Rebound Disciplined", description: "Master Unit 1 of the Dimitri Fantini Method.", category: "curriculum", earned: dimitriUnlocks.completedUnitNumbers.has(1) },
    { id: "dimitri-half", title: "Fantini Apprentice", description: "Master 16 lessons in the Dimitri Fantini Method.", category: "curriculum", earned: dimitriMasteredCount >= 16 },
    { id: "dimitri-complete", title: "Fantini Method Complete", description: "Master all 8 units of the Dimitri Fantini Method.", category: "curriculum", earned: dimitriUnlocks.completedUnitNumbers.has(8) },
    { id: "creator", title: "Beat Maker", description: "Create a custom groove or import MIDI/MusicXML.", category: "creativity", earned: snapshot.customPatternsCreated + snapshot.importedScoresCount >= 1 },
  ];
}

export interface DailyPlanItem {
  id: string;
  title: string;
  subtitle: string;
  minutes: number;
  route: "/curriculum" | "/rudiments" | "/drills" | "/daily";
  targetId?: string;
  done: boolean;
}

export function buildDailyPracticePlan(
  snapshot: UserProgressSnapshot,
  unlocks: UnlockState,
  todayYmd: string,
): DailyPlanItem[] {
  const nextLesson = unlocks.nextRecommendedLesson;
  const candidateRudiment =
    PAS_40_RUDIMENTS.find(
      (r) =>
        r.tier <= unlocks.maxRudimentTier &&
        Object.keys(snapshot.rudimentProgress[r.id] ?? {}).length === 0,
    ) ?? PAS_40_RUDIMENTS[0]!;

  const dailyDone = snapshot.completedDailyDates.includes(todayYmd);

  return [
    {
      id: "plan-curriculum",
      title: `Curriculum: ${nextLesson.title}`,
      subtitle: `Unit ${nextLesson.unitNumber}, target ${nextLesson.targetBpm} BPM (${nextLesson.minAccuracy}%)`,
      minutes: 3,
      route: "/curriculum",
      targetId: nextLesson.id,
      done: unlocks.masteredLessonIds.has(nextLesson.id),
    },
    {
      id: "plan-rudiment",
      title: `Rudiment: #${candidateRudiment.number} ${candidateRudiment.name}`,
      subtitle: `${candidateRudiment.stickingSummary.replaceAll(" | ", "  ")}`,
      minutes: 3,
      route: "/rudiments",
      targetId: candidateRudiment.id,
      done: Object.values(snapshot.rudimentProgress[candidateRudiment.id] ?? {}).some(
        (l) => (l?.attempts ?? 0) > 0,
      ),
    },
    {
      id: "plan-clock",
      title: "Internal Clock: Dropout Drill",
      subtitle: `Hold steady time across ${Math.min(4, unlocks.maxDropoutBars)} silent bars`,
      minutes: 2,
      route: "/drills",
      targetId: "dropout",
      done: snapshot.dropoutBestBars >= 2,
    },
    {
      id: "plan-daily",
      title: `Daily Challenge (${todayYmd})`,
      subtitle: "8-bar scored reading & optional leaderboard",
      minutes: 2,
      route: "/daily",
      done: dailyDone,
    },
  ];
}
