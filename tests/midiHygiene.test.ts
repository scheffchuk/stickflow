import { describe, expect, it } from "vitest";
import {
  clampMidiHygieneConfig,
  createMidiHygieneState,
  DEFAULT_MIDI_HYGIENE,
  processMidiMessage,
} from "@/domain/midiHygiene";
import { MIDI_PRESETS } from "@/domain/score";

describe("MIDI Hardware Hygiene (CC4, Retrigger Mask, Min Velocity)", () => {
  const gmMap = MIDI_PRESETS.gm.map;
  const handMap = { 38: "R" as const, 40: "L" as const };

  it("suppresses soft crosstalk below minVelocity and rapid piezo bounce within retriggerMaskMs", () => {
    let state = createMidiHygieneState();
    const config = { ...DEFAULT_MIDI_HYGIENE, minVelocity: 15, retriggerMaskMs: 25 };

    const soft = processMidiMessage(
      state,
      { status: 0x99, data1: 38, data2: 10, timestampMs: 100 },
      config,
      gmMap,
      handMap,
    );
    state = soft.nextState;
    expect(soft.hit).toBeNull();
    expect(soft.monitorEvent?.status).toBe("suppressed-velocity");

    const first = processMidiMessage(
      state,
      { status: 0x99, data1: 38, data2: 96, timestampMs: 120 },
      config,
      gmMap,
      handMap,
    );
    state = first.nextState;
    expect(first.hit?.piece).toBe("snare");
    expect(first.hit?.hand).toBe("R");
    expect(first.monitorEvent?.status).toBe("accepted");

    const bounce = processMidiMessage(
      state,
      { status: 0x99, data1: 38, data2: 64, timestampMs: 138 },
      config,
      gmMap,
      handMap,
    );
    state = bounce.nextState;
    expect(bounce.hit).toBeNull();
    expect(bounce.monitorEvent?.status).toBe("suppressed-retrigger");
    expect(bounce.monitorEvent?.deltaFromLastMs).toBe(18);

    const simultaneousOtherPad = processMidiMessage(
      state,
      { status: 0x99, data1: 36, data2: 100, timestampMs: 139 },
      config,
      gmMap,
      handMap,
    );
    state = simultaneousOtherPad.nextState;
    expect(simultaneousOtherPad.hit?.piece).toBe("kick");

    const validNext = processMidiMessage(
      state,
      { status: 0x99, data1: 38, data2: 92, timestampMs: 150 },
      config,
      gmMap,
      handMap,
    );
    expect(validNext.hit?.piece).toBe("snare");
    expect(validNext.monitorEvent?.status).toBe("accepted");
  });

  it("resolves open vs closed hi-hat dynamically once CC4 pedal data arrives without overriding hihat-pedal chick", () => {
    let state = createMidiHygieneState();
    const config = { ...DEFAULT_MIDI_HYGIENE, hiHatCcEnabled: true, hiHatClosedThreshold: 72 };

    const beforeCc = processMidiMessage(
      state,
      { status: 0x99, data1: 46, data2: 90, timestampMs: 100 },
      config,
      gmMap,
      handMap,
    );
    state = beforeCc.nextState;
    expect(beforeCc.hit?.piece).toBe("hihat-open");

    const ccClosed = processMidiMessage(
      state,
      { status: 0xb9, data1: 4, data2: 110, timestampMs: 150 },
      config,
      gmMap,
      handMap,
    );
    state = ccClosed.nextState;
    expect(ccClosed.hit).toBeNull();
    expect(ccClosed.monitorEvent?.kind).toBe("cc4");
    expect(state.hiHatCcValue).toBe(110);

    const hitWhileClosed = processMidiMessage(
      state,
      { status: 0x99, data1: 46, data2: 95, timestampMs: 200 },
      config,
      gmMap,
      handMap,
    );
    state = hitWhileClosed.nextState;
    expect(hitWhileClosed.hit?.piece).toBe("hihat-closed");

    const ccOpen = processMidiMessage(
      state,
      { status: 0xb9, data1: 4, data2: 20, timestampMs: 250 },
      config,
      gmMap,
      handMap,
    );
    state = ccOpen.nextState;

    const hitWhileOpen = processMidiMessage(
      state,
      { status: 0x99, data1: 42, data2: 88, timestampMs: 300 },
      config,
      gmMap,
      handMap,
    );
    state = hitWhileOpen.nextState;
    expect(hitWhileOpen.hit?.piece).toBe("hihat-open");

    const pedalChick = processMidiMessage(
      state,
      { status: 0x99, data1: 44, data2: 80, timestampMs: 350 },
      config,
      gmMap,
      handMap,
    );
    expect(pedalChick.hit?.piece).toBe("hihat-pedal");
  });

  it("clamps hygiene configuration values to safe bounds", () => {
    const clamped = clampMidiHygieneConfig({
      retriggerMaskMs: -10,
      minVelocity: 200,
      hiHatClosedThreshold: 999,
      hiHatCcEnabled: false,
    });
    expect(clamped).toEqual({
      retriggerMaskMs: 0,
      minVelocity: 64,
      hiHatClosedThreshold: 126,
      hiHatCcEnabled: false,
    });
  });
});
