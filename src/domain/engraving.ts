import {
  beatsPerMeasure,
  type DrumNote,
  type DrumPiece,
  type DrumScore,
} from "./score";

export type VexDurationToken =
  | "w"
  | "hd"
  | "h"
  | "qd"
  | "q"
  | "8d"
  | "8"
  | "16"
  | "32";

export interface EngravedEvent {
  kind: "note" | "rest";
  beatInBar: number;
  durationBeats: number;
  vexDuration: VexDurationToken;
  dotted: boolean;
  notes: readonly DrumNote[];
  tupletGroupId?: string;
  tupletActual?: number;
  tupletNormal?: number;
}

export interface EngravedBar {
  barIndex: number;
  barStartBeat: number;
  barBeats: number;
  upperVoice: EngravedEvent[];
  lowerVoice: EngravedEvent[] | null;
}

const FOOT_PIECES = new Set<DrumPiece>(["kick", "hihat-pedal"]);

const STANDARD_DURATIONS: readonly {
  beats: number;
  token: VexDurationToken;
  dotted: boolean;
}[] = [
  { beats: 4, token: "w", dotted: false },
  { beats: 3, token: "hd", dotted: true },
  { beats: 2, token: "h", dotted: false },
  { beats: 1.5, token: "qd", dotted: true },
  { beats: 1, token: "q", dotted: false },
  { beats: 0.75, token: "8d", dotted: true },
  { beats: 0.5, token: "8", dotted: false },
  { beats: 0.25, token: "16", dotted: false },
  { beats: 0.125, token: "32", dotted: false },
];

function isFootPiece(piece: DrumPiece): boolean {
  return FOOT_PIECES.has(piece);
}

export function decomposeBeatsToDurations(
  startBeatInBar: number,
  totalSpanBeats: number,
): { beatInBar: number; durationBeats: number; vexDuration: VexDurationToken; dotted: boolean }[] {
  const out: {
    beatInBar: number;
    durationBeats: number;
    vexDuration: VexDurationToken;
    dotted: boolean;
  }[] = [];

  let cursor = Math.round(startBeatInBar * 10000) / 10000;
  let remaining = Math.round(totalSpanBeats * 10000) / 10000;

  let guard = 0;
  while (remaining >= 0.12 && guard < 32) {
    guard += 1;
    const distToNextWholeBeat = Math.ceil(cursor + 1e-4) - cursor;
    const onBeat = Math.abs(cursor - Math.round(cursor)) < 0.01;
    const onHalfBeat = Math.abs(cursor * 2 - Math.round(cursor * 2)) < 0.01;
    const crossesHalfBar = cursor < 2 - 0.01 && cursor + 0.01 < 2;
    const maxBeforeMidBar = crossesHalfBar ? 2 - cursor : Number.POSITIVE_INFINITY;

    let chosen = STANDARD_DURATIONS[STANDARD_DURATIONS.length - 1]!;
    for (const candidate of STANDARD_DURATIONS) {
      if (candidate.beats > remaining + 0.005) continue;
      if (cursor > 0.01 && candidate.beats > maxBeforeMidBar + 0.005) continue;
      if (candidate.beats >= 2 && !onBeat) continue;
      if (candidate.beats === 1 && !onBeat) continue;
      if (candidate.beats === 1.5 && !onBeat) continue;
      if (candidate.beats === 0.75 && !onHalfBeat) continue;
      if (!onBeat && candidate.beats > distToNextWholeBeat + 0.005) continue;
      chosen = candidate;
      break;
    }

    out.push({
      beatInBar: Number(cursor.toFixed(4)),
      durationBeats: chosen.beats,
      vexDuration: chosen.token,
      dotted: chosen.dotted,
    });
    cursor = Number((cursor + chosen.beats).toFixed(4));
    remaining = Number((remaining - chosen.beats).toFixed(4));
  }

  return out;
}

function tupletUnitToken(actual: number, normal: number, unitBeats: number): VexDurationToken {
  if (actual === 3 && normal === 2) {
    return unitBeats >= 0.55 ? "q" : "8";
  }
  if (actual >= 5) return "16";
  return "8";
}

