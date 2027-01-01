import {
  getCountSyllable,
  MIDI_PRESETS,
  type DrumNote,
  type DrumPiece,
  type DrumScore,
  type TimeSignature,
} from "../score";

const MAX_MIDI_BYTES = 2 * 1024 * 1024;

interface RawMidiHit {
  tick: number;
  note: number;
  velocity: number;
  channel: number;
}

class ByteReader {
  private offset = 0;
  private readonly view: DataView;

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get remaining(): number {
    return this.bytes.length - this.offset;
  }

  get position(): number {
    return this.offset;
  }

  readAscii(len: number): string {
    if (this.remaining < len) throw new Error("Unexpected end of MIDI file");
    let out = "";
    for (let i = 0; i < len; i++) {
      out += String.fromCharCode(this.bytes[this.offset++] ?? 0);
    }
    return out;
  }

  readUint8(): number {
    if (this.remaining < 1) throw new Error("Unexpected end of MIDI file");
    return this.bytes[this.offset++] ?? 0;
  }

  readUint16(): number {
    if (this.remaining < 2) throw new Error("Unexpected end of MIDI file");
    const v = this.view.getUint16(this.offset, false);
    this.offset += 2;
    return v;
  }

  readUint32(): number {
    if (this.remaining < 4) throw new Error("Unexpected end of MIDI file");
    const v = this.view.getUint32(this.offset, false);
    this.offset += 4;
    return v;
  }

  readVarLen(): number {
    let value = 0;
    for (let i = 0; i < 4; i++) {
      const byte = this.readUint8();
      value = (value << 7) | (byte & 0x7f);
      if ((byte & 0x80) === 0) return value;
    }
    throw new Error("Invalid MIDI variable-length quantity");
  }

  skip(len: number): void {
    if (len < 0 || this.remaining < len) throw new Error("Invalid MIDI chunk length");
    this.offset += len;
  }
}

