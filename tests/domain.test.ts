import { describe, expect, it } from "vitest";
import {
  ALL_CURRICULUM_LESSONS,
  CURRICULUM_UNITS,
  evaluateUnlocks,
  PLACEMENT_TEST_STAGES,
} from "@/domain/curriculum";
import {
  calculateTakeXp,
  computeBpmMedal,
  evaluateBadges,
  getDrummerRank,
  recordPracticeMinutes,
  type StreakState,
  type UserProgressSnapshot,
} from "@/domain/gamification";
import {
  buildDailyChallengeScore,
  buildParrotScore,
  buildPolyrhythmScore,
  generateSightReadingScore,
  getDailyChallengeSpec,
  type RhythmLevel,
} from "@/domain/generators";
import {
  advanceSpeedTrainer,
  classifySingleHit,
  describeUnmatchedHitOffset,
  gradeDropoutRun,
  gradePerformance,
  resolveEffectiveLatencyOffsetMs,
  type HitEvent,
} from "@/domain/grader";
import { buildRudimentScore, PAS_40_RUDIMENTS } from "@/domain/rudiments";
import {
  beatToSeconds,
  buildPreviewSampleScore,
  clampGapClickConfig,
  extractMissedMeasuresScore,
  getBarMetronomeTicks,
  isGapClickBarMuted,
  sliceScoreMeasures,
  totalBeats,
  type DrumScore,
  type TimeSignature,
} from "@/domain/score";
import { evaluatePlacementAdvancement } from "@/storage/progressStore";

describe("PAS 40 Drum Rudiments", () => {
  it("contains all 40 unique rudiments across the 4 official families", () => {
    expect(PAS_40_RUDIMENTS).toHaveLength(40);
    const ids = new Set(PAS_40_RUDIMENTS.map((r) => r.id));
    expect(ids.size).toBe(40);

    const familyCounts = { rolls: 0, paradiddles: 0, flams: 0, drags: 0 };
    for (const r of PAS_40_RUDIMENTS) {
      familyCounts[r.family]++;
      const score = buildRudimentScore(r);
      expect(score.notes.length).toBeGreaterThan(0);
      expect(score.enforceSticking).toBe(true);
      expect(score.bars).toBeGreaterThanOrEqual(1);
    }
    expect(familyCounts).toEqual({ rolls: 15, paradiddles: 4, flams: 11, drags: 10 });
  });
});

