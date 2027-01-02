import { getMidiInputManager } from "@/audio/midiInput";
import {
  ACOUSTIC_SAMPLE_MANIFEST,
  CLICK_SAMPLE_URLS,
  clampAudioMixerConfig,
  computeHiHatChokeStartGain,
  DEFAULT_AUDIO_MIXER,
  DRUM_PAN_POSITIONS,
  DRUM_ROOM_SENDS,
  findTransientStartSample,
  nextRoundRobinIndex,
  resolveHiHatSampleVoice,
  SAMPLE_LOAD_ORDER,
  selectVelocityLayer,
  velocityToFilterCutoffHz,
  velocityToGain,
  type AudioMixerConfig,
  type SampleVoiceId,
  type ScheduledOpenHatEnvelope,
  type VelocityLayer,
} from "@/domain/drumAudio";
import type { MetronomeSubdivision } from "@/domain/routines";
import {
  beatToSeconds,
  beatsPerMeasure,
  getBarMetronomeTicks,
  isGapClickBarMuted,
  totalBeats,
  type DrumNote,
  type DrumPiece,
  type DrumScore,
  type GapClickConfig,
} from "@/domain/score";

export type SampleLoadState = "idle" | "loading" | "ready" | "fallback";

type SynthSampleBank = Record<SampleVoiceId, Record<VelocityLayer, AudioBuffer>> & {
  clickHigh: AudioBuffer;
  clickLow: AudioBuffer;
  clickSub: AudioBuffer;
};

type AcousticVoiceLayers = Partial<Record<VelocityLayer, AudioBuffer[]>>;
type AcousticSampleBank = Partial<Record<SampleVoiceId, AcousticVoiceLayers>>;

interface AcousticClickBank {
  clickHigh?: AudioBuffer;
  clickLow?: AudioBuffer;
  clickSub?: AudioBuffer;
}

const TIGHT_DECAY_SEC: Partial<Record<SampleVoiceId, number>> = {
  kick: 0.34,
  snare: 0.32,
  "snare-ghost": 0.18,
  "snare-rimshot": 0.34,
  "hihat-closed": 0.14,
  "hihat-semi": 0.32,
  "hihat-open": 0.65,
  "hihat-pedal": 0.12,
  "tom-high": 0.42,
  "tom-mid": 0.48,
  "tom-floor": 0.56,
  crash: 1.05,
  ride: 0.78,
  "ride-bell": 0.72,
};

function seededNoise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

function renderBuffer(
  ctx: BaseAudioContext,
  durationSec: number,
  fill: (data: Float32Array, sr: number) => void,
): AudioBuffer {
  const sr = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sr * durationSec));
  const buf = ctx.createBuffer(1, length, sr);
  fill(buf.getChannelData(0), sr);
  return buf;
}

function synthKick(ctx: BaseAudioContext, bright: number): AudioBuffer {
  return renderBuffer(ctx, 0.42, (data, sr) => {
    let phase = 0;
    let lp = 0;
    const rand = seededNoise(11);
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      const freq = 44 + (95 + bright * 45) * Math.exp(-t * 42);
      phase += (2 * Math.PI * freq) / sr;
      const sub = Math.sin(phase) * Math.exp(-t * 8.2);
      const punch = Math.sin(2 * Math.PI * 120 * t) * Math.exp(-t * 28) * 0.35;
      const n = rand();
      lp = lp + (n - lp) * (0.35 + bright * 0.35);
      const beater = lp * Math.exp(-t * 165) * (0.28 + bright * 0.25);
      data[i] = Math.tanh((sub + punch + beater) * 1.55) * 0.92;
    }
  });
}

function synthSnare(
  ctx: BaseAudioContext,
  options: { bright: number; rimshot?: boolean; ghost?: boolean; seed: number },
): AudioBuffer {
  return renderBuffer(ctx, options.ghost ? 0.16 : 0.34, (data, sr) => {
    const rand = seededNoise(options.seed);
    let phase = 0;
    let prev = 0;
    let bp = 0;
    const wireLp = options.ghost ? 0.28 : 0.42 + options.bright * 0.28;
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      const baseHz = options.rimshot ? 218 : 184;
      const shellFreq = baseHz + 68 * Math.exp(-t * 58);
      phase += (2 * Math.PI * shellFreq) / sr;
      const shell =
        (Math.sin(phase) * 0.62 + Math.sin(phase * 1.58) * 0.22) *
        Math.exp(-t * (options.ghost ? 32 : 17.5));
      const rawNoise = rand();
      const hp = rawNoise - prev * 0.78;
      prev = rawNoise;
      bp = bp + (hp - bp) * wireLp;
      const wires =
        bp *
        Math.exp(-t * (options.ghost ? 26 : 11.5)) *
        (options.ghost ? 0.38 : 0.62 + options.bright * 0.32);
      const crack = rand() * Math.exp(-t * 240) * (options.ghost ? 0.12 : 0.42);
      const rim = options.rimshot
        ? (Math.sin(2 * Math.PI * 1420 * t) * 0.35 + Math.sin(2 * Math.PI * 2680 * t) * 0.2) *
          Math.exp(-t * 52)
        : 0;
      data[i] = Math.tanh((shell + wires + crack + rim) * 1.35) * 0.9;
    }
  });
}

