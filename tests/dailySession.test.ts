import { describe, expect, it } from "vitest";
import {
  ALL_CURRICULUM_LESSONS,
  evaluateUnlocks,
  type LessonProgressRecord,
} from "@/domain/curriculum";
import {
  buildDailySession,
  defaultSessionPresetForGoal,
  getCompletedStepIdSet,
  isDailySessionComplete,
  resolveDailySessionPreset,
} from "@/domain/dailySession";
import { engraveScoreBars } from "@/domain/engraving";
import {
  recordPracticeMinutes,
  type StreakState,
  type UserProgressSnapshot,
} from "@/domain/gamification";
import { gradePerformance } from "@/domain/grader";
import { PAS_40_RUDIMENTS } from "@/domain/rudiments";
import { beatsPerMeasure } from "@/domain/score";
import {
  hydrateLocalStore,
  recordDailySessionStepCompletion,
  recordScoredTake,
  setTodaySessionPreset,
} from "@/storage/progressStore";

function makeSnapshot(overrides?: Partial<UserProgressSnapshot>): UserProgressSnapshot {
  return {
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
    ...overrides,
  };
}

describe("Daily Practice Session Engine", () => {
  it("builds 2, 3, and 4 blocks for 5, 10, and 15 minute presets with deterministic scores", () => {
    const snap = makeSnapshot();
    const unlocks = evaluateUnlocks({}, 0);

    const quick = buildDailySession(snap, unlocks, "2027-01-02", 5);
    const standard = buildDailySession(snap, unlocks, "2027-01-02", 10);
    const deep = buildDailySession(snap, unlocks, "2027-01-02", 15);

    expect(quick.steps.map((s) => s.id)).toEqual(["warmup", "core"]);
    expect(quick.totalMinutes).toBe(5);
    expect(standard.steps.map((s) => s.id)).toEqual(["warmup", "core", "technique"]);
    expect(standard.totalMinutes).toBe(10);
    expect(deep.steps.map((s) => s.id)).toEqual(["warmup", "core", "technique", "reading"]);
    expect(deep.totalMinutes).toBe(15);

    expect(quick.steps[0]?.warmUp).toBe(true);
    expect(quick.steps[0]?.targetDurationSec).toBe(120);
    expect(deep.steps[0]?.targetDurationSec).toBe(180);

    const repeat = buildDailySession(snap, unlocks, "2027-01-02", 15);
    expect(repeat.steps.map((s) => s.score.id)).toEqual(deep.steps.map((s) => s.score.id));

    for (const step of deep.steps) {
      const expectedBeats = beatsPerMeasure(step.score.timeSignature);
      const bars = engraveScoreBars(step.score);
      expect(bars).toHaveLength(step.score.bars);
      for (const bar of bars) {
        const sum = bar.upperVoice.reduce((acc, ev) => acc + ev.durationBeats, 0);
        expect(sum).toBeCloseTo(expectedBeats, 2);
      }
    }
  });

  it("rotates warm-ups and drills across calendar days and respects curriculum/rudiment unlocks", () => {
    const beginnerSnap = makeSnapshot();
    const beginnerUnlocks = evaluateUnlocks({}, 0);
    const warmUpTitles = new Set<string>();
    const rudimentIds = new Set<string>();

    for (let day = 1; day <= 14; day++) {
      const dateKey = `2027-01-${String(day).padStart(2, "0")}`;
      const plan = buildDailySession(beginnerSnap, beginnerUnlocks, dateKey, 15);
      warmUpTitles.add(plan.steps[0]!.title);
      const tech = plan.steps[2]!;
      if (tech.rudimentId) {
        rudimentIds.add(tech.rudimentId);
        const def = PAS_40_RUDIMENTS.find((r) => r.id === tech.rudimentId);
        expect(def?.tier).toBeLessThanOrEqual(beginnerUnlocks.maxRudimentTier);
      }
      expect(plan.steps[3]!.score.mode).toBe("snare");
    }
    expect(warmUpTitles.size).toBeGreaterThanOrEqual(2);
    expect(rudimentIds.size).toBeGreaterThanOrEqual(2);

    const advancedUnlocks = evaluateUnlocks({}, 3);
    const advancedPlan = buildDailySession(makeSnapshot({ placementLevel: 3 }), advancedUnlocks, "2027-01-03", 15);
    expect(advancedPlan.steps[3]!.score.mode).toBe("kit");
  });

  it("handles all 32 curriculum lessons mastered by rotating mastery-maintenance core blocks", () => {
    const allLessons: Record<string, LessonProgressRecord> = {};
    for (const lesson of ALL_CURRICULUM_LESSONS) {
      allLessons[lesson.id] = {
        bestAccuracy: 96,
        bestBpm: lesson.targetBpm,
        mastered: true,
        attempts: 2,
      };
    }
    const snap = makeSnapshot({ lessonProgress: allLessons });
    const unlocks = evaluateUnlocks(allLessons, 3);
    const coreTitles = new Set<string>();

    for (let day = 1; day <= 12; day++) {
      const dateKey = `2027-02-${String(day).padStart(2, "0")}`;
      const plan = buildDailySession(snap, unlocks, dateKey, 10);
      expect(plan.steps[1]?.lessonMeta).toBeUndefined();
      coreTitles.add(plan.steps[1]!.title);
      expect(plan.nextUnlockSummary).toContain("mastered");
    }
    expect(coreTitles.size).toBeGreaterThanOrEqual(2);
  });

  it("maps daily goal defaults and preserves day-scoped session completion", () => {
    expect(defaultSessionPresetForGoal(5)).toBe(5);
    expect(defaultSessionPresetForGoal(10)).toBe(10);
    expect(defaultSessionPresetForGoal(15)).toBe(15);
    expect(defaultSessionPresetForGoal(30)).toBe(15);

    const snap = makeSnapshot();
    const unlocks = evaluateUnlocks({}, 0);
    const plan5 = buildDailySession(snap, unlocks, "2027-01-02", 5);
    const record = {
      dateKey: "2027-01-02",
      presetMinutes: 5 as const,
      completedStepIds: ["warmup", "core"],
      sessionXpEarned: 65,
      completedAtDate: "2027-01-02",
    };

    expect(resolveDailySessionPreset(record, "2027-01-02", 10)).toBe(5);
    expect(resolveDailySessionPreset(record, "2027-01-03", 10)).toBe(10);
    expect(isDailySessionComplete(plan5, record)).toBe(true);
    expect(getCompletedStepIdSet(record, "2027-01-03").size).toBe(0);
  });

  it("grants streak credit on a completed 5-minute session without falsifying todayMinutes", () => {
    const start: StreakState = {
      currentStreak: 3,
      bestStreak: 3,
      streakFreezes: 0,
      lastPracticeDate: "2027-01-01",
      todayDate: "2027-01-01",
      todayMinutes: 10,
      dailyGoalMinutes: 10,
    };

    const afterWarmUp = recordPracticeMinutes(start, 2, "2027-01-02");
    expect(afterWarmUp.todayMinutes).toBe(2);
    expect(afterWarmUp.currentStreak).toBe(3);

    const afterQuickFinish = recordPracticeMinutes(afterWarmUp, 3, "2027-01-02", {
      qualifyStreak: true,
    });
    expect(afterQuickFinish.todayMinutes).toBe(5);
    expect(afterQuickFinish.currentStreak).toBe(4);
    expect(afterQuickFinish.lastPracticeDate).toBe("2027-01-02");

    const afterBonusPractice = recordPracticeMinutes(afterQuickFinish, 6, "2027-01-02");
    expect(afterBonusPractice.todayMinutes).toBe(11);
    expect(afterBonusPractice.currentStreak).toBe(4);
  });

  it("preserves completed steps when changing today's preset and keeps Curriculum mastery strict on <85% takes", () => {
    const state0 = hydrateLocalStore();
    const unlocks = evaluateUnlocks(state0.progress.lessonProgress, state0.progress.placementLevel);
    const today = "2027-03-10";
    const plan10 = buildDailySession(state0.progress, unlocks, today, 10);
    const warmUp = plan10.steps[0]!;
    const core = plan10.steps[1]!;

    recordDailySessionStepCompletion({
      dateKey: today,
      presetMinutes: 10,
      stepId: warmUp.id,
      stepTitle: warmUp.title,
      stepSubtitle: warmUp.subtitle,
      stepMinutes: warmUp.minutes,
      requiredStepIds: plan10.steps.map((s) => s.id),
      durationMinutes: 2,
      bonusXp: 25,
      addMinutesToStreak: true,
    });

    const lowTake = gradePerformance(core.score, [], { preset: "normal", inputLane: "keys" });
    expect(lowTake.accuracy).toBe(0);
    recordScoredTake({
      result: lowTake,
      durationMinutes: 1,
      lessonId: core.lessonMeta!.lessonId,
      lessonTargetBpm: core.lessonMeta!.targetBpm,
      lessonMinAccuracy: core.lessonMeta!.minAccuracy,
    });

    recordDailySessionStepCompletion({
      dateKey: today,
      presetMinutes: 10,
      stepId: core.id,
      stepTitle: core.title,
      stepSubtitle: core.subtitle,
      stepMinutes: core.minutes,
      requiredStepIds: plan10.steps.map((s) => s.id),
      durationMinutes: 1,
      bonusXp: 0,
      creditedTakeXp: 12,
      addMinutesToStreak: false,
    });

    const plan5 = buildDailySession(hydrateLocalStore().progress, unlocks, today, 5);
    setTodaySessionPreset(
      5,
      plan5.steps.map((s) => s.id),
      today,
    );

    const updated = hydrateLocalStore();
    expect(updated.progress.streak.dailyGoalMinutes).toBe(10);
    expect(updated.progress.dailySession?.presetMinutes).toBe(5);
    expect(updated.progress.dailySession?.completedStepIds).toEqual(["warmup", "core"]);
    expect(updated.progress.dailySession?.completedAtDate).toBe(today);
    expect(updated.progress.lessonProgress[core.lessonMeta!.lessonId]?.mastered).toBe(false);
    expect(updated.progress.streak.currentStreak).toBeGreaterThanOrEqual(1);
  });
});
