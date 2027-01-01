import {
  beatsPerMeasure,
  getCountSyllable,
  type DrumNote,
  type DrumScore,
  type Hand,
  type ScoreMode,
  type TimeSignature,
} from "./score";

export type RhythmLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface SightReadingOptions {
  seed: number;
  level: RhythmLevel;
  mode: ScoreMode;
  bars: number;
  bpm: number;
  timeSignature: TimeSignature;
  includeRests?: boolean;
}

export const SIGHT_READING_LEVELS: readonly {
  level: RhythmLevel;
  label: string;
  summary: string;
  requiredUnit: number;
}[] = [
  { level: 1, label: "Level 1", summary: "Whole, half & quarter notes", requiredUnit: 0 },
  { level: 2, label: "Level 2", summary: "Eighth notes", requiredUnit: 0 },
  { level: 3, label: "Level 3", summary: "Triplets, dotted quarters & syncopation", requiredUnit: 2 },
  { level: 4, label: "Level 4", summary: "Sixteenth notes", requiredUnit: 2 },
  { level: 5, label: "Level 5", summary: "Dotted eighths & sixteenth rests", requiredUnit: 3 },
  { level: 6, label: "Level 6", summary: "Sextuplets & quarter triplets", requiredUnit: 3 },
  { level: 7, label: "Level 7", summary: "Quintuplets", requiredUnit: 5 },
  { level: 8, label: "Level 8", summary: "Septuplets & broken tuplets", requiredUnit: 5 },
];

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStringToSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

interface BeatFigure {
  beats: number;
  offsets: readonly {
    offset: number;
    duration: number;
    accent?: boolean;
    tuplet?: { actual: number; normal: number };
  }[];
}

function figuresForLevel(level: RhythmLevel, includeRests: boolean): BeatFigure[] {
  const figs: BeatFigure[] = [
    { beats: 1, offsets: [{ offset: 0, duration: 1 }] },
    { beats: 2, offsets: [{ offset: 0, duration: 2 }] },
  ];

  if (includeRests) {
    figs.push({ beats: 1, offsets: [] });
  }

  if (level >= 2) {
    figs.push(
      {
        beats: 1,
        offsets: [
          { offset: 0, duration: 0.5 },
          { offset: 0.5, duration: 0.5 },
        ],
      },
      { beats: 1, offsets: [{ offset: 0.5, duration: 0.5 }] },
    );
  }

  if (level >= 3) {
    figs.push(
      {
        beats: 1,
        offsets: [
          { offset: 0, duration: 1 / 3, tuplet: { actual: 3, normal: 2 } },
          { offset: 1 / 3, duration: 1 / 3, tuplet: { actual: 3, normal: 2 } },
          { offset: 2 / 3, duration: 1 / 3, tuplet: { actual: 3, normal: 2 } },
        ],
      },
      {
        beats: 2,
        offsets: [
          { offset: 0, duration: 1.5, accent: true },
          { offset: 1.5, duration: 0.5 },
        ],
      },
      {
        beats: 2,
        offsets: [
          { offset: 0, duration: 0.5 },
          { offset: 0.5, duration: 1, accent: true },
          { offset: 1.5, duration: 0.5 },
        ],
      },
    );
  }

  if (level >= 4) {
    figs.push(
      {
        beats: 1,
        offsets: [
          { offset: 0, duration: 0.25, accent: true },
          { offset: 0.25, duration: 0.25 },
          { offset: 0.5, duration: 0.25 },
          { offset: 0.75, duration: 0.25 },
        ],
      },
      {
        beats: 1,
        offsets: [
          { offset: 0, duration: 0.5 },
          { offset: 0.5, duration: 0.25 },
          { offset: 0.75, duration: 0.25 },
        ],
      },
      {
        beats: 1,
        offsets: [
          { offset: 0, duration: 0.25 },
          { offset: 0.25, duration: 0.25 },
          { offset: 0.5, duration: 0.5 },
        ],
      },
    );
  }

  if (level >= 5) {
    figs.push(
      {
        beats: 1,
        offsets: [
          { offset: 0, duration: 0.75, accent: true },
          { offset: 0.75, duration: 0.25 },
        ],
      },
      {
        beats: 1,
        offsets: [
          { offset: 0.25, duration: 0.25 },
          { offset: 0.5, duration: 0.25 },
          { offset: 0.75, duration: 0.25 },
        ],
      },
      {
        beats: 1,
        offsets: [
          { offset: 0, duration: 0.25 },
          { offset: 0.25, duration: 0.5 },
          { offset: 0.75, duration: 0.25 },
        ],
      },
    );
  }

  if (level >= 6) {
    figs.push({
      beats: 1,
      offsets: Array.from({ length: 6 }, (_, i) => ({
        offset: i / 6,
        duration: 1 / 6,
        accent: i === 0,
        tuplet: { actual: 6, normal: 4 },
      })),
    });
  }

  if (level >= 7) {
    figs.push({
      beats: 1,
      offsets: Array.from({ length: 5 }, (_, i) => ({
        offset: i / 5,
        duration: 1 / 5,
        accent: i === 0,
        tuplet: { actual: 5, normal: 4 },
      })),
    });
  }

  if (level >= 8) {
    figs.push(
      {
        beats: 1,
        offsets: Array.from({ length: 7 }, (_, i) => ({
          offset: i / 7,
          duration: 1 / 7,
          accent: i === 0,
          tuplet: { actual: 7, normal: 4 },
        })),
      },
      {
        beats: 1,
        offsets: [
          { offset: 0, duration: 1 / 3, accent: true, tuplet: { actual: 3, normal: 2 } },
          { offset: 2 / 3, duration: 1 / 3, tuplet: { actual: 3, normal: 2 } },
        ],
      },
    );
  }

  return figs;
}

