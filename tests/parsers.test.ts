import { describe, expect, it } from "vitest";
import { parseMidiDrumBuffer } from "@/domain/parsers/midiParser";
import { parseMusicXmlFileBuffer, parseMusicXmlString } from "@/domain/parsers/musicXmlParser";

function buildMinimalDrumMidi(): ArrayBuffer {
  const trackBytes = [
    0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20,
    0x00, 0x99, 0x24, 0x64,
    0x00, 0x99, 0x2a, 0x5a,
    0x83, 0x60, 0x99, 0x26, 0x70,
    0x83, 0x60, 0x99, 0x24, 0x64,
    0x83, 0x60, 0x99, 0x26, 0x70,
    0x00, 0xff, 0x2f, 0x00,
  ];
  const header = [
    0x4d, 0x54, 0x68, 0x64,
    0x00, 0x00, 0x00, 0x06,
    0x00, 0x00,
    0x00, 0x01,
    0x01, 0xe0,
    0x4d, 0x54, 0x72, 0x6b,
    (trackBytes.length >>> 24) & 0xff,
    (trackBytes.length >>> 16) & 0xff,
    (trackBytes.length >>> 8) & 0xff,
    trackBytes.length & 0xff,
  ];
  const bytes = new Uint8Array([...header, ...trackBytes]);
  return bytes.buffer;
}

describe("MIDI & MusicXML Percussion Parsers", () => {
  it("parses Channel 10 GM drum MIDI tracks into canonical DrumScore", () => {
    const score = parseMidiDrumBuffer(buildMinimalDrumMidi(), "rock-groove.mid");
    expect(score.title).toBe("rock-groove");
    expect(score.bpm).toBe(120);
    expect(score.mode).toBe("kit");
    expect(score.notes.some((n) => n.piece === "kick")).toBe(true);
    expect(score.notes.some((n) => n.piece === "snare")).toBe(true);
    expect(score.notes.some((n) => n.piece === "hihat-closed")).toBe(true);
  });

  it("rejects malformed or empty MIDI files", () => {
    expect(() => parseMidiDrumBuffer(new ArrayBuffer(0))).toThrow();
    expect(() => parseMidiDrumBuffer(new Uint8Array([1, 2, 3, 4]).buffer)).toThrow();
  });

  it("parses MusicXML percussion parts with chords, rests, and instrument names", async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <work><work-title>Backbeat Etude</work-title></work>
  <part-list>
    <score-part id="P1">
      <score-instrument id="I-KICK"><instrument-name>Bass Drum</instrument-name></score-instrument>
      <score-instrument id="I-SNARE"><instrument-name>Snare Drum</instrument-name></score-instrument>
      <score-instrument id="I-HH"><instrument-name>Closed Hi-Hat</instrument-name></score-instrument>
    </score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>2</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
      <direction><sound tempo="104"/></direction>
      <note><unpitched><display-step>F</display-step><display-octave>4</display-octave></unpitched><duration>2</duration><instrument id="I-KICK"/></note>
      <note><chord/><unpitched><display-step>G</display-step><display-octave>5</display-octave></unpitched><duration>2</duration><instrument id="I-HH"/></note>
      <note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>2</duration><instrument id="I-SNARE"/><notations><articulations><accent/></articulations></notations></note>
      <note><rest/><duration>2</duration></note>
      <note><unpitched><display-step>C</display-step><display-octave>5</display-octave></unpitched><duration>2</duration><instrument id="I-SNARE"/></note>
    </measure>
  </part>
</score-partwise>`;

    const score = parseMusicXmlString(xml, "backbeat.xml");
    expect(score.title).toBe("Backbeat Etude");
    expect(score.bpm).toBe(104);
    expect(score.mode).toBe("kit");
    expect(score.notes).toHaveLength(4);
    expect(score.notes[0]?.beat).toBe(0);
    expect(score.notes[1]?.beat).toBe(0);
    expect(score.notes[2]?.accent).toBe(true);

    const buf = new TextEncoder().encode(xml).buffer;
    const fromBuf = await parseMusicXmlFileBuffer(buf, "backbeat.xml");
    expect(fromBuf.notes).toHaveLength(4);

    const fileNameBytes = new TextEncoder().encode("score.xml");
    const payloadBytes = new TextEncoder().encode(xml);
    const zipBytes = new Uint8Array(30 + fileNameBytes.length + payloadBytes.length);
    const zipView = new DataView(zipBytes.buffer);
    zipView.setUint32(0, 0x04034b50, true);
    zipView.setUint16(8, 0, true);
    zipView.setUint32(18, payloadBytes.length, true);
    zipView.setUint32(22, payloadBytes.length, true);
    zipView.setUint16(26, fileNameBytes.length, true);
    zipBytes.set(fileNameBytes, 30);
    zipBytes.set(payloadBytes, 30 + fileNameBytes.length);
    const fromMxl = await parseMusicXmlFileBuffer(zipBytes.buffer, "backbeat.mxl");
    expect(fromMxl.notes).toHaveLength(4);

    await expect(
      parseMusicXmlFileBuffer(new ArrayBuffer(2 * 1024 * 1024 + 1), "huge.xml"),
    ).rejects.toThrow();
  });
});
