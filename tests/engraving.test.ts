import { describe, expect, it } from "vitest";
import { CURRICULUM_UNITS } from "../src/domain/curriculum";
import {
  computeContinuousCycleCount,
  decomposeBeatsToDurations,
  engraveScoreBars,
  interpolatePlayheadX,
  mapContinuousLoopBeat,
} from "../src/domain/engraving";
import { generateSightReadingScore, type RhythmLevel } from "../src/domain/generators";
import { buildRudimentScore, PAS_40_RUDIMENTS } from "../src/domain/rudiments";
import type { DrumScore } from "../src/domain/score";

describe("engraving quantizer", () => {
  it("fills leading, interior, and trailing gaps across 4/4, 3/4, 6/8, 5/4, and 7/8", () => {
    const meters = [
      { beats: 4, beatValue: 4 as const, expected: 4 },
      { beats: 3, beatValue: 4 as const, expected: 3 },
      { beats: 6, beatValue: 8 as const, expected: 3 },
      { beats: 5, beatValue: 4 as const, expected: 5 },
      { beats: 7, beatValue: 8 as const, expected: 3.5 },
    ];

    for (const meter of meters) {
      const score: DrumScore = {
        id: `meter-${meter.beats}-${meter.beatValue}`,
        title: "Test",
        mode: "snare",
        timeSignature: { beats: meter.beats, beatValue: meter.beatValue },
        bars: 2,
        bpm: 90,
        notes: [
          { id: "n1", beat: 0.5, duration: 0.5, piece: "snare", hand: "R" },
          { id: "n2", beat: meter.expected, duration: 1, piece: "snare", hand: "L" },
        ],
      };

      const bars = engraveScoreBars(score);
      expect(bars).toHaveLength(2);
      for (const bar of bars) {
        const sum = bar.upperVoice.reduce((acc, ev) => acc + ev.durationBeats, 0);
        expect(sum).toBeCloseTo(meter.expected, 2);
      }
    }
  });

  it("splits full drum kit scores into two independent voices without spurious 16th rests or hollow half-note kicks", () => {
    const rockLesson = CURRICULUM_UNITS[7]!.lessons[0]!.score;
    const bars = engraveScoreBars(rockLesson);
    expect(bars.length).toBeGreaterThan(0);

    for (const bar of bars) {
      expect(bar.lowerVoice).not.toBeNull();
      const upperSum = bar.upperVoice.reduce((acc, ev) => acc + ev.durationBeats, 0);
      const lowerSum = (bar.lowerVoice ?? []).reduce((acc, ev) => acc + ev.durationBeats, 0);
      expect(upperSum).toBeCloseTo(4, 3);
      expect(lowerSum).toBeCloseTo(4, 3);
      expect(bar.upperVoice.some((ev) => ev.kind === "rest" && ev.vexDuration === "16")).toBe(
        false,
      );
      expect(
        (bar.lowerVoice ?? []).some((ev) => ev.kind === "note" && ev.vexDuration === "h"),
      ).toBe(false);
    }
  });

  it("sums every bar to exact meter across all 8 sight-reading levels (snare & kit, including level-8 broken tuplets)", () => {
    const levels: RhythmLevel[] = [1, 2, 3, 4, 5, 6, 7, 8];
    for (const mode of ["snare", "kit"] as const) {
      for (const level of levels) {
        for (const seed of [101, 404, 777, 1042]) {
          const score = generateSightReadingScore({
            seed,
            level,
            mode,
            bars: 8,
            bpm: 96,
            timeSignature: { beats: 4, beatValue: 4 },
            includeRests: true,
          });
          const bars = engraveScoreBars(score);
          for (const bar of bars) {
            const upperSum = bar.upperVoice.reduce((acc, ev) => acc + ev.durationBeats, 0);
            expect(upperSum).toBeCloseTo(4, 2);
            if (bar.lowerVoice) {
              const lowerSum = bar.lowerVoice.reduce((acc, ev) => acc + ev.durationBeats, 0);
              expect(lowerSum).toBeCloseTo(4, 2);
            }
          }
        }
      }
    }
  });

  it("preserves tuplet groups in triplet rudiments", () => {
    const singleFour = PAS_40_RUDIMENTS.find((r) => r.id === "single-stroke-four")!;
    const rudScore = buildRudimentScore(singleFour);
    const rudBars = engraveScoreBars(rudScore);
    const tupletEvents = rudBars
      .flatMap((b) => b.upperVoice)
      .filter((ev) => ev.tupletGroupId !== undefined);
    expect(tupletEvents.length).toBeGreaterThanOrEqual(6);
    expect(tupletEvents[0]?.vexDuration).toBe("8");
  });

  it("decomposes 2.5-beat gaps cleanly without dropping half a beat", () => {
    const parts = decomposeBeatsToDurations(0.5, 2.5);
    const total = parts.reduce((acc, p) => acc + p.durationBeats, 0);
    expect(total).toBeCloseTo(2.5, 4);
  });

  it("interpolates playhead X dead-center on measured anchors and smoothly across count-in", () => {
    const anchors = [
      { beat: 0, x: 200 },
      { beat: 1, x: 310 },
      { beat: 1.5, x: 380 },
      { beat: 2, x: 430 },
    ];
    expect(interpolatePlayheadX(0, anchors, 100, 200)).toBe(200);
    expect(interpolatePlayheadX(1, anchors, 100, 200)).toBe(310);
    expect(interpolatePlayheadX(1.5, anchors, 100, 200)).toBe(380);
    expect(interpolatePlayheadX(1.25, anchors, 100, 200)).toBe(345);
    expect(interpolatePlayheadX(-1, anchors, 100, 200)).toBe(90);
  });

  it("maps continuous loop beats seamlessly from Cycle 0 into Cycle 1 without jumping back to beat 0", () => {
    expect(computeContinuousCycleCount(2, 416, 1.0)).toBeGreaterThanOrEqual(4);
    expect(computeContinuousCycleCount(1, 416, 1.0)).toBeGreaterThanOrEqual(5);

    // Count-in and first pass play in Cycle 0
    expect(mapContinuousLoopBeat(-2, 8, true)).toEqual({
      renderBeat: -2,
      activeCycle: 0,
      progressPct: 0,
      cycleCount: 0,
    });
    expect(mapContinuousLoopBeat(6, 8, true)).toEqual({
      renderBeat: 6,
      activeCycle: 0,
      progressPct: 75,
      cycleCount: 0,
    });

    // Crossing into repetition 2 continues seamlessly at beat 8 (Cycle 1)
    expect(mapContinuousLoopBeat(8, 8, true)).toEqual({
      renderBeat: 8,
      activeCycle: 1,
      progressPct: 0,
      cycleCount: 1,
    });
    expect(mapContinuousLoopBeat(15.5, 8, true)).toEqual({
      renderBeat: 15.5,
      activeCycle: 1,
      progressPct: 93.75,
      cycleCount: 1,
    });

    // Repetition 3 wraps cleanly onto Cycle 1 (beat 8), matching pixel-identical Cycle 2
    expect(mapContinuousLoopBeat(16, 8, true)).toEqual({
      renderBeat: 8,
      activeCycle: 1,
      progressPct: 0,
      cycleCount: 2,
    });
    expect(mapContinuousLoopBeat(26, 8, true)).toEqual({
      renderBeat: 10,
      activeCycle: 1,
      progressPct: 25,
      cycleCount: 3,
    });
  });
});
