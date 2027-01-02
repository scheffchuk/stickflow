import { describe, expect, it } from "vitest";
import type { DrumScore } from "@/domain/score";
import {
  applyWaitModeHit,
  createWaitModeState,
  formatWaitSlicePrompt,
  getCurrentWaitSlice,
} from "@/domain/waitMode";

const KIT_COORD_SCORE: DrumScore = {
  id: "test-kit-wait",
  title: "Kit Coordination Test",
  mode: "kit",
  timeSignature: { beats: 4, beatValue: 4 },
  bars: 1,
  bpm: 80,
  notes: [
    { id: "n1", beat: 0, duration: 1, piece: "kick" },
    { id: "n2", beat: 0, duration: 1, piece: "hihat-closed" },
    { id: "n3", beat: 1, duration: 1, piece: "snare", hand: "L" },
  ],
};

const SNARE_STICKING_SCORE: DrumScore = {
  id: "test-snare-wait",
  title: "Snare Sticking Test",
  mode: "snare",
  timeSignature: { beats: 4, beatValue: 4 },
  bars: 1,
  bpm: 80,
  enforceSticking: true,
  notes: [
    { id: "s1", beat: 0, duration: 1, piece: "snare", hand: "R", accent: true },
    { id: "s2", beat: 1, duration: 1, piece: "snare", hand: "L" },
  ],
};

describe("Wait Mode (Step Coordination)", () => {
  it("requires all limbs in a simultaneous slice before advancing and rejects wrong pieces", () => {
    let state = createWaitModeState(KIT_COORD_SCORE);
    expect(state.slices).toHaveLength(2);
    expect(formatWaitSlicePrompt(state, { mode: "kit", inputLane: "midi" })).toBe(
      "Step 1/2 · KK + HH",
    );

    const wrong = applyWaitModeHit(
      state,
      { piece: "snare", inputLane: "midi" },
      { mode: "kit" },
    );
    state = wrong.next;
    expect(wrong.outcome.kind).toBe("wrong-piece");
    expect(state.currentIndex).toBe(0);
    expect(state.totalMistakes).toBe(1);

    const partial = applyWaitModeHit(
      state,
      { piece: "kick", inputLane: "midi" },
      { mode: "kit" },
    );
    state = partial.next;
    expect(partial.outcome.kind).toBe("slice-progress");
    expect(state.currentIndex).toBe(0);
    expect(formatWaitSlicePrompt(state, { mode: "kit", inputLane: "midi" })).toBe(
      "Step 1/2 · HH",
    );

    const sliceDone = applyWaitModeHit(
      state,
      { piece: "hihat-closed", inputLane: "midi" },
      { mode: "kit" },
    );
    state = sliceDone.next;
    expect(sliceDone.outcome.kind).toBe("slice-complete");
    expect(state.currentIndex).toBe(1);

    const scoreDone = applyWaitModeHit(
      state,
      { piece: "snare", inputLane: "midi" },
      { mode: "kit", loop: false },
    );
    state = scoreDone.next;
    expect(scoreDone.outcome.kind).toBe("score-complete");
    expect(state.completed).toBe(true);
    expect(getCurrentWaitSlice(state)).toBeNull();
  });

  it("enforces sticking for keys/midi, bypasses sticking for mic, and wraps cleanly when looping", () => {
    let state = createWaitModeState(SNARE_STICKING_SCORE);

    const wrongHand = applyWaitModeHit(
      state,
      { piece: "snare", hand: "L", inputLane: "keys" },
      { mode: "snare", enforceSticking: true, loop: true },
    );
    state = wrongHand.next;
    expect(wrongHand.outcome.kind).toBe("wrong-hand");
    expect(state.currentIndex).toBe(0);

    const rightHand = applyWaitModeHit(
      state,
      { piece: "snare", hand: "R", inputLane: "keys" },
      { mode: "snare", enforceSticking: true, loop: true },
    );
    state = rightHand.next;
    expect(rightHand.outcome.kind).toBe("slice-complete");
    expect(state.currentIndex).toBe(1);

    const micWrap = applyWaitModeHit(
      state,
      { piece: "snare", inputLane: "mic" },
      { mode: "snare", enforceSticking: true, loop: true },
    );
    state = micWrap.next;
    expect(micWrap.outcome.kind).toBe("slice-complete");
    expect(micWrap.outcome.wrappedLoop).toBe(true);
    expect(state.currentIndex).toBe(0);
    expect(state.completed).toBe(false);
  });
});
