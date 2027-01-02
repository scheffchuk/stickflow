import { useSyncExternalStore } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import {
  DEFAULT_MIDI_HAND_MAP,
  getMidiInputManager,
  type MidiHandMap,
} from "@/audio/midiInput";
import type {
  DailySessionPinnedTargets,
  DailySessionPreset,
  DailySessionRecord,
} from "@/domain/dailySession";
import { DEFAULT_AUDIO_MIXER, type SoundKitPreset } from "@/domain/drumAudio";
import {
  calculateTakeXp,
  recordPracticeMinutes,
  type UserProgressSnapshot,
} from "@/domain/gamification";
import type { PerformanceResult, TimingPreset } from "@/domain/grader";
import { DEFAULT_MIDI_HYGIENE } from "@/domain/midiHygiene";
import { DEFAULT_MIC_REFRACTORY_MS, DEFAULT_MIC_THRESHOLD } from "@/domain/onsetDetection";
import type { DrumScore, InputLane, MidiMap, MidiPresetId } from "@/domain/score";

export interface CustomStoredScore {
  score: DrumScore;
  source: "editor" | "midi" | "musicxml";
  updatedAt: number;
}

export interface LocalDailyEntry {
  dateKey: string;
  displayName: string;
  accuracy: number;
  grade: PerformanceResult["grade"];
  bpm: number;
  inputLane: InputLane;
}

export type ThemePreference = "system" | "dark" | "light";
type PreferredInputMode = "mic" | "touch";

export interface UserPreferences {
  displayName: string;
  theme: ThemePreference;
  preferredInputMode: PreferredInputMode;
  timingPreset: TimingPreset;
  latencyOffsetMs: number;
  midiPreset: MidiPresetId;
  customMidiMap: MidiMap;
  midiHandMap: MidiHandMap;
  midiRetriggerMaskMs: number;
  midiMinVelocity: number;
  midiHiHatCcEnabled: boolean;
  midiHiHatClosedThreshold: number;
  soundKit: SoundKitPreset;
  userHitsVolume: number;
  muteMidiLocalHits: boolean;
  guideVolume: number;
  metronomeVolume: number;
  roomAmbience: number;
  midiOutputId: string | null;
  micThreshold: number;
  micThresholdVersion?: number;
  micRefractoryMs: number;
  showBeginnerOverlay: boolean;
  showStickingLabels: boolean;
  showCountSyllables: boolean;
  leaderboardOptIn: boolean;
}

export interface LocalStoreState {
  progress: UserProgressSnapshot;
  preferences: UserPreferences;
  customScores: CustomStoredScore[];
  dailyLeaderboardLocal: LocalDailyEntry[];
}

const STORAGE_KEY = "stickflow_state_v1";

function todayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const UTC_SERVER_DATE = new Date().toISOString().slice(0, 10);
const noopDateSubscribe = () => () => {};

export function useTodayYmd(): string {
  return useSyncExternalStore(noopDateSubscribe, todayYmd, () => UTC_SERVER_DATE);
}

export const MIC_THRESHOLD_VERSION = 3;

