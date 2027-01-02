import { DRUM_PIECE_TO_GM_NOTE } from "@/domain/drumAudio";
import {
  clampMidiHygieneConfig,
  createMidiHygieneState,
  DEFAULT_MIDI_HYGIENE,
  processMidiMessage,
  type MidiAcceptedHit,
  type MidiHygieneConfig,
  type MidiMonitorEvent,
} from "@/domain/midiHygiene";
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

export type MidiHandMap = Record<number, Hand>;

export const DEFAULT_MIDI_HAND_MAP: MidiHandMap = {
  37: "L",
  38: "R",
  40: "L",
};

type HitListener = (payload: MidiAcceptedHit) => void;
type LearnListener = (noteNumber: number) => void;
type DevicesListener = (devices: MidiDeviceInfo[]) => void;
type MonitorListener = (event: MidiMonitorEvent, hiHatCcValue: number | null) => void;

const MAX_MONITOR_EVENTS = 8;

export class MidiInputManager {
  private access: MIDIAccess | null = null;
  private midiMap: MidiMap = { ...MIDI_PRESETS.gm.map };
  private handMap: MidiHandMap = { ...DEFAULT_MIDI_HAND_MAP };
  private hygiene: MidiHygieneConfig = { ...DEFAULT_MIDI_HYGIENE };
  private hygieneState = createMidiHygieneState();
  private recentMonitorEvents: MidiMonitorEvent[] = [];
  private selectedOutputId: string | null = null;
  private hitListeners = new Set<HitListener>();
  private learnListener: LearnListener | null = null;
  private devicesListeners = new Set<DevicesListener>();
  private outputsListeners = new Set<DevicesListener>();
  private monitorListeners = new Set<MonitorListener>();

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
      this.notifyOutputs();
    };
    const devices = this.getDevices();
    this.notifyDevices();
    this.notifyOutputs();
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

  getOutputDevices(): MidiDeviceInfo[] {
    if (!this.access) return [];
    const list: MidiDeviceInfo[] = [];
    for (const output of this.access.outputs.values()) {
      list.push({
        id: output.id,
        name: output.name ?? "MIDI Output",
        manufacturer: output.manufacturer ?? "Unknown",
      });
    }
    return list;
  }

  setOutputDevice(deviceId: string | null): void {
    this.selectedOutputId = deviceId;
  }

  sendDrumNote(piece: DrumPiece, velocity: number, delayMs = 0): void {
    if (!this.access || !this.selectedOutputId) return;
    const output = this.access.outputs.get(this.selectedOutputId);
    if (!output) return;
    const note = DRUM_PIECE_TO_GM_NOTE[piece];
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));
    const startAt = performance.now() + Math.max(0, delayMs);
    try {
      output.send([0x99, note, vel], startAt);
      output.send([0x89, note, 0], startAt + 60);
    } catch {
      this.selectedOutputId = null;
    }
  }

  hydrateMappings(preset: MidiPresetId, customMap?: MidiMap, handMap?: MidiHandMap): void {
    this.midiMap = { ...MIDI_PRESETS[preset].map, ...customMap };
    this.handMap = { ...DEFAULT_MIDI_HAND_MAP, ...handMap };
  }

  hydrateHygiene(patch: Partial<MidiHygieneConfig>): void {
    this.hygiene = clampMidiHygieneConfig(patch, this.hygiene);
  }

  getHiHatCcValue(): number | null {
    return this.hygieneState.hiHatCcValue;
  }

  getRecentMonitorEvents(): readonly MidiMonitorEvent[] {
    return this.recentMonitorEvents;
  }

  clearMonitorEvents(): void {
    this.recentMonitorEvents = [];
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

  onHit(listener: HitListener): () => void {
    this.hitListeners.add(listener);
    return () => this.hitListeners.delete(listener);
  }

  onDevicesChange(listener: DevicesListener): () => void {
    this.devicesListeners.add(listener);
    return () => this.devicesListeners.delete(listener);
  }

  onOutputsChange(listener: DevicesListener): () => void {
    this.outputsListeners.add(listener);
    return () => this.outputsListeners.delete(listener);
  }

  onMonitorEvent(listener: MonitorListener): () => void {
    this.monitorListeners.add(listener);
    return () => this.monitorListeners.delete(listener);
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

  private notifyOutputs(): void {
    const outputs = this.getOutputDevices();
    for (const listener of this.outputsListeners) listener(outputs);
  }

  private bindInputs(): void {
    if (!this.access) return;
    for (const input of this.access.inputs.values()) {
      input.onmidimessage = (event) => {
        const data = event.data;
        if (!data || data.length < 3) return;
        const status = data[0] ?? 0;
        const data1 = data[1] ?? 0;
        const data2 = data[2] ?? 0;
        const isNoteOn = (status & 0xf0) === 0x90 && data2 > 0;

        if (this.learnListener && isNoteOn) {
          const cb = this.learnListener;
          this.learnListener = null;
          cb(data1);
          return;
        }

        const result = processMidiMessage(
          this.hygieneState,
          { status, data1, data2, timestampMs: performance.now() },
          this.hygiene,
          this.midiMap,
          this.handMap,
        );
        this.hygieneState = result.nextState;

        if (result.monitorEvent) {
          this.recentMonitorEvents = [result.monitorEvent, ...this.recentMonitorEvents].slice(
            0,
            MAX_MONITOR_EVENTS,
          );
          for (const listener of this.monitorListeners) {
            listener(result.monitorEvent, this.hygieneState.hiHatCcValue);
          }
        }

        if (result.hit) {
          for (const listener of this.hitListeners) listener(result.hit);
        }
      };
    }
  }
}

let sharedMidi: MidiInputManager | null = null;

export function getMidiInputManager(): MidiInputManager {
  if (!sharedMidi) sharedMidi = new MidiInputManager();
  return sharedMidi;
}