export function generateSightReadingScore(options: SightReadingOptions): DrumScore {
  const rand = mulberry32(options.seed);
  const barBeats = beatsPerMeasure(options.timeSignature);
  const includeRests = options.includeRests ?? options.level >= 2;
  const figures = figuresForLevel(options.level, includeRests);
  const notes: DrumNote[] = [];
  let handToggle: Hand = "R";
  let idCounter = 0;

  for (let bar = 0; bar < options.bars; bar++) {
    const barStart = bar * barBeats;

    if (options.mode === "kit") {
      const hhStep = options.level >= 2 ? 0.5 : 1;
      const isTupletFillBar =
        options.level >= 6 && (options.bars === 1 || bar % 2 === 1) && barBeats >= 2;
      const fillStartBeat = isTupletFillBar ? barBeats - 1 : barBeats;

      for (let b = 0; b < fillStartBeat - 1e-4; b += hhStep) {
        notes.push({
          id: `sr-hh-${idCounter++}`,
          beat: Number((barStart + b).toFixed(4)),
          duration: hhStep,
          piece:
            b === fillStartBeat - hhStep && options.level >= 3 && rand() > 0.7
              ? "hihat-open"
              : "hihat-closed",
          hand: "R",
          syllable: getCountSyllable(b),
        });
      }
      if (barBeats >= 2) {
        const backbeats = barBeats >= 4 ? (isTupletFillBar ? [1] : [1, 3]) : [1];
        for (const bb of backbeats) {
          notes.push({
            id: `sr-sn-${idCounter++}`,
            beat: Number((barStart + bb).toFixed(4)),
            duration: 0.5,
            piece: "snare",
            hand: "L",
            accent: true,
          });
        }
      }
      notes.push({
        id: `sr-kk-${idCounter++}`,
        beat: Number(barStart.toFixed(4)),
        duration: 0.5,
        piece: "kick",
      });
      const kickSlots =
        options.level >= 5
          ? [0.75, 1.5, 2, 2.25, 2.75]
          : options.level >= 4
            ? [0.75, 1.5, 2, 2.5, 2.75, 3.5]
            : options.level >= 2
              ? [1.5, 2, 2.5]
              : [2];
      for (const slot of kickSlots) {
        if (slot < fillStartBeat - 0.1 && rand() > 0.48) {
          notes.push({
            id: `sr-kk-${idCounter++}`,
            beat: Number((barStart + slot).toFixed(4)),
            duration: 0.25,
            piece: "kick",
          });
        }
      }
      if (options.level >= 4 && rand() > 0.55 && barBeats >= 4) {
        notes.push({
          id: `sr-gh-${idCounter++}`,
          beat: Number((barStart + 1.75).toFixed(4)),
          duration: 0.25,
          piece: "snare-ghost",
          hand: "L",
          ghost: true,
        });
      }
      if (options.level >= 5 && !isTupletFillBar && barBeats >= 4) {
        notes.push({
          id: `sr-sync-${idCounter++}`,
          beat: Number((barStart + 2.75).toFixed(4)),
          duration: 0.25,
          piece: "snare",
          hand: "L",
          accent: true,
        });
      }
      if (isTupletFillBar) {
        const actual = options.level === 6 ? 6 : options.level === 7 ? 5 : 7;
        const normal = 4;
        const groupId = `sr-kit-t-${bar}`;
        const fillPieces = ["snare", "tom-high", "tom-mid", "tom-floor"] as const;
        for (let k = 0; k < actual; k++) {
          if (options.level === 8 && k === 3) continue;
          const piece = fillPieces[Math.min(fillPieces.length - 1, Math.floor((k / actual) * fillPieces.length))]!;
          notes.push({
            id: `sr-kt-${idCounter++}`,
            beat: Number((barStart + fillStartBeat + k / actual).toFixed(4)),
            duration: 1 / actual,
            piece,
            hand: k % 2 === 0 ? "R" : "L",
            accent: k === 0,
            tuplet: { actual, normal, groupId },
          });
        }
      }
      continue;
    }

    let cursor = 0;
    while (cursor < barBeats - 1e-4) {
      const remaining = barBeats - cursor;
      const valid = figures.filter((f) => f.beats <= remaining + 1e-4);
      const weightedPool =
        options.level >= 3 && valid.length > 3
          ? valid.slice(Math.floor(valid.length * 0.25))
          : valid;
      const picked = weightedPool[Math.floor(rand() * weightedPool.length)] ?? valid[0];
      if (!picked) break;

      const groupId = `sr-g-${bar}-${cursor}`;
      for (const item of picked.offsets) {
        const beatInBar = cursor + item.offset;
        notes.push({
          id: `sr-${idCounter++}`,
          beat: Number((barStart + beatInBar).toFixed(4)),
          duration: item.duration,
          piece: "snare",
          hand: handToggle,
          accent: item.accent,
          tuplet: item.tuplet ? { ...item.tuplet, groupId } : undefined,
          syllable: getCountSyllable(beatInBar),
        });
        handToggle = handToggle === "R" ? "L" : "R";
      }
      cursor += picked.beats;
    }
  }

  notes.sort((a, b) => a.beat - b.beat);
  return {
    id: `sightreading-${options.mode}-l${options.level}-${options.timeSignature.beats}x${options.timeSignature.beatValue}-${options.bars}b-${includeRests ? "r" : "nr"}-s${options.seed}`,
    title: `${options.mode === "kit" ? "Kit Groove" : "Rhythm"} Sight-Reading · Level ${options.level}`,
    subtitle: `${options.timeSignature.beats}/${options.timeSignature.beatValue} · ${options.bars} bars`,
    mode: options.mode,
    timeSignature: options.timeSignature,
    bars: options.bars,
    bpm: options.bpm,
    enforceSticking: options.mode === "snare",
    notes,
    tags: ["sightreading", `level-${options.level}`, options.mode],
  };
}

