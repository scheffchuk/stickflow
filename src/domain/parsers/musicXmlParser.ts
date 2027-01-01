import {
  getCountSyllable,
  type DrumNote,
  type DrumPiece,
  type DrumScore,
  type TimeSignature,
} from "../score";

const MAX_XML_BYTES = 2 * 1024 * 1024;
const MAX_MXL_UNCOMPRESSED_BYTES = 5 * 1024 * 1024;

function mapUnpitchedToPiece(step: string, octave: number, instrumentName?: string): DrumPiece {
  const name = (instrumentName ?? "").toLowerCase();
  if (name.includes("kick") || name.includes("bass")) return "kick";
  if (name.includes("crash")) return "crash";
  if (name.includes("ride") && name.includes("bell")) return "ride-bell";
  if (name.includes("ride")) return "ride";
  if (name.includes("hi-hat") || name.includes("hihat")) {
    if (name.includes("open")) return "hihat-open";
    if (name.includes("pedal")) return "hihat-pedal";
    return "hihat-closed";
  }
  if (name.includes("floor")) return "tom-floor";
  if (name.includes("high") && name.includes("tom")) return "tom-high";
  if (name.includes("tom")) return "tom-mid";
  if (name.includes("snare") || name.includes("side")) return "snare";

  const key = `${step.toUpperCase()}${octave}`;
  switch (key) {
    case "F4":
    case "E4":
      return "kick";
    case "D4":
      return "hihat-pedal";
    case "A4":
      return "tom-floor";
    case "C5":
      return "snare";
    case "D5":
      return "tom-mid";
    case "E5":
      return "tom-high";
    case "F5":
      return "ride";
    case "G5":
      return "hihat-closed";
    case "A5":
      return "crash";
    default:
      return "snare";
  }
}