function quantizeSingleNoteDuration(
  slotBeats: number,
  tuplet?: DrumNote["tuplet"],
): { vexDuration: VexDurationToken; dotted: boolean; renderedBeats: number } {
  if (tuplet) {
    return {
      vexDuration: tupletUnitToken(tuplet.actual, tuplet.normal, slotBeats),
      dotted: false,
      renderedBeats: slotBeats,
    };
  }

  for (const candidate of STANDARD_DURATIONS) {
    if (slotBeats >= candidate.beats - 0.03) {
      return {
        vexDuration: candidate.token,
        dotted: candidate.dotted,
        renderedBeats: candidate.beats,
      };
    }
  }
  return { vexDuration: "16", dotted: false, renderedBeats: 0.25 };
}

function buildVoiceEvents(
  voiceNotes: readonly DrumNote[],
  barStartBeat: number,
  barBeats: number,
  isKitVoice: boolean,
): EngravedEvent[] {
  if (voiceNotes.length === 0) {
    return decomposeBeatsToDurations(0, barBeats).map((seg) => ({
      kind: "rest",
      beatInBar: seg.beatInBar,
      durationBeats: seg.durationBeats,
      vexDuration: seg.vexDuration,
      dotted: seg.dotted,
      notes: [],
    }));
  }

  const grouped = new Map<number, DrumNote[]>();
  for (const note of voiceNotes) {
    const rel = Math.max(0, Math.round((note.beat - barStartBeat) * 10000) / 10000);
    if (rel >= barBeats - 1e-4) continue;
    const list = grouped.get(rel) ?? [];
    list.push(note);
    grouped.set(rel, list);
  }

  // Group tuplet notes by groupId so broken tuplets (with internal rests) stay intact and sum cleanly
  const tupletSpans = new Map<
    string,
    {
      groupId: string;
      actual: number;
      normal: number;
      startBeat: number;
      endBeat: number;
      unitBeats: number;
      chordsBySlot: Map<number, DrumNote[]>;
    }
  >();

  for (const [relBeat, chord] of grouped.entries()) {
    const tup = chord[0]?.tuplet;
    if (!tup) continue;
    const existing = tupletSpans.get(tup.groupId);
    const unitBeats =
      tup.actual === 3 && tup.normal === 2
        ? chord[0]!.duration >= 0.55
          ? 2 / 3
          : 1 / 3
        : 1 / tup.actual;
    const spanBeats = unitBeats * tup.actual;
    const groupStart = existing
      ? existing.startBeat
      : Math.floor(relBeat / spanBeats + 1e-4) * spanBeats;
    const slotIdx = Math.max(
      0,
      Math.min(tup.actual - 1, Math.round((relBeat - groupStart) / unitBeats)),
    );
    if (existing) {
      existing.chordsBySlot.set(slotIdx, chord);
    } else {
      const chordsBySlot = new Map<number, DrumNote[]>();
      chordsBySlot.set(slotIdx, chord);
      tupletSpans.set(tup.groupId, {
        groupId: tup.groupId,
        actual: tup.actual,
        normal: tup.normal,
        startBeat: Number(groupStart.toFixed(4)),
        endBeat: Number((groupStart + spanBeats).toFixed(4)),
        unitBeats,
        chordsBySlot,
      });
    }
  }

  type TimelineItem =
    | { kind: "chord"; startBeat: number; chord: DrumNote[] }
    | {
        kind: "tuplet";
        startBeat: number;
        span: NonNullable<ReturnType<typeof tupletSpans.get>>;
      };

  const timeline: TimelineItem[] = [];
  const emittedTuplets = new Set<string>();
  const sortedBeats = [...grouped.keys()].sort((a, b) => a - b);

  for (const beat of sortedBeats) {
    const chord = grouped.get(beat)!;
    const tup = chord[0]?.tuplet;
    if (tup) {
      if (!emittedTuplets.has(tup.groupId)) {
        emittedTuplets.add(tup.groupId);
        const span = tupletSpans.get(tup.groupId)!;
        timeline.push({ kind: "tuplet", startBeat: span.startBeat, span });
      }
    } else {
      timeline.push({ kind: "chord", startBeat: beat, chord });
    }
  }
  timeline.sort((a, b) => a.startBeat - b.startBeat);

  const events: EngravedEvent[] = [];
  let cursor = 0;

  for (let i = 0; i < timeline.length; i++) {
    const item = timeline[i]!;

    if (item.startBeat - cursor >= 0.12) {
      const rests = decomposeBeatsToDurations(cursor, item.startBeat - cursor);
      for (const r of rests) {
        events.push({
          kind: "rest",
          beatInBar: r.beatInBar,
          durationBeats: r.durationBeats,
          vexDuration: r.vexDuration,
          dotted: r.dotted,
          notes: [],
        });
      }
      cursor = item.startBeat;
    }

    if (item.kind === "tuplet") {
      const { span } = item;
      const token = tupletUnitToken(span.actual, span.normal, span.unitBeats);
      for (let s = 0; s < span.actual; s++) {
        const slotBeat = Number((span.startBeat + s * span.unitBeats).toFixed(4));
        const slotChord = span.chordsBySlot.get(s);
        if (slotChord && slotChord.length > 0) {
          events.push({
            kind: "note",
            beatInBar: slotBeat,
            durationBeats: span.unitBeats,
            vexDuration: token,
            dotted: false,
            notes: slotChord,
            tupletGroupId: span.groupId,
            tupletActual: span.actual,
            tupletNormal: span.normal,
          });
        } else {
          events.push({
            kind: "rest",
            beatInBar: slotBeat,
            durationBeats: span.unitBeats,
            vexDuration: token,
            dotted: false,
            notes: [],
            tupletGroupId: span.groupId,
            tupletActual: span.actual,
            tupletNormal: span.normal,
          });
        }
      }
      cursor = span.endBeat;
      continue;
    }

    const beatInBar = item.startBeat;
    const chord = item.chord;
    const primary = chord[0]!;
    const nextStart = timeline[i + 1]?.startBeat ?? barBeats;
    const distToNext = Math.max(0.125, nextStart - beatInBar);

    const nextWholeBeat = Math.floor(beatInBar + 1e-4) + 1;
    const onBeat = Math.abs(beatInBar - Math.round(beatInBar)) < 0.01;
    // Cap impulsive kit hits (duration <= 1) to 1 beat so kicks stay solid quarter notes, not hollow half notes
    const maxExpand =
      primary.duration > 1
        ? primary.duration
        : isKitVoice
          ? Math.min(distToNext, onBeat ? 1 : nextWholeBeat - beatInBar)
          : onBeat
            ? Math.min(distToNext, Math.max(primary.duration, Math.min(1, barBeats - beatInBar)))
            : Math.min(distToNext, nextWholeBeat - beatInBar);

    const targetSpan = Math.min(Math.max(primary.duration, maxExpand), distToNext);
    const quantized = quantizeSingleNoteDuration(targetSpan);

    events.push({
      kind: "note",
      beatInBar,
      durationBeats: quantized.renderedBeats,
      vexDuration: quantized.vexDuration,
      dotted: quantized.dotted,
      notes: chord,
    });

    cursor = Number((beatInBar + quantized.renderedBeats).toFixed(4));
  }

  if (barBeats - cursor >= 0.12) {
    const trailingRests = decomposeBeatsToDurations(cursor, barBeats - cursor);
    for (const r of trailingRests) {
      events.push({
        kind: "rest",
        beatInBar: r.beatInBar,
        durationBeats: r.durationBeats,
        vexDuration: r.vexDuration,
        dotted: r.dotted,
        notes: [],
      });
    }
  }

  return events;
}