export type PolyrhythmRatio = "3:2" | "4:3" | "5:4" | "5:3" | "7:4";
export type PolyrhythmStage = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const POLYRHYTHM_STAGES: readonly { stage: PolyrhythmStage; title: string; detail: string }[] = [
  { stage: 1, title: "Pulse Only", detail: "Lock in the base pulse (Right hand / Ride)." },
  { stage: 2, title: "Counter Only", detail: "Internalize the cross-rhythm (Left hand / Snare-Kick)." },
  { stage: 3, title: "Alternate Bars", detail: "Switch cleanly between Pulse and Counter every bar." },
  { stage: 4, title: "Half-Time Composite", detail: "Play both layers together at 80% speed." },
  { stage: 5, title: "Full Composite", detail: "Lock both pulses simultaneously at target tempo." },
  { stage: 6, title: "Lead Swap", detail: "Reverse the lead limb to eliminate hand bias." },
  { stage: 7, title: "Independence Lock", detail: "4-bar continuous composite with accents on cycle downbeats." },
];

export function buildPolyrhythmScore(options: {
  ratio: PolyrhythmRatio;
  stage: PolyrhythmStage;
  mode: ScoreMode;
  lead: Hand;
  bpm: number;
  bars?: number;
}): DrumScore {
  const [counterStr, pulseStr] = options.ratio.split(":");
  const counter = Number(counterStr);
  const pulse = Number(pulseStr);
  const bars = options.stage === 7 ? 4 : options.bars ?? 2;
  const effectiveBpm = options.stage === 4 ? Math.max(45, Math.round(options.bpm * 0.8)) : options.bpm;
  const effectiveLead: Hand = options.stage === 6 ? (options.lead === "R" ? "L" : "R") : options.lead;
  const otherHand: Hand = effectiveLead === "R" ? "L" : "R";

  const notes: DrumNote[] = [];
  let idx = 0;

  for (let bar = 0; bar < bars; bar++) {
    const barStart = bar * pulse;
    const includePulse =
      options.stage === 1 ||
      (options.stage === 3 && bar % 2 === 0) ||
      options.stage >= 4;
    const includeCounter =
      options.stage === 2 ||
      (options.stage === 3 && bar % 2 === 1) ||
      options.stage >= 4;

    if (includePulse) {
      for (let p = 0; p < pulse; p++) {
        notes.push({
          id: `poly-p-${idx++}`,
          beat: Number((barStart + p).toFixed(4)),
          duration: 1,
          piece: options.mode === "kit" ? "ride" : "snare",
          hand: effectiveLead,
          accent: p === 0,
          syllable: String(p + 1),
        });
      }
    }

    if (includeCounter) {
      const step = pulse / counter;
      for (let c = 0; c < counter; c++) {
        notes.push({
          id: `poly-c-${idx++}`,
          beat: Number((barStart + c * step).toFixed(4)),
          duration: step,
          piece: options.mode === "kit" ? (c % 2 === 0 ? "kick" : "snare") : "snare",
          hand: otherHand,
          accent: c === 0,
          tuplet: {
            actual: counter,
            normal: pulse,
            groupId: `poly-${bar}`,
          },
        });
      }
    }
  }

  notes.sort((a, b) => a.beat - b.beat);
  const stageMeta = POLYRHYTHM_STAGES[options.stage - 1];
  return {
    id: `poly-${options.ratio}-${options.mode}-s${options.stage}-${effectiveLead}`,
    title: `Polyrhythm ${options.ratio} · Stage ${options.stage}: ${stageMeta?.title ?? ""}`,
    subtitle: `${options.mode === "kit" ? "Kit Independence (Ride vs. Kick/Snare)" : `Hands (${effectiveLead} pulse vs. ${otherHand} counter)`}`,
    mode: options.mode,
    timeSignature: { beats: pulse, beatValue: 4 },
    bars,
    bpm: effectiveBpm,
    enforceSticking: options.mode === "snare",
    notes,
    tags: ["polyrhythm", options.ratio, options.mode],
  };
}

