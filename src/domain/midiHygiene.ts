import type { DrumPiece, Hand, MidiMap } from "./score";

export interface MidiHygieneConfig {
  retriggerMaskMs: number;
  minVelocity: number;
  hiHatCcEnabled: boolean;
  hiHatClosedThreshold: number;
}

export const DEFAULT_MIDI_HYGIENE: MidiHygieneConfig = {
  retriggerMaskMs: 20,
  minVelocity: 12,
  hiHatCcEnabled: true,
  hiHatClosedThreshold: 72,
};

type MidiMonitorEventStatus =
  | "accepted"
  | "suppressed-retrigger"
  | "suppressed-velocity"
  | "cc-update";

export interface MidiMonitorEvent {
  id: number;
  timestampMs: number;
  kind: "note" | "cc4";
  noteNumber?: number;
  ccValue?: number;
  velocity?: number;
  resolvedPiece?: DrumPiece;
  status: MidiMonitorEventStatus;
  deltaFromLastMs?: number;
}

export interface MidiAcceptedHit {
  noteNumber: number;
  velocity: number;
  piece: DrumPiece;
  hand?: Hand;
  receivedAtMs: number;
}

export interface MidiHygieneState {
  hiHatCcValue: number | null;
  lastAcceptedByNote: Record<number, number>;
  nextEventId: number;
}

export function createMidiHygieneState(): MidiHygieneState {
  return {
    hiHatCcValue: null,
    lastAcceptedByNote: {},
    nextEventId: 1,
  };
}

export function clampMidiHygieneConfig(
  patch: Partial<MidiHygieneConfig>,
  base: MidiHygieneConfig = DEFAULT_MIDI_HYGIENE,
): MidiHygieneConfig {
  const retriggerRaw = patch.retriggerMaskMs ?? base.retriggerMaskMs;
  const minVelRaw = patch.minVelocity ?? base.minVelocity;
  const ccThresholdRaw = patch.hiHatClosedThreshold ?? base.hiHatClosedThreshold;
  return {
    retriggerMaskMs: Math.max(0, Math.min(80, Math.round(retriggerRaw))),
    minVelocity: Math.max(1, Math.min(64, Math.round(minVelRaw))),
    hiHatCcEnabled: patch.hiHatCcEnabled ?? base.hiHatCcEnabled,
    hiHatClosedThreshold: Math.max(1, Math.min(126, Math.round(ccThresholdRaw))),
  };
}

function resolveHiHatPieceWithCc4(
  mappedPiece: DrumPiece,
  hiHatCcValue: number | null,
  config: MidiHygieneConfig,
): DrumPiece {
  if (!config.hiHatCcEnabled || hiHatCcValue === null) return mappedPiece;
  if (mappedPiece !== "hihat-closed" && mappedPiece !== "hihat-open") return mappedPiece;
  return hiHatCcValue >= config.hiHatClosedThreshold ? "hihat-closed" : "hihat-open";
}

export interface ProcessMidiMessageInput {
  status: number;
  data1: number;
  data2: number;
  timestampMs: number;
}

export interface ProcessMidiMessageResult {
  nextState: MidiHygieneState;
  hit: MidiAcceptedHit | null;
  monitorEvent: MidiMonitorEvent | null;
}

export function processMidiMessage(
  state: MidiHygieneState,
  msg: ProcessMidiMessageInput,
  config: MidiHygieneConfig,
  midiMap: MidiMap,
  handMap: Record<number, Hand>,
): ProcessMidiMessageResult {
  const command = msg.status & 0xf0;

  if (command === 0xb0 && msg.data1 === 4) {
    const ccValue = Math.max(0, Math.min(127, msg.data2));
    const monitorEvent: MidiMonitorEvent = {
      id: state.nextEventId,
      timestampMs: msg.timestampMs,
      kind: "cc4",
      ccValue,
      resolvedPiece:
        ccValue >= config.hiHatClosedThreshold ? "hihat-closed" : "hihat-open",
      status: "cc-update",
    };
    return {
      nextState: {
        ...state,
        hiHatCcValue: ccValue,
        nextEventId: state.nextEventId + 1,
      },
      hit: null,
      monitorEvent,
    };
  }

  const isNoteOn = command === 0x90 && msg.data2 > 0;
  if (!isNoteOn) {
    return { nextState: state, hit: null, monitorEvent: null };
  }

  const noteNumber = msg.data1;
  const velocity = Math.max(1, Math.min(127, msg.data2));
  const rawPiece = midiMap[noteNumber] ?? "snare";
  const resolvedPiece = resolveHiHatPieceWithCc4(rawPiece, state.hiHatCcValue, config);

  if (velocity < config.minVelocity) {
    return {
      nextState: {
        ...state,
        nextEventId: state.nextEventId + 1,
      },
      hit: null,
      monitorEvent: {
        id: state.nextEventId,
        timestampMs: msg.timestampMs,
        kind: "note",
        noteNumber,
        velocity,
        resolvedPiece,
        status: "suppressed-velocity",
      },
    };
  }

  const prevTime = state.lastAcceptedByNote[noteNumber];
  if (prevTime !== undefined && config.retriggerMaskMs > 0) {
    const deltaMs = msg.timestampMs - prevTime;
    if (deltaMs >= 0 && deltaMs < config.retriggerMaskMs) {
      return {
        nextState: {
          ...state,
          nextEventId: state.nextEventId + 1,
        },
        hit: null,
        monitorEvent: {
          id: state.nextEventId,
          timestampMs: msg.timestampMs,
          kind: "note",
          noteNumber,
          velocity,
          resolvedPiece,
          status: "suppressed-retrigger",
          deltaFromLastMs: Math.round(deltaMs),
        },
      };
    }
  }

  const hit: MidiAcceptedHit = {
    noteNumber,
    velocity,
    piece: resolvedPiece,
    hand: handMap[noteNumber],
    receivedAtMs: msg.timestampMs,
  };

  const monitorEvent: MidiMonitorEvent = {
    id: state.nextEventId,
    timestampMs: msg.timestampMs,
    kind: "note",
    noteNumber,
    velocity,
    resolvedPiece,
    status: "accepted",
    deltaFromLastMs: prevTime !== undefined ? Math.round(msg.timestampMs - prevTime) : undefined,
  };

  return {
    nextState: {
      ...state,
      lastAcceptedByNote: {
        ...state.lastAcceptedByNote,
        [noteNumber]: msg.timestampMs,
      },
      nextEventId: state.nextEventId + 1,
    },
    hit,
    monitorEvent,
  };
}