describe("Rhythm, Groove, Polyrhythm, Parrot & Daily Generators", () => {
  it("generates deterministic 8-level sight-reading scores for both snare and kit", () => {
    for (const level of [1, 2, 3, 4, 5, 6, 7, 8] as RhythmLevel[]) {
      const a = generateSightReadingScore({
        seed: 42,
        level,
        mode: "snare",
        bars: 4,
        bpm: 100,
        timeSignature: { beats: 4, beatValue: 4 },
      });
      const b = generateSightReadingScore({
        seed: 42,
        level,
        mode: "snare",
        bars: 4,
        bpm: 100,
        timeSignature: { beats: 4, beatValue: 4 },
      });
      expect(a.notes).toEqual(b.notes);
      expect(a.notes.length).toBeGreaterThan(0);
    }

    const kitScore = generateSightReadingScore({
      seed: 99,
      level: 4,
      mode: "kit",
      bars: 4,
      bpm: 96,
      timeSignature: { beats: 4, beatValue: 4 },
    });
    expect(new Set(kitScore.notes.map((n) => n.piece)).size).toBeGreaterThanOrEqual(3);

    const kitL7 = generateSightReadingScore({
      seed: 42,
      level: 7,
      mode: "kit",
      bars: 4,
      bpm: 96,
      timeSignature: { beats: 4, beatValue: 4 },
    });
    expect(kitL7.notes.some((n) => n.tuplet?.actual === 5)).toBe(true);

    const kitL8 = generateSightReadingScore({
      seed: 42,
      level: 8,
      mode: "kit",
      bars: 4,
      bpm: 96,
      timeSignature: { beats: 4, beatValue: 4 },
    });
    expect(kitL8.notes.some((n) => n.tuplet?.actual === 7)).toBe(true);
  });

  it("builds all 7 polyrhythm stages for both snare and kit independence", () => {
    for (const mode of ["snare", "kit"] as const) {
      const s1 = buildPolyrhythmScore({ ratio: "3:2", stage: 1, mode, lead: "R", bpm: 90 });
      const s5 = buildPolyrhythmScore({ ratio: "3:2", stage: 5, mode, lead: "R", bpm: 90 });
      const s7 = buildPolyrhythmScore({ ratio: "4:3", stage: 7, mode, lead: "R", bpm: 90 });
      expect(s5.notes.length).toBeGreaterThan(s1.notes.length);
      expect(s7.bars).toBe(4);
    }
  });

  it("builds Parrot echo scores and deterministic Daily Challenge scores", () => {
    const parrotKit1 = buildParrotScore({ seed: 123, level: 7, mode: "kit", bpm: 90, bars: 1 });
    const parrotKit2 = buildParrotScore({ seed: 123, level: 7, mode: "kit", bpm: 90, bars: 2 });
    expect(parrotKit1.bars).toBe(1);
    expect(parrotKit2.bars).toBe(2);
    expect(parrotKit1.id).not.toBe(parrotKit2.id);
    expect(parrotKit1.notes.some((n) => n.tuplet?.actual === 5)).toBe(true);

    const d1 = buildDailyChallengeScore("2027-01-01");
    const d2 = buildDailyChallengeScore("2027-01-01");
    expect(d1.notes).toEqual(d2.notes);
    expect(d1.bars).toBe(8);

    const spec = getDailyChallengeSpec("2027-01-01");
    const shared = generateSightReadingScore({
      seed: spec.seed,
      level: spec.level,
      mode: spec.mode,
      bars: 8,
      bpm: spec.bpm,
      timeSignature: { beats: 4, beatValue: 4 },
      includeRests: true,
    });
    expect(shared.notes).toEqual(d1.notes);
  });

  it("slices measure ranges and extracts missed bars accurately", () => {
    const lesson = CURRICULUM_UNITS[0]!.lessons[2]!.score;
    const sliced = sliceScoreMeasures(lesson, 2, 3);
    expect(sliced.bars).toBe(2);
    expect(sliced.notes[0]?.beat).toBe(0);

    const missed = extractMissedMeasuresScore(lesson, [2, 4]);
    expect(missed.bars).toBe(2);
    expect(missed.notes.length).toBe(8);
  });
});