export function parseMidiDrumBuffer(buffer: ArrayBuffer, fileName = "Imported MIDI"): DrumScore {
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_MIDI_BYTES) {
    throw new Error("MIDI file must be between 1 byte and 2 MB");
  }

  const reader = new ByteReader(new Uint8Array(buffer));
  const headerTag = reader.readAscii(4);
  if (headerTag !== "MThd") {
    throw new Error("Invalid MIDI header (expected MThd)");
  }
  const headerLen = reader.readUint32();
  if (headerLen < 6) throw new Error("Malformed MIDI header length");

  reader.readUint16();
  const trackCount = reader.readUint16();
  const division = reader.readUint16();
  if ((division & 0x8000) !== 0) {
    throw new Error("SMPTE timecode MIDI files are not supported");
  }
  const ticksPerQuarter = Math.max(1, division);
  if (headerLen > 6) reader.skip(headerLen - 6);

  let bpm = 100;
  let timeSignature: TimeSignature = { beats: 4, beatValue: 4 };
  const allHits: RawMidiHit[] = [];

  for (let t = 0; t < trackCount && reader.remaining >= 8; t++) {
    const tag = reader.readAscii(4);
    const len = reader.readUint32();
    const trackEnd = reader.position + len;
    if (tag !== "MTrk") {
      reader.skip(len);
      continue;
    }

    let absTick = 0;
    let runningStatus = 0;

    while (reader.position < trackEnd && reader.remaining > 0) {
      const delta = reader.readVarLen();
      absTick += delta;
      if (reader.position >= trackEnd) break;

      let status = reader.readUint8();
      if (status < 0x80) {
        if (runningStatus === 0) throw new Error("MIDI running status without status byte");
        const data1 = status;
        status = runningStatus;
        const type = status & 0xf0;
        const channel = status & 0x0f;
        if (type === 0xc0 || type === 0xd0) continue;
        const data2 = reader.readUint8();
        if (type === 0x90 && data2 > 0) {
          allHits.push({ tick: absTick, note: data1, velocity: data2, channel });
        }
        continue;
      }

      if (status === 0xff) {
        const metaType = reader.readUint8();
        const metaLen = reader.readVarLen();
        if (metaType === 0x51 && metaLen === 3) {
          const usPerQuarter =
            (reader.readUint8() << 16) | (reader.readUint8() << 8) | reader.readUint8();
          if (usPerQuarter > 0) {
            bpm = Math.max(30, Math.min(260, Math.round(60_000_000 / usPerQuarter)));
          }
        } else if (metaType === 0x58 && metaLen >= 2) {
          const num = reader.readUint8();
          const denExp = reader.readUint8();
          const den = 1 << denExp;
          if (metaLen > 2) reader.skip(metaLen - 2);
          timeSignature = {
            beats: Math.max(2, Math.min(12, num)),
            beatValue: den === 8 ? 8 : 4,
          };
        } else {
          reader.skip(metaLen);
        }
        continue;
      }

      if (status === 0xf0 || status === 0xf7) {
        const sysexLen = reader.readVarLen();
        reader.skip(sysexLen);
        continue;
      }

      runningStatus = status;
      const type = status & 0xf0;
      const channel = status & 0x0f;
      if (type === 0xc0 || type === 0xd0) {
        reader.readUint8();
      } else {
        const data1 = reader.readUint8();
        const data2 = reader.readUint8();
        if (type === 0x90 && data2 > 0) {
          allHits.push({ tick: absTick, note: data1, velocity: data2, channel });
        }
      }
    }

    if (reader.position < trackEnd) {
      reader.skip(trackEnd - reader.position);
    }
  }

  const channel10Hits = allHits.filter((h) => h.channel === 9);
  const selectedHits = channel10Hits.length > 0 ? channel10Hits : allHits;
  if (selectedHits.length === 0) {
    throw new Error("No playable drum notes found in MIDI file");
  }

  const gmMap = MIDI_PRESETS.gm.map;
  const barBeats = timeSignature.beatValue === 8 ? timeSignature.beats / 2 : timeSignature.beats;
  const quantStep = 0.25;
  const dedup = new Set<string>();
  const notes: DrumNote[] = [];

  let maxBeat = 0;
  for (let i = 0; i < selectedHits.length && notes.length < 1500; i++) {
    const h = selectedHits[i]!;
    const rawBeat = h.tick / ticksPerQuarter;
    const beat = Number((Math.round(rawBeat / quantStep) * quantStep).toFixed(4));
    const piece: DrumPiece = gmMap[h.note] ?? "snare";
    const key = `${beat}|${piece}`;
    if (dedup.has(key)) continue;
    dedup.add(key);

    if (beat > maxBeat) maxBeat = beat;
    const beatInBar = beat % barBeats;
    notes.push({
      id: `midi-${i}`,
      beat,
      duration: 0.25,
      piece: piece === "snare" && h.velocity < 55 ? "snare-ghost" : piece,
      accent: h.velocity >= 108,
      ghost: h.velocity < 55,
      syllable: getCountSyllable(beatInBar),
    });
  }

  notes.sort((a, b) => a.beat - b.beat);
  const bars = Math.max(1, Math.min(64, Math.ceil((maxBeat + 0.25) / barBeats)));
  const maxAllowedBeat = bars * barBeats;
  const boundedNotes = notes.filter((n) => n.beat < maxAllowedBeat - 1e-4);
  const isKit =
    new Set(boundedNotes.map((n) => n.piece)).size > 1 ||
    boundedNotes.some((n) => n.piece !== "snare");
  const cleanTitle = fileName.replace(/\.(mid|midi)$/i, "");

  return {
    id: `imported-midi-${Date.now()}`,
    title: cleanTitle || "Imported MIDI Groove",
    subtitle: `MIDI Import · ${timeSignature.beats}/${timeSignature.beatValue} · ${bars} bars`,
    mode: isKit ? "kit" : "snare",
    timeSignature,
    bars,
    bpm,
    notes: boundedNotes,
    tags: ["imported", "midi"],
  };
}
