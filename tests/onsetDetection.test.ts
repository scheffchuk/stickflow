import { describe, expect, it } from "vitest";
import {
  analyzeAudioBlock,
  analyzePeakForOnset,
  createOnsetDetectorState,
  DEFAULT_MIC_REFRACTORY_MS,
  DEFAULT_MIC_THRESHOLD,
} from "@/domain/onsetDetection";

describe("onsetDetection", () => {
  it("primes on the first block without false triggering and detects crisp practice-pad hits", () => {
    const config = {
      threshold: DEFAULT_MIC_THRESHOLD,
      refractoryMs: DEFAULT_MIC_REFRACTORY_MS,
    };
    let state = createOnsetDetectorState();

    // Prime with quiet room noise
    const prime = analyzePeakForOnset(0.01, 0, state, config);
    expect(prime.triggered).toBe(false);
    state = prime.nextState;

    // Quiet baseline stays silent
    const quiet = analyzePeakForOnset(0.012, 20, state, config);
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
    const settled = analyzePeakForOnset(0.015, 130, state, config);
    expect(settled.triggered).toBe(false);
    state = settled.nextState;

    const secondHit = analyzePeakForOnset(0.09, 160, state, config);
    expect(secondHit.triggered).toBe(true);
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
});