describe("Timing Grader, Dropout, and Speed Trainer", () => {
  it("grades perfect, early, late, wrong-hand, miss, and auto-calibration offset hints", () => {
    const score = CURRICULUM_UNITS[0]!.lessons[2]!.score;
    const bpm = score.bpm;

    const perfectHits: HitEvent[] = score.notes.map((n) => ({
      timeSec: beatToSeconds(n.beat, bpm),
      piece: n.piece,
      hand: n.hand,
      velocity: 100,
      inputLane: "keys",
    }));
    const perfectRes = gradePerformance(score, perfectHits, {
      preset: "normal",
      inputLane: "keys",
      enforceSticking: true,
    });
    expect(perfectRes.accuracy).toBe(100);
    expect(perfectRes.grade).toBe("S");
    expect(perfectRes.missedBars).toEqual([]);

    const shiftedLateHits: HitEvent[] = score.notes.map((n) => ({
      timeSec: beatToSeconds(n.beat, bpm) + 0.055,
      piece: n.piece,
      hand: n.hand,
      velocity: 100,
      inputLane: "keys",
    }));
    const lateRes = gradePerformance(score, shiftedLateHits, {
      preset: "normal",
      inputLane: "keys",
      enforceSticking: true,
    });
    expect(lateRes.lateCount).toBe(score.notes.length);
    expect(lateRes.calibrationHintMs).toBe(55);

    const wrongHandHits: HitEvent[] = score.notes.map((n) => ({
      timeSec: beatToSeconds(n.beat, bpm),
      piece: n.piece,
      hand: n.hand === "R" ? "L" : "R",
      velocity: 100,
      inputLane: "keys",
    }));
    const wrongHandRes = gradePerformance(score, wrongHandHits, {
      preset: "normal",
      inputLane: "keys",
      enforceSticking: true,
    });
    expect(wrongHandRes.wrongHandCount).toBe(score.notes.length);

    const micRes = gradePerformance(score, wrongHandHits, {
      preset: "normal",
      inputLane: "mic",
      enforceSticking: true,
    });
    expect(micRes.wrongHandCount).toBe(0);
    expect(micRes.accuracy).toBe(100);

    const midiMissingHandHits: HitEvent[] = score.notes.map((n) => ({
      timeSec: beatToSeconds(n.beat, bpm),
      piece: n.piece,
      velocity: 100,
      inputLane: "midi",
    }));
    const midiStrictHand = gradePerformance(score, midiMissingHandHits, {
      preset: "normal",
      inputLane: "midi",
      enforceSticking: true,
    });
    expect(midiStrictHand.wrongHandCount).toBe(score.notes.length);

    const cycleSec = totalBeats(score) * (60 / bpm);
    const secondCycleHits: HitEvent[] = score.notes.map((n) => ({
      timeSec: beatToSeconds(n.beat, bpm) + cycleSec,
      piece: n.piece,
      hand: n.hand,
      velocity: 100,
      inputLane: "keys",
    }));
    const loopedRes = gradePerformance(score, secondCycleHits, {
      preset: "normal",
      inputLane: "keys",
      enforceSticking: true,
      wrapCycleSec: cycleSec,
    });
    expect(loopedRes.accuracy).toBe(100);
    expect(loopedRes.missCount).toBe(0);

    const kitLesson = CURRICULUM_UNITS[7]!.lessons[0]!.score;
    const wrongPieceHits: HitEvent[] = kitLesson.notes.map((n) => ({
      timeSec: beatToSeconds(n.beat, kitLesson.bpm),
      piece: "tom-floor",
      velocity: 100,
      inputLane: "midi",
    }));
    const wrongPieceRes = gradePerformance(kitLesson, wrongPieceHits, {
      preset: "normal",
      inputLane: "midi",
    });
    expect(wrongPieceRes.wrongPieceCount).toBe(kitLesson.notes.length);
  });

  it("handles Lesson 1.1 whole-note mic hits with acoustic timing tolerance and short-lesson latency hints", () => {
    const lesson1 = CURRICULUM_UNITS[0]!.lessons[0]!.score;
    const bpm = lesson1.bpm;

    // Slightly late mic hits (+100ms due to mobile round-trip latency) should still register as late, not 0% misses
    const slightlyLateMicHits: HitEvent[] = lesson1.notes.map((n) => ({
      timeSec: beatToSeconds(n.beat, bpm) + 0.1,
      piece: "snare",
      velocity: 90,
      inputLane: "mic",
    }));
    const slightlyLateRes = gradePerformance(lesson1, slightlyLateMicHits, {
      bpm,
      preset: "normal",
      inputLane: "mic",
      enforceSticking: lesson1.enforceSticking,
    });
    expect(slightlyLateRes.missCount).toBe(0);
    expect(slightlyLateRes.lateCount).toBe(4);
    expect(slightlyLateRes.accuracy).toBeGreaterThan(70);
    expect(slightlyLateRes.calibrationHintMs).toBe(100);

    // Heavily delayed Bluetooth mic hits (+190ms) miss the window but still surface a calibration hint on a 4-note lesson
    const bluetoothMicHits: HitEvent[] = lesson1.notes.map((n) => ({
      timeSec: beatToSeconds(n.beat, bpm) + 0.19,
      piece: "snare",
      velocity: 90,
      inputLane: "mic",
    }));
    const btRes = gradePerformance(lesson1, bluetoothMicHits, {
      bpm,
      preset: "normal",
      inputLane: "mic",
      enforceSticking: lesson1.enforceSticking,
    });
    expect(btRes.missCount).toBe(4);
    expect(btRes.calibrationHintMs).toBe(190);

    expect(resolveEffectiveLatencyOffsetMs(0, "mic", 64)).toBe(64);
    expect(resolveEffectiveLatencyOffsetMs(0, "keys", 64)).toBe(0);
    expect(resolveEffectiveLatencyOffsetMs(115, "mic", 64)).toBe(115);

    const lateHit: HitEvent = {
      timeSec: beatToSeconds(lesson1.notes[0]!.beat, bpm) + 0.185,
      piece: "snare",
      velocity: 90,
      inputLane: "mic",
    };
    expect(describeUnmatchedHitOffset(lesson1, lateHit, { bpm })).toEqual({ offsetMs: 185 });
    const farOffHit: HitEvent = {
      timeSec: beatToSeconds(lesson1.notes[0]!.beat, bpm) + 1.5,
      piece: "snare",
      velocity: 90,
      inputLane: "mic",
    };
    expect(describeUnmatchedHitOffset(lesson1, farOffHit, { bpm })).toBeNull();
  });

  it("grades Dropout silent-bar internal clock runs and applies latencyOffsetMs", () => {
    const bpm = 120;
    const secPerBeat = 0.5;
    const perfectTaps = Array.from({ length: 16 }, (_, i) => (8 + i) * secPerBeat + 0.01);
    const pass = gradeDropoutRun({ bpm, clickBars: 2, silentBars: 4, tapTimesSec: perfectTaps });
    expect(pass.passed).toBe(true);
    expect(pass.meanAbsDriftMs).toBeLessThanOrEqual(15);

    const driftedTaps = Array.from({ length: 16 }, (_, i) => (8 + i) * secPerBeat + 0.14);
    const fail = gradeDropoutRun({ bpm, clickBars: 2, silentBars: 4, tapTimesSec: driftedTaps });
    expect(fail.passed).toBe(false);

    const calibrated = gradeDropoutRun({
      bpm,
      clickBars: 2,
      silentBars: 4,
      tapTimesSec: driftedTaps,
      latencyOffsetMs: 140,
    });
    expect(calibrated.passed).toBe(true);
  });

  it("bumps Speed Trainer BPM after consecutive clean bars and resets on sloppy bars", () => {
    const s0 = {
      enabled: true,
      currentBpm: 90,
      maxBpm: 160,
      stepBpm: 5,
      barsPerStep: 2,
      cleanBarsStreak: 0,
    };
    const r1 = advanceSpeedTrainer(s0, 95);
    expect(r1.bumped).toBe(false);
    expect(r1.next.cleanBarsStreak).toBe(1);

    const r2 = advanceSpeedTrainer(r1.next, 92);
    expect(r2.bumped).toBe(true);
    expect(r2.next.currentBpm).toBe(95);
    expect(r2.next.cleanBarsStreak).toBe(0);

    const r3 = advanceSpeedTrainer({ ...r2.next, cleanBarsStreak: 1 }, 78);
    expect(r3.bumped).toBe(false);
    expect(r3.next.cleanBarsStreak).toBe(0);
  });

  it("grades per-note accent and ghost dynamics on velocity-sensitive input only", () => {
    const dynamicScore: DrumScore = {
      id: "test-dynamics",
      title: "Accent & Ghost Test",
      mode: "snare",
      timeSignature: { beats: 4, beatValue: 4 },
      bars: 1,
      bpm: 100,
      notes: [
        { id: "d1", beat: 0, duration: 1, piece: "snare", accent: true },
        { id: "d2", beat: 1, duration: 1, piece: "snare-ghost", ghost: true },
        { id: "d3", beat: 2, duration: 1, piece: "snare" },
        { id: "d4", beat: 3, duration: 1, piece: "snare", accent: true },
      ],
    };

    const midiHits: HitEvent[] = [
      { timeSec: beatToSeconds(0, 100), piece: "snare", velocity: 112, inputLane: "midi" },
      { timeSec: beatToSeconds(1, 100), piece: "snare", velocity: 98, inputLane: "midi" },
      { timeSec: beatToSeconds(2, 100), piece: "snare", velocity: 84, inputLane: "midi" },
      { timeSec: beatToSeconds(3, 100), piece: "snare", velocity: 65, inputLane: "midi" },
    ];

    const liveGhost = classifySingleHit(dynamicScore, midiHits[1]!, {
      bpm: 100,
      preset: "normal",
    });
    expect(liveGhost?.verdict).toBe("perfect");
    expect(liveGhost?.dynamicVerdict).toBe("too-loud");

    const midiRes = gradePerformance(dynamicScore, midiHits, {
      preset: "normal",
      inputLane: "midi",
    });
    expect(midiRes.accuracy).toBe(100);
    expect(midiRes.dynamicTargetCount).toBe(3);
    expect(midiRes.dynamicIssueCount).toBe(2);
    expect(midiRes.dynamicAccuracyPct).toBe(33);
    expect(midiRes.evaluations.map((e) => e.dynamicVerdict)).toEqual([
      "ok",
      "too-loud",
      undefined,
      "too-soft",
    ]);

    const keyHits: HitEvent[] = midiHits.map((h) => ({ ...h, inputLane: "keys" }));
    const keyRes = gradePerformance(dynamicScore, keyHits, {
      preset: "normal",
      inputLane: "keys",
    });
    expect(keyRes.dynamicTargetCount).toBe(0);
    expect(keyRes.dynamicAccuracyPct).toBeNull();
  });

  it("computes Gap Click bar muting cycle and keeps negative count-in indices unmuted", () => {
    const cfg = clampGapClickConfig({ enabled: true, playBars: 3, muteBars: 1 });
    expect(isGapClickBarMuted(-1, cfg)).toBe(false);
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((bar) => isGapClickBarMuted(bar, cfg))).toEqual([
      false,
      false,
      false,
      true,
      false,
      false,
      false,
      true,
    ]);
    expect(isGapClickBarMuted(3, { ...cfg, enabled: false })).toBe(false);
  });
});

