export type DrumPiece =
  | "kick"
  | "snare"
  | "snare-ghost"
  | "snare-rimshot"
  | "hihat-closed"
  | "hihat-open"
  | "hihat-pedal"
  | "tom-high"
  | "tom-mid"
  | "tom-floor"
  | "crash"
  | "ride"
  | "ride-bell";

export type Hand = "R" | "L";
export type GraceType = "flam" | "drag" | "buzz";
export type InputLane = "keys" | "midi" | "mic";
export type ScoreMode = "snare" | "kit";

export interface TimeSignature {
  beats: number;
  beatValue: 4 | 8;
}

export interface DrumNote {
  id: string;
  beat: number;
  duration: number;
  piece: DrumPiece;
  hand?: Hand;
  accent?: boolean;
  ghost?: boolean;
  grace?: GraceType;
  tuplet?: {
    actual: number;
    normal: number;
    groupId: string;
  };
  syllable?: string;
}

export interface DrumScore {
  id: string;
  title: string;
  subtitle?: string;
  mode: ScoreMode;
  timeSignature: TimeSignature;
  bars: number;
  bpm: number;
  swing?: number;
  enforceSticking?: boolean;
  notes: DrumNote[];
  tags?: string[];
}

export interface DrumPieceMeta {
  piece: DrumPiece;
  label: string;
  shortLabel: string;
  color: string;
  vexKey: string;
  notehead: "normal" | "x" | "diamond" | "circled-x";
  stemDirection: 1 | -1;
  defaultKeyCode: string;
  defaultKeyLabel: string;
  gmMidiNotes: readonly number[];
  laneIndex: number;
}

