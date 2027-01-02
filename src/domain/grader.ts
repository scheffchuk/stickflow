import {
  beatToSeconds,
  beatsPerMeasure,
  normalizePieceForComparison,
  type DrumPiece,
  type DrumScore,
  type Hand,
  type InputLane,
} from "./score";

export type TimingPreset = "strict" | "normal" | "lenient";

export const TIMING_WINDOWS_MS: Record<TimingPreset, { perfect: number; window: number }> = {
  strict: { perfect: 25, window: 55 },
  normal: { perfect: 45, window: 90 },
  lenient: { perfect: 65, window: 120 },
};

const MIC_OUTER_WINDOW_GRACE_MS = 25;
const DIAGNOSTIC_HINT_MAX_WINDOW_MS = 350;

function resolveTimingWindows(
  preset: TimingPreset,
  inputLane: InputLane,
): { perfect: number; window: number } {
  const base = TIMING_WINDOWS_MS[preset];
  if (inputLane === "mic") {
    return {
      perfect: base.perfect,
      window: base.window + MIC_OUTER_WINDOW_GRACE_MS,
    };
  }
  return base;
}

export function resolveEffectiveLatencyOffsetMs(
  userLatencyOffsetMs: number,
  inputLane: InputLane,
  estimatedOutputLatencyMs = 0,
): number {
  if (userLatencyOffsetMs !== 0) return userLatencyOffsetMs;
  if (
    inputLane === "mic" &&
    Number.isFinite(estimatedOutputLatencyMs) &&
    estimatedOutputLatencyMs > 0
  ) {
    return Math.min(300, Math.round(estimatedOutputLatencyMs));
  }
  return 0;
}

export type NoteVerdictKind =
  | "perfect"
  | "early"
  | "late"
  | "wrong-hand"
  | "wrong-piece"
  | "miss";

export type DynamicVerdictKind = "ok" | "too-soft" | "too-loud";

const ACCENT_MIN_VELOCITY = 92;
const GHOST_MAX_VELOCITY = 66;

export interface HitEvent {
  timeSec: number;
  piece: DrumPiece;
  hand?: Hand;
  velocity: number;
  inputLane: InputLane;
  velocitySensitive?: boolean;
}

export interface NoteEvaluation {
  noteId: string;
  beat: number;
  bar: number;
  expectedPiece: DrumPiece;
  expectedHand?: Hand;
  verdict: NoteVerdictKind;
  dynamicVerdict?: DynamicVerdictKind;
  playedVelocity?: number;
  offsetMs: number | null;
  playedPiece?: DrumPiece;
  playedHand?: Hand;
}

function evaluateNoteDynamic(
  note: { accent?: boolean; ghost?: boolean; piece: DrumPiece },
  hit: Pick<HitEvent, "velocity" | "inputLane" | "velocitySensitive">,
): DynamicVerdictKind | undefined {
  const hasDynamics = hit.velocitySensitive ?? hit.inputLane === "midi";
  if (!hasDynamics || !Number.isFinite(hit.velocity)) return undefined;
  const isGhost = Boolean(note.ghost || note.piece === "snare-ghost");
  if (note.accent) {
    return hit.velocity >= ACCENT_MIN_VELOCITY ? "ok" : "too-soft";
  }
  if (isGhost) {
    return hit.velocity <= GHOST_MAX_VELOCITY ? "ok" : "too-loud";
  }
  return undefined;
}

export type TakeGrade = "S" | "A" | "B" | "C" | "TRY_AGAIN";

export interface PerformanceResult {
  scoreId: string;
  bpm: number;
  inputLane: InputLane;
  preset: TimingPreset;
  accuracy: number;
  grade: TakeGrade;
  perfectCount: number;
  earlyCount: number;
  lateCount: number;
  wrongHandCount: number;
  wrongPieceCount: number;
  missCount: number;
  extraHitCount: number;
  maxCombo: number;
  averageOffsetMs: number;
  calibrationHintMs: number | null;
  missedBars: number[];
  passedMastery: boolean;
  dynamicConsistencyPct: number | null;
  accentContrastOk: boolean | null;
  dynamicTargetCount: number;
  dynamicIssueCount: number;
  dynamicAccuracyPct: number | null;
  evaluations: NoteEvaluation[];
}

