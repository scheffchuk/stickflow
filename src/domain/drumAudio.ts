import type { DrumPiece } from "@/domain/score";

export type SoundKitPreset = "acoustic-studio" | "tight-studio" | "synth";
export type VelocityLayer = "soft" | "med" | "hard";
export type SampleVoiceId = DrumPiece | "hihat-semi";

export interface AudioMixerConfig {
  soundKit: SoundKitPreset;
  userHitsVolume: number;
  guideVolume: number;
  metronomeVolume: number;
  roomAmbience: number;
}

export const DEFAULT_AUDIO_MIXER: AudioMixerConfig = {
  soundKit: "acoustic-studio",
  userHitsVolume: 1,
  guideVolume: 0.85,
  metronomeVolume: 0.8,
  roomAmbience: 0.25,
};

const VALID_SOUND_KITS = new Set<SoundKitPreset>(["acoustic-studio", "tight-studio", "synth"]);

function clampUnit(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function clampAudioMixerConfig(
  patch: Partial<AudioMixerConfig>,
  base: AudioMixerConfig = DEFAULT_AUDIO_MIXER,
): AudioMixerConfig {
  const nextKit =
    patch.soundKit !== undefined && VALID_SOUND_KITS.has(patch.soundKit)
      ? patch.soundKit
      : base.soundKit;
  return {
    soundKit: nextKit,
    userHitsVolume: clampUnit(patch.userHitsVolume ?? base.userHitsVolume, base.userHitsVolume),
    guideVolume: clampUnit(patch.guideVolume ?? base.guideVolume, base.guideVolume),
    metronomeVolume: clampUnit(patch.metronomeVolume ?? base.metronomeVolume, base.metronomeVolume),
    roomAmbience: clampUnit(patch.roomAmbience ?? base.roomAmbience, base.roomAmbience),
  };
}

export function selectVelocityLayer(
  velocity: number,
  availableLayers: readonly VelocityLayer[] = ["soft", "med", "hard"],
): VelocityLayer {
  const vel = Math.max(1, Math.min(127, Math.round(velocity)));
  const preferred: VelocityLayer = vel < 52 ? "soft" : vel < 100 ? "med" : "hard";
  if (availableLayers.includes(preferred)) return preferred;
  if (preferred === "hard" && availableLayers.includes("med")) return "med";
  if (preferred === "soft" && availableLayers.includes("med")) return "med";
  return availableLayers[0] ?? "med";
}

const VOICE_GAIN_TRIM: Record<SampleVoiceId, number> = {
  kick: 1.05,
  snare: 1.0,
  "snare-ghost": 0.62,
  "snare-rimshot": 1.05,
  "hihat-closed": 0.72,
  "hihat-semi": 0.76,
  "hihat-open": 0.8,
  "hihat-pedal": 0.68,
  "tom-high": 0.92,
  "tom-mid": 0.94,
  "tom-floor": 0.98,
  crash: 0.84,
  ride: 0.76,
  "ride-bell": 0.82,
};

export function velocityToGain(velocity: number, voice: SampleVoiceId = "snare"): number {
  const clamped = Math.max(1, Math.min(127, velocity));
  const norm = clamped / 127;
  const curved = 0.08 + 0.92 * Math.pow(norm, 1.45);
  return Math.min(1.15, curved * VOICE_GAIN_TRIM[voice]);
}

export function velocityToFilterCutoffHz(velocity: number, kit: SoundKitPreset): number {
  const clamped = Math.max(1, Math.min(127, velocity));
  const norm = clamped / 127;
  const minHz = kit === "tight-studio" ? 3600 : 4800;
  const maxHz = kit === "tight-studio" ? 15500 : 20000;
  return Math.round(minHz * Math.pow(maxHz / minHz, Math.pow(norm, 0.85)));
}

export function nextRoundRobinIndex(
  poolLength: number,
  lastIndex: number | undefined,
  randomUnit: number,
): number {
  if (poolLength <= 1) return 0;
  const normalized = Number.isFinite(randomUnit)
    ? Math.max(0, Math.min(0.999999, randomUnit))
    : 0;
  if (lastIndex === undefined || lastIndex < 0 || lastIndex >= poolLength) {
    return Math.floor(normalized * poolLength);
  }
  const offset = 1 + Math.floor(normalized * (poolLength - 1));
  return (lastIndex + offset) % poolLength;
}

export function resolveHiHatSampleVoice(
  piece: DrumPiece,
  hiHatCcValue: number | null,
  closedThreshold: number,
): SampleVoiceId {
  if (piece !== "hihat-closed" && piece !== "hihat-open") return piece;
  if (hiHatCcValue === null || !Number.isFinite(hiHatCcValue)) return piece;
  const threshold = Math.max(10, Math.min(126, Math.round(closedThreshold)));
  const cc = Math.max(0, Math.min(127, Math.round(hiHatCcValue)));
  if (cc >= threshold) return "hihat-closed";
  const semiFloor = Math.max(8, Math.round(threshold * 0.45));
  if (cc >= semiFloor) return "hihat-semi";
  return "hihat-open";
}

export function findTransientStartSample(
  channels: readonly Float32Array[],
  sampleRate: number,
  threshold = 0.004,
): number {
  const firstChannel = channels[0];
  if (!firstChannel || firstChannel.length === 0 || sampleRate <= 0) return 0;
  const maxScan = Math.min(firstChannel.length, Math.floor(sampleRate * 0.06));
  const preRoll = Math.floor(sampleRate * 0.0003);
  for (let i = 0; i < maxScan; i++) {
    let peak = 0;
    for (const ch of channels) {
      const val = Math.abs(ch[i] ?? 0);
      if (val > peak) peak = val;
    }
    if (peak >= threshold) {
      return Math.max(0, i - preRoll);
    }
  }
  return 0;
}

export const DRUM_PAN_POSITIONS: Record<SampleVoiceId, number> = {
  kick: 0,
  snare: -0.04,
  "snare-ghost": -0.04,
  "snare-rimshot": -0.04,
  "hihat-closed": -0.32,
  "hihat-semi": -0.32,
  "hihat-open": -0.32,
  "hihat-pedal": -0.32,
  "tom-high": -0.22,
  "tom-mid": 0.14,
  "tom-floor": 0.36,
  crash: -0.28,
  ride: 0.34,
  "ride-bell": 0.34,
};

export const DRUM_ROOM_SENDS: Record<SampleVoiceId, number> = {
  kick: 0.18,
  snare: 0.72,
  "snare-ghost": 0.55,
  "snare-rimshot": 0.78,
  "hihat-closed": 0.24,
  "hihat-semi": 0.38,
  "hihat-open": 0.48,
  "hihat-pedal": 0.22,
  "tom-high": 0.64,
  "tom-mid": 0.66,
  "tom-floor": 0.68,
  crash: 0.78,
  ride: 0.6,
  "ride-bell": 0.58,
};

export interface ScheduledOpenHatEnvelope {
  startSec: number;
  level: number;
  tightHoldSec: number | null;
  tightEndSec: number | null;
}

export function computeHiHatChokeStartGain(
  voice: ScheduledOpenHatEnvelope,
  chokeWhenSec: number,
): number | null {
  if (chokeWhenSec < voice.startSec) return null;
  const level = Math.max(0.001, voice.level);
  if (
    voice.tightHoldSec !== null &&
    voice.tightEndSec !== null &&
    voice.tightEndSec > voice.tightHoldSec &&
    chokeWhenSec > voice.tightHoldSec
  ) {
    if (chokeWhenSec >= voice.tightEndSec) return 0.001;
    const progress =
      (chokeWhenSec - voice.tightHoldSec) / (voice.tightEndSec - voice.tightHoldSec);
    return Math.max(0.001, level * Math.pow(0.001 / level, progress));
  }
  return level;
}

const DRUM_PIECE_TO_GM_NOTE: Record<DrumPiece, number> = {
  kick: 36,
  snare: 38,
  "snare-ghost": 38,
  "snare-rimshot": 40,
  "hihat-closed": 42,
  "hihat-open": 46,
  "hihat-pedal": 44,
  "tom-high": 48,
  "tom-mid": 45,
  "tom-floor": 43,
  crash: 49,
  ride: 51,
  "ride-bell": 53,
};

export function resolveGuideMidiOut(
  piece: DrumPiece,
  velocity: number,
): { note: number; velocity: number } {
  const clamped = Math.max(1, Math.min(127, Math.round(velocity)));
  const resolvedVel = piece === "snare-ghost" ? Math.min(48, clamped) : clamped;
  return {
    note: DRUM_PIECE_TO_GM_NOTE[piece],
    velocity: resolvedVel,
  };
}

export type VoiceSampleUrls = Partial<Record<VelocityLayer, readonly string[]>>;

const SAMPLE_ROOT = "/samples/acoustic-studio";

function rrPaths(voice: SampleVoiceId, layer: VelocityLayer, count: number): readonly string[] {
  return Array.from({ length: count }, (_, idx) => `${SAMPLE_ROOT}/${voice}_${layer}_rr${idx + 1}.mp3`);
}

export const ACOUSTIC_SAMPLE_MANIFEST: Record<SampleVoiceId, VoiceSampleUrls> = {
  kick: {
    soft: rrPaths("kick", "soft", 2),
    med: rrPaths("kick", "med", 2),
    hard: rrPaths("kick", "hard", 2),
  },
  snare: {
    soft: rrPaths("snare", "soft", 3),
    med: rrPaths("snare", "med", 3),
    hard: rrPaths("snare", "hard", 3),
  },
  "snare-ghost": {
    soft: rrPaths("snare-ghost", "soft", 2),
    med: rrPaths("snare-ghost", "med", 2),
  },
  "snare-rimshot": {
    soft: rrPaths("snare-rimshot", "soft", 2),
    med: rrPaths("snare-rimshot", "med", 2),
    hard: rrPaths("snare-rimshot", "hard", 2),
  },
  "hihat-closed": {
    soft: rrPaths("hihat-closed", "soft", 3),
    med: rrPaths("hihat-closed", "med", 3),
    hard: rrPaths("hihat-closed", "hard", 3),
  },
  "hihat-semi": {
    soft: rrPaths("hihat-semi", "soft", 2),
    med: rrPaths("hihat-semi", "med", 2),
    hard: rrPaths("hihat-semi", "hard", 2),
  },
  "hihat-open": {
    soft: rrPaths("hihat-open", "soft", 2),
    med: rrPaths("hihat-open", "med", 2),
    hard: rrPaths("hihat-open", "hard", 2),
  },
  "hihat-pedal": {
    soft: rrPaths("hihat-pedal", "soft", 2),
    med: rrPaths("hihat-pedal", "med", 2),
    hard: rrPaths("hihat-pedal", "hard", 2),
  },
  "tom-high": {
    soft: rrPaths("tom-high", "soft", 2),
    med: rrPaths("tom-high", "med", 2),
    hard: rrPaths("tom-high", "hard", 2),
  },
  "tom-mid": {
    soft: rrPaths("tom-mid", "soft", 2),
    med: rrPaths("tom-mid", "med", 2),
    hard: rrPaths("tom-mid", "hard", 2),
  },
  "tom-floor": {
    soft: rrPaths("tom-floor", "soft", 2),
    med: rrPaths("tom-floor", "med", 2),
    hard: rrPaths("tom-floor", "hard", 2),
  },
  crash: {
    soft: rrPaths("crash", "soft", 2),
    med: rrPaths("crash", "med", 2),
    hard: rrPaths("crash", "hard", 2),
  },
  ride: {
    soft: rrPaths("ride", "soft", 2),
    med: rrPaths("ride", "med", 2),
    hard: rrPaths("ride", "hard", 2),
  },
  "ride-bell": {
    soft: rrPaths("ride-bell", "soft", 2),
    med: rrPaths("ride-bell", "med", 2),
    hard: rrPaths("ride-bell", "hard", 2),
  },
};

export const CLICK_SAMPLE_URLS = {
  clickHigh: `${SAMPLE_ROOT}/click-high.mp3`,
  clickLow: `${SAMPLE_ROOT}/click-low.mp3`,
  clickSub: `${SAMPLE_ROOT}/click-sub.mp3`,
} as const;

export const SAMPLE_LOAD_ORDER: readonly SampleVoiceId[] = [
  "snare",
  "kick",
  "hihat-closed",
  "hihat-open",
  "snare-ghost",
  "snare-rimshot",
  "hihat-semi",
  "hihat-pedal",
  "crash",
  "ride",
  "tom-high",
  "tom-mid",
  "tom-floor",
  "ride-bell",
];