export const DRUM_PIECES: Record<DrumPiece, DrumPieceMeta> = {
  crash: {
    piece: "crash",
    label: "Crash Cymbal",
    shortLabel: "CR",
    color: "#14b8a6",
    vexKey: "a/5/x2",
    notehead: "x",
    stemDirection: 1,
    defaultKeyCode: "KeyY",
    defaultKeyLabel: "Y",
    gmMidiNotes: [49, 57, 55, 52],
    laneIndex: 0,
  },
  ride: {
    piece: "ride",
    label: "Ride Cymbal",
    shortLabel: "RD",
    color: "#14b8a6",
    vexKey: "f/5/x2",
    notehead: "x",
    stemDirection: 1,
    defaultKeyCode: "KeyU",
    defaultKeyLabel: "U",
    gmMidiNotes: [51, 59],
    laneIndex: 1,
  },
  "ride-bell": {
    piece: "ride-bell",
    label: "Ride Bell",
    shortLabel: "RB",
    color: "#2dd4bf",
    vexKey: "f/5/d2",
    notehead: "diamond",
    stemDirection: 1,
    defaultKeyCode: "KeyI",
    defaultKeyLabel: "I",
    gmMidiNotes: [53],
    laneIndex: 1,
  },
  "hihat-open": {
    piece: "hihat-open",
    label: "Open Hi-Hat",
    shortLabel: "HO",
    color: "#38bdf8",
    vexKey: "g/5/x2",
    notehead: "circled-x",
    stemDirection: 1,
    defaultKeyCode: "KeyE",
    defaultKeyLabel: "E",
    gmMidiNotes: [46, 26],
    laneIndex: 2,
  },
  "hihat-closed": {
    piece: "hihat-closed",
    label: "Closed Hi-Hat",
    shortLabel: "HH",
    color: "#38bdf8",
    vexKey: "g/5/x2",
    notehead: "x",
    stemDirection: 1,
    defaultKeyCode: "KeyJ",
    defaultKeyLabel: "J",
    gmMidiNotes: [42, 22],
    laneIndex: 2,
  },
  "tom-high": {
    piece: "tom-high",
    label: "High Tom",
    shortLabel: "T1",
    color: "#a855f7",
    vexKey: "e/5",
    notehead: "normal",
    stemDirection: 1,
    defaultKeyCode: "KeyG",
    defaultKeyLabel: "G",
    gmMidiNotes: [48, 50],
    laneIndex: 3,
  },
  "tom-mid": {
    piece: "tom-mid",
    label: "Mid Tom",
    shortLabel: "T2",
    color: "#a855f7",
    vexKey: "d/5",
    notehead: "normal",
    stemDirection: 1,
    defaultKeyCode: "KeyH",
    defaultKeyLabel: "H",
    gmMidiNotes: [45, 47],
    laneIndex: 4,
  },
  snare: {
    piece: "snare",
    label: "Snare",
    shortLabel: "SN",
    color: "#f5b700",
    vexKey: "c/5",
    notehead: "normal",
    stemDirection: 1,
    defaultKeyCode: "KeyF",
    defaultKeyLabel: "F",
    gmMidiNotes: [38],
    laneIndex: 5,
  },
  "snare-ghost": {
    piece: "snare-ghost",
    label: "Snare Ghost",
    shortLabel: "SG",
    color: "#fbbf24",
    vexKey: "c/5",
    notehead: "normal",
    stemDirection: 1,
    defaultKeyCode: "KeyD",
    defaultKeyLabel: "D",
    gmMidiNotes: [37],
    laneIndex: 5,
  },
  "snare-rimshot": {
    piece: "snare-rimshot",
    label: "Snare Rimshot",
    shortLabel: "SR",
    color: "#f59e0b",
    vexKey: "c/5/x2",
    notehead: "x",
    stemDirection: 1,
    defaultKeyCode: "KeyS",
    defaultKeyLabel: "S",
    gmMidiNotes: [40],
    laneIndex: 5,
  },
  "tom-floor": {
    piece: "tom-floor",
    label: "Floor Tom",
    shortLabel: "FT",
    color: "#9333ea",
    vexKey: "a/4",
    notehead: "normal",
    stemDirection: 1,
    defaultKeyCode: "KeyK",
    defaultKeyLabel: "K",
    gmMidiNotes: [43, 41],
    laneIndex: 6,
  },
  kick: {
    piece: "kick",
    label: "Kick Drum",
    shortLabel: "KK",
    color: "#f43f5e",
    vexKey: "f/4",
    notehead: "normal",
    stemDirection: -1,
    defaultKeyCode: "Space",
    defaultKeyLabel: "Space",
    gmMidiNotes: [36, 35],
    laneIndex: 7,
  },
  "hihat-pedal": {
    piece: "hihat-pedal",
    label: "Hi-Hat Pedal",
    shortLabel: "HP",
    color: "#0ea5e9",
    vexKey: "d/4/x2",
    notehead: "x",
    stemDirection: -1,
    defaultKeyCode: "KeyC",
    defaultKeyLabel: "C",
    gmMidiNotes: [44],
    laneIndex: 8,
  },
};

export const LEFT_HAND_KEY_CODES = new Set<string>([
  "Backquote",
  "Digit1",
  "Digit2",
  "Digit3",
  "Digit4",
  "Digit5",
  "KeyQ",
  "KeyW",
  "KeyE",
  "KeyR",
  "KeyT",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyF",
  "KeyG",
  "IntlBackslash",
  "KeyZ",
  "KeyX",
  "KeyC",
  "KeyV",
  "KeyB",
  "ArrowLeft",
]);

export type MidiPresetId = "gm" | "roland" | "yamaha" | "alesis";

export type MidiMap = Record<number, DrumPiece>;