function computeGrade(accuracy: number): TakeGrade {
  if (accuracy >= 97) return "S";
  if (accuracy >= 90) return "A";
  if (accuracy >= 80) return "B";
  if (accuracy >= 70) return "C";
  return "TRY_AGAIN";
}

export function wrapHitTimeForCycle(relSec: number, cycleSec: number): number {
  if (cycleSec <= 0 || !Number.isFinite(cycleSec)) return relSec;
  if (relSec < 0) return relSec;
  return ((relSec % cycleSec) + cycleSec) % cycleSec;
}

export function classifySingleHit(
  score: DrumScore,
  hit: HitEvent,
  options: {
    bpm: number;
    preset: TimingPreset;
    latencyOffsetMs?: number;
    enforceSticking?: boolean;
  },
): {
  noteId: string;
  verdict: NoteVerdictKind;
  dynamicVerdict?: DynamicVerdictKind;
  offsetMs: number;
} | null {
  const windows = resolveTimingWindows(options.preset, hit.inputLane);
  const latencySec = (options.latencyOffsetMs ?? 0) / 1000;
  const enforceSticking =
    hit.inputLane !== "mic" && (options.enforceSticking ?? score.enforceSticking ?? false);

  let closestDelta = Number.POSITIVE_INFINITY;
  let closestNote = score.notes[0];
  for (const note of score.notes) {
    const expSec = beatToSeconds(note.beat, options.bpm, score.swing ?? 0);
    const deltaMs = (hit.timeSec - latencySec - expSec) * 1000;
    if (Math.abs(deltaMs) < Math.abs(closestDelta)) {
      closestDelta = deltaMs;
      closestNote = note;
    }
  }

  if (!closestNote || Math.abs(closestDelta) > windows.window) return null;
  const pieceOk =
    hit.inputLane === "mic" ||
    score.mode === "snare" ||
    normalizePieceForComparison(hit.piece) === normalizePieceForComparison(closestNote.piece);
  const handOk =
    hit.inputLane === "mic" ||
    !enforceSticking ||
    !closestNote.hand ||
    hit.hand === closestNote.hand;

  const verdict: NoteVerdictKind = !pieceOk
    ? "wrong-piece"
    : !handOk
      ? "wrong-hand"
      : Math.abs(closestDelta) <= windows.perfect
        ? "perfect"
        : closestDelta < 0
          ? "early"
          : "late";

  const dynamicVerdict =
    pieceOk && handOk ? evaluateNoteDynamic(closestNote, hit) : undefined;

  return {
    noteId: closestNote.id,
    verdict,
    dynamicVerdict,
    offsetMs: Math.round(closestDelta),
  };
}

export function describeUnmatchedHitOffset(
  score: DrumScore,
  hit: HitEvent,
  options: {
    bpm: number;
    latencyOffsetMs?: number;
    maxWindowMs?: number;
  },
): { offsetMs: number } | null {
  const maxWindowMs = options.maxWindowMs ?? DIAGNOSTIC_HINT_MAX_WINDOW_MS;
  const latencySec = (options.latencyOffsetMs ?? 0) / 1000;
  let closestDelta = Number.POSITIVE_INFINITY;
  for (const note of score.notes) {
    const expSec = beatToSeconds(note.beat, options.bpm, score.swing ?? 0);
    const deltaMs = (hit.timeSec - latencySec - expSec) * 1000;
    if (Math.abs(deltaMs) < Math.abs(closestDelta)) {
      closestDelta = deltaMs;
    }
  }
  if (!Number.isFinite(closestDelta) || Math.abs(closestDelta) > maxWindowMs) return null;
  return { offsetMs: Math.round(closestDelta) };
}

