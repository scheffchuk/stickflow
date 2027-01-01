import { useSyncExternalStore } from "react";
import {
  calculateTakeXp,
  recordPracticeMinutes,
  type UserProgressSnapshot,
} from "@/domain/gamification";
import type { PerformanceResult, TimingPreset } from "@/domain/grader";
import type { DrumScore, InputLane, MidiPresetId } from "@/domain/score";

interface CustomStoredScore {
  score: DrumScore;
  source: "editor" | "midi" | "musicxml";
  updatedAt: number;
}

interface LocalDailyEntry {
  dateKey: string;
  displayName: string;
  accuracy: number;
  grade: PerformanceResult["grade"];
  bpm: number;
  inputLane: InputLane;
}

export interface UserPreferences {
  displayName: string;
  theme: "dark" | "light";
  timingPreset: TimingPreset;
  latencyOffsetMs: number;
  midiPreset: MidiPresetId;
  showBeginnerOverlay: boolean;
  showStickingLabels: boolean;
  showCountSyllables: boolean;
  playGuideNotes: boolean;
  leaderboardOptIn: boolean;
}

export interface LocalStoreState {
  progress: UserProgressSnapshot;
  preferences: UserPreferences;
  customScores: CustomStoredScore[];
  dailyLeaderboardLocal: LocalDailyEntry[];
}

const STORAGE_KEY = "stickflow_state_v1";

export function todayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function createInitialState(): LocalStoreState {
  return {
    progress: {
      xp: 0,
      streak: {
        currentStreak: 0,
        bestStreak: 0,
        streakFreezes: 0,
        lastPracticeDate: null,
        todayMinutes: 0,
        dailyGoalMinutes: 10,
      },
      placementLevel: 0,
      lessonProgress: {},
      rudimentProgress: {},
      completedDailyDates: [],
      dropoutBestBars: 0,
      parrotClears: 0,
      polyrhythmStagesCleared: 0,
      customPatternsCreated: 0,
      importedScoresCount: 0,
      totalTakes: 0,
      sGradeTakes: 0,
      maxComboEver: 0,
      speedTrainerBumps: 0,
    },
    preferences: {
      displayName: "Guest Drummer",
      theme: "dark",
      timingPreset: "normal",
      latencyOffsetMs: 0,
      midiPreset: "gm",
      showBeginnerOverlay: true,
      showStickingLabels: true,
      showCountSyllables: true,
      playGuideNotes: true,
      leaderboardOptIn: true,
    },
    customScores: [],
    dailyLeaderboardLocal: [],
  };
}

let cachedState: LocalStoreState = createInitialState();
let hydrated = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const l of listeners) l();
}

function persist(state: LocalStoreState): void {
  cachedState = state;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      document.documentElement.dataset.theme = state.preferences.theme;
    } catch {
      // Ignore storage quota errors
    }
  }
  notify();
}

export function hydrateLocalStore(): LocalStoreState {
  if (hydrated || typeof window === "undefined") return cachedState;
  hydrated = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalStoreState>;
      const base = createInitialState();
      cachedState = {
        progress: {
          ...base.progress,
          ...parsed.progress,
          streak: {
            ...base.progress.streak,
            ...parsed.progress?.streak,
          },
        },
        preferences: {
          ...base.preferences,
          ...parsed.preferences,
        },
        customScores: Array.isArray(parsed.customScores) ? parsed.customScores : [],
        dailyLeaderboardLocal: Array.isArray(parsed.dailyLeaderboardLocal)
          ? parsed.dailyLeaderboardLocal
          : [],
      };
    }
    document.documentElement.dataset.theme = cachedState.preferences.theme;
  } catch {
    cachedState = createInitialState();
  }
  return cachedState;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): LocalStoreState {
  return cachedState;
}

export function useStickFlowStore(): LocalStoreState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function updatePreferences(patch: Partial<UserPreferences>): void {
  const curr = hydrateLocalStore();
  persist({
    ...curr,
    preferences: { ...curr.preferences, ...patch },
  });
}

export function updateDailyGoal(minutes: 5 | 10 | 15 | 30): void {
  const curr = hydrateLocalStore();
  persist({
    ...curr,
    progress: {
      ...curr.progress,
      streak: { ...curr.progress.streak, dailyGoalMinutes: minutes },
    },
  });
}

