import {
  MIDI_PRESETS,
  type DrumPiece,
  type Hand,
  type MidiMap,
  type MidiPresetId,
} from "@/domain/score";

export interface MidiDeviceInfo {
  id: string;
  name: string;
  manufacturer: string;
}

interface MidiHitPayload {
  noteNumber: number;
  velocity: number;
  piece: DrumPiece;
  hand?: Hand;
  receivedAtMs: number;
}

export type MidiHandMap = Record<number, Hand>;

export const DEFAULT_MIDI_HAND_MAP: MidiHandMap = {
  37: "L",
  38: "R",
  40: "L",
};

type HitListener = (payload: MidiHitPayload) => void;
type LearnListener = (noteNumber: number) => void;
type DevicesListener = (devices: MidiDeviceInfo[]) => void;

export class MidiInputManager {
  private access: MIDIAccess | null = null;
  private midiMap: MidiMap = { ...MIDI_PRESETS.gm.map };
  private handMap: MidiHandMap = { ...DEFAULT_MIDI_HAND_MAP };
  private hitListeners = new Set<HitListener>();
  private learnListener: LearnListener | null = null;
  private devicesListeners = new Set<DevicesListener>();

  isSupported(): boolean {
    return typeof navigator !== "undefined" && typeof navigator.requestMIDIAccess === "function";
  }

  async connect(): Promise<MidiDeviceInfo[]> {
    if (!this.isSupported()) {
      throw new Error("Web MIDI is not supported in this browser (try Chrome or Edge).");
    }
    this.access = await navigator.requestMIDIAccess({ sysex: false });
    this.bindInputs();
    this.access.onstatechange = () => {
      this.bindInputs();
      this.notifyDevices();
    };
    const devices = this.getDevices();
    this.notifyDevices();
    return devices;
  }

  getDevices(): MidiDeviceInfo[] {
    if (!this.access) return [];
    const list: MidiDeviceInfo[] = [];
    for (const input of this.access.inputs.values()) {
      list.push({
        id: input.id,
        name: input.name ?? "MIDI Drum Input",
        manufacturer: input.manufacturer ?? "Unknown",
      });
    }
    return list;
  }

  hydrateMappings(preset: MidiPresetId, customMap?: MidiMap, handMap?: MidiHandMap): void {
    this.midiMap = { ...MIDI_PRESETS[preset].map, ...customMap };
    this.handMap = { ...DEFAULT_MIDI_HAND_MAP, ...handMap };
  }

  setPreset(preset: MidiPresetId): void {
    this.midiMap = { ...MIDI_PRESETS[preset].map };
  }

  setCustomMapping(noteNumber: number, piece: DrumPiece): void {
    this.midiMap = { ...this.midiMap, [noteNumber]: piece };
  }

  setHandMapping(noteNumber: number, hand: Hand): void {
    this.handMap = { ...this.handMap, [noteNumber]: hand };
  }

  getMapping(): MidiMap {
    return { ...this.midiMap };
  }

  getHandMapping(): MidiHandMap {
    return { ...this.handMap };
  }

  onHit(listener: HitListener): () => void {
    this.hitListeners.add(listener);
    return () => this.hitListeners.delete(listener);
  }

  onDevicesChange(listener: DevicesListener): () => void {
    this.devicesListeners.add(listener);
    return () => this.devicesListeners.delete(listener);
  }

  startMidiLearn(callback: LearnListener): () => void {
    this.learnListener = callback;
    return () => {
      if (this.learnListener === callback) this.learnListener = null;
    };
  }

  private notifyDevices(): void {
    const devices = this.getDevices();
    for (const listener of this.devicesListeners) listener(devices);
  }

  private bindInputs(): void {
    if (!this.access) return;
    for (const input of this.access.inputs.values()) {
      input.onmidimessage = (event) => {
        const data = event.data;
        if (!data || data.length < 3) return;
        const status = data[0] ?? 0;
        const noteNumber = data[1] ?? 0;
        const velocity = data[2] ?? 0;
        const isNoteOn = (status & 0xf0) === 0x90 && velocity > 0;
        if (!isNoteOn) return;

        if (this.learnListener) {
          const cb = this.learnListener;
          this.learnListener = null;
          cb(noteNumber);
          return;
        }

        const piece = this.midiMap[noteNumber] ?? "snare";
        const payload: MidiHitPayload = {
          noteNumber,
          velocity,
          piece,
          hand: this.handMap[noteNumber],
          receivedAtMs: performance.now(),
        };
        for (const listener of this.hitListeners) listener(payload);
      };
    }
  }
}

let sharedMidi: MidiInputManager | null = null;

export function getMidiInputManager(): MidiInputManager {
  if (!sharedMidi) sharedMidi = new MidiInputManager();
  return sharedMidi;
}