export function engraveScoreBars(score: DrumScore): EngravedBar[] {
  const barBeats = beatsPerMeasure(score.timeSignature);
  const bars: EngravedBar[] = [];

  for (let barIndex = 0; barIndex < score.bars; barIndex++) {
    const barStartBeat = barIndex * barBeats;
    const barEndBeat = barStartBeat + barBeats;
    const barNotes = score.notes.filter(
      (n) => n.beat >= barStartBeat - 1e-4 && n.beat < barEndBeat - 1e-4,
    );

    if (score.mode === "snare") {
      bars.push({
        barIndex,
        barStartBeat,
        barBeats,
        upperVoice: buildVoiceEvents(barNotes, barStartBeat, barBeats, false),
        lowerVoice: null,
      });
    } else {
      const handNotes = barNotes.filter((n) => !isFootPiece(n.piece));
      const footNotes = barNotes.filter((n) => isFootPiece(n.piece));
      bars.push({
        barIndex,
        barStartBeat,
        barBeats,
        upperVoice: buildVoiceEvents(handNotes, barStartBeat, barBeats, true),
        lowerVoice:
          footNotes.length > 0 ? buildVoiceEvents(footNotes, barStartBeat, barBeats, true) : null,
      });
    }
  }

  return bars;
}

export interface PlayheadAnchor {
  beat: number;
  x: number;
}

