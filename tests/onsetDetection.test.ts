import { describe, expect, it } from "vitest";
import {
  analyzeAudioBlock,
  analyzePeakForOnset,
  createOnsetDetectorState,
  DEFAULT_MIC_REFRACTORY_MS,
  DEFAULT_MIC_THRESHOLD,
  MAX_MIC_THRESHOLD,
  micSensitivityToThreshold,
  MIN_MIC_THRESHOLD,
  peakToMeterLevel,
  resolveOnsetAudioTime,
  thresholdToMicSensitivity,
} from "@/domain/onsetDetection";

describe("onsetDetection", () => {
  it("primes on the first block without false triggering and detects crisp practice-pad hits", () => {
    const config = {
      threshold: DEFAULT_MIC_THRESHOLD,
      refractoryMs: DEFAULT_MIC_REFRACTORY_MS,
    };
    let state = createOnsetDetectorState();

    // Prime with quiet room noise
    const prime = analyzePeakForOnset(0.005, 0, state, config);
    expect(prime.triggered).toBe(false);
    state = prime.nextState;

    // Quiet baseline stays silent
    const quiet = analyzePeakForOnset(0.006, 20, state, config);
    expect(quiet.triggered).toBe(false);
    state = quiet.nextState;

    // Crisp impulsive hit (only a few non-zero samples in a 512-sample block, peak 0.085)
    const block = new Float32Array(512);
    block[120] = 0.085;
    block[121] = -0.06;
    block[122] = 0.04;
    const hit = analyzeAudioBlock(block, 80, state, config);
    expect(hit.triggered).toBe(true);
    expect(hit.amplitude).toBeGreaterThan(0.2);
    expect(hit.level).toBeGreaterThan(0.2);
    state = hit.nextState;

    // Decaying tail inside refractory window must not double-trigger
    const buzz = analyzePeakForOnset(0.09, 105, state, config);
    expect(buzz.triggered).toBe(false);
    state = buzz.nextState;

    // Decay down then next stroke past refractory triggers cleanly
    const settled = analyzePeakForOnset(0.008, 130, state, config);
    expect(settled.triggered).toBe(false);
    state = settled.nextState;

    const secondHit = analyzePeakForOnset(0.09, 160, state, config);
    expect(secondHit.triggered).toBe(true);
  });

  it("detects realistic phone-mic practice-pad strokes (0.025–0.045 peak) with multi-frame attack ramps", () => {
    const config = {
      threshold: DEFAULT_MIC_THRESHOLD,
      refractoryMs: DEFAULT_MIC_REFRACTORY_MS,
    };
    let state = createOnsetDetectorState();

    // Prime and settle in a quiet room (~0.004)
    state = analyzePeakForOnset(0.004, 0, state, config).nextState;
    state = analyzePeakForOnset(0.004, 10, state, config).nextState;

    // Realistic rubber practice pad stroke on raw phone mic (rises across 3 worklet quanta: 2.67ms each)
    const ramp1 = analyzePeakForOnset(0.014, 50, state, config);
    state = ramp1.nextState;

    const ramp2 = analyzePeakForOnset(0.021, 52.7, state, config);
    state = ramp2.nextState;

    const peakFrame = analyzePeakForOnset(0.032, 55.3, state, config);
    state = peakFrame.nextState;

    const attackTriggers = [ramp1, ramp2, peakFrame].filter((r) => r.triggered).length;
    expect(attackTriggers).toBe(1);

    // Tail decays over 30ms without double-triggering
    for (const [t, p] of [
      [60, 0.026],
      [70, 0.018],
      [85, 0.007],
    ] as const) {
      const tail = analyzePeakForOnset(p, t, state, config);
      expect(tail.triggered).toBe(false);
      state = tail.nextState;
    }

    // Second soft tap (peak 0.028) triggers cleanly
    const secondTap = analyzePeakForOnset(0.028, 150, state, config);
    expect(secondTap.triggered).toBe(true);
  });

  it("detects rapid 16th-note double strokes even when pad tail is still audible", () => {
    const config = {
      threshold: DEFAULT_MIC_THRESHOLD,
      refractoryMs: DEFAULT_MIC_REFRACTORY_MS,
    };
    let state = createOnsetDetectorState();
    state = analyzePeakForOnset(0.004, 0, state, config).nextState;

    const first = analyzePeakForOnset(0.09, 50, state, config);
    expect(first.triggered).toBe(true);
    state = first.nextState;

    // Ring-out stays above baseline (~0.025) then drops slightly before a sharp 2nd stroke 80ms later
    state = analyzePeakForOnset(0.045, 70, state, config).nextState;
    state = analyzePeakForOnset(0.028, 95, state, config).nextState;
    state = analyzePeakForOnset(0.024, 115, state, config).nextState;

    const second = analyzePeakForOnset(0.085, 130, state, config);
    expect(second.triggered).toBe(true);
  });

  it("ignores steady elevated background noise via adaptive noise floor", () => {
    const config = { threshold: 0.04, refractoryMs: 55 };
    let state = createOnsetDetectorState();
    let t = 0;

    // Steady fan/ambient hum at 0.045 should settle into noise floor and stop firing
    let triggersAfterWarmup = 0;
    for (let i = 0; i < 40; i++) {
      t += 20;
      const res = analyzePeakForOnset(0.045, t, state, config);
      state = res.nextState;
      if (i >= 5 && res.triggered) triggersAfterWarmup++;
    }
    expect(triggersAfterWarmup).toBe(0);

    // Distinct louder stick transient above adapted floor still triggers
    const stickHit = analyzePeakForOnset(0.14, t + 80, state, config);
    expect(stickHit.triggered).toBe(true);
  });

  it("maps higher mic sensitivity to a lower trigger threshold and round-trips cleanly", () => {
    const lowSens = micSensitivityToThreshold(10);
    const midSens = micSensitivityToThreshold(50);
    const highSens = micSensitivityToThreshold(90);

    expect(lowSens).toBeGreaterThan(midSens);
    expect(midSens).toBeGreaterThan(highSens);
    expect(micSensitivityToThreshold(100)).toBeCloseTo(MIN_MIC_THRESHOLD, 4);
    expect(micSensitivityToThreshold(0)).toBeCloseTo(MAX_MIC_THRESHOLD, 4);

    const defaultSens = thresholdToMicSensitivity(DEFAULT_MIC_THRESHOLD);
    expect(defaultSens).toBeGreaterThanOrEqual(55);
    expect(defaultSens).toBeLessThanOrEqual(75);
    expect(Math.abs(micSensitivityToThreshold(defaultSens) - DEFAULT_MIC_THRESHOLD)).toBeLessThan(
      0.002,
    );

    expect(peakToMeterLevel(0)).toBe(0);
    expect(peakToMeterLevel(DEFAULT_MIC_THRESHOLD)).toBeGreaterThan(0.2);
    expect(peakToMeterLevel(DEFAULT_MIC_THRESHOLD)).toBeLessThan(0.5);
    expect(peakToMeterLevel(0.25)).toBe(1);
  });

  it("does not repeatedly trigger when constant ambient noise starts after quiet priming", () => {
    const config = {
      threshold: DEFAULT_MIC_THRESHOLD,
      refractoryMs: DEFAULT_MIC_REFRACTORY_MS,
    };
    let state = createOnsetDetectorState();
    state = analyzePeakForOnset(0.003, 0, state, config).nextState;

    let totalTriggers = 0;
    let t = 20;
    for (let i = 0; i < 40; i++) {
      const res = analyzePeakForOnset(0.045, t, state, config);
      state = res.nextState;
      if (res.triggered) totalTriggers++;
      t += 20;
    }
    expect(totalTriggers).toBeLessThanOrEqual(1);

    const stickHit = analyzePeakForOnset(0.14, t + 80, state, config);
    expect(stickHit.triggered).toBe(true);
  });

  it("detects soft raw-mic practice-pad strokes (0.012–0.018 peak over 0.0007 room floor) on Lesson 1.1", () => {
    const config = {
      threshold: DEFAULT_MIC_THRESHOLD,
      refractoryMs: DEFAULT_MIC_REFRACTORY_MS,
    };
    let state = createOnsetDetectorState();

    // Quiet room baseline (~0.0007 peak, matching ~5% meter sliver on raw iOS mic without AGC)
    for (let i = 0; i < 20; i++) {
      const idle = analyzePeakForOnset(0.0007, i * 10, state, config);
      expect(idle.triggered).toBe(false);
      state = idle.nextState;
    }

    // 4 relaxed whole-note pad strokes spaced 4000ms apart (60 BPM)
    let hitsDetected = 0;
    for (const [beatMs, peak] of [
      [1000, 0.012],
      [5000, 0.015],
      [9000, 0.013],
      [13000, 0.016],
    ] as const) {
      const hit = analyzePeakForOnset(peak, beatMs, state, config);
      if (hit.triggered) hitsDetected++;
      state = hit.nextState;
      // Settle back to quiet room floor between bars
      state = analyzePeakForOnset(0.0008, beatMs + 80, state, config).nextState;
    }

    expect(hitsDetected).toBe(4);
  });

  it("falls back to AudioContext currentTime when worklet currentTime is zero, NaN, or skewed", () => {
    expect(resolveOnsetAudioTime(12.34, 12.35)).toBe(12.34);
    expect(resolveOnsetAudioTime(0, 8.2)).toBe(8.2);
    expect(resolveOnsetAudioTime(Number.NaN, 8.2)).toBe(8.2);
    expect(resolveOnsetAudioTime(2.0, 8.2)).toBe(8.2);
  });
});