export function gradePerformance(
  score: DrumScore,
  hits: readonly HitEvent[],
  options: {
    bpm?: number;
    preset: TimingPreset;
    inputLane: InputLane;
    latencyOffsetMs?: number;
    enforceSticking?: boolean;
    wrapCycleSec?: number;
  },
): PerformanceResult {
  const bpm = options.bpm ?? score.bpm;
  const windows = resolveTimingWindows(options.preset, options.inputLane);
  const latencySec = (options.latencyOffsetMs ?? 0) / 1000;
  const enforceSticking =
    options.inputLane !== "mic" && (options.enforceSticking ?? score.enforceSticking ?? false);
  const barBeats = beatsPerMeasure(score.timeSignature);
  const cycleSec = options.wrapCycleSec ?? 0;

  const normalizedHits =
    cycleSec > 0
      ? hits.map((h) => ({ ...h, timeSec: wrapHitTimeForCycle(h.timeSec, cycleSec) }))
      : hits;

  const expected = score.notes.map((note) => ({
    note,
    expectedSec: beatToSeconds(note.beat, bpm, score.swing ?? 0),
    bar: Math.floor(note.beat / barBeats) + 1,
  }));

  const usedHitIndices = new Set<number>();
  const evaluations: NoteEvaluation[] = [];
  const matchedRegularVelocities: number[] = [];
  const matchedAccentVelocities: number[] = [];

  for (const exp of expected) {
    let bestHitIdx = -1;
    let bestScore = Number.POSITIVE_INFINITY;
    let bestOffsetMs = 0;

    for (let i = 0; i < normalizedHits.length; i++) {
      if (usedHitIndices.has(i)) continue;
      const hit = normalizedHits[i];
      if (!hit) continue;
      const offsetMs = (hit.timeSec - latencySec - exp.expectedSec) * 1000;
      const absMs = Math.abs(offsetMs);
      if (absMs > windows.window) continue;

      const pieceMatch =
        options.inputLane === "mic" ||
        score.mode === "snare" ||
        normalizePieceForComparison(hit.piece) === normalizePieceForComparison(exp.note.piece);

      const candidateCost = absMs + (pieceMatch ? 0 : 500);
      if (candidateCost < bestScore) {
        bestScore = candidateCost;
        bestHitIdx = i;
        bestOffsetMs = offsetMs;
      }
    }

    if (bestHitIdx === -1) {
      evaluations.push({
        noteId: exp.note.id,
        beat: exp.note.beat,
        bar: exp.bar,
        expectedPiece: exp.note.piece,
        expectedHand: exp.note.hand,
        verdict: "miss",
        offsetMs: null,
      });
      continue;
    }

    usedHitIndices.add(bestHitIdx);
    const matchedHit = normalizedHits[bestHitIdx]!;
    const hitHasDynamics = matchedHit.velocitySensitive ?? options.inputLane === "midi";
    if (hitHasDynamics && Number.isFinite(matchedHit.velocity)) {
      if (exp.note.accent) {
        matchedAccentVelocities.push(matchedHit.velocity);
      } else if (!exp.note.ghost && exp.note.piece !== "snare-ghost") {
        matchedRegularVelocities.push(matchedHit.velocity);
      }
    }
    const roundedOffset = Math.round(bestOffsetMs);
    const pieceMatch =
      options.inputLane === "mic" ||
      score.mode === "snare" ||
      normalizePieceForComparison(matchedHit.piece) === normalizePieceForComparison(exp.note.piece);

    let verdict: NoteVerdictKind;
    if (!pieceMatch) {
      verdict = "wrong-piece";
    } else if (enforceSticking && exp.note.hand && matchedHit.hand !== exp.note.hand) {
      verdict = "wrong-hand";
    } else if (Math.abs(bestOffsetMs) <= windows.perfect) {
      verdict = "perfect";
    } else if (bestOffsetMs < 0) {
      verdict = "early";
    } else {
      verdict = "late";
    }

    const dynamicVerdict =
      verdict === "perfect" || verdict === "early" || verdict === "late"
        ? evaluateNoteDynamic(exp.note, matchedHit)
        : undefined;

    evaluations.push({
      noteId: exp.note.id,
      beat: exp.note.beat,
      bar: exp.bar,
      expectedPiece: exp.note.piece,
      expectedHand: exp.note.hand,
      verdict,
      dynamicVerdict,
      playedVelocity: hitHasDynamics ? matchedHit.velocity : undefined,
      offsetMs: roundedOffset,
      playedPiece: matchedHit.piece,
      playedHand: matchedHit.hand,
    });
  }

  let perfectCount = 0;
  let earlyCount = 0;
  let lateCount = 0;
  let wrongHandCount = 0;
  let wrongPieceCount = 0;
  let missCount = 0;
  let earnedPoints = 0;
  let combo = 0;
  let maxCombo = 0;
  const timedOffsets: number[] = [];
  const missedBarSet = new Set<number>();

  for (const ev of evaluations) {
    switch (ev.verdict) {
      case "perfect":
        perfectCount++;
        earnedPoints += 1;
        combo++;
        break;
      case "early":
        earlyCount++;
        earnedPoints += 0.78;
        combo++;
        break;
      case "late":
        lateCount++;
        earnedPoints += 0.78;
        combo++;
        break;
      case "wrong-hand":
        wrongHandCount++;
        earnedPoints += 0.4;
        combo = 0;
        missedBarSet.add(ev.bar);
        break;
      case "wrong-piece":
        wrongPieceCount++;
        earnedPoints += 0.25;
        combo = 0;
        missedBarSet.add(ev.bar);
        break;
      case "miss":
        missCount++;
        combo = 0;
        missedBarSet.add(ev.bar);
        break;
    }
    if (combo > maxCombo) maxCombo = combo;
    if (ev.offsetMs !== null) timedOffsets.push(ev.offsetMs);
  }

  const extraHitCount = Math.max(0, hits.length - usedHitIndices.size);
  const totalNotes = Math.max(1, evaluations.length);
  const extraPenalty = Math.min(20, extraHitCount * 1.5);
  const rawAccuracy = (earnedPoints / totalNotes) * 100 - extraPenalty;
  const accuracy = Math.max(0, Math.min(100, Math.round(rawAccuracy * 10) / 10));

  const averageOffsetMs =
    timedOffsets.length > 0
      ? Math.round(timedOffsets.reduce((acc, v) => acc + v, 0) / timedOffsets.length)
      : 0;

  const minHintSamples = Math.min(6, Math.max(3, Math.ceil(score.notes.length * 0.75)));
  let calibrationHintMs: number | null = null;
  if (timedOffsets.length >= minHintSamples && Math.abs(averageOffsetMs) >= 25) {
    const variance =
      timedOffsets.reduce((acc, v) => acc + (v - averageOffsetMs) ** 2, 0) / timedOffsets.length;
    const stdDev = Math.sqrt(variance);
    if (stdDev <= 32) {
      calibrationHintMs = averageOffsetMs;
    }
  }

  if (calibrationHintMs === null && missCount >= minHintSamples && extraHitCount >= minHintSamples) {
    const unusedHitIndices = new Set<number>();
    for (let i = 0; i < normalizedHits.length; i++) {
      if (!usedHitIndices.has(i)) unusedHitIndices.add(i);
    }
    const wideOffsets: number[] = [];
    for (let idx = 0; idx < expected.length; idx++) {
      if (evaluations[idx]?.verdict !== "miss") continue;
      const exp = expected[idx]!;
      let bestIdx = -1;
      let bestAbs = Number.POSITIVE_INFINITY;
      let bestOffset = 0;
      for (const hitIdx of unusedHitIndices) {
        const hit = normalizedHits[hitIdx];
        if (!hit) continue;
        const offsetMs = (hit.timeSec - latencySec - exp.expectedSec) * 1000;
        const absMs = Math.abs(offsetMs);
        if (absMs <= DIAGNOSTIC_HINT_MAX_WINDOW_MS && absMs < bestAbs) {
          bestAbs = absMs;
          bestIdx = hitIdx;
          bestOffset = offsetMs;
        }
      }
      if (bestIdx !== -1) {
        unusedHitIndices.delete(bestIdx);
        wideOffsets.push(bestOffset);
      }
    }
    if (wideOffsets.length >= minHintSamples) {
      const wideMean = wideOffsets.reduce((acc, v) => acc + v, 0) / wideOffsets.length;
      const wideVar =
        wideOffsets.reduce((acc, v) => acc + (v - wideMean) ** 2, 0) / wideOffsets.length;
      const wideStd = Math.sqrt(wideVar);
      if (Math.abs(wideMean) >= 55 && wideStd <= 45) {
        calibrationHintMs = Math.round(wideMean);
      }
    }
  }

  let dynamicConsistencyPct: number | null = null;
  if (matchedRegularVelocities.length >= 4) {
    const meanVel =
      matchedRegularVelocities.reduce((acc, v) => acc + v, 0) / matchedRegularVelocities.length;
    if (meanVel > 0) {
      const velVar =
        matchedRegularVelocities.reduce((acc, v) => acc + (v - meanVel) ** 2, 0) /
        matchedRegularVelocities.length;
      const cv = Math.sqrt(velVar) / meanVel;
      dynamicConsistencyPct = Math.max(0, Math.min(100, Math.round((1 - cv * 1.4) * 100)));
    }
  }

  let accentContrastOk: boolean | null = null;
  if (matchedAccentVelocities.length >= 2 && matchedRegularVelocities.length >= 2) {
    const avgAccent =
      matchedAccentVelocities.reduce((acc, v) => acc + v, 0) / matchedAccentVelocities.length;
    const avgRegular =
      matchedRegularVelocities.reduce((acc, v) => acc + v, 0) / matchedRegularVelocities.length;
    accentContrastOk = avgAccent >= avgRegular + 12;
  }

  let dynamicTargetCount = 0;
  let dynamicIssueCount = 0;
  for (const ev of evaluations) {
    if (ev.dynamicVerdict !== undefined) {
      dynamicTargetCount++;
      if (ev.dynamicVerdict !== "ok") dynamicIssueCount++;
    }
  }
  const dynamicAccuracyPct =
    dynamicTargetCount > 0
      ? Math.round(((dynamicTargetCount - dynamicIssueCount) / dynamicTargetCount) * 100)
      : null;

  return {
    scoreId: score.id,
    bpm,
    inputLane: options.inputLane,
    preset: options.preset,
    accuracy,
    grade: computeGrade(accuracy),
    perfectCount,
    earlyCount,
    lateCount,
    wrongHandCount,
    wrongPieceCount,
    missCount,
    extraHitCount,
    maxCombo,
    averageOffsetMs,
    calibrationHintMs,
    missedBars: [...missedBarSet].sort((a, b) => a - b),
    passedMastery: accuracy >= 85,
    dynamicConsistencyPct,
    accentContrastOk,
    dynamicTargetCount,
    dynamicIssueCount,
    dynamicAccuracyPct,
    evaluations,
  };
}