export function recordScoredTake(options: {
  result: PerformanceResult;
  durationMinutes: number;
  lessonId?: string;
  lessonTargetBpm?: number;
  lessonMinAccuracy?: number;
  rudimentId?: string;
  dailyDateKey?: string;
  placementStage?: 1 | 2 | 3;
}): { xpGained: number; newlyMastered: boolean } {
  const curr = hydrateLocalStore();
  const prev = curr.progress;
  const lessonPrev = options.lessonId ? prev.lessonProgress[options.lessonId] : undefined;

  const qualifiesMastery =
    Boolean(options.lessonId) &&
    options.result.accuracy >= (options.lessonMinAccuracy ?? 85) &&
    options.result.bpm >= (options.lessonTargetBpm ?? 60);
  const newlyMastered = Boolean(qualifiesMastery && !lessonPrev?.mastered);
  const xpGained = calculateTakeXp(options.result, newlyMastered);

  const nextLessons = { ...prev.lessonProgress };
  if (options.lessonId) {
    nextLessons[options.lessonId] = {
      bestAccuracy: Math.max(lessonPrev?.bestAccuracy ?? 0, options.result.accuracy),
      bestBpm: Math.max(lessonPrev?.bestBpm ?? 0, options.result.bpm),
      mastered: Boolean(lessonPrev?.mastered || qualifiesMastery),
      attempts: (lessonPrev?.attempts ?? 0) + 1,
    };
  }

  const nextRudiments = { ...prev.rudimentProgress };
  if (options.rudimentId) {
    const lanes = { ...nextRudiments[options.rudimentId] };
    const lanePrev = lanes[options.result.inputLane];
    const cleanBpm = options.result.accuracy >= 90 ? options.result.bpm : 0;
    lanes[options.result.inputLane] = {
      bestBpm: Math.max(lanePrev?.bestBpm ?? 0, cleanBpm),
      bestAccuracy: Math.max(lanePrev?.bestAccuracy ?? 0, options.result.accuracy),
      attempts: (lanePrev?.attempts ?? 0) + 1,
    };
    nextRudiments[options.rudimentId] = lanes;
  }

  const completedDailyDates = [...prev.completedDailyDates];
  const dailyBoard = [...curr.dailyLeaderboardLocal];
  if (options.dailyDateKey) {
    if (!completedDailyDates.includes(options.dailyDateKey)) {
      completedDailyDates.push(options.dailyDateKey);
    }
    if (curr.preferences.leaderboardOptIn) {
      const idx = dailyBoard.findIndex(
        (e) =>
          e.dateKey === options.dailyDateKey &&
          e.displayName === curr.preferences.displayName,
      );
      const entry: LocalDailyEntry = {
        dateKey: options.dailyDateKey,
        displayName: curr.preferences.displayName,
        accuracy: options.result.accuracy,
        grade: options.result.grade,
        bpm: options.result.bpm,
        inputLane: options.result.inputLane,
      };
      if (idx >= 0) {
        if ((dailyBoard[idx]?.accuracy ?? 0) < entry.accuracy) dailyBoard[idx] = entry;
      } else {
        dailyBoard.push(entry);
      }
    }
  }

  const nextPlacement =
    options.placementStage && options.result.accuracy >= 85
      ? Math.max(prev.placementLevel, options.placementStage)
      : prev.placementLevel;

  const nextStreak = recordPracticeMinutes(
    prev.streak,
    Math.max(0.5, options.durationMinutes),
    todayYmd(),
  );

  persist({
    ...curr,
    dailyLeaderboardLocal: dailyBoard,
    progress: {
      ...prev,
      xp: prev.xp + xpGained,
      streak: nextStreak,
      placementLevel: nextPlacement,
      lessonProgress: nextLessons,
      rudimentProgress: nextRudiments,
      completedDailyDates,
      totalTakes: prev.totalTakes + 1,
      sGradeTakes: prev.sGradeTakes + (options.result.grade === "S" ? 1 : 0),
      maxComboEver: Math.max(prev.maxComboEver, options.result.maxCombo),
    },
  });

  return { xpGained, newlyMastered };
}

