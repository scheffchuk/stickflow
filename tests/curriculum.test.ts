import { describe, expect, it } from "vitest";
import { DEFAULT_MIDI_HAND_MAP } from "../src/audio/midiInput";
import {
  ALL_CURRICULUM_LESSONS,
  CURRICULUM_UNITS,
  evaluateUnlocks,
  getLessonById,
  getYouTubeUrl,
  PLACEMENT_TEST_STAGES,
} from "../src/domain/curriculum";
import { engraveScoreBars } from "../src/domain/engraving";
import { evaluateBadges, type UserProgressSnapshot } from "../src/domain/gamification";
import { gradePerformance, type HitEvent } from "../src/domain/grader";
import { beatToSeconds, beatsPerMeasure, totalBeats, type DrumPiece } from "../src/domain/score";

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function midiHandForPiece(piece: DrumPiece) {
  if (piece === "snare") return DEFAULT_MIDI_HAND_MAP[38];
  if (piece === "snare-ghost") return DEFAULT_MIDI_HAND_MAP[37];
  if (piece === "snare-rimshot") return DEFAULT_MIDI_HAND_MAP[40];
  return undefined;
}

describe("Dimitri Fantini curriculum", () => {
  it("contains 8 progressive units and 32 unique lessons with valid YouTube citations", () => {
    expect(CURRICULUM_UNITS).toHaveLength(8);
    expect(ALL_CURRICULUM_LESSONS).toHaveLength(32);

    const ids = new Set<string>();
    for (const unit of CURRICULUM_UNITS) {
      expect(unit.lessons).toHaveLength(4);
      for (const vid of unit.sourceVideos) {
        expect(vid.videoId).toMatch(YT_ID_RE);
        expect(getYouTubeUrl(vid)).toMatch(/^https:\/\/youtu\.be\/[A-Za-z0-9_-]{11}/);
      }

      for (const lesson of unit.lessons) {
        expect(ids.has(lesson.id)).toBe(false);
        ids.add(lesson.id);
        expect(getLessonById(lesson.id)?.id).toBe(lesson.id);
        expect(lesson.targetBpm).toBeGreaterThanOrEqual(40);
        expect(lesson.targetBpm).toBeLessThanOrEqual(220);
        expect(lesson.minAccuracy).toBeGreaterThanOrEqual(85);
        expect(lesson.coaching.sourceVideo.videoId).toMatch(YT_ID_RE);
      }
    }
  });

  it("engraves every bar of all 32 lessons and all placement stages cleanly to exact meter", () => {
    const scoresToCheck = [
      ...ALL_CURRICULUM_LESSONS.map((l) => ({ id: l.id, score: l.score })),
      ...PLACEMENT_TEST_STAGES.map((p) => ({ id: `placement-${p.stage}`, score: p.score })),
    ];
    for (const { id, score } of scoresToCheck) {
      const barBeats = beatsPerMeasure(score.timeSignature);
      const maxBeat = totalBeats(score);

      for (let i = 0; i < score.notes.length; i++) {
        const n = score.notes[i]!;
        expect(n.beat, `${id} note ${i}`).toBeGreaterThanOrEqual(0);
        expect(n.beat, `${id} note ${i}`).toBeLessThan(maxBeat);
        if (i > 0) {
          expect(n.beat, `${id} sorted`).toBeGreaterThanOrEqual(score.notes[i - 1]!.beat);
        }
      }

      const engraved = engraveScoreBars(score);
      expect(engraved).toHaveLength(score.bars);
      for (const bar of engraved) {
        const upperSum = bar.upperVoice.reduce((acc, ev) => acc + ev.durationBeats, 0);
        expect(upperSum, `${id} bar ${bar.barIndex} upper`).toBeCloseTo(barBeats, 2);
        if (bar.lowerVoice) {
          const lowerSum = bar.lowerVoice.reduce((acc, ev) => acc + ev.durationBeats, 0);
          expect(lowerSum, `${id} bar ${bar.barIndex} lower`).toBeCloseTo(barBeats, 2);
        }
      }
    }
  });

  it("grades 100% S mastery on every lesson and placement stage using realistic lane hand outputs", () => {
    const targets = [
      ...ALL_CURRICULUM_LESSONS.map((l) => ({
        id: l.id,
        score: l.score,
        bpm: l.targetBpm,
      })),
      ...PLACEMENT_TEST_STAGES.map((p) => ({
        id: `placement-${p.stage}`,
        score: p.score,
        bpm: p.targetBpm,
      })),
    ];
    for (const item of targets) {
      const score = item.score;
      if (score.mode === "snare") {
        const hits: HitEvent[] = score.notes.map((n) => ({
          timeSec: beatToSeconds(n.beat, item.bpm, score.swing ?? 0),
          piece: n.piece,
          hand: n.hand,
          velocity: n.accent ? 116 : n.ghost ? 48 : 90,
          inputLane: "midi",
        }));
        const res = gradePerformance(score, hits, {
          bpm: item.bpm,
          preset: "normal",
          inputLane: "midi",
          enforceSticking: score.enforceSticking,
        });
        expect(res.accuracy, `${item.id} snare accuracy`).toBe(100);
        expect(res.grade, `${item.id} snare grade`).toBe("S");
        expect(res.passedMastery, `${item.id} snare mastery`).toBe(true);
        continue;
      }

      const touchHits: HitEvent[] = score.notes.map((n) => ({
        timeSec: beatToSeconds(n.beat, item.bpm, score.swing ?? 0),
        piece: n.piece,
        hand: undefined,
        velocity: 100,
        inputLane: "keys",
      }));
      const touchRes = gradePerformance(score, touchHits, {
        bpm: item.bpm,
        preset: "normal",
        inputLane: "keys",
        enforceSticking: score.enforceSticking,
      });
      expect(touchRes.accuracy, `${item.id} kit touch accuracy`).toBe(100);
      expect(touchRes.passedMastery, `${item.id} kit touch mastery`).toBe(true);

      const midiHits: HitEvent[] = score.notes.map((n) => ({
        timeSec: beatToSeconds(n.beat, item.bpm, score.swing ?? 0),
        piece: n.piece,
        hand: midiHandForPiece(n.piece),
        velocity: n.accent ? 116 : n.ghost ? 48 : 90,
        inputLane: "midi",
      }));
      const midiRes = gradePerformance(score, midiHits, {
        bpm: item.bpm,
        preset: "normal",
        inputLane: "midi",
        enforceSticking: score.enforceSticking,
      });
      expect(midiRes.accuracy, `${item.id} kit midi accuracy`).toBe(100);
      expect(midiRes.passedMastery, `${item.id} kit midi mastery`).toBe(true);
    }
  });

  it("enforces sequential hard locks, placement bypasses, cross-feature unlocks, and unit badges", () => {
    const fresh = evaluateUnlocks({}, 0);
    expect([...fresh.unlockedLessonIds]).toEqual(["df-u1-l1"]);
    expect(fresh.nextRecommendedLesson.id).toBe("df-u1-l1");
    expect(fresh.maxSightReadingLevel).toBe(2);
    expect(fresh.maxRudimentTier).toBe(1);
    expect(fresh.parrotKitUnlocked).toBe(false);
    expect(fresh.polyrhythmUnlocked).toBe(false);
    expect(fresh.maxDropoutBars).toBe(4);

    const afterL1 = evaluateUnlocks(
      { "df-u1-l1": { bestAccuracy: 92, bestBpm: 60, mastered: true, attempts: 1 } },
      0,
    );
    expect(afterL1.unlockedLessonIds.has("df-u1-l2")).toBe(true);
    expect(afterL1.unlockedLessonIds.has("df-u1-l3")).toBe(false);
    expect(afterL1.nextRecommendedLesson.id).toBe("df-u1-l2");

    const afterPlacement1 = evaluateUnlocks({}, 1);
    expect(afterPlacement1.completedUnitNumbers.has(2)).toBe(true);
    expect(afterPlacement1.maxSightReadingLevel).toBe(4);
    expect(afterPlacement1.maxRudimentTier).toBe(2);
    expect(afterPlacement1.parrotKitUnlocked).toBe(true);
    expect(afterPlacement1.polyrhythmUnlocked).toBe(false);
    expect(afterPlacement1.maxDropoutBars).toBe(16);

    const afterPlacement2 = evaluateUnlocks({}, 2);
    expect(afterPlacement2.completedUnitNumbers.has(4)).toBe(true);
    expect(afterPlacement2.unlockedLessonIds.has("df-u5-l1")).toBe(true);
    expect(afterPlacement2.unlockedLessonIds.has("df-u5-l2")).toBe(false);
    expect(afterPlacement2.maxSightReadingLevel).toBe(6);
    expect(afterPlacement2.maxRudimentTier).toBe(3);
    expect(afterPlacement2.polyrhythmUnlocked).toBe(true);
    expect(afterPlacement2.maxDropoutBars).toBe(32);

    const afterPlacement3 = evaluateUnlocks({}, 3);
    expect(afterPlacement3.completedUnitNumbers.has(6)).toBe(true);
    expect(afterPlacement3.maxSightReadingLevel).toBe(8);

    const allMastered: UserProgressSnapshot["lessonProgress"] = {};
    for (const l of ALL_CURRICULUM_LESSONS) {
      allMastered[l.id] = { bestAccuracy: 95, bestBpm: l.targetBpm, mastered: true, attempts: 2 };
    }
    const done = evaluateUnlocks(allMastered, 0);
    const snapshot: UserProgressSnapshot = {
      xp: 1200,
      streak: {
        currentStreak: 3,
        bestStreak: 3,
        streakFreezes: 0,
        lastPracticeDate: "2027-01-02",
        todayMinutes: 10,
        dailyGoalMinutes: 10,
      },
      placementLevel: 0,
      lessonProgress: allMastered,
      rudimentProgress: {},
      routineProgress: {},
      completedDailyDates: [],
      dropoutBestBars: 0,
      parrotClears: 0,
      polyrhythmStagesCleared: 0,
      customPatternsCreated: 0,
      importedScoresCount: 0,
      totalTakes: 32,
      sGradeTakes: 10,
      maxComboEver: 32,
      speedTrainerBumps: 0,
    };
    const badges = evaluateBadges(snapshot, done);
    expect(badges.find((b) => b.id === "unit-1")?.earned).toBe(true);
    expect(badges.find((b) => b.id === "unit-8")?.earned).toBe(true);
  });
});
