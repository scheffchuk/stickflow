export const DEFAULT_MIC_THRESHOLD = 0.06;
export const DEFAULT_MIC_REFRACTORY_MS = 55;

export interface OnsetDetectorConfig {
  threshold: number;
  refractoryMs: number;
}

export interface OnsetDetectorState {
  noiseFloor: number;
  prevPeak: number;
  lastTriggerMs: number;
  hasPrimed: boolean;
}

export interface OnsetAnalysisResult {
  triggered: boolean;
  amplitude: number;
  level: number;
  nextState: OnsetDetectorState;
}

export function createOnsetDetectorState(): OnsetDetectorState {
  return {
    noiseFloor: 0.008,
    prevPeak: 0,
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
  const threshold = Math.max(0.015, Math.min(0.6, config.threshold));
  const refractoryMs = Math.max(20, Math.min(250, config.refractoryMs));
  const level = Math.min(1, safePeak * 3.2);

  if (!state.hasPrimed) {
    return {
      triggered: false,
      amplitude: 0,
      level,
      nextState: {
        noiseFloor: Math.min(safePeak, threshold * 0.5),
        prevPeak: safePeak,
        lastTriggerMs: nowMs - refractoryMs,
        hasPrimed: true,
      },
    };
  }

  const effectiveThreshold = Math.max(threshold, state.noiseFloor * 2.4 + 0.01);
  const isRisingTransient =
    safePeak >= state.prevPeak * 1.35 || safePeak - state.prevPeak >= threshold * 0.4;
  const pastRefractory = nowMs - state.lastTriggerMs >= refractoryMs;
  const triggered = safePeak >= effectiveThreshold && isRisingTransient && pastRefractory;

  const noiseAlpha = safePeak < state.noiseFloor ? 0.18 : safePeak < effectiveThreshold ? 0.05 : 0.005;
  const nextNoiseFloor = Math.max(
    0.002,
    Math.min(threshold * 0.85, state.noiseFloor * (1 - noiseAlpha) + safePeak * noiseAlpha),
  );
  const nextPrevPeak = triggered ? safePeak : Math.max(safePeak * 0.65, state.prevPeak * 0.45);

  return {
    triggered,
    amplitude: triggered ? Math.min(1, Math.max(0.25, safePeak * 1.8)) : 0,
    level,
    nextState: {
      noiseFloor: nextNoiseFloor,
      prevPeak: nextPrevPeak,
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
