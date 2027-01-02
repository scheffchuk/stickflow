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

type VelocityLayer = "soft" | "med" | "hard";

interface DrumSampleBank {
  kick: Record<VelocityLayer, AudioBuffer>;
  snare: Record<VelocityLayer, AudioBuffer>;
  "snare-ghost": Record<VelocityLayer, AudioBuffer>;
  "snare-rimshot": Record<VelocityLayer, AudioBuffer>;
  "hihat-closed": Record<VelocityLayer, AudioBuffer>;
  "hihat-open": Record<VelocityLayer, AudioBuffer>;
  "hihat-pedal": Record<VelocityLayer, AudioBuffer>;
  "tom-high": Record<VelocityLayer, AudioBuffer>;
  "tom-mid": Record<VelocityLayer, AudioBuffer>;
  "tom-floor": Record<VelocityLayer, AudioBuffer>;
  crash: Record<VelocityLayer, AudioBuffer>;
  ride: Record<VelocityLayer, AudioBuffer>;
  "ride-bell": Record<VelocityLayer, AudioBuffer>;
  clickHigh: AudioBuffer;
  clickLow: AudioBuffer;
  clickSub: AudioBuffer;
}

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
  const data = buf.getChannelData(0);
  fill(data, sr);
  return buf;
}

function synthKick(ctx: BaseAudioContext, gain: number): AudioBuffer {
  return renderBuffer(ctx, 0.36, (data, sr) => {
    let phase = 0;
    const rand = seededNoise(11);
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      const freq = 46 + 118 * Math.exp(-t * 36);
      phase += (2 * Math.PI * freq) / sr;
      const body = Math.sin(phase) * Math.exp(-t * 9.5);
      const beater = rand() * Math.exp(-t * 140) * 0.35;
      data[i] = Math.tanh((body + beater) * 1.45) * gain;
    }
  });
}

function synthSnare(
  ctx: BaseAudioContext,
  options: { gain: number; rimshot?: boolean; ghost?: boolean; seed: number },
): AudioBuffer {
  return renderBuffer(ctx, options.ghost ? 0.14 : 0.28, (data, sr) => {
    const rand = seededNoise(options.seed);
    let lp = 0;
    let prev = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      const shellFreq = options.rimshot ? 235 : 192;
      const shell =
        (Math.sin(2 * Math.PI * shellFreq * t) * 0.55 +
          Math.sin(2 * Math.PI * shellFreq * 1.62 * t) * 0.25) *
        Math.exp(-t * (options.ghost ? 34 : 21));
      const rawNoise = rand();
      const hp = rawNoise - prev * 0.65;
      prev = rawNoise;
      lp = lp + (hp - lp) * (options.ghost ? 0.35 : 0.62);
      const wires = lp * Math.exp(-t * (options.ghost ? 28 : 13.5)) * (options.ghost ? 0.45 : 0.9);
      const rim = options.rimshot
        ? Math.sin(2 * Math.PI * 1680 * t) * Math.exp(-t * 58) * 0.55
        : 0;
      data[i] = Math.tanh((shell + wires + rim) * 1.3) * options.gain;
    }
  });
}

function synthHiHat(
  ctx: BaseAudioContext,
  options: { duration: number; decay: number; gain: number; seed: number },
): AudioBuffer {
  const ratios = [1, 1.342, 1.618, 2.091, 2.541, 3.112];
  return renderBuffer(ctx, options.duration, (data, sr) => {
    const rand = seededNoise(options.seed);
    let prev1 = 0;
    let prev2 = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      let metal = 0;
      for (const r of ratios) {
        metal += Math.sin(2 * Math.PI * 3100 * r * t) > 0 ? 0.12 : -0.12;
      }
      const n = rand();
      const hp = n - 1.4 * prev1 + 0.5 * prev2;
      prev2 = prev1;
      prev1 = n;
      const env = Math.exp(-t * options.decay) * Math.min(1, t / 0.002);
      data[i] = (metal * 0.42 + hp * 0.58) * env * options.gain;
    }
  });
}

function synthTom(ctx: BaseAudioContext, baseFreq: number, gain: number): AudioBuffer {
  return renderBuffer(ctx, 0.42, (data, sr) => {
    let phase = 0;
    const rand = seededNoise(Math.round(baseFreq));
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      const freq = baseFreq + baseFreq * 0.55 * Math.exp(-t * 24);
      phase += (2 * Math.PI * freq) / sr;
      const tone =
        Math.sin(phase) * Math.exp(-t * 7.8) +
        0.25 * Math.sin(phase * 1.58) * Math.exp(-t * 14);
      const attack = rand() * Math.exp(-t * 120) * 0.22;
      data[i] = Math.tanh((tone + attack) * 1.2) * gain;
    }
  });
}