function synthHiHat(
  ctx: BaseAudioContext,
  options: { duration: number; decay: number; bright: number; seed: number },
): AudioBuffer {
  const ratios = [1, 1.342, 1.618, 2.091, 2.541, 3.112];
  return renderBuffer(ctx, options.duration, (data, sr) => {
    const rand = seededNoise(options.seed);
    let hp1 = 0;
    let prev1 = 0;
    let lp = 0;
    const lpCoeff = 0.45 + options.bright * 0.35;
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      let metal = 0;
      for (const r of ratios) {
        metal += Math.sin(2 * Math.PI * 2650 * r * t) * 0.08;
      }
      const n = rand();
      hp1 = 0.84 * (hp1 + n - prev1);
      prev1 = n;
      lp = lp + (hp1 - lp) * lpCoeff;
      const env = Math.exp(-t * options.decay) * Math.min(1, t / 0.0015);
      data[i] = Math.tanh((metal * 0.3 + lp * 0.78) * env * 1.25) * 0.85;
    }
  });
}

function synthTom(ctx: BaseAudioContext, baseFreq: number, bright: number): AudioBuffer {
  return renderBuffer(ctx, 0.52, (data, sr) => {
    let phase = 0;
    const rand = seededNoise(Math.round(baseFreq));
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      const freq = baseFreq + baseFreq * (0.42 + bright * 0.2) * Math.exp(-t * 28);
      phase += (2 * Math.PI * freq) / sr;
      const tone =
        Math.sin(phase) * Math.exp(-t * 6.8) +
        0.22 * Math.sin(phase * 1.56) * Math.exp(-t * 14);
      const attack = rand() * Math.exp(-t * 145) * (0.16 + bright * 0.14);
      data[i] = Math.tanh((tone + attack) * 1.3) * 0.9;
    }
  });
}

function synthCymbal(
  ctx: BaseAudioContext,
  options: {
    duration: number;
    baseFreq: number;
    bellBoost: number;
    decay: number;
    bright: number;
    seed: number;
  },
): AudioBuffer {
  const ratios = [1, 1.41, 1.73, 2.24, 2.83, 3.31];
  return renderBuffer(ctx, options.duration, (data, sr) => {
    const rand = seededNoise(options.seed);
    let hp = 0;
    let prev = 0;
    let lp = 0;
    const lpCoeff = 0.4 + options.bright * 0.35;
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      let shimmer = 0;
      for (const r of ratios) {
        shimmer += Math.sin(2 * Math.PI * options.baseFreq * r * t) * 0.085;
      }
      const n = rand();
      hp = 0.82 * (hp + n - prev);
      prev = n;
      lp = lp + (hp - lp) * lpCoeff;
      const bell =
        Math.sin(2 * Math.PI * options.baseFreq * 1.9 * t) *
        Math.exp(-t * 5.8) *
        options.bellBoost;
      const env = Math.exp(-t * options.decay) * Math.min(1, t / 0.003);
      data[i] = Math.tanh((shimmer * 0.35 + lp * 0.6 + bell) * env * 1.25) * 0.85;
    }
  });
}

function synthWoodClick(ctx: BaseAudioContext, freq: number): AudioBuffer {
  return renderBuffer(ctx, 0.055, (data, sr) => {
    const rand = seededNoise(Math.round(freq));
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 88);
      const body =
        Math.sin(2 * Math.PI * freq * t) * 0.72 +
        Math.sin(2 * Math.PI * freq * 2.42 * t) * 0.24 * Math.exp(-t * 140);
      const tap = rand() * Math.exp(-t * 280) * 0.22;
      data[i] = Math.tanh((body + tap) * env * 1.35) * 0.85;
    }
  });
}

function buildSynthLayer<T>(make: (bright: number, seedOffset: number) => T): Record<VelocityLayer, T> {
  return {
    soft: make(0.2, 1),
    med: make(0.55, 2),
    hard: make(1.0, 3),
  };
}