describe("Hard-Locked Curriculum & Gamification", () => {
  it("enforces sequential lesson locks and placement test bypasses", () => {
    const fresh = evaluateUnlocks({}, 0);
    expect(fresh.unlockedLessonIds.has(ALL_CURRICULUM_LESSONS[0]!.id)).toBe(true);
    expect(fresh.unlockedLessonIds.has(ALL_CURRICULUM_LESSONS[1]!.id)).toBe(false);
    expect(fresh.polyrhythmUnlocked).toBe(false);
    expect(fresh.maxSightReadingLevel).toBe(2);

    const afterPlacement2 = evaluateUnlocks({}, 2);
    expect(PLACEMENT_TEST_STAGES).toHaveLength(3);
    expect(afterPlacement2.completedUnitNumbers.has(4)).toBe(true);
    expect(afterPlacement2.polyrhythmUnlocked).toBe(true);
    expect(afterPlacement2.maxRudimentTier).toBe(3);
    expect(afterPlacement2.maxDropoutBars).toBe(32);

    expect(evaluatePlacementAdvancement(0, 1, 95, 40, 92, 85)).toBe(0);
    expect(evaluatePlacementAdvancement(0, 1, 95, 92, 92, 85)).toBe(1);
  });

  it("computes BPM medals, XP/ranks, streak freezes, badges, and daily plans", () => {
    expect(computeBpmMedal(72, 120, 92)).toBe("bronze");
    expect(computeBpmMedal(96, 120, 92)).toBe("silver");
    expect(computeBpmMedal(120, 120, 92)).toBe("gold");
    expect(computeBpmMedal(144, 120, 92)).toBe("platinum");
    expect(computeBpmMedal(144, 120, 88)).toBe("none");

    expect(getDrummerRank(0).rank.title).toBe("Novice");
    expect(getDrummerRank(7600).rank.title).toBe("Virtuoso");

    let streak: StreakState = {
      currentStreak: 6,
      bestStreak: 6,
      streakFreezes: 0,
      lastPracticeDate: "2027-01-01",
      todayDate: "2027-01-01",
      todayMinutes: 10,
      dailyGoalMinutes: 10,
    };
    streak = recordPracticeMinutes(streak, 4, "2027-01-02");
    expect(streak.todayMinutes).toBe(4);
    expect(streak.currentStreak).toBe(6);
    streak = recordPracticeMinutes(streak, 6, "2027-01-02");
    expect(streak.todayMinutes).toBe(10);
    expect(streak.currentStreak).toBe(7);
    expect(streak.streakFreezes).toBe(1);

    const frozen = recordPracticeMinutes(streak, 10, "2027-01-04");
    expect(frozen.currentStreak).toBe(8);
    expect(frozen.streakFreezes).toBe(0);

    const score = CURRICULUM_UNITS[0]!.lessons[0]!.score;
    const res = gradePerformance(score, [], { preset: "normal", inputLane: "keys" });
    expect(calculateTakeXp(res, false)).toBeGreaterThan(0);

    const snapshot: UserProgressSnapshot = {
      xp: 350,
      streak: frozen,
      placementLevel: 0,
      lessonProgress: {},
      rudimentProgress: {},
      completedDailyDates: ["2027-01-01"],
      dropoutBestBars: 8,
      parrotClears: 1,
      polyrhythmStagesCleared: 0,
      customPatternsCreated: 1,
      importedScoresCount: 0,
      totalTakes: 12,
      sGradeTakes: 1,
      maxComboEver: 32,
      speedTrainerBumps: 3,
    };
    const unlocks = evaluateUnlocks(snapshot.lessonProgress, 0);
    const badges = evaluateBadges(snapshot, unlocks);
    expect(badges).toHaveLength(29);
    expect(badges.find((b) => b.id === "dropout-8")?.earned).toBe(true);
    expect(badges.find((b) => b.id === "creator")?.earned).toBe(true);
  });

  it("aligns metronome count-in and bar downbeats across 4/4, 3/4, 5/4, 6/8, and 7/8 subdivisions", () => {
    const meters: TimeSignature[] = [
      { beats: 4, beatValue: 4 },
      { beats: 3, beatValue: 4 },
      { beats: 5, beatValue: 4 },
      { beats: 6, beatValue: 8 },
      { beats: 7, beatValue: 8 },
    ];
    for (const ts of meters) {
      const countIn = getBarMetronomeTicks(ts, 4, true);
      expect(countIn[0]).toEqual({ beatOffset: 0, kind: "high" });
      expect(countIn.every((t) => t.kind !== "sub")).toBe(true);
      for (const sub of [1, 2, 3, 4] as const) {
        const ticks = getBarMetronomeTicks(ts, sub, false);
        expect(ticks[0]).toEqual({ beatOffset: 0, kind: "high" });
        expect(ticks.filter((t) => t.kind === "high")).toHaveLength(1);
        const span = ts.beatValue === 8 ? ts.beats / 2 : ts.beats;
        expect(ticks[ticks.length - 1]!.beatOffset).toBeLessThan(span);
      }
    }
  });
});

describe("Score Preview Helpers", () => {
  it("slices a short opening preview sample up to the requested bar cap", () => {
    const eightBar = generateSightReadingScore({
      seed: 101,
      level: 2,
      mode: "snare",
      bars: 8,
      bpm: 96,
      timeSignature: { beats: 4, beatValue: 4 },
    });
    const sample = buildPreviewSampleScore(eightBar, 2);
    expect(sample.bars).toBe(2);
    expect(sample.notes.length).toBeGreaterThan(0);
    expect(sample.notes.every((n) => n.beat >= 0 && n.beat < 8)).toBe(true);

    const twoBar = sliceScoreMeasures(eightBar, 1, 2);
    expect(buildPreviewSampleScore(twoBar, 2)).toBe(twoBar);

    const lateOnly = {
      ...eightBar,
      bars: 4,
      notes: [{ id: "late-1", beat: 8, duration: 1, piece: "snare" as const }],
    };
    const lateSample = buildPreviewSampleScore(lateOnly, 2);
    expect(lateSample.bars).toBe(4);
    expect(lateSample.notes).toHaveLength(1);
    expect(lateSample.notes[0]?.beat).toBe(8);
  });
});