export const MIDI_PRESETS: Record<MidiPresetId, { label: string; map: MidiMap }> = {
  gm: {
    label: "General MIDI (Standard)",
    map: {
      35: "kick",
      36: "kick",
      37: "snare-ghost",
      38: "snare",
      40: "snare-rimshot",
      41: "tom-floor",
      42: "hihat-closed",
      43: "tom-floor",
      44: "hihat-pedal",
      45: "tom-mid",
      46: "hihat-open",
      47: "tom-mid",
      48: "tom-high",
      49: "crash",
      50: "tom-high",
      51: "ride",
      52: "crash",
      53: "ride-bell",
      55: "crash",
      57: "crash",
      59: "ride",
    },
  },
  roland: {
    label: "Roland V-Drums (TD Series)",
    map: {
      36: "kick",
      38: "snare",
      40: "snare-rimshot",
      37: "snare-ghost",
      22: "hihat-closed",
      42: "hihat-closed",
      26: "hihat-open",
      46: "hihat-open",
      44: "hihat-pedal",
      48: "tom-high",
      45: "tom-mid",
      43: "tom-floor",
      49: "crash",
      55: "crash",
      57: "crash",
      51: "ride",
      53: "ride-bell",
      59: "ride",
    },
  },
  yamaha: {
    label: "Yamaha DTX",
    map: {
      36: "kick",
      38: "snare",
      40: "snare-rimshot",
      37: "snare-ghost",
      42: "hihat-closed",
      46: "hihat-open",
      44: "hihat-pedal",
      48: "tom-high",
      47: "tom-mid",
      43: "tom-floor",
      49: "crash",
      57: "crash",
      51: "ride",
      53: "ride-bell",
    },
  },
  alesis: {
    label: "Alesis Nitro / Surge",
    map: {
      36: "kick",
      38: "snare",
      40: "snare-rimshot",
      42: "hihat-closed",
      46: "hihat-open",
      44: "hihat-pedal",
      48: "tom-high",
      45: "tom-mid",
      43: "tom-floor",
      49: "crash",
      57: "crash",
      51: "ride",
      53: "ride-bell",
    },
  },
};

export function beatsPerMeasure(ts: TimeSignature): number {
  return ts.beatValue === 8 ? ts.beats / 2 : ts.beats;
}

export interface MetronomeTick {
  beatOffset: number;
  kind: "high" | "low" | "sub";
}

export function getBarMetronomeTicks(
  ts: TimeSignature,
  subdivision: 1 | 2 | 3 | 4,
  isCountIn: boolean,
): MetronomeTick[] {
  const ticks: MetronomeTick[] = [];
  if (ts.beatValue === 8) {
    if (isCountIn || subdivision <= 2) {
      for (let i = 0; i < ts.beats; i++) {
        ticks.push({ beatOffset: i * 0.5, kind: i === 0 ? "high" : "low" });
      }
      return ticks;
    }
    const perEighth = subdivision === 3 ? 3 : 2;
    const step = 0.5 / perEighth;
    const total = ts.beats * perEighth;
    for (let i = 0; i < total; i++) {
      ticks.push({
        beatOffset: i * step,
        kind: i === 0 ? "high" : i % perEighth === 0 ? "low" : "sub",
      });
    }
    return ticks;
  }

  if (isCountIn || subdivision === 1) {
    for (let b = 0; b < ts.beats; b++) {
      ticks.push({ beatOffset: b, kind: b === 0 ? "high" : "low" });
    }
    return ticks;
  }
  const total = ts.beats * subdivision;
  for (let i = 0; i < total; i++) {
    ticks.push({
      beatOffset: i / subdivision,
      kind: i === 0 ? "high" : i % subdivision === 0 ? "low" : "sub",
    });
  }
  return ticks;
}

export function totalBeats(score: DrumScore): number {
  return beatsPerMeasure(score.timeSignature) * score.bars;
}

export function beatToSeconds(beat: number, bpm: number, swing = 0): number {
  const secPerBeat = 60 / bpm;
  if (swing > 0) {
    const wholeBeat = Math.floor(beat);
    const frac = beat - wholeBeat;
    if (Math.abs(frac - 0.5) < 0.02) {
      const swungFrac = 0.5 + swing * (1 / 6);
      return (wholeBeat + swungFrac) * secPerBeat;
    }
  }
  return beat * secPerBeat;
}

export function getCountSyllable(beatInBar: number): string {
  const beatNum = Math.floor(beatInBar) + 1;
  const frac = beatInBar - Math.floor(beatInBar);
  if (frac < 0.06) return String(beatNum);
  if (Math.abs(frac - 0.25) < 0.06) return "e";
  if (Math.abs(frac - 0.5) < 0.06) return "&";
  if (Math.abs(frac - 0.75) < 0.06) return "a";
  if (Math.abs(frac - 1 / 3) < 0.06) return "trip";
  if (Math.abs(frac - 2 / 3) < 0.06) return "let";
  return "";
}