function synthCymbal(
  ctx: BaseAudioContext,
  options: { duration: number; baseFreq: number; bellBoost: number; decay: number; gain: number; seed: number },
): AudioBuffer {
  const ratios = [1, 1.41, 1.73, 2.24, 2.83, 3.31];
  return renderBuffer(ctx, options.duration, (data, sr) => {
    const rand = seededNoise(options.seed);
    let prev = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      let shimmer = 0;
      for (const r of ratios) {
        shimmer += Math.sin(2 * Math.PI * options.baseFreq * r * t) * 0.14;
      }
      const n = rand();
      const hp = n - 0.85 * prev;
      prev = n;
      const bell =
        Math.sin(2 * Math.PI * options.baseFreq * 1.9 * t) *
        Math.exp(-t * 6.5) *
        options.bellBoost;
      const env = Math.exp(-t * options.decay) * Math.min(1, t / 0.004);
      data[i] = Math.tanh((shimmer * 0.45 + hp * 0.45 + bell) * env * 1.3) * options.gain;
    }
  });
}

function synthClick(ctx: BaseAudioContext, freq: number): AudioBuffer {
  return renderBuffer(ctx, 0.045, (data, sr) => {
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 95);
      data[i] =
        (Math.sin(2 * Math.PI * freq * t) * 0.8 + Math.sin(2 * Math.PI * freq * 2.1 * t) * 0.2) *
        env *
        0.7;
    }
  });
}

function buildLayer<T>(make: (gain: number, seedOffset: number) => T): Record<VelocityLayer, T> {
  return {
    soft: make(0.45, 1),
    med: make(0.78, 2),
    hard: make(1.0, 3),
  };
}