export interface ContinuousLoopMap {
  renderBeat: number;
  activeCycle: 0 | 1;
  progressPct: number;
  cycleCount: number;
}

export function computeContinuousCycleCount(
  barsPerCycle: number,
  logicalBarWidth: number,
  scale: number,
  minLookaheadPx = 1500,
): number {
  const cycleVisualWidth = Math.max(1, barsPerCycle * logicalBarWidth * scale);
  const trailingCycles = Math.max(1, Math.ceil(minLookaheadPx / cycleVisualWidth));
  return Math.min(8, 2 + trailingCycles);
}

export function mapContinuousLoopBeat(
  rawBeat: number | null,
  cycleBeats: number,
  continuous: boolean,
): ContinuousLoopMap {
  const safeCycle = Math.max(1, cycleBeats);
  if (rawBeat === null) {
    return { renderBeat: 0, activeCycle: 0, progressPct: 0, cycleCount: 0 };
  }
  if (!continuous) {
    const pct = Math.max(0, Math.min(100, (Math.max(0, rawBeat) / safeCycle) * 100));
    return { renderBeat: rawBeat, activeCycle: 0, progressPct: pct, cycleCount: 0 };
  }
  if (rawBeat < 0) {
    return { renderBeat: rawBeat, activeCycle: 0, progressPct: 0, cycleCount: 0 };
  }
  const cycleCount = Math.floor(rawBeat / safeCycle);
  const withinCycle = rawBeat - cycleCount * safeCycle;
  const progressPct = Math.max(0, Math.min(100, (withinCycle / safeCycle) * 100));
  if (cycleCount === 0) {
    return { renderBeat: withinCycle, activeCycle: 0, progressPct, cycleCount: 0 };
  }
  return {
    renderBeat: safeCycle + withinCycle,
    activeCycle: 1,
    progressPct,
    cycleCount,
  };
}

export function interpolatePlayheadX(
  beat: number,
  anchors: readonly PlayheadAnchor[],
  fallbackPxPerBeat: number,
  fallbackOriginX: number,
): number {
  if (anchors.length === 0) {
    return fallbackOriginX + beat * fallbackPxPerBeat;
  }
  const first = anchors[0]!;
  if (beat <= first.beat) {
    const pxPerBeat =
      anchors.length >= 2 && anchors[1]!.beat > first.beat
        ? (anchors[1]!.x - first.x) / (anchors[1]!.beat - first.beat)
        : fallbackPxPerBeat;
    return first.x + (beat - first.beat) * Math.max(48, Math.min(220, pxPerBeat));
  }
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i]!;
    const b = anchors[i + 1]!;
    if (beat <= b.beat + 1e-4) {
      const span = b.beat - a.beat;
      if (span <= 1e-4) return a.x;
      const ratio = Math.max(0, Math.min(1, (beat - a.beat) / span));
      return a.x + ratio * (b.x - a.x);
    }
  }
  const last = anchors[anchors.length - 1]!;
  const prev = anchors[anchors.length - 2];
  const tailPxPerBeat =
    prev && last.beat > prev.beat
      ? (last.x - prev.x) / (last.beat - prev.beat)
      : fallbackPxPerBeat;
  return last.x + (beat - last.beat) * Math.max(48, Math.min(220, tailPxPerBeat));
}