export function buildParrotScore(options: {
  seed: number;
  level: RhythmLevel;
  mode: ScoreMode;
  bpm: number;
  bars?: 1 | 2;
}): DrumScore {
  const base = generateSightReadingScore({
    seed: options.seed,
    level: options.level,
    mode: options.mode,
    bars: options.bars ?? 1,
    bpm: options.bpm,
    timeSignature: { beats: 4, beatValue: 4 },
    includeRests: true,
  });

  const bars = options.bars ?? 1;
  return {
    ...base,
    id: `parrot-${options.mode}-l${options.level}-${bars}b-s${options.seed}`,
    title: `Rhythm Parrot (${options.mode === "kit" ? "Kit Groove" : "Snare"}) · Level ${options.level}`,
    subtitle: "Listen first, then echo back by ear",
    tags: ["parrot", options.mode, `level-${options.level}`],
  };
}

export interface DailyChallengeSpec {
  dateKey: string;
  seed: number;
  level: RhythmLevel;
  mode: ScoreMode;
  bpm: number;
}

export function getDailyChallengeSpec(dateKey: string): DailyChallengeSpec {
  const seed = hashStringToSeed(`stickflow-daily-${dateKey}`);
  const dayParity = seed % 2;
  const mode: ScoreMode = dayParity === 0 ? "kit" : "snare";
  const level = ((seed % 4) + 2) as RhythmLevel;
  const bpm = 88 + (seed % 5) * 6;
  return { dateKey, seed, level, mode, bpm };
}

export function buildDailyChallengeScore(dateKey: string): DrumScore {
  const spec = getDailyChallengeSpec(dateKey);
  const generated = generateSightReadingScore({
    seed: spec.seed,
    level: spec.level,
    mode: spec.mode,
    bars: 8,
    bpm: spec.bpm,
    timeSignature: { beats: 4, beatValue: 4 },
    includeRests: true,
  });

  return {
    ...generated,
    id: `daily-${dateKey}`,
    title: `Daily Challenge · ${dateKey}`,
    subtitle: `${spec.mode === "kit" ? "Full Kit Groove" : "Snare Sight-Reading"} · Level ${spec.level} · ${spec.bpm} BPM`,
    tags: ["daily", spec.mode],
  };
}
