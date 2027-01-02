export const MIN_MIC_THRESHOLD = 0.003;
export const MAX_MIC_THRESHOLD = 0.12;
export const DEFAULT_MIC_THRESHOLD = 0.01;
export const DEFAULT_MIC_REFRACTORY_MS = 55;

export interface OnsetDetectorConfig {
  threshold: number;
  refractoryMs: number;
}

export interface OnsetDetectorState {
  noiseFloor: number;
  decayEnvelope: number;
  lastPeak: number;
  armed: boolean;
  lastSampleMs: number;
  lastTriggerMs: number;
  hasPrimed: boolean;
}

export interface OnsetAnalysisResult {
  triggered: boolean;
  amplitude: number;
  level: number;
  nextState: OnsetDetectorState;
}

export function micSensitivityToThreshold(sensitivityPct: number): number {
  const clamped = Math.max(0, Math.min(100, sensitivityPct)) / 100;
  const ratio = MAX_MIC_THRESHOLD / MIN_MIC_THRESHOLD;
  return Number((MAX_MIC_THRESHOLD * Math.pow(ratio, -clamped)).toFixed(4));
}

export function thresholdToMicSensitivity(threshold: number): number {
  const clamped = Math.max(MIN_MIC_THRESHOLD, Math.min(MAX_MIC_THRESHOLD, threshold));
  const ratio = MAX_MIC_THRESHOLD / MIN_MIC_THRESHOLD;
  const s = Math.log(MAX_MIC_THRESHOLD / clamped) / Math.log(ratio);
  return Math.round(Math.max(0, Math.min(100, s * 100)));
}

export function peakToMeterLevel(peak: number): number {
  if (!Number.isFinite(peak) || peak <= 0) return 0;
  return Math.min(1, Math.sqrt(peak / 0.18));
}

export function resolveOnsetAudioTime(
  reportedTimeSec: number,
  contextTimeSec: number,
): number {
  if (
    Number.isFinite(reportedTimeSec) &&
    reportedTimeSec > 0 &&
    Math.abs(reportedTimeSec - contextTimeSec) <= 0.25
  ) {
    return reportedTimeSec;
  }
  return Number.isFinite(contextTimeSec) ? contextTimeSec : 0;
}

export function createOnsetDetectorState(): OnsetDetectorState {
  return {
    noiseFloor: 0.004,
    decayEnvelope: 0,
    lastPeak: 0,
    armed: true,
    lastSampleMs: Number.NEGATIVE_INFINITY,
    lastTriggerMs: Number.NEGATIVE_INFINITY,
    hasPrimed: false,
  };
}

function computeBlockPeak(samples: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i] ?? 0);
    if (abs > peak) peak = abs;
  }
  return peak;
}

export function analyzePeakForOnset(
  peak: number,
  nowMs: number,
  state: OnsetDetectorState,
  config: OnsetDetectorConfig,
): OnsetAnalysisResult {
  const safePeak = Number.isFinite(peak) && peak > 0 ? Math.min(1, peak) : 0;
  const threshold = Math.max(MIN_MIC_THRESHOLD, Math.min(0.6, config.threshold));
  const refractoryMs = Math.max(20, Math.min(250, config.refractoryMs));
  const level = peakToMeterLevel(safePeak);

  if (!state.hasPrimed) {
    return {
      triggered: false,
      amplitude: 0,
      level,
      nextState: {
        noiseFloor: Math.max(0.002, Math.min(safePeak, 0.05)),
        decayEnvelope: safePeak,
        lastPeak: safePeak,
        armed: true,
        lastSampleMs: nowMs,
        lastTriggerMs: nowMs - refractoryMs,
        hasPrimed: true,
      },
    };
  }

  const dtMs = Number.isFinite(state.lastSampleMs)
    ? Math.max(0, Math.min(200, nowMs - state.lastSampleMs))
    : 10;
  const decayedEnvelope = state.decayEnvelope * Math.exp(-dtMs / 80);
  const effectiveThreshold = Math.max(threshold, state.noiseFloor * 2.5 + 0.0025);
  const pastRefractory = nowMs - state.lastTriggerMs >= refractoryMs;
  const attackFloor = Math.max(decayedEnvelope, state.lastPeak);
  const isFreshAttack = state.armed || safePeak >= attackFloor * 1.35;
  const triggered = safePeak >= effectiveThreshold && isFreshAttack && pastRefractory;

  let nextNoiseFloor = state.noiseFloor;
  if (!triggered) {
    const timeConstMs =
      safePeak < state.noiseFloor ? 120 : safePeak < effectiveThreshold ? 400 : 600;
    const alpha = 1 - Math.exp(-dtMs / timeConstMs);
    nextNoiseFloor = Math.max(
      0.001,
      Math.min(0.25, state.noiseFloor * (1 - alpha) + safePeak * alpha),
    );
  }

  const rearmLevel = Math.max(effectiveThreshold * 0.7, nextNoiseFloor * 1.45);
  const nextArmed = triggered ? false : safePeak <= rearmLevel ? true : state.armed;
  const nextEnvelope = triggered ? safePeak : Math.max(decayedEnvelope, safePeak);

  return {
    triggered,
    amplitude: triggered ? Math.min(1, Math.max(0.25, peakToMeterLevel(safePeak))) : 0,
    level,
    nextState: {
      noiseFloor: nextNoiseFloor,
      decayEnvelope: nextEnvelope,
      lastPeak: safePeak,
      armed: nextArmed,
      lastSampleMs: nowMs,
      lastTriggerMs: triggered ? nowMs : state.lastTriggerMs,
      hasPrimed: true,
    },
  };
}

export function analyzeAudioBlock(
  samples: Float32Array,
  nowMs: number,
  state: OnsetDetectorState,
  config: OnsetDetectorConfig,
): OnsetAnalysisResult {
  return analyzePeakForOnset(computeBlockPeak(samples), nowMs, state, config);
}