function createSynthFallbackBank(ctx: BaseAudioContext): SynthSampleBank {
  return {
    kick: buildSynthLayer((b) => synthKick(ctx, b)),
    snare: buildSynthLayer((b, s) => synthSnare(ctx, { bright: b, seed: 100 + s })),
    "snare-ghost": buildSynthLayer((b, s) =>
      synthSnare(ctx, { bright: b * 0.6, ghost: true, seed: 200 + s }),
    ),
    "snare-rimshot": buildSynthLayer((b, s) =>
      synthSnare(ctx, { bright: b, rimshot: true, seed: 300 + s }),
    ),
    "hihat-closed": buildSynthLayer((b, s) =>
      synthHiHat(ctx, { duration: 0.1, decay: 42, bright: b, seed: 400 + s }),
    ),
    "hihat-semi": buildSynthLayer((b, s) =>
      synthHiHat(ctx, { duration: 0.28, decay: 13.5, bright: b, seed: 450 + s }),
    ),
    "hihat-open": buildSynthLayer((b, s) =>
      synthHiHat(ctx, { duration: 0.62, decay: 4.8, bright: b, seed: 500 + s }),
    ),
    "hihat-pedal": buildSynthLayer((b, s) =>
      synthHiHat(ctx, { duration: 0.085, decay: 48, bright: b, seed: 600 + s }),
    ),
    "tom-high": buildSynthLayer((b) => synthTom(ctx, 185, b)),
    "tom-mid": buildSynthLayer((b) => synthTom(ctx, 138, b)),
    "tom-floor": buildSynthLayer((b) => synthTom(ctx, 94, b)),
    crash: buildSynthLayer((b, s) =>
      synthCymbal(ctx, {
        duration: 1.45,
        baseFreq: 1320,
        bellBoost: 0.12,
        decay: 2.3,
        bright: b,
        seed: 700 + s,
      }),
    ),
    ride: buildSynthLayer((b, s) =>
      synthCymbal(ctx, {
        duration: 0.95,
        baseFreq: 1850,
        bellBoost: 0.28,
        decay: 3.8,
        bright: b,
        seed: 800 + s,
      }),
    ),
    "ride-bell": buildSynthLayer((b, s) =>
      synthCymbal(ctx, {
        duration: 0.85,
        baseFreq: 2450,
        bellBoost: 0.82,
        decay: 4.4,
        bright: b,
        seed: 900 + s,
      }),
    ),
    clickHigh: synthWoodClick(ctx, 1480),
    clickLow: synthWoodClick(ctx, 1040),
    clickSub: synthWoodClick(ctx, 820),
  };
}

function createStudioRoomImpulse(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate;
  const durationSec = 0.44;
  const length = Math.floor(sr * durationSec);
  const buffer = ctx.createBuffer(2, length, sr);
  const earlyTapMs = [7, 13, 19, 27, 34, 43];

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    const rand = seededNoise(ch === 0 ? 7319 : 9173);
    let lp = 0;

    for (let i = 0; i < earlyTapMs.length; i++) {
      const ms = (earlyTapMs[i] ?? 10) + (ch === 1 ? 1.8 : 0);
      const idx = Math.floor((ms / 1000) * sr);
      if (idx < length) {
        out[idx] = (out[idx] ?? 0) + (i % 2 === 0 ? 1 : -1) * (0.28 / (i + 1));
      }
    }

    for (let i = Math.floor(sr * 0.008); i < length; i++) {
      const t = i / sr;
      const decay = Math.exp(-t * 9.5);
      const raw = rand();
      const damp = Math.max(0.12, 0.52 - t * 0.9);
      lp = lp + (raw - lp) * damp;
      out[i] = (out[i] ?? 0) + lp * decay * 0.16;
    }
  }
  return buffer;
}

function createSoftClipCurve(): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(new ArrayBuffer(samples * Float32Array.BYTES_PER_ELEMENT));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * 1.15) / Math.tanh(1.15);
  }
  return curve;
}

function trimBufferLeadingSilence(ctx: AudioContext, decoded: AudioBuffer): AudioBuffer {
  const channels: Float32Array[] = [];
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    channels.push(decoded.getChannelData(c));
  }
  const offset = findTransientStartSample(channels, decoded.sampleRate);
  if (offset <= 0 || offset >= decoded.length - 64) return decoded;

  const newLength = decoded.length - offset;
  const trimmed = ctx.createBuffer(decoded.numberOfChannels, newLength, decoded.sampleRate);
  const fadeSamples = Math.min(12, newLength);
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const src = channels[c];
    if (!src) continue;
    const dst = trimmed.getChannelData(c);
    dst.set(src.subarray(offset));
    for (let i = 0; i < fadeSamples; i++) {
      dst[i] = (dst[i] ?? 0) * (i / fadeSamples);
    }
  }
  return trimmed;
}

