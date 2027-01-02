import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ACOUSTIC_SAMPLE_MANIFEST,
  CLICK_SAMPLE_URLS,
  clampAudioMixerConfig,
  DEFAULT_AUDIO_MIXER,
  DRUM_PAN_POSITIONS,
  DRUM_PIECE_TO_GM_NOTE,
  DRUM_ROOM_SENDS,
  findTransientStartSample,
  nextRoundRobinIndex,
  resolveHiHatSampleVoice,
  SAMPLE_LOAD_ORDER,
  selectVelocityLayer,
  velocityToFilterCutoffHz,
  velocityToGain,
} from "@/domain/drumAudio";
import { DRUM_PIECES, type DrumPiece } from "@/domain/score";

describe("Drum Audio Domain Logic", () => {
  it("clamps mixer volumes and rejects invalid kit presets safely", () => {
    const clamped = clampAudioMixerConfig({
      soundKit: "invalid" as unknown as typeof DEFAULT_AUDIO_MIXER.soundKit,
      userHitsVolume: 2.5,
      guideVolume: -0.4,
      metronomeVolume: Number.NaN,
      roomAmbience: 0.456,
      muteMidiLocalHits: true,
    });
    expect(clamped).toEqual({
      soundKit: "acoustic-studio",
      userHitsVolume: 1,
      muteMidiLocalHits: true,
      guideVolume: 0,
      metronomeVolume: DEFAULT_AUDIO_MIXER.metronomeVolume,
      roomAmbience: 0.46,
    });
  });

  it("maps velocity monotonically across layers, gain curve, and low-pass filter cutoff", () => {
    expect(selectVelocityLayer(24)).toBe("soft");
    expect(selectVelocityLayer(76)).toBe("med");
    expect(selectVelocityLayer(120)).toBe("hard");
    expect(selectVelocityLayer(120, ["soft", "med"])).toBe("med");

    const softGain = velocityToGain(25, "snare");
    const medGain = velocityToGain(80, "snare");
    const hardGain = velocityToGain(127, "snare");
    expect(softGain).toBeGreaterThan(0);
    expect(softGain).toBeLessThan(medGain);
    expect(medGain).toBeLessThan(hardGain);
    expect(velocityToGain(80, "snare-ghost")).toBeLessThan(medGain);

    const softCutoff = velocityToFilterCutoffHz(20, "acoustic-studio");
    const hardCutoff = velocityToFilterCutoffHz(127, "acoustic-studio");
    expect(softCutoff).toBeLessThan(hardCutoff);
    expect(velocityToFilterCutoffHz(127, "tight-studio")).toBeLessThan(hardCutoff);
  });

  it("avoids repeating the same round-robin sample consecutively when multiple samples exist", () => {
    expect(nextRoundRobinIndex(1, 0, 0.5)).toBe(0);
    for (let last = 0; last < 3; last++) {
      for (const rand of [0, 0.25, 0.5, 0.99]) {
        const next = nextRoundRobinIndex(3, last, rand);
        expect(next).toBeGreaterThanOrEqual(0);
        expect(next).toBeLessThan(3);
        expect(next).not.toBe(last);
      }
    }
  });

  it("resolves hi-hat CC4 into closed, half-open, and open voices without affecting other pieces", () => {
    expect(resolveHiHatSampleVoice("snare", 10, 72)).toBe("snare");
    expect(resolveHiHatSampleVoice("hihat-pedal", 10, 72)).toBe("hihat-pedal");
    expect(resolveHiHatSampleVoice("hihat-closed", null, 72)).toBe("hihat-closed");
    expect(resolveHiHatSampleVoice("hihat-open", 90, 72)).toBe("hihat-closed");
    expect(resolveHiHatSampleVoice("hihat-closed", 50, 72)).toBe("hihat-semi");
    expect(resolveHiHatSampleVoice("hihat-closed", 10, 72)).toBe("hihat-open");
  });

  it("finds transient start offset to trim MP3 priming silence while preserving attack pre-roll", () => {
    const sr = 44100;
    const ch = new Float32Array(sr * 0.1);
    const hitIndex = 1105;
    ch[hitIndex] = 0.25;
    const start = findTransientStartSample([ch], sr);
    expect(start).toBeGreaterThan(1000);
    expect(start).toBeLessThan(hitIndex);
    expect(hitIndex - start).toBe(Math.floor(sr * 0.0003));

    const silent = new Float32Array(sr * 0.1);
    expect(findTransientStartSample([silent], sr)).toBe(0);
  });

  it("covers every DrumPiece in pan, room send, GM MIDI out, and on-disk acoustic sample manifest", () => {
    const pieces = Object.keys(DRUM_PIECES) as DrumPiece[];
    const publicDir = path.resolve(process.cwd(), "public");

    for (const piece of pieces) {
      expect(DRUM_PAN_POSITIONS[piece]).toBeGreaterThanOrEqual(-1);
      expect(DRUM_PAN_POSITIONS[piece]).toBeLessThanOrEqual(1);
      expect(DRUM_ROOM_SENDS[piece]).toBeGreaterThanOrEqual(0);
      expect(DRUM_ROOM_SENDS[piece]).toBeLessThanOrEqual(1);
      expect(DRUM_PIECE_TO_GM_NOTE[piece]).toBeGreaterThanOrEqual(35);
      expect(DRUM_PIECE_TO_GM_NOTE[piece]).toBeLessThanOrEqual(59);
      expect(SAMPLE_LOAD_ORDER).toContain(piece);
    }

    for (const voice of SAMPLE_LOAD_ORDER) {
      const layers = ACOUSTIC_SAMPLE_MANIFEST[voice];
      const urls = Object.values(layers).flat();
      expect(urls.length).toBeGreaterThanOrEqual(4);
      for (const relUrl of urls) {
        const filePath = path.join(publicDir, relUrl.replace(/^\//, ""));
        expect(fs.existsSync(filePath), `Missing sample file: ${relUrl}`).toBe(true);
        expect(fs.statSync(filePath).size).toBeGreaterThan(500);
      }
    }

    for (const relUrl of Object.values(CLICK_SAMPLE_URLS)) {
      const filePath = path.join(publicDir, relUrl.replace(/^\//, ""));
      expect(fs.existsSync(filePath), `Missing click sample: ${relUrl}`).toBe(true);
      expect(fs.statSync(filePath).size).toBeGreaterThan(300);
    }
  });
});