function createSampleBank(ctx: BaseAudioContext): DrumSampleBank {
  return {
    kick: buildLayer((g) => synthKick(ctx, g)),
    snare: buildLayer((g, s) => synthSnare(ctx, { gain: g, seed: 100 + s })),
    "snare-ghost": buildLayer((g, s) => synthSnare(ctx, { gain: g * 0.55, ghost: true, seed: 200 + s })),
    "snare-rimshot": buildLayer((g, s) => synthSnare(ctx, { gain: g, rimshot: true, seed: 300 + s })),
    "hihat-closed": buildLayer((g, s) =>
      synthHiHat(ctx, { duration: 0.09, decay: 46, gain: g * 0.72, seed: 400 + s }),
    ),
    "hihat-open": buildLayer((g, s) =>
      synthHiHat(ctx, { duration: 0.52, decay: 5.5, gain: g * 0.78, seed: 500 + s }),
    ),
    "hihat-pedal": buildLayer((g, s) =>
      synthHiHat(ctx, { duration: 0.075, decay: 55, gain: g * 0.65, seed: 600 + s }),
    ),
    "tom-high": buildLayer((g) => synthTom(ctx, 185, g * 0.85)),
    "tom-mid": buildLayer((g) => synthTom(ctx, 138, g * 0.85)),
    "tom-floor": buildLayer((g) => synthTom(ctx, 94, g * 0.9)),
    crash: buildLayer((g, s) =>
      synthCymbal(ctx, { duration: 1.15, baseFreq: 1320, bellBoost: 0.15, decay: 2.8, gain: g * 0.72, seed: 700 + s }),
    ),
    ride: buildLayer((g, s) =>
      synthCymbal(ctx, { duration: 0.75, baseFreq: 1850, bellBoost: 0.3, decay: 4.5, gain: g * 0.68, seed: 800 + s }),
    ),
    "ride-bell": buildLayer((g, s) =>
      synthCymbal(ctx, { duration: 0.68, baseFreq: 2450, bellBoost: 0.9, decay: 5.0, gain: g * 0.75, seed: 900 + s }),
    ),
    clickHigh: synthClick(ctx, 1650),
    clickLow: synthClick(ctx, 1120),
    clickSub: synthClick(ctx, 880),
  };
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

export class DrumAudioEngine {
  private ctx: AudioContext | null = null;
  private bank: DrumSampleBank | null = null;
  private openHatGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private schedulerId: number | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();

  public isPlaying = false;
  public transportStartSec = 0;
  public playStartSec = 0;

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtor({ latencyHint: "interactive" });
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.88;
      this.masterGain.connect(this.ctx.destination);
      this.bank = createSampleBank(this.ctx);
    }
    if (this.ctx.state !== "running") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  nowSec(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  getEstimatedOutputLatencyMs(): number {
    if (!this.ctx) return 0;
    const raw = ((this.ctx.outputLatency ?? 0) + (this.ctx.baseLatency ?? 0)) * 1000;
    return Number.isFinite(raw) && raw > 0 && raw < 1000 ? Math.round(raw) : 0;
  }

  triggerPiece(
    piece: DrumPiece,
    options?: { velocity?: number; whenSec?: number; grace?: "flam" | "drag" | "buzz" },
  ): void {
    const ctx = this.ensureContext();
    const bank = this.bank;
    const master = this.masterGain;
    if (!bank || !master) return;

    const when = Math.max(ctx.currentTime, options?.whenSec ?? ctx.currentTime);
    const vel = Math.max(10, Math.min(127, options?.velocity ?? 100));
    const layer: VelocityLayer = vel < 55 ? "soft" : vel < 104 ? "med" : "hard";

    if (options?.grace === "flam") {
      this.playSingleBuffer(ctx, master, bank[piece].soft, Math.max(ctx.currentTime, when - 0.028), 0.45, piece);
    } else if (options?.grace === "drag") {
      this.playSingleBuffer(ctx, master, bank[piece].soft, Math.max(ctx.currentTime, when - 0.062), 0.4, piece);
      this.playSingleBuffer(ctx, master, bank[piece].soft, Math.max(ctx.currentTime, when - 0.03), 0.45, piece);
    } else if (options?.grace === "buzz") {
      for (let b = 0; b < 5; b++) {
        this.playSingleBuffer(
          ctx,
          master,
          bank[piece].soft,
          when + b * 0.022,
          Math.pow(0.76, b) * 0.72,
          piece,
        );
      }
      return;
    }

    if ((piece === "hihat-closed" || piece === "hihat-pedal") && this.openHatGain) {
      try {
        this.openHatGain.gain.cancelScheduledValues(when);
        this.openHatGain.gain.setValueAtTime(this.openHatGain.gain.value, when);
        this.openHatGain.gain.exponentialRampToValueAtTime(0.001, when + 0.025);
      } catch {
        this.openHatGain = null;
      }
    }

    const buffer = bank[piece][layer];
    const gainValue = 0.25 + (vel / 127) * 0.75;
    this.playSingleBuffer(ctx, master, buffer, when, gainValue, piece);
  }

  triggerClick(accented: boolean, whenSec?: number): void {
    const ctx = this.ensureContext();
    const bank = this.bank;
    const master = this.masterGain;
    if (!bank || !master) return;
    const when = Math.max(ctx.currentTime, whenSec ?? ctx.currentTime);
    this.playSingleBuffer(ctx, master, accented ? bank.clickHigh : bank.clickLow, when, accented ? 0.8 : 0.55);
  }

  triggerSubdivisionClick(whenSec?: number): void {
    const ctx = this.ensureContext();
    const bank = this.bank;
    const master = this.masterGain;
    if (!bank || !master) return;
    const when = Math.max(ctx.currentTime, whenSec ?? ctx.currentTime);
    this.playSingleBuffer(ctx, master, bank.clickSub, when, 0.3);
  }

  private playSingleBuffer(
    ctx: AudioContext,
    destination: AudioNode,
    buffer: AudioBuffer,
    when: number,
    gainLevel: number,
    piece?: DrumPiece,
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 0.992 + Math.random() * 0.016;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, gainLevel), when);
    src.connect(gain);
    gain.connect(destination);

    if (piece === "hihat-open") {
      this.openHatGain = gain;
    }

    this.activeSources.add(src);
    src.onended = () => {
      this.activeSources.delete(src);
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
            velocity: note.accent ? 118 : note.ghost ? 40 : 88,
            whenSec: noteSec,
            grace: note.grace,
          });
          if (opts.onGuideHit) opts.onGuideHit(note, noteSec);
          nextNoteIdx += 1;
        }
      }

      if (opts.loop && totalPlaySec > 0 && now >= this.playStartSec + (completedCycles + 1) * totalPlaySec + 0.09) {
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
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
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