function readTagValue(block: string, tagName: string): string | undefined {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</${tagName}>`, "i");
  const m = re.exec(block);
  return m?.[1]?.trim();
}

export function parseMusicXmlString(xmlText: string, fileName = "Imported MusicXML"): DrumScore {
  if (xmlText.length === 0 || xmlText.length > MAX_MXL_UNCOMPRESSED_BYTES) {
    throw new Error("MusicXML document exceeds allowed size");
  }
  if (!xmlText.includes("<measure")) {
    throw new Error("Invalid MusicXML: no <measure> elements found");
  }

  const instrumentMap = new Map<string, string>();
  const instRegex = /<score-instrument\s+id="([^"]+)"[^>]*>([\s\S]*?)<\/score-instrument>/gi;
  let instMatch: RegExpExecArray | null;
  while ((instMatch = instRegex.exec(xmlText)) !== null) {
    const id = instMatch[1];
    const body = instMatch[2] ?? "";
    const name = readTagValue(body, "instrument-name");
    if (id && name) instrumentMap.set(id, name);
  }

  const titleFromDoc =
    readTagValue(xmlText, "movement-title") ??
    readTagValue(xmlText, "work-title") ??
    fileName.replace(/\.(xml|musicxml|mxl)$/i, "");

  let divisions = 4;
  let bpm = 100;
  let timeSignature: TimeSignature = { beats: 4, beatValue: 4 };
  const notes: DrumNote[] = [];

  const partMatch = /<part\b[^>]*>([\s\S]*?)<\/part>/i.exec(xmlText);
  const partBody = partMatch?.[1] ?? xmlText;
  const measureRegex = /<measure\b[^>]*>([\s\S]*?)<\/measure>/gi;
  let measureMatch: RegExpExecArray | null;
  let barIndex = 0;
  let noteCounter = 0;

  while ((measureMatch = measureRegex.exec(partBody)) !== null && barIndex < 64) {
    const mBody = measureMatch[1] ?? "";
    const divStr = readTagValue(mBody, "divisions");
    if (divStr && Number(divStr) > 0) divisions = Number(divStr);

    const beatsStr = readTagValue(mBody, "beats");
    const beatTypeStr = readTagValue(mBody, "beat-type");
    if (beatsStr && beatTypeStr) {
      const bNum = Number(beatsStr);
      const bType = Number(beatTypeStr);
      if (bNum >= 2 && bNum <= 12) {
        timeSignature = { beats: bNum, beatValue: bType === 8 ? 8 : 4 };
      }
    }

    const tempoAttr = /<sound[^>]*tempo="(\d+(?:\.\d+)?)"/i.exec(mBody);
    if (tempoAttr?.[1]) {
      bpm = Math.max(30, Math.min(260, Math.round(Number(tempoAttr[1]))));
    }

    const barBeats = timeSignature.beatValue === 8 ? timeSignature.beats / 2 : timeSignature.beats;
    const barStart = barIndex * barBeats;
    let cursorBeats = 0;
    let lastNoteStart = 0;

    const eventRegex = /<(note|backup|forward)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let evMatch: RegExpExecArray | null;

    while ((evMatch = eventRegex.exec(mBody)) !== null && notes.length < 1500) {
      const kind = evMatch[1]?.toLowerCase();
      const body = evMatch[2] ?? "";
      const durVal = Number(readTagValue(body, "duration") ?? 0);
      const durBeats = divisions > 0 ? durVal / divisions : 0.25;

      if (kind === "backup") {
        cursorBeats = Math.max(0, cursorBeats - durBeats);
        continue;
      }
      if (kind === "forward") {
        cursorBeats += durBeats;
        continue;
      }

      const isGrace = /<grace\b/i.test(body);
      const isChord = /<chord\b/i.test(body);
      const isRest = /<rest\b/i.test(body);
      const startInBar = isChord ? lastNoteStart : cursorBeats;

      if (!isRest && !isGrace) {
        const step =
          readTagValue(body, "display-step") ?? readTagValue(body, "step") ?? "C";
        const octave = Number(
          readTagValue(body, "display-octave") ?? readTagValue(body, "octave") ?? 5,
        );
        const instId = /<instrument\s+id="([^"]+)"/i.exec(body)?.[1];
        const instName = instId ? instrumentMap.get(instId) : undefined;
        const piece = mapUnpitchedToPiece(step, octave, instName);
        const accent = /<accent\b/i.test(body);

        notes.push({
          id: `mxml-${noteCounter++}`,
          beat: Number((barStart + startInBar).toFixed(4)),
          duration: Math.max(0.125, Number(durBeats.toFixed(4))),
          piece,
          accent,
          syllable: getCountSyllable(startInBar),
        });
      }

      if (!isChord && !isGrace) {
        lastNoteStart = cursorBeats;
        cursorBeats += durBeats;
      }
    }

    barIndex++;
  }

  if (notes.length === 0) {
    throw new Error("No playable notes found in MusicXML document");
  }

  notes.sort((a, b) => a.beat - b.beat);
  const distinctPieces = new Set(notes.map((n) => n.piece));
  const isKit = distinctPieces.size > 1 || !distinctPieces.has("snare");

  return {
    id: `imported-mxml-${Date.now()}`,
    title: titleFromDoc || "Imported MusicXML",
    subtitle: `MusicXML Import · ${timeSignature.beats}/${timeSignature.beatValue} · ${barIndex} bars`,
    mode: isKit ? "kit" : "snare",
    timeSignature,
    bars: Math.max(1, barIndex),
    bpm,
    notes,
    tags: ["imported", "musicxml"],
  };
}

async function inflateRawBounded(
  compressed: Uint8Array,
  maxBytes: number,
): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("Compressed .mxl import requires browser DecompressionStream support");
  }
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("Compressed MusicXML entry exceeds 5 MB safety limit");
      }
      chunks.push(value);
    }
  }

  const out = new Uint8Array(total);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.byteLength;
  }
  return out;
}

export async function parseMusicXmlFileBuffer(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<DrumScore> {
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_XML_BYTES) {
    throw new Error("MusicXML file must be between 1 byte and 2 MB");
  }

  const bytes = new Uint8Array(buffer);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;

  if (!isZip) {
    const text = new TextDecoder("utf-8").decode(bytes);
    return parseMusicXmlString(text, fileName);
  }

  const view = new DataView(buffer);
  let offset = 0;
  let scoreXml: string | null = null;

  while (offset + 30 <= bytes.length) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) break;
    const method = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const uncompSize = view.getUint32(offset + 22, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const entryName = new TextDecoder("utf-8").decode(bytes.subarray(nameStart, nameStart + nameLen));
    const dataStart = nameStart + nameLen + extraLen;
    const dataEnd = dataStart + compSize;

    if (dataEnd > bytes.length || uncompSize > MAX_MXL_UNCOMPRESSED_BYTES) {
      throw new Error("Corrupted or oversized .mxl archive");
    }

    const isScoreCandidate =
      entryName.toLowerCase().endsWith(".xml") &&
      !entryName.toLowerCase().includes("meta-inf/") &&
      !entryName.toLowerCase().endsWith("container.xml");

    if (isScoreCandidate) {
      const payload = bytes.subarray(dataStart, dataEnd);
      const rawBytes =
        method === 0
          ? payload
          : method === 8
            ? await inflateRawBounded(payload, MAX_MXL_UNCOMPRESSED_BYTES)
            : null;
      if (!rawBytes) throw new Error(`Unsupported .mxl compression method: ${method}`);
      scoreXml = new TextDecoder("utf-8").decode(rawBytes);
      break;
    }

    offset = dataEnd;
  }

  if (!scoreXml) {
    throw new Error("No MusicXML score entry found inside .mxl archive");
  }
  return parseMusicXmlString(scoreXml, fileName);
}