function createInitialState(): LocalStoreState {
  return {
    progress: {
      xp: 0,
      streak: {
        currentStreak: 0,
        bestStreak: 0,
        streakFreezes: 0,
        lastPracticeDate: null,
        todayDate: null,
        todayMinutes: 0,
        dailyGoalMinutes: 10,
      },
      placementLevel: 0,
      lessonProgress: {},
      rudimentProgress: {},
      routineProgress: {},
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
      theme: "system",
      preferredInputMode: "mic",
      timingPreset: "normal",
      latencyOffsetMs: 0,
      midiPreset: "gm",
      customMidiMap: {},
      midiHandMap: { ...DEFAULT_MIDI_HAND_MAP },
      midiRetriggerMaskMs: DEFAULT_MIDI_HYGIENE.retriggerMaskMs,
      midiMinVelocity: DEFAULT_MIDI_HYGIENE.minVelocity,
      midiHiHatCcEnabled: DEFAULT_MIDI_HYGIENE.hiHatCcEnabled,
      midiHiHatClosedThreshold: DEFAULT_MIDI_HYGIENE.hiHatClosedThreshold,
      soundKit: DEFAULT_AUDIO_MIXER.soundKit,
      userHitsVolume: DEFAULT_AUDIO_MIXER.userHitsVolume,
      muteMidiLocalHits: DEFAULT_AUDIO_MIXER.muteMidiLocalHits,
      guideVolume: DEFAULT_AUDIO_MIXER.guideVolume,
      metronomeVolume: DEFAULT_AUDIO_MIXER.metronomeVolume,
      roomAmbience: DEFAULT_AUDIO_MIXER.roomAmbience,
      midiOutputId: null,
      micThreshold: DEFAULT_MIC_THRESHOLD,
      micThresholdVersion: MIC_THRESHOLD_VERSION,
      micRefractoryMs: DEFAULT_MIC_REFRACTORY_MS,
      showBeginnerOverlay: false,
      showStickingLabels: true,
      showCountSyllables: false,
      leaderboardOptIn: false,
    },
    customScores: [],
    dailyLeaderboardLocal: [],
  };
}

const SERVER_SNAPSHOT: LocalStoreState = createInitialState();
let cachedState: LocalStoreState = SERVER_SNAPSHOT;
let hydrated = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const l of listeners) l();
}

export function resolveEffectiveTheme(pref: ThemePreference): "light" | "dark" {
  if (pref === "dark" || pref === "light") return pref;
  if (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

export function applyThemeToDocument(pref: ThemePreference): void {
  if (typeof document === "undefined") return;
  const resolved = resolveEffectiveTheme(pref);
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
}

function persist(state: LocalStoreState): void {
  cachedState = state;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      applyThemeToDocument(state.preferences.theme);
    } catch {
      applyThemeToDocument(state.preferences.theme);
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
          routineProgress: parsed.progress?.routineProgress ?? {},
          dailySession: parsed.progress?.dailySession,
          streak: {
            ...base.progress.streak,
            ...parsed.progress?.streak,
          },
        },
        preferences: {
          ...base.preferences,
          ...parsed.preferences,
          ...(parsed.preferences?.micThresholdVersion === MIC_THRESHOLD_VERSION
            ? {}
            : {
                micThreshold: DEFAULT_MIC_THRESHOLD,
                micThresholdVersion: MIC_THRESHOLD_VERSION,
              }),
        },
        customScores: Array.isArray(parsed.customScores) ? parsed.customScores : [],
        dailyLeaderboardLocal: Array.isArray(parsed.dailyLeaderboardLocal)
          ? parsed.dailyLeaderboardLocal
          : [],
      };
    }
    applyThemeToDocument(cachedState.preferences.theme);
    getMidiInputManager().hydrateMappings(
      cachedState.preferences.midiPreset,
      cachedState.preferences.customMidiMap,
      cachedState.preferences.midiHandMap,
    );
    getMidiInputManager().hydrateHygiene({
      retriggerMaskMs: cachedState.preferences.midiRetriggerMaskMs,
      minVelocity: cachedState.preferences.midiMinVelocity,
      hiHatCcEnabled: cachedState.preferences.midiHiHatCcEnabled,
      hiHatClosedThreshold: cachedState.preferences.midiHiHatClosedThreshold,
    });
    getMidiInputManager().setOutputDevice(cachedState.preferences.midiOutputId);
    getDrumAudioEngine().hydrateMixer({
      soundKit: cachedState.preferences.soundKit,
      userHitsVolume: cachedState.preferences.userHitsVolume,
      muteMidiLocalHits: cachedState.preferences.muteMidiLocalHits,
      guideVolume: cachedState.preferences.guideVolume,
      metronomeVolume: cachedState.preferences.metronomeVolume,
      roomAmbience: cachedState.preferences.roomAmbience,
    });
  } catch {
    cachedState = createInitialState();
  }
  notify();
  return cachedState;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): LocalStoreState {
  return cachedState;
}