export function sliceScoreMeasures(score: DrumScore, startBar: number, endBar: number): DrumScore {
  const bpmBar = beatsPerMeasure(score.timeSignature);
  const clampedStart = Math.max(1, Math.min(score.bars, startBar));
  const clampedEnd = Math.max(clampedStart, Math.min(score.bars, endBar));
  const startBeat = (clampedStart - 1) * bpmBar;
  const endBeat = clampedEnd * bpmBar;

  const notes = score.notes
    .filter((n) => n.beat >= startBeat - 1e-4 && n.beat < endBeat - 1e-4)
    .map((n, idx) => ({
      ...n,
      id: `${n.id}-s${idx}`,
      beat: Number((n.beat - startBeat).toFixed(4)),
    }));

  return {
    ...score,
    id: `${score.id}-bars-${clampedStart}-${clampedEnd}`,
    title: `${score.title} (Bars ${clampedStart}–${clampedEnd})`,
    bars: clampedEnd - clampedStart + 1,
    notes,
  };
}

export function buildPreviewSampleScore(score: DrumScore, maxBars = 2): DrumScore {
  const limit = Math.max(1, Math.floor(maxBars));
  if (score.bars <= limit) return score;

  const barBeats = beatsPerMeasure(score.timeSignature);
  const sampleEndBeat = limit * barBeats;
  const hasOpeningNotes = score.notes.some((n) => n.beat < sampleEndBeat - 1e-4);

  if (hasOpeningNotes || score.notes.length === 0) {
    return sliceScoreMeasures(score, 1, limit);
  }

  const earliestBeat = Math.min(...score.notes.map((n) => n.beat));
  const firstNoteBar = Math.max(1, Math.floor(earliestBeat / barBeats) + 1);
  const targetEndBar = Math.min(score.bars, firstNoteBar + limit - 1);
  return sliceScoreMeasures(score, 1, targetEndBar);
}

export function extractMissedMeasuresScore(
  score: DrumScore,
  missedBars: readonly number[],
): DrumScore {
  const unique = [...new Set(missedBars)]
    .filter((b) => b >= 1 && b <= score.bars)
    .sort((a, b) => a - b);
  if (unique.length === 0) return score;

  const bpmBar = beatsPerMeasure(score.timeSignature);
  const notes: DrumNote[] = [];

  unique.forEach((barNum, newBarIndex) => {
    const startBeat = (barNum - 1) * bpmBar;
    const endBeat = barNum * bpmBar;
    for (const n of score.notes) {
      if (n.beat >= startBeat - 1e-4 && n.beat < endBeat - 1e-4) {
        notes.push({
          ...n,
          id: `${n.id}-m${newBarIndex}`,
          beat: Number((n.beat - startBeat + newBarIndex * bpmBar).toFixed(4)),
        });
      }
    }
  });

  return {
    ...score,
    id: `${score.id}-missed-${unique.join("-")}`,
    title: `${score.title} (Missed Bars: ${unique.join(", ")})`,
    bars: unique.length,
    notes,
  };
}

export function normalizePieceForComparison(piece: DrumPiece): DrumPiece {
  if (piece === "snare-ghost" || piece === "snare-rimshot") return "snare";
  if (piece === "ride-bell") return "ride";
  return piece;
}

export interface GapClickConfig {
  enabled: boolean;
  playBars: number;
  muteBars: number;
}

export const DEFAULT_GAP_CLICK: GapClickConfig = {
  enabled: false,
  playBars: 3,
  muteBars: 1,
};

export function clampGapClickConfig(
  patch: Partial<GapClickConfig>,
  base: GapClickConfig = DEFAULT_GAP_CLICK,
): GapClickConfig {
  const playRaw = patch.playBars ?? base.playBars;
  const muteRaw = patch.muteBars ?? base.muteBars;
  return {
    enabled: patch.enabled ?? base.enabled,
    playBars: Math.max(1, Math.min(8, Math.round(playRaw))),
    muteBars: Math.max(1, Math.min(4, Math.round(muteRaw))),
  };
}

export function isGapClickBarMuted(barIndex: number, config: GapClickConfig): boolean {
  if (!config.enabled || barIndex < 0) return false;
  const playBars = Math.max(1, Math.round(config.playBars));
  const muteBars = Math.max(0, Math.round(config.muteBars));
  if (muteBars <= 0) return false;
  const cycle = playBars + muteBars;
  return barIndex % cycle >= playBars;
}