export function recordDropoutCompletion(silentBars: number, passed: boolean): void {
  const curr = hydrateLocalStore();
  const prev = curr.progress;
  persist({
    ...curr,
    progress: {
      ...prev,
      xp: prev.xp + (passed ? 45 : 15),
      streak: recordPracticeMinutes(prev.streak, 1.5, todayYmd()),
      dropoutBestBars: passed ? Math.max(prev.dropoutBestBars, silentBars) : prev.dropoutBestBars,
    },
  });
}

export function recordSpecialDrillCompletion(kind: "parrot" | "polyrhythm" | "speed-bump"): void {
  const curr = hydrateLocalStore();
  const prev = curr.progress;
  persist({
    ...curr,
    progress: {
      ...prev,
      xp: prev.xp + (kind === "speed-bump" ? 15 : 40),
      streak: recordPracticeMinutes(prev.streak, kind === "speed-bump" ? 0.5 : 1.5, todayYmd()),
      parrotClears: prev.parrotClears + (kind === "parrot" ? 1 : 0),
      polyrhythmStagesCleared: prev.polyrhythmStagesCleared + (kind === "polyrhythm" ? 1 : 0),
      speedTrainerBumps: prev.speedTrainerBumps + (kind === "speed-bump" ? 1 : 0),
    },
  });
}

export function saveLocalCustomScore(
  score: DrumScore,
  source: "editor" | "midi" | "musicxml",
): void {
  const curr = hydrateLocalStore();
  const filtered = curr.customScores.filter((item) => item.score.id !== score.id);
  const nextList: CustomStoredScore[] = [
    { score, source, updatedAt: Date.now() },
    ...filtered,
  ];
  persist({
    ...curr,
    customScores: nextList,
    progress: {
      ...curr.progress,
      customPatternsCreated:
        curr.progress.customPatternsCreated + (source === "editor" ? 1 : 0),
      importedScoresCount:
        curr.progress.importedScoresCount + (source !== "editor" ? 1 : 0),
    },
  });
}

export function deleteLocalCustomScore(scoreId: string): void {
  const curr = hydrateLocalStore();
  persist({
    ...curr,
    customScores: curr.customScores.filter((item) => item.score.id !== scoreId),
  });
}

export function buildConvexGuestSyncPayload(state: LocalStoreState) {
  return {
    displayName: state.preferences.displayName,
    xp: state.progress.xp,
    placementLevel: state.progress.placementLevel,
    dailyGoalMinutes: state.progress.streak.dailyGoalMinutes,
    currentStreak: state.progress.streak.currentStreak,
    bestStreak: state.progress.streak.bestStreak,
    streakFreezes: state.progress.streak.streakFreezes,
    lastPracticeDate: state.progress.streak.lastPracticeDate,
    todayMinutes: state.progress.streak.todayMinutes,
    dropoutBestBars: state.progress.dropoutBestBars,
    parrotClears: state.progress.parrotClears,
    polyrhythmStagesCleared: state.progress.polyrhythmStagesCleared,
    customPatternsCreated: state.progress.customPatternsCreated,
    importedScoresCount: state.progress.importedScoresCount,
    totalTakes: state.progress.totalTakes,
    sGradeTakes: state.progress.sGradeTakes,
    maxComboEver: state.progress.maxComboEver,
    speedTrainerBumps: state.progress.speedTrainerBumps,
    leaderboardOptIn: state.preferences.leaderboardOptIn,
    latencyOffsetMs: state.preferences.latencyOffsetMs,
    timingPreset: state.preferences.timingPreset,
    theme: state.preferences.theme,
    lessons: Object.entries(state.progress.lessonProgress).map(([lessonId, rec]) => ({
      lessonId,
      bestAccuracy: rec.bestAccuracy,
      bestBpm: rec.bestBpm,
      mastered: rec.mastered,
      attempts: rec.attempts,
    })),
    rudiments: Object.entries(state.progress.rudimentProgress).flatMap(([rudimentId, lanes]) =>
      Object.entries(lanes ?? {}).flatMap(([inputLane, rec]) =>
        rec
          ? [
              {
                rudimentId,
                inputLane: inputLane as InputLane,
                bestBpm: rec.bestBpm,
                bestAccuracy: rec.bestAccuracy,
                attempts: rec.attempts,
              },
            ]
          : [],
      ),
    ),
  };
}