export interface TransportScheduleOptions {
  score: DrumScore;
  bpm: number;
  countInBars: number;
  playMetronome: boolean;
  metronomeSubdivision?: MetronomeSubdivision;
  playGuideNotes: boolean;
  loop: boolean;
  muteClickRange?: { startBeat: number; endBeat: number };
  gapClick?: GapClickConfig;
  onComplete?: () => void;
  onCycleComplete?: (cycleIndex: number) => void;
  onGuideHit?: (note: DrumNote, whenSec: number) => void;
}

export interface TriggerPieceOptions {
  velocity?: number;
  whenSec?: number;
  grace?: "flam" | "drag" | "buzz";
  bus?: "user" | "guide";
  hiHatCcValue?: number | null;
  hiHatClosedThreshold?: number;
  forwardMidiOut?: boolean;
}

interface OpenHatVoice extends ScheduledOpenHatEnvelope {
  gain: GainNode;
}

export class DrumAudioEngine {
  private ctx: AudioContext | null = null;
  private synthBank: SynthSampleBank | null = null;
  private acousticBank: AcousticSampleBank = {};
  private acousticClicks: AcousticClickBank = {};
  private sampleLoadState: SampleLoadState = "idle";
  private sampleLoadPromise: Promise<void> | null = null;
  private lastFallbackAtMs = 0;
  private loadListeners = new Set<(state: SampleLoadState) => void>();

  private userHitsBus: GainNode | null = null;
  private guideBus: GainNode | null = null;
  private metronomeBus: GainNode | null = null;
  private roomSendBus: GainNode | null = null;
  private roomReturnGain: GainNode | null = null;

  private mixer: AudioMixerConfig = { ...DEFAULT_AUDIO_MIXER };
  private openHatVoices = new Set<OpenHatVoice>();
  private lastRoundRobin = new Map<string, number>();
  private schedulerId: number | null = null;
  private previewSeq = 0;
  private activeSources = new Set<AudioBufferSourceNode>();

  public isPlaying = false;
  public transportStartSec = 0;
  public playStartSec = 0;

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtor({ latencyHint: "interactive" });
      this.ctx = ctx;

      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.92;
      masterGain.connect(ctx.destination);

      const softLimiter = ctx.createWaveShaper();
      softLimiter.curve = createSoftClipCurve();
      softLimiter.oversample = "2x";
      softLimiter.connect(masterGain);

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 10;
      compressor.ratio.value = 3.2;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.11;
      compressor.connect(softLimiter);

      const userHitsBus = ctx.createGain();
      userHitsBus.connect(compressor);

      const guideBus = ctx.createGain();
      guideBus.connect(compressor);

      const metronomeBus = ctx.createGain();
      metronomeBus.connect(masterGain);

      const roomSendBus = ctx.createGain();
      roomSendBus.gain.value = 1;
      const roomConvolver = ctx.createConvolver();
      roomConvolver.buffer = createStudioRoomImpulse(ctx);
      const roomReturnGain = ctx.createGain();
      roomSendBus.connect(roomConvolver);
      roomConvolver.connect(roomReturnGain);
      roomReturnGain.connect(compressor);

      this.userHitsBus = userHitsBus;
      this.guideBus = guideBus;
      this.metronomeBus = metronomeBus;
      this.roomSendBus = roomSendBus;
      this.roomReturnGain = roomReturnGain;
      this.synthBank = createSynthFallbackBank(ctx);