interface DropoutTapPoint {
  beatIndex: number;
  expectedSec: number;
  actualSec: number | null;
  driftMs: number | null;
  inBounds: boolean;
}

export interface DropoutResult {
  bpm: number;
  silentBars: number;
  limitMs: number;
  passed: boolean;
  meanAbsDriftMs: number;
  maxAbsDriftMs: number;
  points: DropoutTapPoint[];
}

export function gradeDropoutRun(options: {
  bpm: number;
  clickBars: number;
  silentBars: number;
  tapTimesSec: readonly number[];
  limitMs?: number;
  latencyOffsetMs?: number;
}): DropoutResult {
  const limitMs = options.limitMs ?? 70;
  const latencySec = (options.latencyOffsetMs ?? 0) / 1000;
  const secPerBeat = 60 / options.bpm;
  const startBeat = options.clickBars * 4;
  const silentBeats = options.silentBars * 4;
  const points: DropoutTapPoint[] = [];
  const used = new Set<number>();

  for (let i = 0; i < silentBeats; i++) {
    const beatIndex = startBeat + i;
    const expectedSec = beatIndex * secPerBeat;
    let bestIdx = -1;
    let bestAbs = Number.POSITIVE_INFINITY;
    let bestDrift = 0;

    for (let t = 0; t < options.tapTimesSec.length; t++) {
      if (used.has(t)) continue;
      const tapSec = options.tapTimesSec[t];
      if (tapSec === undefined) continue;
      const driftMs = (tapSec - latencySec - expectedSec) * 1000;
      const absMs = Math.abs(driftMs);
      if (absMs < secPerBeat * 450 && absMs < bestAbs) {
        bestAbs = absMs;
        bestIdx = t;
        bestDrift = driftMs;
      }
    }

    if (bestIdx === -1) {
      points.push({
        beatIndex: i + 1,
        expectedSec,
        actualSec: null,
        driftMs: null,
        inBounds: false,
      });
    } else {
      used.add(bestIdx);
      const rounded = Math.round(bestDrift);
      points.push({
        beatIndex: i + 1,
        expectedSec,
        actualSec: options.tapTimesSec[bestIdx] ?? null,
        driftMs: rounded,
        inBounds: Math.abs(rounded) <= limitMs,
      });
    }
  }

  const validDrifts = points
    .map((p) => (p.driftMs === null ? null : Math.abs(p.driftMs)))
    .filter((v): v is number => v !== null);
  const meanAbsDriftMs =
    validDrifts.length > 0
      ? Math.round(validDrifts.reduce((a, b) => a + b, 0) / validDrifts.length)
      : limitMs;
  const maxAbsDriftMs = validDrifts.length > 0 ? Math.max(...validDrifts) : limitMs;
  const inBoundsRatio =
    points.filter((p) => p.inBounds).length / Math.max(1, points.length);
  const passed = inBoundsRatio >= 0.85 && validDrifts.length >= silentBeats * 0.85;

  return {
    bpm: options.bpm,
    silentBars: options.silentBars,
    limitMs,
    passed,
    meanAbsDriftMs,
    maxAbsDriftMs,
    points,
  };
}

export interface SpeedTrainerState {
  enabled: boolean;
  currentBpm: number;
  maxBpm: number;
  stepBpm: number;
  barsPerStep: number;
  cleanBarsStreak: number;
}

export function advanceSpeedTrainer(
  state: SpeedTrainerState,
  barAccuracy: number,
): { next: SpeedTrainerState; bumped: boolean } {
  if (!state.enabled) return { next: state, bumped: false };
  if (barAccuracy < 90) {
    return {
      next: { ...state, cleanBarsStreak: 0 },
      bumped: false,
    };
  }

  const streak = state.cleanBarsStreak + 1;
  if (streak >= state.barsPerStep) {
    const nextBpm = Math.min(state.maxBpm, state.currentBpm + state.stepBpm);
    return {
      next: {
        ...state,
        currentBpm: nextBpm,
        cleanBarsStreak: 0,
      },
      bumped: nextBpm > state.currentBpm,
    };
  }

  return {
    next: { ...state, cleanBarsStreak: streak },
    bumped: false,
  };
}
