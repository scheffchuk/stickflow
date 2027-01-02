import { describe, expect, it } from "vitest";
import { evaluateUnlocks } from "../src/domain/curriculum";
import { engraveScoreBars } from "../src/domain/engraving";
import { evaluateBadges, type UserProgressSnapshot } from "../src/domain/gamification";
import { gradePerformance, type HitEvent } from "../src/domain/grader";
import {
  buildEightOnAHandScore,
  buildEightsIntoSinglesScore,
  buildFiveStrokeFlowScore,
  buildMoellerTripletsScore,
  buildSixteenthGridScore,
  getRoutineById,
  getRoutineStep,
  getRoutineTotalMinutes,
  PRACTICE_ROUTINES,
  scaleStepDurationSeconds,
} from "../src/domain/routines";
import { beatToSeconds, beatsPerMeasure } from "../src/domain/score";

describe("video-derived practice routines", () => {
  it("builds exact sticking and structure for all 5 video exercises", () => {
    const ex1 = buildEightOnAHandScore(80);
    expect(ex1.bars).toBe(2);
    expect(ex1.notes).toHaveLength(16);
    expect(ex1.notes.slice(0, 8).every((n) => n.hand === "R")).toBe(true);
    expect(ex1.notes.slice(8, 16).every((n) => n.hand === "L")).toBe(true);

    const ex2 = buildEightsIntoSinglesScore(70);
    expect(ex2.bars).toBe(4);
    expect(ex2.notes).toHaveLength(48);
    expect(ex2.notes[8]?.hand).toBe("L");
    expect(ex2.notes[9]?.hand).toBe("R");
    expect(ex2.notes[32]?.hand).toBe("R");
    expect(ex2.notes[33]?.hand).toBe("L");

    const ex3R = buildSixteenthGridScore({ lead: "R", variant: "hands", bpm: 68 });
    expect(ex3R.bars).toBe(4);
    expect(ex3R.mode).toBe("kit");
    const bar2Snare = ex3R.notes.filter((n) => n.beat >= 4 && n.beat < 8 && n.piece === "snare");
    expect(bar2Snare.map((n) => n.beat)).toEqual([4.25, 5.25, 6.25, 7.25]);
    const bar4Snare = ex3R.notes.filter((n) => n.beat >= 12 && n.beat < 16 && n.piece === "snare");
    expect(bar4Snare.map((n) => n.beat)).toEqual([12.75, 13.75, 14.75, 15.75]);

    const ex4 = buildFiveStrokeFlowScore({ variant: "squished-3-4", bpm: 75 });
    expect(ex4.timeSignature).toEqual({ beats: 3, beatValue: 4 });
    expect(ex4.bars).toBe(2);
    expect(ex4.notes).toHaveLength(20);
    const ex4Bar1Hands = ex4.notes.slice(0, 10).map((n) => `${n.accent ? ">" : ""}${n.hand}`);
    expect(ex4Bar1Hands).toEqual(["R", "R", "L", "L", ">R", "L", "L", "R", "R", ">L"]);

    const ex5 = buildMoellerTripletsScore({ variant: "right-lead", bpm: 80 });
    expect(ex5.bars).toBe(2);
    expect(ex5.notes).toHaveLength(24);
    const ex5Bar1 = ex5.notes.slice(0, 12).map((n) => `${n.accent ? ">" : ""}${n.hand}`);
    expect(ex5Bar1).toEqual([">R", "L", "R", "L", "R", "L", ">R", "L", "R", "L", "R", "L"]);
  });

  it("engraves every bar of every routine step cleanly to its exact meter", () => {
    for (const routine of PRACTICE_ROUTINES) {
      expect(routine.steps.length).toBeGreaterThanOrEqual(4);
      for (const step of routine.steps) {
        const expectedBeats = beatsPerMeasure(step.score.timeSignature);
        const bars = engraveScoreBars(step.score);
        expect(bars).toHaveLength(step.score.bars);
        for (const bar of bars) {
          const upperSum = bar.upperVoice.reduce((acc, ev) => acc + ev.durationBeats, 0);
          expect(upperSum).toBeCloseTo(expectedBeats, 2);
          if (bar.lowerVoice) {
            const lowerSum = bar.lowerVoice.reduce((acc, ev) => acc + ev.durationBeats, 0);
            expect(lowerSum).toBeCloseTo(expectedBeats, 2);
          }
        }
      }
    }
  });

  it("scales routine durations monotonically across quick, standard, and deep presets", () => {
    const foundations = getRoutineById("beginner-foundations")!;
    expect(getRoutineStep(foundations, 99).id).toBe(foundations.steps[foundations.steps.length - 1]!.id);

    const quick = getRoutineTotalMinutes(foundations, "quick");
    const standard = getRoutineTotalMinutes(foundations, "standard");
    const deep = getRoutineTotalMinutes(foundations, "deep");
    expect(quick).toBeLessThan(standard);
    expect(standard).toBeLessThan(deep);
    expect(scaleStepDurationSeconds(3, "standard")).toBe(180);
  });

  it("computes honest dynamic consistency only on MIDI velocity lanes, never fabricating for keyboard or mic", () => {
    const moeller = buildMoellerTripletsScore({ variant: "right-lead", bpm: 80 });

    const keyHits: HitEvent[] = moeller.notes.map((n) => ({
      timeSec: beatToSeconds(n.beat, moeller.bpm),
      piece: n.piece,
      hand: n.hand,
      velocity: 102,
      inputLane: "keys",
    }));
    const keyRes = gradePerformance(moeller, keyHits, {
      preset: "normal",
      inputLane: "keys",
    });
    expect(keyRes.dynamicConsistencyPct).toBeNull();
    expect(keyRes.accentContrastOk).toBeNull();

    const micHits: HitEvent[] = moeller.notes.map((n) => ({
      timeSec: beatToSeconds(n.beat, moeller.bpm),
      piece: n.piece,
      velocity: n.accent ? 110 : 60,
      inputLane: "mic",
    }));
    const micRes = gradePerformance(moeller, micHits, {
      preset: "normal",
      inputLane: "mic",
    });
    expect(micRes.dynamicConsistencyPct).toBeNull();
    expect(micRes.accentContrastOk).toBeNull();

    const midiCleanHits: HitEvent[] = moeller.notes.map((n) => ({
      timeSec: beatToSeconds(n.beat, moeller.bpm),
      piece: n.piece,
      hand: n.hand,
      velocity: n.accent ? 116 : 64,
      inputLane: "midi",
    }));
    const midiRes = gradePerformance(moeller, midiCleanHits, {
      preset: "normal",
      inputLane: "midi",
    });
    expect(midiRes.dynamicConsistencyPct).toBe(100);
    expect(midiRes.accentContrastOk).toBe(true);

    const midiFlatHits: HitEvent[] = moeller.notes.map((n) => ({
      timeSec: beatToSeconds(n.beat, moeller.bpm),
      piece: n.piece,
      hand: n.hand,
      velocity: 75,
      inputLane: "midi",
    }));
    const midiFlatRes = gradePerformance(moeller, midiFlatHits, {
      preset: "normal",
      inputLane: "midi",
    });
    expect(midiFlatRes.accentContrastOk).toBe(false);
  });

  it("awards routine milestone badges when Beginner Hand Foundations is completed", () => {
    const baseSnapshot: UserProgressSnapshot = {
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
      routineProgress: {
        "beginner-foundations": {
          completions: 1,
          completedStepIds: [],
          lastCompletedDate: "2027-01-02",
        },
      },
      completedDailyDates: [],
      dropoutBestBars: 0,
      parrotClears: 0,
      polyrhythmStagesCleared: 0,
      customPatternsCreated: 0,
      importedScoresCount: 0,
      totalTakes: 5,
      sGradeTakes: 0,
      maxComboEver: 16,
      speedTrainerBumps: 0,
    };

    const unlocks = evaluateUnlocks({}, 0);
    const badges = evaluateBadges(baseSnapshot, unlocks);
    expect(badges.find((b) => b.id === "routine-first")?.earned).toBe(true);
    expect(badges.find((b) => b.id === "routine-foundations")?.earned).toBe(true);
  });
});