function getServerSnapshot(): LocalStoreState {
  return SERVER_SNAPSHOT;
}

export function useStickFlowStore(): LocalStoreState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function updatePreferences(patch: Partial<UserPreferences>): void {
  const curr = hydrateLocalStore();
  const nextPrefs = { ...curr.preferences, ...patch };
  if (
    patch.midiPreset !== undefined ||
    patch.customMidiMap !== undefined ||
    patch.midiHandMap !== undefined
  ) {
    getMidiInputManager().hydrateMappings(
      nextPrefs.midiPreset,
      nextPrefs.customMidiMap,
      nextPrefs.midiHandMap,
    );
  }
  if (
    patch.midiRetriggerMaskMs !== undefined ||
    patch.midiMinVelocity !== undefined ||
    patch.midiHiHatCcEnabled !== undefined ||
    patch.midiHiHatClosedThreshold !== undefined
  ) {
    getMidiInputManager().hydrateHygiene({
      retriggerMaskMs: nextPrefs.midiRetriggerMaskMs,
      minVelocity: nextPrefs.midiMinVelocity,
      hiHatCcEnabled: nextPrefs.midiHiHatCcEnabled,
      hiHatClosedThreshold: nextPrefs.midiHiHatClosedThreshold,
    });
  }
  if (patch.midiOutputId !== undefined) {
    getMidiInputManager().setOutputDevice(nextPrefs.midiOutputId);
  }
  if (
    patch.soundKit !== undefined ||
    patch.userHitsVolume !== undefined ||
    patch.muteMidiLocalHits !== undefined ||
    patch.guideVolume !== undefined ||
    patch.metronomeVolume !== undefined ||
    patch.roomAmbience !== undefined
  ) {
    getDrumAudioEngine().hydrateMixer({
      soundKit: nextPrefs.soundKit,
      userHitsVolume: nextPrefs.userHitsVolume,
      muteMidiLocalHits: nextPrefs.muteMidiLocalHits,
      guideVolume: nextPrefs.guideVolume,
      metronomeVolume: nextPrefs.metronomeVolume,
      roomAmbience: nextPrefs.roomAmbience,
    });
  }
  persist({
    ...curr,
    preferences: nextPrefs,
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

export function evaluatePlacementAdvancement(
  currentLevel: number,
  placementStage: 1 | 2 | 3 | undefined,
  accuracy: number,
  bpm: number,
  targetBpm: number,
  minAccuracy = 85,
): number {
  if (!placementStage) return currentLevel;
  if (accuracy >= minAccuracy && bpm >= targetBpm) {
    return Math.max(currentLevel, placementStage);
  }
  return currentLevel;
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
  placementTargetBpm?: number;
  placementMinAccuracy?: number;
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

  const nextPlacement = evaluatePlacementAdvancement(
    prev.placementLevel,
    options.placementStage,
    options.result.accuracy,
    options.result.bpm,
    options.placementTargetBpm ?? 85,
    options.placementMinAccuracy ?? 85,
  );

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

export function recordRoutineStepCompletion(options: {
  routineId: string;
  stepId: string;
  totalSteps: number;
  durationMinutes: number;
}): { routineCompleted: boolean } {
  const curr = hydrateLocalStore();
  const prev = curr.progress;
  const allRoutines = { ...prev.routineProgress };
  const existing = allRoutines[options.routineId] ?? {
    completions: 0,
    completedStepIds: [],
    lastCompletedDate: null,
  };
  const nextStepIds = existing.completedStepIds.includes(options.stepId)
    ? existing.completedStepIds
    : [...existing.completedStepIds, options.stepId];
  const justCompletedRoutine = nextStepIds.length >= options.totalSteps;
  const today = todayYmd();

  allRoutines[options.routineId] = {
    completions: existing.completions + (justCompletedRoutine ? 1 : 0),
    completedStepIds: justCompletedRoutine ? [] : nextStepIds,
    lastCompletedDate: justCompletedRoutine ? today : existing.lastCompletedDate,
  };

  persist({
    ...curr,
    progress: {
      ...prev,
      xp: prev.xp + (justCompletedRoutine ? 65 : 25),
      streak: recordPracticeMinutes(prev.streak, Math.max(0.5, options.durationMinutes), today),
      routineProgress: allRoutines,
    },
  });

  return { routineCompleted: justCompletedRoutine };
}

export function resetRoutineProgress(routineId: string): void {
  const curr = hydrateLocalStore();
  const existing = curr.progress.routineProgress?.[routineId];
  if (!existing || existing.completedStepIds.length === 0) return;
  persist({
    ...curr,
    progress: {
      ...curr.progress,
      routineProgress: {
        ...curr.progress.routineProgress,
        [routineId]: {
          ...existing,
          completedStepIds: [],
        },
      },
    },
  });
}

export function setTodaySessionPreset(
  presetMinutes: DailySessionPreset,
  requiredStepIds: readonly string[],
  dateKey = todayYmd(),
): void {
  const curr = hydrateLocalStore();
  const prev = curr.progress;
  const existing = prev.dailySession;
  const sameDay = existing?.dateKey === dateKey;
  const completedStepIds = sameDay ? [...existing.completedStepIds] : [];
  const completedStepSet = new Set(completedStepIds);
  const completedSteps = sameDay ? { ...existing.completedSteps } : {};
  const pinnedTargets = sameDay ? { ...existing.pinnedTargets } : undefined;
  const allDone =
    requiredStepIds.length > 0 &&
    requiredStepIds.every((id) => completedStepSet.has(id));

  const nextRecord: DailySessionRecord = {
    dateKey,
    presetMinutes,
    completedStepIds,
    completedSteps,
    pinnedTargets,
    sessionXpEarned: sameDay ? existing.sessionXpEarned : 0,
    completedAtDate: allDone ? dateKey : null,
  };

  const nextStreak = allDone
    ? recordPracticeMinutes(prev.streak, 0, dateKey, { qualifyStreak: true })
    : prev.streak;

  persist({
    ...curr,
    progress: {
      ...prev,
      streak: nextStreak,
      dailySession: nextRecord,
    },
  });
}

export function recordDailySessionStepCompletion(options: {
  dateKey?: string;
  presetMinutes: DailySessionPreset;
  stepId: string;
  stepTitle: string;
  stepSubtitle: string;
  requiredStepIds: readonly string[];
  pinnedTargets?: DailySessionPinnedTargets;
  durationMinutes: number;
  bonusXp: number;
  creditedTakeXp?: number;
  addMinutesToStreak: boolean;
}): { sessionJustCompleted: boolean; xpGained: number } {
  const curr = hydrateLocalStore();
  const prev = curr.progress;
  const dateKey = options.dateKey ?? todayYmd();
  const existing = prev.dailySession;
  const sameDay = existing?.dateKey === dateKey;
  const prevStepIds = sameDay ? existing.completedStepIds : [];
  const prevCompletedAt = sameDay ? existing.completedAtDate : null;
  const alreadyCompletedStep = prevStepIds.includes(options.stepId);
  const nextStepIds = alreadyCompletedStep
    ? [...prevStepIds]
    : [...prevStepIds, options.stepId];
  const nextStepSet = new Set(nextStepIds);
  const nextStepsMap = {
    ...(sameDay ? existing.completedSteps : {}),
    ...(alreadyCompletedStep
      ? {}
      : {
          [options.stepId]: {
            title: options.stepTitle,
            subtitle: options.stepSubtitle,
          },
        }),
  };
  const nextPinnedTargets: DailySessionPinnedTargets = {
    ...(sameDay ? existing.pinnedTargets : {}),
    ...options.pinnedTargets,
  };

  const allDone =
    options.requiredStepIds.length > 0 &&
    options.requiredStepIds.every((id) => nextStepSet.has(id));
  const sessionJustCompleted = allDone && prevCompletedAt !== dateKey;
  const stepXp = alreadyCompletedStep ? 0 : options.bonusXp;
  const completionXp = sessionJustCompleted ? 40 : 0;
  const xpGained = stepXp + completionXp;
  const minutesAdded = options.addMinutesToStreak
    ? Math.max(0.5, options.durationMinutes)
    : 0;

  const nextStreak =
    minutesAdded > 0 || sessionJustCompleted
      ? recordPracticeMinutes(prev.streak, minutesAdded, dateKey, {
          qualifyStreak: sessionJustCompleted,
        })
      : prev.streak;

  const nextRecord: DailySessionRecord = {
    dateKey,
    presetMinutes: options.presetMinutes,
    completedStepIds: nextStepIds,
    completedSteps: nextStepsMap,
    pinnedTargets: nextPinnedTargets,
    sessionXpEarned:
      (sameDay ? existing.sessionXpEarned : 0) + xpGained + (options.creditedTakeXp ?? 0),
    completedAtDate: allDone ? dateKey : null,
  };

  persist({
    ...curr,
    progress: {
      ...prev,
      xp: prev.xp + xpGained,
      streak: nextStreak,
      dailySession: nextRecord,
    },
  });

  return { sessionJustCompleted, xpGained };
}

export function saveLocalCustomScore(
  score: DrumScore,
  source: "editor" | "midi" | "musicxml",
): void {
  const curr = hydrateLocalStore();
  const alreadyExists = curr.customScores.some((item) => item.score.id === score.id);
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
        curr.progress.customPatternsCreated + (!alreadyExists && source === "editor" ? 1 : 0),
      importedScoresCount:
        curr.progress.importedScoresCount + (!alreadyExists && source !== "editor" ? 1 : 0),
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

export function mergeCloudProgressIntoLocal(cloud: {
  profile: {
    displayName: string;
    xp: number;
    placementLevel: number;
    dailyGoalMinutes: 5 | 10 | 15 | 30;
    currentStreak: number;
    bestStreak: number;
    streakFreezes: number;
    lastPracticeDate: string | null;
    todayMinutes: number;
    dropoutBestBars: number;
    parrotClears: number;
    polyrhythmStagesCleared: number;
    customPatternsCreated: number;
    importedScoresCount: number;
    totalTakes: number;
    sGradeTakes: number;
    maxComboEver: number;
    speedTrainerBumps: number;
    leaderboardOptIn: boolean;
    latencyOffsetMs: number;
    timingPreset: TimingPreset;
    theme: "dark" | "light";
  } | null;
  lessons: readonly {
    lessonId: string;
    bestAccuracy: number;
    bestBpm: number;
    mastered: boolean;
    attempts: number;
  }[];
  rudiments: readonly {
    rudimentId: string;
    inputLane: InputLane;
    bestBpm: number;
    bestAccuracy: number;
    attempts: number;
  }[];
  customScores: readonly {
    scoreJson: string;
    source: "editor" | "midi" | "musicxml";
    updatedAt: number;
  }[];
  completedDailyDates: readonly string[];
}): void {
  const curr = hydrateLocalStore();
  const p = cloud.profile;
  const mergedLessons = { ...curr.progress.lessonProgress };
  for (const l of cloud.lessons) {
    const prev = mergedLessons[l.lessonId];
    mergedLessons[l.lessonId] = {
      bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, l.bestAccuracy),
      bestBpm: Math.max(prev?.bestBpm ?? 0, l.bestBpm),
      mastered: Boolean(prev?.mastered || l.mastered),
      attempts: Math.max(prev?.attempts ?? 0, l.attempts),
    };
  }

  const mergedRudiments = { ...curr.progress.rudimentProgress };
  for (const r of cloud.rudiments) {
    const lanes = { ...mergedRudiments[r.rudimentId] };
    const prev = lanes[r.inputLane];
    lanes[r.inputLane] = {
      bestBpm: Math.max(prev?.bestBpm ?? 0, r.bestBpm),
      bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, r.bestAccuracy),
      attempts: Math.max(prev?.attempts ?? 0, r.attempts),
    };
    mergedRudiments[r.rudimentId] = lanes;
  }

  const scoreMap = new Map<string, CustomStoredScore>(
    curr.customScores.map((c) => [c.score.id, c]),
  );
  for (const cs of cloud.customScores) {
    try {
      const parsed = JSON.parse(cs.scoreJson) as DrumScore;
      if (parsed?.id && Array.isArray(parsed.notes)) {
        const existing = scoreMap.get(parsed.id);
        if (!existing || cs.updatedAt > existing.updatedAt) {
          scoreMap.set(parsed.id, { score: parsed, source: cs.source, updatedAt: cs.updatedAt });
        }
      }
    } catch {
      continue;
    }
  }

  persist({
    ...curr,
    customScores: [...scoreMap.values()].sort((a, b) => b.updatedAt - a.updatedAt),
    preferences: p
      ? {
          ...curr.preferences,
          displayName: p.displayName || curr.preferences.displayName,
          leaderboardOptIn: p.leaderboardOptIn,
          latencyOffsetMs: p.latencyOffsetMs,
          timingPreset: p.timingPreset,
          theme: p.theme,
        }
      : curr.preferences,
    progress: {
      ...curr.progress,
      xp: Math.max(curr.progress.xp, p?.xp ?? 0),
      placementLevel: Math.max(curr.progress.placementLevel, p?.placementLevel ?? 0),
      streak: {
        ...curr.progress.streak,
        dailyGoalMinutes: p?.dailyGoalMinutes ?? curr.progress.streak.dailyGoalMinutes,
        currentStreak: Math.max(curr.progress.streak.currentStreak, p?.currentStreak ?? 0),
        bestStreak: Math.max(curr.progress.streak.bestStreak, p?.bestStreak ?? 0),
        streakFreezes: Math.max(curr.progress.streak.streakFreezes, p?.streakFreezes ?? 0),
        lastPracticeDate: p?.lastPracticeDate ?? curr.progress.streak.lastPracticeDate,
        todayMinutes: Math.max(curr.progress.streak.todayMinutes, p?.todayMinutes ?? 0),
      },
      lessonProgress: mergedLessons,
      rudimentProgress: mergedRudiments,
      completedDailyDates: [
        ...new Set([...curr.progress.completedDailyDates, ...cloud.completedDailyDates]),
      ],
      dropoutBestBars: Math.max(curr.progress.dropoutBestBars, p?.dropoutBestBars ?? 0),
      parrotClears: Math.max(curr.progress.parrotClears, p?.parrotClears ?? 0),
      polyrhythmStagesCleared: Math.max(
        curr.progress.polyrhythmStagesCleared,
        p?.polyrhythmStagesCleared ?? 0,
      ),
      customPatternsCreated: Math.max(
        curr.progress.customPatternsCreated,
        p?.customPatternsCreated ?? 0,
      ),
      importedScoresCount: Math.max(
        curr.progress.importedScoresCount,
        p?.importedScoresCount ?? 0,
      ),
      totalTakes: Math.max(curr.progress.totalTakes, p?.totalTakes ?? 0),
      sGradeTakes: Math.max(curr.progress.sGradeTakes, p?.sGradeTakes ?? 0),
      maxComboEver: Math.max(curr.progress.maxComboEver, p?.maxComboEver ?? 0),
      speedTrainerBumps: Math.max(curr.progress.speedTrainerBumps, p?.speedTrainerBumps ?? 0),
    },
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
    theme: resolveEffectiveTheme(state.preferences.theme),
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