      this.applyMixerGains(true);
    }

    if (this.ctx.state !== "running") {
      void this.ctx.resume();
    }

    if (this.mixer.soundKit !== "synth" && this.sampleLoadState === "idle") {
      void this.preloadAcousticSamples();
    }

    return this.ctx;
  }

  private canRetryFallback(): boolean {
    if (this.sampleLoadState !== "fallback") return false;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
    return Date.now() - this.lastFallbackAtMs >= 15_000;
  }

  hydrateMixer(patch: Partial<AudioMixerConfig>): void {
    const prevKit = this.mixer.soundKit;
    this.mixer = clampAudioMixerConfig(patch, this.mixer);
    this.applyMixerGains(false);
    if (this.ctx && this.mixer.soundKit !== "synth") {
      const kitChanged = patch.soundKit !== undefined && this.mixer.soundKit !== prevKit;
      if (this.sampleLoadState === "idle" || (kitChanged && this.canRetryFallback())) {
        void this.preloadAcousticSamples();
      }
    }
  }

  getSampleLoadState(): SampleLoadState {
    return this.sampleLoadState;
  }

  onSampleLoadStateChange(listener: (state: SampleLoadState) => void): () => void {
    this.loadListeners.add(listener);
    return () => this.loadListeners.delete(listener);
  }

  private setSampleLoadState(next: SampleLoadState): void {
    if (this.sampleLoadState === next) return;
    this.sampleLoadState = next;
    for (const listener of this.loadListeners) listener(next);
  }

  private applyMixerGains(immediate: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const roomScale = this.mixer.soundKit === "tight-studio" ? 0.35 : 0.72;
    const roomGain = this.mixer.roomAmbience * roomScale;
    const apply = (node: GainNode | null, value: number, tc: number) => {
      if (!node) return;
      if (immediate) {
        node.gain.cancelScheduledValues(now);
        node.gain.setValueAtTime(value, now);
        node.gain.value = value;
      } else {
        node.gain.setTargetAtTime(value, now, tc);
      }
    };
    apply(this.userHitsBus, this.mixer.userHitsVolume, 0.015);
    apply(this.guideBus, this.mixer.guideVolume, 0.015);
    apply(this.metronomeBus, this.mixer.metronomeVolume, 0.015);
    apply(this.roomReturnGain, roomGain, 0.02);
  }

  private async decodeSampleUrl(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);
      return trimBufferLeadingSilence(ctx, decoded);
    } catch {
      return null;
    }
  }

  preloadAcousticSamples(): Promise<void> {
    if (this.sampleLoadPromise) return this.sampleLoadPromise;
    if (typeof fetch !== "function") {
      this.setSampleLoadState("fallback");
      return Promise.resolve();
    }
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve();

    this.setSampleLoadState("loading");

    this.sampleLoadPromise = (async () => {
      let drumDecodedCount = 0;

      const clickEntries = Object.entries(CLICK_SAMPLE_URLS) as [
        keyof AcousticClickBank,
        string,
      ][];
      await Promise.all(
        clickEntries.map(async ([key, url]) => {
          const buf = await this.decodeSampleUrl(ctx, url);
          if (buf) {
            this.acousticClicks[key] = buf;
          }
        }),
      );

      const tasks: { voice: SampleVoiceId; layer: VelocityLayer; url: string }[] = [];
      for (const voice of SAMPLE_LOAD_ORDER) {
        const layers = ACOUSTIC_SAMPLE_MANIFEST[voice];
        for (const layer of ["med", "hard", "soft"] as const) {
          const urls = layers[layer];
          if (!urls) continue;
          for (const url of urls) {
            tasks.push({ voice, layer, url });
          }
        }
      }

      const concurrency = 6;
      let cursor = 0;
      const worker = async () => {
        while (cursor < tasks.length) {
          const item = tasks[cursor];
          cursor += 1;
          if (!item) break;
          const buf = await this.decodeSampleUrl(ctx, item.url);
          if (buf) {
            const voiceEntry = this.acousticBank[item.voice] ?? {};
            const layerArr = voiceEntry[item.layer] ?? [];
            layerArr.push(buf);
            voiceEntry[item.layer] = layerArr;
            this.acousticBank[item.voice] = voiceEntry;
            drumDecodedCount += 1;
          }
        }
      };

      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      if (drumDecodedCount > 0) {
        this.setSampleLoadState("ready");
      } else {
        this.sampleLoadPromise = null;
        this.lastFallbackAtMs = Date.now();
        this.setSampleLoadState("fallback");
      }
    })();

    return this.sampleLoadPromise;
  }

  nowSec(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  getEstimatedOutputLatencyMs(): number {
    if (!this.ctx) return 0;
    const raw = ((this.ctx.outputLatency ?? 0) + (this.ctx.baseLatency ?? 0)) * 1000;
    return Number.isFinite(raw) && raw > 0 && raw < 1000 ? Math.round(raw) : 0;
  }

  private resolveVoiceBuffer(
    voice: SampleVoiceId,
    velocity: number,
  ): { buffer: AudioBuffer; isAcoustic: boolean } | null {
    if (this.mixer.soundKit !== "synth") {
      const voiceBank = this.acousticBank[voice];
      if (voiceBank) {
        const availableLayers = (Object.keys(voiceBank) as VelocityLayer[]).filter(
          (l) => (voiceBank[l]?.length ?? 0) > 0,
        );
        if (availableLayers.length > 0) {
          const layer = selectVelocityLayer(velocity, availableLayers);
          const pool = voiceBank[layer];
          if (pool && pool.length > 0) {
            const rrKey = `${voice}:${layer}`;
            const nextIdx = nextRoundRobinIndex(
              pool.length,
              this.lastRoundRobin.get(rrKey),
              Math.random(),
            );
            this.lastRoundRobin.set(rrKey, nextIdx);
            const picked = pool[nextIdx];
            if (picked) return { buffer: picked, isAcoustic: true };
          }
        }
      }
    }

    const fallback = this.synthBank?.[voice];
    if (!fallback) return null;
    const layer = selectVelocityLayer(velocity);
    return { buffer: fallback[layer], isAcoustic: false };
  }

  private chokeOpenHiHats(when: number): void {
    for (const entry of this.openHatVoices) {
      const startGain = computeHiHatChokeStartGain(entry, when);
      if (startGain === null) continue;
      this.openHatVoices.delete(entry);
      const midTightDecay =
        entry.tightHoldSec !== null &&
        entry.tightEndSec !== null &&
        when > entry.tightHoldSec &&
        when <= entry.tightEndSec;
      try {
        entry.gain.gain.cancelScheduledValues(when);
        if (midTightDecay) {
          entry.gain.gain.exponentialRampToValueAtTime(startGain, when);
        } else {
          entry.gain.gain.setValueAtTime(startGain, when);
        }
        entry.gain.gain.exponentialRampToValueAtTime(0.0008, when + 0.028);
      } catch {
        continue;
      }
    }
  }

  triggerPiece(piece: DrumPiece, options?: TriggerPieceOptions): void {
    const ctx = this.ensureContext();
    const busKind = options?.bus ?? "user";
    const destination = busKind === "guide" ? this.guideBus : this.userHitsBus;
    if (!destination || !this.synthBank) return;

    const when = Math.max(ctx.currentTime, options?.whenSec ?? ctx.currentTime);
    const vel = Math.max(10, Math.min(127, options?.velocity ?? 100));
    const voice = resolveHiHatSampleVoice(
      piece,
      options?.hiHatCcValue ?? null,
      options?.hiHatClosedThreshold ?? 72,
    );

    if (options?.forwardMidiOut) {
      getMidiInputManager().sendDrumNote(piece, vel, (when - ctx.currentTime) * 1000);
    }

    if (options?.grace === "flam") {
      this.playDrumVoice(ctx, destination, voice, Math.max(18, Math.round(vel * 0.42)), Math.max(ctx.currentTime, when - 0.026), busKind);
    } else if (options?.grace === "drag") {
      this.playDrumVoice(ctx, destination, voice, Math.max(16, Math.round(vel * 0.36)), Math.max(ctx.currentTime, when - 0.06), busKind);
      this.playDrumVoice(ctx, destination, voice, Math.max(18, Math.round(vel * 0.42)), Math.max(ctx.currentTime, when - 0.03), busKind);
    } else if (options?.grace === "buzz") {
      for (let b = 0; b < 6; b++) {
        const bounceVel = Math.max(16, Math.round(vel * Math.pow(0.76, b) * 0.72));
        this.playDrumVoice(ctx, destination, voice, bounceVel, when + b * 0.019, busKind);
      }
      return;
    }

    if (voice === "hihat-closed" || voice === "hihat-pedal") {
      this.chokeOpenHiHats(when);
    }

    this.playDrumVoice(ctx, destination, voice, vel, when, busKind);
  }

  triggerClick(accented: boolean, whenSec?: number): void {
    const ctx = this.ensureContext();
    const bus = this.metronomeBus;
    const synth = this.synthBank;
    if (!bus || !synth) return;
    const when = Math.max(ctx.currentTime, whenSec ?? ctx.currentTime);
    const useAcoustic = this.mixer.soundKit !== "synth";
    const buffer = accented
      ? (useAcoustic ? this.acousticClicks.clickHigh : undefined) ?? synth.clickHigh
      : (useAcoustic ? this.acousticClicks.clickLow : undefined) ?? synth.clickLow;
    this.playClickBuffer(ctx, bus, buffer, when, accented ? 0.85 : 0.62);
  }

  triggerSubdivisionClick(whenSec?: number): void {
    const ctx = this.ensureContext();
    const bus = this.metronomeBus;
    const synth = this.synthBank;
    if (!bus || !synth) return;
    const when = Math.max(ctx.currentTime, whenSec ?? ctx.currentTime);
    const useAcoustic = this.mixer.soundKit !== "synth";
    const buffer = (useAcoustic ? this.acousticClicks.clickSub : undefined) ?? synth.clickSub;
    this.playClickBuffer(ctx, bus, buffer, when, 0.36);
  }

  async playKitPreview(): Promise<void> {
    this.stop();
    const seq = ++this.previewSeq;
    const ctx = this.ensureContext();
    if (
      this.mixer.soundKit !== "synth" &&
      (this.sampleLoadState === "idle" ||
        this.sampleLoadState === "loading" ||
        this.canRetryFallback())
    ) {
      await Promise.race([
        this.preloadAcousticSamples(),
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, 800);
        }),
      ]);
    }
    if (seq !== this.previewSeq) return;
    const t0 = ctx.currentTime + 0.06;
    const step = 0.145;
    const pattern: readonly { beat: number; piece: DrumPiece; velocity: number }[] = [
      { beat: 0, piece: "kick", velocity: 112 },
      { beat: 0, piece: "hihat-closed", velocity: 92 },
      { beat: 1, piece: "hihat-closed", velocity: 70 },
      { beat: 2, piece: "snare", velocity: 108 },
      { beat: 2, piece: "hihat-closed", velocity: 90 },
      { beat: 3, piece: "snare-ghost", velocity: 42 },
      { beat: 4, piece: "kick", velocity: 104 },
      { beat: 4, piece: "hihat-open", velocity: 96 },
      { beat: 5.5, piece: "kick", velocity: 96 },
      { beat: 6, piece: "snare", velocity: 114 },
      { beat: 6, piece: "hihat-closed", velocity: 88 },
      { beat: 7, piece: "tom-high", velocity: 100 },
      { beat: 8, piece: "tom-mid", velocity: 102 },
      { beat: 9, piece: "tom-floor", velocity: 108 },
      { beat: 10, piece: "kick", velocity: 118 },
      { beat: 10, piece: "crash", velocity: 115 },
    ];
    for (const hit of pattern) {
      this.triggerPiece(hit.piece, {
        velocity: hit.velocity,
        whenSec: t0 + hit.beat * step,
        bus: "user",
      });
    }
  }

  private playDrumVoice(
    ctx: AudioContext,
    destination: AudioNode,
    voice: SampleVoiceId,
    velocity: number,
    when: number,
    busKind: "user" | "guide",
  ): void {
    const resolved = this.resolveVoiceBuffer(voice, velocity);
    if (!resolved) return;

    const { buffer, isAcoustic } = resolved;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const jitterSpan = isAcoustic ? 0.008 : 0.018;
    src.playbackRate.value = 1 - jitterSpan * 0.5 + Math.random() * jitterSpan;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(velocityToFilterCutoffHz(velocity, this.mixer.soundKit), when);
    filter.Q.value = 0.65;

    const hitGain = ctx.createGain();
    const level = Math.max(0.001, velocityToGain(velocity, voice));
    hitGain.gain.value = level;
    hitGain.gain.setValueAtTime(level, when);

    let tightHoldSec: number | null = null;
    let tightEndSec: number | null = null;
    if (this.mixer.soundKit === "tight-studio") {
      const tightDecay = TIGHT_DECAY_SEC[voice];
      if (tightDecay && buffer.duration > tightDecay + 0.05) {
        tightHoldSec = when + tightDecay * 0.55;
        tightEndSec = when + tightDecay;
        hitGain.gain.setValueAtTime(level, tightHoldSec);
        hitGain.gain.exponentialRampToValueAtTime(0.001, tightEndSec);
      }
    }

    const panner = ctx.createStereoPanner();
    const panAmount = DRUM_PAN_POSITIONS[voice] * (isAcoustic && buffer.numberOfChannels > 1 ? 0.35 : 0.95);
    panner.pan.setValueAtTime(panAmount, when);

    src.connect(filter);
    filter.connect(hitGain);
    hitGain.connect(panner);
    panner.connect(destination);

    let roomSend: GainNode | null = null;
    if (this.roomSendBus && this.mixer.roomAmbience > 0.01) {
      const busLevel = busKind === "guide" ? this.mixer.guideVolume : this.mixer.userHitsVolume;
      const sendLevel = DRUM_ROOM_SENDS[voice] * busLevel;
      if (sendLevel > 0.005) {
        roomSend = ctx.createGain();
        roomSend.gain.setValueAtTime(sendLevel, when);
        panner.connect(roomSend);
        roomSend.connect(this.roomSendBus);
      }
    }

    const isOpenHat = voice === "hihat-open" || voice === "hihat-semi";
    const openHatEntry: OpenHatVoice | null = isOpenHat
      ? { gain: hitGain, startSec: when, level, tightHoldSec, tightEndSec }
      : null;
    if (openHatEntry) {
      this.openHatVoices.add(openHatEntry);
    }

    this.activeSources.add(src);
    src.onended = () => {
      this.activeSources.delete(src);
      if (openHatEntry) this.openHatVoices.delete(openHatEntry);
      src.disconnect();
      filter.disconnect();
      hitGain.disconnect();
      panner.disconnect();
      roomSend?.disconnect();
    };
    src.start(when);
  }

  private playClickBuffer(
    ctx: AudioContext,
    destination: AudioNode,
    buffer: AudioBuffer,
    when: number,
    gainLevel: number,
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, gainLevel), when);
    src.connect(gain);
    gain.connect(destination);

    this.activeSources.add(src);
    src.onended = () => {
      this.activeSources.delete(src);
      src.disconnect();
      gain.disconnect();
    };
    src.start(when);
  }

  startTransport(opts: TransportScheduleOptions): { playStartSec: number; totalPlaySec: number } {
    this.stop();
    const ctx = this.ensureContext();
    const barBeats = beatsPerMeasure(opts.score.timeSignature);
    const scoreBeats = totalBeats(opts.score);
    const countInBeats = opts.countInBars * barBeats;
    const secPerBeat = 60 / opts.bpm;
    const leadInSec = 0.08;

    this.isPlaying = true;
    this.transportStartSec = ctx.currentTime + leadInSec;
    this.playStartSec = this.transportStartSec + countInBeats * secPerBeat;
    const totalPlaySec = scoreBeats * secPerBeat;

    const subdivision = opts.metronomeSubdivision ?? 1;
    let nextBarIdx = -opts.countInBars;
    let nextTickInBar = 0;
    let barTicks = getBarMetronomeTicks(opts.score.timeSignature, subdivision, nextBarIdx < 0);
    let nextNoteIdx = 0;
    let cycleIndex = 0;
    let completedCycles = 0;
    const lookaheadSec = 0.14;

    const scheduleTick = () => {
      if (!this.isPlaying || !this.ctx) return;
      const now = this.ctx.currentTime;
      const horizon = now + lookaheadSec;

      while (true) {
        const tick = barTicks[nextTickInBar];
        if (!tick) {
          nextBarIdx += 1;
          nextTickInBar = 0;
          barTicks = getBarMetronomeTicks(opts.score.timeSignature, subdivision, nextBarIdx < 0);
          continue;
        }
        const beat = nextBarIdx * barBeats + tick.beatOffset;
        const beatTimeSec = this.playStartSec + beat * secPerBeat;
        if (beatTimeSec > horizon) break;

        if (!opts.loop && beat >= scoreBeats - 1e-6) break;

        const beatInCycle = ((beat % scoreBeats) + scoreBeats) % scoreBeats;
        const isCountIn = nextBarIdx < 0;
        const isRangeMuted =
          !isCountIn &&
          opts.muteClickRange &&
          beatInCycle >= opts.muteClickRange.startBeat &&
          beatInCycle < opts.muteClickRange.endBeat;
        const isGapMuted =
          !isCountIn && opts.gapClick ? isGapClickBarMuted(nextBarIdx, opts.gapClick) : false;
        const isMuted = Boolean(isRangeMuted || isGapMuted);

        if (opts.playMetronome && !isMuted) {
          if (tick.kind === "sub") {
            this.triggerSubdivisionClick(beatTimeSec);
          } else {
            this.triggerClick(tick.kind === "high", beatTimeSec);
          }
        }

        nextTickInBar += 1;
      }

      if (opts.playGuideNotes) {
        while (true) {
          const note = opts.score.notes[nextNoteIdx];
          if (!note) {
            if (opts.loop && opts.score.notes.length > 0) {
              cycleIndex += 1;
              nextNoteIdx = 0;
              continue;
            }
            break;
          }
          const noteSec =
            this.playStartSec +
            cycleIndex * totalPlaySec +
            beatToSeconds(note.beat, opts.bpm, opts.score.swing ?? 0);
          if (noteSec > horizon) break;

          this.triggerPiece(note.piece, {
            velocity: note.accent ? 118 : note.ghost || note.piece === "snare-ghost" ? 40 : 88,
            whenSec: noteSec,
            grace: note.grace,
            bus: "guide",
            forwardMidiOut: true,
          });
          if (opts.onGuideHit) opts.onGuideHit(note, noteSec);
          nextNoteIdx += 1;
        }
      }

      if (
        opts.loop &&
        totalPlaySec > 0 &&
        now >= this.playStartSec + (completedCycles + 1) * totalPlaySec + 0.09
      ) {
        completedCycles += 1;
        opts.onCycleComplete?.(completedCycles);
      }

      if (!opts.loop && now > this.playStartSec + totalPlaySec + 0.25) {
        this.stop();
        opts.onComplete?.();
      }
    };

    scheduleTick();
    this.schedulerId = window.setInterval(scheduleTick, 25);

    return { playStartSec: this.playStartSec, totalPlaySec };
  }

  stop(): void {
    this.isPlaying = false;
    this.previewSeq += 1;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    this.openHatVoices.clear();
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        this.activeSources.delete(src);
      }
    }
    this.activeSources.clear();
  }
}

let sharedEngine: DrumAudioEngine | null = null;

export function getDrumAudioEngine(): DrumAudioEngine {
  if (!sharedEngine) {
    sharedEngine = new DrumAudioEngine();
  }
  return sharedEngine;
}
