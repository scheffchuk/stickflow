import { describe, expect, it } from "vitest";
import { DEFAULT_MIDI_HAND_MAP } from "../src/audio/midiInput";
import {
  ALL_DIMITRI_LESSONS,
  DIMITRI_CURRICULUM_UNITS,
  evaluateDimitriUnlocks,
  getDimitriLessonById,
  getYouTubeUrl,
} from "../src/domain/dimitriCurriculum";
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

describe("Dimitri Fantini dedicated curriculum", () => {
  it("contains 8 progressive units and 32 unique lessons with valid YouTube citations", () => {
    expect(DIMITRI_CURRICULUM_UNITS).toHaveLength(8);
    expect(ALL_DIMITRI_LESSONS).toHaveLength(32);

    const ids = new Set<string>();
    for (const unit of DIMITRI_CURRICULUM_UNITS) {
      expect(unit.lessons).toHaveLength(4);
      for (const vid of unit.sourceVideos) {
        expect(vid.videoId).toMatch(YT_ID_RE);
        expect(getYouTubeUrl(vid)).toMatch(/^https:\/\/youtu\.be\/[A-Za-z0-9_-]{11}/);
      }

      for (const lesson of unit.lessons) {
        expect(ids.has(lesson.id)).toBe(false);
        ids.add(lesson.id);
        expect(getDimitriLessonById(lesson.id)?.id).toBe(lesson.id);
        expect(lesson.targetBpm).toBeGreaterThanOrEqual(40);
        expect(lesson.targetBpm).toBeLessThanOrEqual(220);
        expect(lesson.minAccuracy).toBeGreaterThanOrEqual(85);
        expect(lesson.coaching.sourceVideo.videoId).toMatch(YT_ID_RE);
      }
    }
  });

  it("engraves every bar of all 32 lessons cleanly to exact meter with sorted, in-bounds notes", () => {
    for (const lesson of ALL_DIMITRI_LESSONS) {
      const score = lesson.score;
      const barBeats = beatsPerMeasure(score.timeSignature);
      const maxBeat = totalBeats(score);

      for (let i = 0; i < score.notes.length; i++) {
        const n = score.notes[i]!;
        expect(n.beat, `${lesson.id} note ${i}`).toBeGreaterThanOrEqual(0);
        expect(n.beat, `${lesson.id} note ${i}`).toBeLessThan(maxBeat);
        if (i > 0) {
          expect(n.beat, `${lesson.id} sorted`).toBeGreaterThanOrEqual(score.notes[i - 1]!.beat);
        }
      }

      const engraved = engraveScoreBars(score);
      expect(engraved).toHaveLength(score.bars);
      for (const bar of engraved) {
        const upperSum = bar.upperVoice.reduce((acc, ev) => acc + ev.durationBeats, 0);
        expect(upperSum, `${lesson.id} bar ${bar.barIndex} upper`).toBeCloseTo(barBeats, 2);
        if (bar.lowerVoice) {
          const lowerSum = bar.lowerVoice.reduce((acc, ev) => acc + ev.durationBeats, 0);
          expect(lowerSum, `${lesson.id} bar ${bar.barIndex} lower`).toBeCloseTo(barBeats, 2);
        }
      }
    }
  });

  it("grades 100% S mastery on every lesson using realistic lane hand outputs (never hard-locking kit lessons)", () => {
    for (const lesson of ALL_DIMITRI_LESSONS) {
      if (lesson.score.mode === "snare") {
        const hits: HitEvent[] = lesson.score.notes.map((n) => ({
          timeSec: beatToSeconds(n.beat, lesson.targetBpm, lesson.score.swing ?? 0),
          piece: n.piece,
          hand: n.hand,
          velocity: n.accent ? 116 : n.ghost ? 48 : 90,
          inputLane: "midi",
        }));
        const res = gradePerformance(lesson.score, hits, {
          bpm: lesson.targetBpm,
          preset: "normal",
          inputLane: "midi",
          enforceSticking: lesson.score.enforceSticking,
        });
        expect(res.accuracy, `${lesson.id} snare accuracy`).toBe(100);
        expect(res.grade, `${lesson.id} snare grade`).toBe("S");
        expect(res.passedMastery, `${lesson.id} snare mastery`).toBe(true);
        continue;
      }

      const touchHits: HitEvent[] = lesson.score.notes.map((n) => ({
        timeSec: beatToSeconds(n.beat, lesson.targetBpm, lesson.score.swing ?? 0),
        piece: n.piece,
        hand: undefined,
        velocity: 100,
        inputLane: "keys",
      }));
      const touchRes = gradePerformance(lesson.score, touchHits, {
        bpm: lesson.targetBpm,
        preset: "normal",
        inputLane: "keys",
        enforceSticking: lesson.score.enforceSticking,
      });
      expect(touchRes.accuracy, `${lesson.id} kit touch accuracy`).toBe(100);
      expect(touchRes.passedMastery, `${lesson.id} kit touch mastery`).toBe(true);

      const midiHits: HitEvent[] = lesson.score.notes.map((n) => ({
        timeSec: beatToSeconds(n.beat, lesson.targetBpm, lesson.score.swing ?? 0),
        piece: n.piece,
        hand: midiHandForPiece(n.piece),
        velocity: n.accent ? 116 : n.ghost ? 48 : 90,
        inputLane: "midi",
      }));
      const midiRes = gradePerformance(lesson.score, midiHits, {
        bpm: lesson.targetBpm,
        preset: "normal",
        inputLane: "midi",
        enforceSticking: lesson.score.enforceSticking,
      });
      expect(midiRes.accuracy, `${lesson.id} kit midi accuracy`).toBe(100);
      expect(midiRes.passedMastery, `${lesson.id} kit midi mastery`).toBe(true);
    }
  });

  it("enforces sequential hard locks, placement bypasses, and awards Dimitri milestone badges", () => {
    const fresh = evaluateDimitriUnlocks({}, 0);
    expect([...fresh.unlockedLessonIds]).toEqual(["df-u1-l1"]);
    expect(fresh.nextRecommendedLesson.id).toBe("df-u1-l1");

    const afterL1 = evaluateDimitriUnlocks(
      { "df-u1-l1": { bestAccuracy: 92, bestBpm: 60, mastered: true, attempts: 1 } },
      0,
    );
    expect(afterL1.unlockedLessonIds.has("df-u1-l2")).toBe(true);
    expect(afterL1.unlockedLessonIds.has("df-u1-l3")).toBe(false);
    expect(afterL1.nextRecommendedLesson.id).toBe("df-u1-l2");

    const afterPlacement2 = evaluateDimitriUnlocks({}, 2);
    expect(afterPlacement2.completedUnitNumbers.has(4)).toBe(true);
    expect(afterPlacement2.unlockedLessonIds.has("df-u5-l1")).toBe(true);
    expect(afterPlacement2.unlockedLessonIds.has("df-u5-l2")).toBe(false);

    const allMastered: UserProgressSnapshot["lessonProgress"] = {};
    for (const l of ALL_DIMITRI_LESSONS) {
      allMastered[l.id] = { bestAccuracy: 95, bestBpm: l.targetBpm, mastered: true, attempts: 2 };
    }
    const dimitriDone = evaluateDimitriUnlocks(allMastered, 0);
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
    const badges = evaluateBadges(snapshot, dimitriDone);
    expect(badges.find((b) => b.id === "dimitri-u1")?.earned).toBe(true);
    expect(badges.find((b) => b.id === "dimitri-half")?.earned).toBe(true);
    expect(badges.find((b) => b.id === "dimitri-complete")?.earned).toBe(true);
  });
});
