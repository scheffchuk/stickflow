import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import {
  computeContinuousCycleCount,
  engraveScoreBars,
  interpolatePlayheadX,
  mapContinuousLoopBeat,
  type EngravedBar,
  type EngravedEvent,
  type PlayheadAnchor,
} from "@/domain/engraving";
import type { DynamicVerdictKind, NoteEvaluation, NoteVerdictKind } from "@/domain/grader";
import {
  beatsPerMeasure,
  DRUM_PIECES,
  totalBeats,
  type DrumNote,
  type DrumScore,
} from "@/domain/score";

export interface LiveFeedbackBanner {
  verdict: NoteVerdictKind;
  dynamicVerdict?: DynamicVerdictKind;
  offsetMs: number | null;
  pieceLabel: string;
  labelOverride?: string;
}

export interface NotationStageHandle {
  setBeat: (beat: number | null, countInLabel?: string | null) => void;
  markNoteVerdict: (noteId: string, verdict: NoteVerdictKind) => void;
  resetLiveMarks: () => void;
}

interface NotationStageProps {
  ref?: React.Ref<NotationStageHandle>;
  score: DrumScore;
  bpm: number;
  showBeginnerOverlay: boolean;
  showStickingLabels: boolean;
  showCountSyllables: boolean;
  evaluations?: readonly NoteEvaluation[];
  liveFeedback?: LiveFeedbackBanner | null;
  hideNotation?: boolean;
  isPlaying?: boolean;
  continuousLoop?: boolean;
  idlePrompt?: React.ReactNode;
  liveStatusPrompt?: React.ReactNode;
  theme: "dark" | "light";
}

const DESKTOP_SCALE = 1.32;
const MOBILE_SCALE = 1.0;
const LOGICAL_PX_PER_BEAT = 104;
const DESKTOP_PLAYHEAD_X = 172;
const MOBILE_PLAYHEAD_X = 96;

function verdictHex(verdict: NoteVerdictKind, theme: "dark" | "light"): string {
  switch (verdict) {
    case "perfect":
      return theme === "dark" ? "#00d492" : "#009966";
    case "early":
      return theme === "dark" ? "#38bdf8" : "#0284c7";
    case "late":
      return theme === "dark" ? "#fbbf24" : "#d97706";
    case "wrong-hand":
    case "wrong-piece":
    case "miss":
      return theme === "dark" ? "#f87171" : "#dc2626";
  }
}

function stickingHex(hand: "R" | "L", theme: "dark" | "light"): string {
  if (hand === "L") return theme === "dark" ? "#38bdf8" : "#0284c7";
  return theme === "dark" ? "#00d492" : "#009966";
}

function resolveDomTheme(fallback: "dark" | "light"): "dark" | "light" {
  if (typeof document === "undefined") return fallback;
  const attr = document.documentElement.dataset.theme;
  return attr === "dark" || attr === "light" ? attr : fallback;
}

async function loadVexWithFonts() {
  const vf = await import("vexflow");
  await vf.VexFlow.loadFonts("Bravura", "Academico").catch(() => undefined);
  vf.VexFlow.setFonts("Bravura", "Academico");
  if (typeof document !== "undefined" && document.fonts) {
    await document.fonts.ready.catch(() => undefined);
  }
  return vf;
}

interface StageRenderOutput {
  anchors: PlayheadAnchor[];
  idleVisualX: number | null;
  cycleNoteElements: Map<string, SVGElement>[];
  defaultNoteColors: Map<string, string>;
  error: string | null;
}

interface StageRenderParams {
  host: HTMLDivElement;
  score: DrumScore;
  engravedBars: readonly EngravedBar[];
  cycleCount: number;
  cycleBeats: number;
  evalMap: ReadonlyMap<string, NoteEvaluation>;
  bpm: number;
  effectiveTheme: "dark" | "light";
  scale: number;
  logicalStartX: number;
  logicalBarWidth: number;
  visualWidth: number;
  visualHeight: number;
  showBeginnerOverlay: boolean;
  showStickingLabels: boolean;
  showCountSyllables: boolean;
}

async function renderVexNotationStage(params: StageRenderParams): Promise<StageRenderOutput> {
  const {
    Annotation,
    Articulation,
    Beam,
    Dot,
    Formatter,
    GraceNote,
    GraceNoteGroup,
    Parenthesis,
    Renderer,
    Stave,
    StaveNote,
    Tuplet,
    Voice,
  } = await loadVexWithFonts();

  const {
    host,
    score,
    engravedBars,
    cycleCount,
    cycleBeats,
    evalMap,
    bpm,
    effectiveTheme,
    scale,
    logicalStartX,
    logicalBarWidth,
    visualWidth,
    visualHeight,
    showBeginnerOverlay,
    showStickingLabels,
    showCountSyllables,
  } = params;

  host.innerHTML = "";
  const cycleNoteElements: Map<string, SVGElement>[] = Array.from(
    { length: cycleCount },
    () => new Map<string, SVGElement>(),
  );
  const defaultNoteColors = new Map<string, string>();
  const inkColor = effectiveTheme === "dark" ? "#f1f5f9" : "#111827";
  const lineColor = effectiveTheme === "dark" ? "#475569" : "#64748b";
  const mutedLabelColor = effectiveTheme === "dark" ? "#94a3b8" : "#64748b";

  const renderer = new Renderer(host, Renderer.Backends.SVG);
  renderer.resize(visualWidth, visualHeight);
  const context = renderer.getContext();
  context.scale(scale, scale);
  context.setFillStyle(inkColor);
  context.setStrokeStyle(inkColor);

  const measuredAnchorMap = new Map<number, number>();
  let firstBarNoteStartVisualX: number | null = null;
  let error: string | null = null;
  const svgDomMap: {
    cycleIdx: number;
    noteIds: string[];
    color: string;
    staveNote: InstanceType<typeof StaveNote>;
  }[] = [];

  const buildVexTickables = (
    events: readonly EngravedEvent[],
    stemDir: 1 | -1,
    voiceType: "snare" | "hands" | "feet",
    barStartBeat: number,
    cycleIdx: number,
  ) => {
    const tickables: InstanceType<typeof StaveNote>[] = [];
    const tupletBuckets = new Map<
      string,
      { notes: InstanceType<typeof StaveNote>[]; actual: number; normal: number }
    >();
    const anchorPairs: { absBeat: number; tickable: InstanceType<typeof StaveNote> }[] = [];

    for (const ev of events) {
      if (ev.kind === "rest") {
        const restKey = voiceType === "feet" ? "e/4" : "b/4";
        const restNote = new StaveNote({ keys: [restKey], duration: `${ev.vexDuration}r` });
        if (ev.dotted) Dot.buildAndAttach([restNote], { all: true });
        restNote.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
        if (ev.tupletGroupId && ev.tupletActual && ev.tupletNormal) {
          const bucket = tupletBuckets.get(ev.tupletGroupId) ?? {
            notes: [],
            actual: ev.tupletActual,
            normal: ev.tupletNormal,
          };
          bucket.notes.push(restNote);
          tupletBuckets.set(ev.tupletGroupId, bucket);
        }
        tickables.push(restNote);
        anchorPairs.push({ absBeat: barStartBeat + ev.beatInBar, tickable: restNote });
        continue;
      }

      const chord = ev.notes;
      const primary = chord[0] as DrumNote;
      const keys =
        voiceType === "snare"
          ? ["b/4"]
          : [...new Set(chord.map((c) => DRUM_PIECES[c.piece].vexKey))];
      const staveNote = new StaveNote({ keys, duration: ev.vexDuration, stemDirection: stemDir });
      if (ev.dotted) Dot.buildAndAttach([staveNote], { all: true });

      const evVerdict = chord.map((c) => evalMap.get(c.id)).find(Boolean);
      const noteColor = evVerdict
        ? verdictHex(evVerdict.verdict, effectiveTheme)
        : showBeginnerOverlay
          ? voiceType === "snare" && primary.hand
            ? stickingHex(primary.hand, effectiveTheme)
            : DRUM_PIECES[primary.piece].color
          : inkColor;
      staveNote.setStyle({ fillStyle: noteColor, strokeStyle: noteColor });

      if (chord.some((c) => c.ghost)) Parenthesis.buildAndAttach([staveNote]);
      if (chord.some((c) => c.accent)) {
        const accentPos = ev.tupletGroupId && stemDir === 1 ? 4 : stemDir === 1 ? 3 : 4;
        const art = new Articulation("a>").setPosition(accentPos);
        art.setStyle({ fillStyle: noteColor, strokeStyle: noteColor });
        staveNote.addModifier(art);
      }
      if (primary.grace === "flam" || primary.grace === "drag") {
        const count = primary.grace === "drag" ? 2 : 1;
        const gNotes = Array.from(
          { length: count },
          () =>
            new GraceNote({
              keys: [voiceType === "snare" ? "b/4" : DRUM_PIECES[primary.piece].vexKey],
              duration: "16",
              slash: true,
            }),
        );
        staveNote.addModifier(new GraceNoteGroup(gNotes, true).beamNotes());
      } else if (primary.grace === "buzz") {
        const buzzAnn = new Annotation("z")
          .setFont("Allo", 11, "700")
          .setVerticalJustification(Annotation.VerticalJustify.TOP);
        buzzAnn.setStyle({ fillStyle: noteColor });
        staveNote.addModifier(buzzAnn);
      }

      if (
        showStickingLabels &&
        primary.hand &&
        (voiceType === "snare" || (voiceType === "hands" && score.enforceSticking))
      ) {
        const handAnn = new Annotation(primary.hand)
          .setFont("Allo", 11, "700")
          .setVerticalJustification(
            voiceType === "snare"
              ? Annotation.VerticalJustify.BOTTOM
              : Annotation.VerticalJustify.TOP,
          );
        handAnn.setStyle({ fillStyle: stickingHex(primary.hand, effectiveTheme) });
        staveNote.addModifier(handAnn);
      }

      if (showCountSyllables && primary.syllable && voiceType !== "feet") {
        const countAnn = new Annotation(primary.syllable)
          .setFont("Allo", 10, "600")
          .setVerticalJustification(Annotation.VerticalJustify.TOP);
        countAnn.setStyle({ fillStyle: mutedLabelColor });
        staveNote.addModifier(countAnn);
      }

      if (ev.tupletGroupId && ev.tupletActual && ev.tupletNormal) {
        const bucket = tupletBuckets.get(ev.tupletGroupId) ?? {
          notes: [],
          actual: ev.tupletActual,
          normal: ev.tupletNormal,
        };
        bucket.notes.push(staveNote);
        tupletBuckets.set(ev.tupletGroupId, bucket);
      }

      tickables.push(staveNote);
      anchorPairs.push({ absBeat: barStartBeat + ev.beatInBar, tickable: staveNote });
      svgDomMap.push({ cycleIdx, noteIds: chord.map((c) => c.id), color: noteColor, staveNote });
    }

    const tuplets: InstanceType<typeof Tuplet>[] = [];
    tupletBuckets.forEach((bucket) => {
      if (bucket.notes.length >= 2) {
        tuplets.push(
          new Tuplet(bucket.notes, {
            numNotes: bucket.actual,
            notesOccupied: bucket.normal,
            location: stemDir === 1 ? Tuplet.LOCATION_TOP : Tuplet.LOCATION_BOTTOM,
          }),
        );
      }
    });

    return { tickables, tuplets, anchorPairs };
  };

  const totalBarsRendered = cycleCount * engravedBars.length;
  for (let cycleIdx = 0; cycleIdx < cycleCount; cycleIdx++) {
    const cycleBeatOffset = cycleIdx * cycleBeats;
    for (const bar of engravedBars) {
      const absBarIndex = cycleIdx * engravedBars.length + bar.barIndex;
      const isVeryFirstBar = absBarIndex === 0;
      const isVeryLastBar = absBarIndex === totalBarsRendered - 1;
      const x = logicalStartX + absBarIndex * logicalBarWidth;
      const y = score.mode === "kit" ? 70 : 60;
      const stave = new Stave(x, y, logicalBarWidth);
      if (score.mode === "snare") {
        stave.setConfigForLines([
          { visible: false },
          { visible: false },
          { visible: true },
          { visible: false },
          { visible: false },
        ]);
      }
      if (isVeryFirstBar) {
        stave.addClef("percussion");
        stave.addTimeSignature(`${score.timeSignature.beats}/${score.timeSignature.beatValue}`);
        stave.setTempo({ duration: "q", bpm, dots: 0 }, score.mode === "kit" ? -46 : -38);
      }
      stave.setMeasure(bar.barIndex + 1);
      stave.setStyle({ strokeStyle: lineColor, fillStyle: inkColor });
      stave.setContext(context).draw();
      if (isVeryFirstBar) {
        firstBarNoteStartVisualX = stave.getNoteStartX() * scale;
      }

      const absBarStartBeat = cycleBeatOffset + bar.barStartBeat;
      const upper = buildVexTickables(
        bar.upperVoice,
        1,
        score.mode === "snare" ? "snare" : "hands",
        absBarStartBeat,
        cycleIdx,
      );
      const lower = bar.lowerVoice
        ? buildVexTickables(bar.lowerVoice, -1, "feet", absBarStartBeat, cycleIdx)
        : null;

      try {
        const upperVoice = new Voice({
          numBeats: score.timeSignature.beats,
          beatValue: score.timeSignature.beatValue,
        }).setStrict(false);
        upperVoice.addTickables(upper.tickables);

        const voices: InstanceType<typeof Voice>[] = [upperVoice];
        let lowerVoice: InstanceType<typeof Voice> | null = null;
        if (lower && lower.tickables.length > 0) {
          lowerVoice = new Voice({
            numBeats: score.timeSignature.beats,
            beatValue: score.timeSignature.beatValue,
          }).setStrict(false);
          lowerVoice.addTickables(lower.tickables);
          voices.push(lowerVoice);
        }

        const upperBeams = Beam.generateBeams(upper.tickables, {
          stemDirection: 1,
          maintainStemDirections: true,
          beamRests: false,
        });
        const lowerBeams = lower
          ? Beam.generateBeams(lower.tickables, {
              stemDirection: -1,
              maintainStemDirections: true,
              beamRests: false,
            })
          : [];

        const formatWidth = Math.max(140, logicalBarWidth - (isVeryFirstBar ? 94 : 30));
        new Formatter().joinVoices(voices).format(voices, formatWidth);

        upperVoice.draw(context, stave);
        if (lowerVoice) lowerVoice.draw(context, stave);

        for (const beam of [...upperBeams, ...lowerBeams]) {
          beam.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
          beam.setContext(context).draw();
        }
        for (const tup of [...upper.tuplets, ...(lower?.tuplets ?? [])]) {
          tup.setContext(context).draw();
        }

        for (const pair of [...upper.anchorPairs, ...(lower?.anchorPairs ?? [])]) {
          const bbox = pair.tickable.getBoundingBox();
          const centerX = bbox
            ? (pair.tickable.getAbsoluteX() + Math.min(8, bbox.getW() * 0.35)) * scale
            : pair.tickable.getAbsoluteX() * scale;
          const key = Math.round(pair.absBeat * 1000) / 1000;
          if (!measuredAnchorMap.has(key)) measuredAnchorMap.set(key, centerX);
        }

        if (isVeryLastBar) {
          const barEndKey = Math.round((absBarStartBeat + bar.barBeats) * 1000) / 1000;
          if (!measuredAnchorMap.has(barEndKey)) {
            measuredAnchorMap.set(barEndKey, stave.getNoteEndX() * scale);
          }
        }
      } catch (err) {
        error = err instanceof Error ? err.message : "Unable to format bar notation";
      }
    }
  }

  for (const item of svgDomMap) {
    const svgEl = item.staveNote.getSVGElement();
    if (!svgEl) continue;
    const cycleMap = cycleNoteElements[item.cycleIdx];
    for (const nid of item.noteIds) {
      cycleMap?.set(nid, svgEl);
      if (item.cycleIdx === 0) defaultNoteColors.set(nid, item.color);
    }
  }

  const anchors = [...measuredAnchorMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([beat, x]) => ({ beat, x }));

  const firstAnchorX = anchors[0]?.x ?? null;
  let idleVisualX: number | null = null;
  if (firstAnchorX !== null && firstBarNoteStartVisualX !== null) {
    idleVisualX = Math.max(firstBarNoteStartVisualX + 4 * scale, firstAnchorX - 18 * scale);
  } else if (firstAnchorX !== null) {
    idleVisualX = firstAnchorX - 18 * scale;
  }

  return { anchors, idleVisualX, cycleNoteElements, defaultNoteColors, error };
}

async function renderVexNotationPreview(
  host: HTMLDivElement,
  previewScore: DrumScore,
  engravedBars: readonly EngravedBar[],
  inkColorOverride: string | undefined,
  theme: "dark" | "light",
  isCancelled: () => boolean,
): Promise<void> {
  const { Articulation, Beam, Dot, Formatter, Renderer, Stave, StaveNote, Tuplet, Voice } =
    await loadVexWithFonts();
  if (isCancelled()) return;

  host.innerHTML = "";
  const resolvedTheme = resolveDomTheme(theme);
  const ink = inkColorOverride ?? (resolvedTheme === "dark" ? "#f1f5f9" : "#111827");

  const barWidths = engravedBars.map((bar) => {
    const density = Math.max(bar.upperVoice.length, bar.lowerVoice?.length ?? 0);
    const clefPad = bar.barIndex === 0 ? 84 : 28;
    return Math.max(210, Math.min(420, density * 28 + clefPad));
  });
  const width = barWidths.reduce((a, b) => a + b, 0) + 24;
  const height = previewScore.mode === "kit" ? 148 : 104;

  const renderer = new Renderer(host, Renderer.Backends.SVG);
  renderer.resize(width, height);
  const ctx = renderer.getContext();
  ctx.setFillStyle(ink);
  ctx.setStrokeStyle(ink);

  let curX = 12;
  for (const bar of engravedBars) {
    const barW = barWidths[bar.barIndex] ?? 240;
    const y = previewScore.mode === "kit" ? 30 : 8;
    const stave = new Stave(curX, y, barW);
    if (previewScore.mode === "snare") {
      stave.setConfigForLines([
        { visible: false },
        { visible: false },
        { visible: true },
        { visible: false },
        { visible: false },
      ]);
    }
    if (bar.barIndex === 0) {
      stave.addClef("percussion");
      stave.addTimeSignature(
        `${previewScore.timeSignature.beats}/${previewScore.timeSignature.beatValue}`,
      );
    }
    stave.setStyle({ strokeStyle: ink, fillStyle: ink });
    stave.setContext(ctx).draw();

    const makeNotes = (events: readonly EngravedEvent[], stemDir: 1 | -1, isFeet: boolean) => {
      const notes: InstanceType<typeof StaveNote>[] = [];
      const tupletMap = new Map<
        string,
        { ns: InstanceType<typeof StaveNote>[]; a: number; n: number }
      >();
      for (const ev of events) {
        if (ev.kind === "rest") {
          const r = new StaveNote({
            keys: [isFeet ? "e/4" : "b/4"],
            duration: `${ev.vexDuration}r`,
          });
          if (ev.dotted) Dot.buildAndAttach([r], { all: true });
          r.setStyle({ fillStyle: ink, strokeStyle: ink });
          if (ev.tupletGroupId && ev.tupletActual && ev.tupletNormal) {
            const b = tupletMap.get(ev.tupletGroupId) ?? {
              ns: [],
              a: ev.tupletActual,
              n: ev.tupletNormal,
            };
            b.ns.push(r);
            tupletMap.set(ev.tupletGroupId, b);
          }
          notes.push(r);
          continue;
        }
        const keys =
          previewScore.mode === "snare"
            ? ["b/4"]
            : [...new Set(ev.notes.map((c) => DRUM_PIECES[c.piece].vexKey))];
        const sn = new StaveNote({ keys, duration: ev.vexDuration, stemDirection: stemDir });
        if (ev.dotted) Dot.buildAndAttach([sn], { all: true });
        if (ev.notes.some((c) => c.accent)) {
          const art = new Articulation("a>").setPosition(
            ev.tupletGroupId && stemDir === 1 ? 4 : stemDir === 1 ? 3 : 4,
          );
          art.setStyle({ fillStyle: ink, strokeStyle: ink });
          sn.addModifier(art);
        }
        sn.setStyle({ fillStyle: ink, strokeStyle: ink });
        if (ev.tupletGroupId && ev.tupletActual && ev.tupletNormal) {
          const b = tupletMap.get(ev.tupletGroupId) ?? {
            ns: [],
            a: ev.tupletActual,
            n: ev.tupletNormal,
          };
          b.ns.push(sn);
          tupletMap.set(ev.tupletGroupId, b);
        }
        notes.push(sn);
      }
      const tuplets: InstanceType<typeof Tuplet>[] = [];
      tupletMap.forEach((b) => {
        if (b.ns.length >= 2) {
          tuplets.push(new Tuplet(b.ns, { numNotes: b.a, notesOccupied: b.n }));
        }
      });
      return { notes, tuplets };
    };

    try {
      const up = makeNotes(bar.upperVoice, 1, false);
      const v1 = new Voice({
        numBeats: previewScore.timeSignature.beats,
        beatValue: previewScore.timeSignature.beatValue,
      }).setStrict(false);
      v1.addTickables(up.notes);
      const voices: InstanceType<typeof Voice>[] = [v1];

      let lo: ReturnType<typeof makeNotes> | null = null;
      let v2: InstanceType<typeof Voice> | null = null;
      if (bar.lowerVoice && bar.lowerVoice.length > 0) {
        lo = makeNotes(bar.lowerVoice, -1, true);
        v2 = new Voice({
          numBeats: previewScore.timeSignature.beats,
          beatValue: previewScore.timeSignature.beatValue,
        }).setStrict(false);
        v2.addTickables(lo.notes);
        voices.push(v2);
      }

      const b1 = Beam.generateBeams(up.notes, {
        stemDirection: 1,
        maintainStemDirections: true,
        beamRests: false,
      });
      const b2 = lo
        ? Beam.generateBeams(lo.notes, {
            stemDirection: -1,
            maintainStemDirections: true,
            beamRests: false,
          })
        : [];

      new Formatter()
        .joinVoices(voices)
        .format(voices, Math.max(100, barW - (bar.barIndex === 0 ? 82 : 24)));
      v1.draw(ctx, stave);
      if (v2) v2.draw(ctx, stave);
      for (const b of [...b1, ...b2]) {
        b.setStyle({ fillStyle: ink, strokeStyle: ink });
        b.setContext(ctx).draw();
      }
      for (const t of [...up.tuplets, ...(lo?.tuplets ?? [])]) {
        t.setContext(ctx).draw();
      }
    } catch {
      // Skip malformed bar preview safely
    }

    curX += barW;
  }

  const svg = host.querySelector("svg");
  if (svg) {
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.style.width = "100%";
    svg.style.height = "auto";
    svg.style.maxHeight = previewScore.mode === "kit" ? "148px" : "104px";
  }
}

function formatVerdictLabel(verdict: NoteVerdictKind): string {
  switch (verdict) {
    case "perfect":
      return "Perfect";
    case "early":
      return "Early";
    case "late":
      return "Late";
    case "wrong-hand":
      return "Wrong hand";
    case "wrong-piece":
      return "Wrong drum";
    case "miss":
      return "Miss";
  }
}

function formatDynamicCue(dynamicVerdict?: DynamicVerdictKind): string {
  if (dynamicVerdict === "too-soft") return " · Too soft";
  if (dynamicVerdict === "too-loud") return " · Too loud";
  return "";
}

function LiveFeedbackPill({
  liveFeedback,
  playheadVisualX,
  effectiveTheme,
}: {
  liveFeedback: LiveFeedbackBanner;
  playheadVisualX: number;
  effectiveTheme: "dark" | "light";
}) {
  const hasDynamicIssue =
    liveFeedback.dynamicVerdict === "too-soft" || liveFeedback.dynamicVerdict === "too-loud";
  const color =
    hasDynamicIssue && liveFeedback.verdict === "perfect"
      ? verdictHex("late", effectiveTheme)
      : verdictHex(liveFeedback.verdict, effectiveTheme);
  const offsetText =
    liveFeedback.offsetMs !== null
      ? ` ${liveFeedback.offsetMs >= 0 ? "+" : ""}${liveFeedback.offsetMs}ms`
      : "";
  const dynamicText = formatDynamicCue(liveFeedback.dynamicVerdict);

  return (
    <div
      className={cn(
        "pointer-events-none absolute top-2.5 z-20 max-w-[calc(100%-24px)] -translate-x-1/2 truncate whitespace-nowrap rounded-full px-3 py-1 tabular-nums",
        typeClass("caption"),
      )}
      style={{
        left: `${playheadVisualX}px`,
        backgroundColor: `color-mix(in oklab, ${color} 14%, var(--surface-3))`,
        color,
        border: `1.5px solid ${color}`,
        fontVariationSettings: fontWeights.semibold,
      }}
    >
      {liveFeedback.labelOverride ?? formatVerdictLabel(liveFeedback.verdict)}
      {offsetText}
      {dynamicText}
    </div>
  );
}

function StagePlayheadOverlay({
  hideNotation,
  isCompact,
  isPlaying,
  playheadVisualX,
  countInText,
  liveFeedback,
  effectiveTheme,
}: {
  hideNotation: boolean;
  isCompact: boolean;
  isPlaying: boolean;
  playheadVisualX: number;
  countInText: string | null;
  liveFeedback?: LiveFeedbackBanner | null;
  effectiveTheme: "dark" | "light";
}) {
  const playheadStyle = {
    top: isCompact ? "52px" : "76px",
    left: `${playheadVisualX}px`,
    backgroundColor: "var(--fluid-accent)",
    opacity: isPlaying ? 1 : 0.7,
  };

  return (
    <>
      {!hideNotation ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-5 z-10 w-[3px] rounded-full transition-opacity duration-150 ease-[var(--ease-out)] motion-reduce:transition-none"
          style={playheadStyle}
        />
      ) : null}

      {countInText ? (
        <div
          className={cn(
            "pointer-events-none absolute top-2.5 z-20 max-w-[calc(100%-24px)] -translate-x-1/2 truncate whitespace-nowrap rounded-full bg-foreground px-3 py-1 tabular-nums text-background",
            typeClass("caption"),
          )}
          style={{
            left: `${playheadVisualX}px`,
            fontVariationSettings: fontWeights.semibold,
          }}
        >
          {countInText}
        </div>
      ) : liveFeedback ? (
        <LiveFeedbackPill
          liveFeedback={liveFeedback}
          playheadVisualX={playheadVisualX}
          effectiveTheme={effectiveTheme}
        />
      ) : null}
    </>
  );
}

function paintSvgNoteColor(el: SVGElement, color: string): void {
  el.querySelectorAll("path, rect, ellipse, circle").forEach((node) => {
    (node as SVGElement).style.fill = color;
    (node as SVGElement).style.stroke = color;
  });
}

function updateTrackPosition(params: {
  beat: number | null;
  continuousLoop: boolean;
  track: HTMLDivElement | null;
  idleVisualX: number | null;
  anchors: readonly PlayheadAnchor[];
  playheadX: number;
  scale: number;
  totalScoreBeats: number;
}): { activeCycle: 0 | 1; cycleCount: number } {
  const {
    beat,
    continuousLoop,
    track,
    idleVisualX,
    anchors,
    playheadX,
    scale,
    totalScoreBeats,
  } = params;
  const mapped = mapContinuousLoopBeat(beat, totalScoreBeats, continuousLoop);
  if (track) {
    const targetVisualX =
      beat === null && idleVisualX !== null
        ? idleVisualX
        : interpolatePlayheadX(
            mapped.renderBeat,
            anchors,
            LOGICAL_PX_PER_BEAT * scale,
            playheadX + 60,
          );
    track.style.transform = `translate3d(${-(targetVisualX - playheadX)}px, 0, 0)`;
  }
  return { activeCycle: mapped.activeCycle, cycleCount: mapped.cycleCount };
}

function NotationStageFooter({
  isPlaying,
  idlePrompt,
  liveStatusPrompt,
}: {
  isPlaying: boolean;
  idlePrompt?: React.ReactNode;
  liveStatusPrompt?: React.ReactNode;
}) {
  if (!idlePrompt && !liveStatusPrompt) return null;
  const content = isPlaying ? (liveStatusPrompt ?? idlePrompt) : idlePrompt;
  return (
    <div
      className={cn(
        "flex h-10 items-center justify-center overflow-hidden border-t border-border/60 bg-hover px-3 text-center text-muted-foreground sm:px-4",
        typeClass("caption"),
      )}
    >
      {content}
    </div>
  );
}

function NotationStageViewport({
  hideNotation,
  isCompact,
  isPlaying,
  stageLoading,
  visualHeight,
  visualWidth,
  playheadVisualX,
  countInText,
  liveFeedback,
  effectiveTheme,
  trackRef,
  vexHostRef,
}: {
  hideNotation: boolean;
  isCompact: boolean;
  isPlaying: boolean;
  stageLoading: boolean;
  visualHeight: number;
  visualWidth: number;
  playheadVisualX: number;
  countInText: string | null;
  liveFeedback?: LiveFeedbackBanner | null;
  effectiveTheme: "dark" | "light";
  trackRef: React.RefObject<HTMLDivElement | null>;
  vexHostRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="relative overflow-hidden" style={{ minHeight: visualHeight + 8 }}>
      <StagePlayheadOverlay
        hideNotation={hideNotation}
        isCompact={isCompact}
        isPlaying={isPlaying}
        playheadVisualX={playheadVisualX}
        countInText={countInText}
        liveFeedback={liveFeedback}
        effectiveTheme={effectiveTheme}
      />

      {stageLoading ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex flex-col justify-center gap-3 px-8"
        >
          <div className="h-px w-full bg-border/70" />
          <div className="h-px w-full bg-border/70" />
          <div className="h-px w-full bg-border/70" />
        </div>
      ) : null}

      {hideNotation ? (
        <div
          className="flex items-center justify-center px-6 text-center"
          style={{ minHeight: visualHeight + 8 }}
        >
          <p
            className={cn(typeClass("title"), "text-muted-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            Notation hidden
          </p>
        </div>
      ) : (
        <div
          ref={trackRef}
          className="relative py-1"
          style={{
            width: `${visualWidth}px`,
            willChange: isPlaying ? "transform" : undefined,
          }}
        >
          <div ref={vexHostRef} className="relative z-0" />
        </div>
      )}
    </div>
  );
}

export function NotationStage({
  ref,
  score,
  bpm,
  showBeginnerOverlay,
  showStickingLabels,
  showCountSyllables,
  evaluations,
  liveFeedback,
  hideNotation = false,
  isPlaying = false,
  continuousLoop = false,
  idlePrompt,
  liveStatusPrompt,
  theme,
}: NotationStageProps) {
  const shape = useShape();
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderedStageKey, setRenderedStageKey] = useState<string | null>(null);
  const [countInText, setCountInText] = useState<string | null>(null);
  const [isCompact, setIsCompact] = useState(false);

  useEffect(() => {
    const updateViewport = () => setIsCompact(window.innerWidth < 640);
    updateViewport();
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  const effectiveTheme = resolveDomTheme(theme);
  const scale = isCompact ? MOBILE_SCALE : DESKTOP_SCALE;
  const playheadVisualX = isCompact ? MOBILE_PLAYHEAD_X : DESKTOP_PLAYHEAD_X;

  const vexHostRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const anchorsRef = useRef<PlayheadAnchor[]>([]);
  const cycleNoteElementsRef = useRef<Map<string, SVGElement>[]>([]);
  const cycleOneVerdictsRef = useRef<Map<string, NoteVerdictKind>>(new Map());
  const defaultNoteColorRef = useRef<Map<string, string>>(new Map());
  const currentBeatRef = useRef<number | null>(null);
  const activeCycleRef = useRef<0 | 1>(0);
  const lastLoopCycleCountRef = useRef<number>(0);
  const idleVisualXRef = useRef<number | null>(null);
  const playheadXRef = useRef(playheadVisualX);
  const scaleRef = useRef(scale);

  const barBeats = beatsPerMeasure(score.timeSignature);
  const totalScoreBeats = totalBeats(score);
  const logicalBarWidth = Math.max(300, Math.round(barBeats * LOGICAL_PX_PER_BEAT));
  const renderedCycleCount = continuousLoop
    ? computeContinuousCycleCount(score.bars, logicalBarWidth, scale)
    : 1;
  const logicalStartX = Math.round(DESKTOP_PLAYHEAD_X / DESKTOP_SCALE);
  const logicalWidth = logicalStartX + score.bars * renderedCycleCount * logicalBarWidth + 240;
  const visualWidth = Math.ceil(logicalWidth * scale);
  const logicalHeight = score.mode === "kit" ? 228 : isCompact ? 180 : 194;
  const visualHeight = Math.ceil(logicalHeight * scale);

  const engravedBars = useMemo(() => engraveScoreBars(score), [score]);
  const evalMap = useMemo(
    () => new Map((evaluations ?? []).map((ev) => [ev.noteId, ev])),
    [evaluations],
  );

  const resetCycleColors = (cycleIdx: number) => {
    const fallbackInk = effectiveTheme === "dark" ? "#f1f5f9" : "#111827";
    const cycleMap = cycleNoteElementsRef.current[cycleIdx];
    cycleMap?.forEach((el, noteId) => {
      paintSvgNoteColor(el, defaultNoteColorRef.current.get(noteId) ?? fallbackInk);
    });
  };

  const handOffCycleOneToZero = () => {
    resetCycleColors(0);
    const cycleZeroMap = cycleNoteElementsRef.current[0];
    cycleOneVerdictsRef.current.forEach((verdict, noteId) => {
      const el = cycleZeroMap?.get(noteId);
      if (el) paintSvgNoteColor(el, verdictHex(verdict, effectiveTheme));
    });
    cycleOneVerdictsRef.current.clear();
    resetCycleColors(1);
  };

  const applyBeatPosition = (beat: number | null) => {
    currentBeatRef.current = beat;
    const { activeCycle, cycleCount } = updateTrackPosition({
      beat,
      continuousLoop,
      track: trackRef.current,
      idleVisualX: idleVisualXRef.current,
      anchors: anchorsRef.current,
      playheadX: playheadXRef.current,
      scale: scaleRef.current,
      totalScoreBeats,
    });
    if (continuousLoop && beat !== null && cycleCount > lastLoopCycleCountRef.current) {
      if (cycleCount >= 2) {
        handOffCycleOneToZero();
      }
      lastLoopCycleCountRef.current = cycleCount;
    } else if (beat === null || cycleCount === 0) {
      lastLoopCycleCountRef.current = 0;
    }
    activeCycleRef.current = activeCycle;
  };

  useEffect(() => {
    playheadXRef.current = playheadVisualX;
    scaleRef.current = scale;
    applyBeatPosition(currentBeatRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playheadVisualX, scale, continuousLoop]);

  useImperativeHandle(
    ref,
    () => ({
      setBeat: (beat: number | null, countInLabel?: string | null) => {
        applyBeatPosition(beat);
        const next = countInLabel ?? null;
        setCountInText((prev) => (prev === next ? prev : next));
      },
      markNoteVerdict: (noteId: string, verdict: NoteVerdictKind) => {
        const cycleIdx = activeCycleRef.current;
        const el = cycleNoteElementsRef.current[cycleIdx]?.get(noteId);
        if (el) paintSvgNoteColor(el, verdictHex(verdict, effectiveTheme));
        if (cycleIdx === 1) cycleOneVerdictsRef.current.set(noteId, verdict);
      },
      resetLiveMarks: () => {
        cycleOneVerdictsRef.current.clear();
        lastLoopCycleCountRef.current = 0;
        activeCycleRef.current = 0;
        for (let i = 0; i < cycleNoteElementsRef.current.length; i += 1) {
          resetCycleColors(i);
        }
        setCountInText(null);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveTheme, totalScoreBeats, continuousLoop],
  );

  useEffect(() => {
    const host = vexHostRef.current;
    if (!host || hideNotation) return;
    let cancelled = false;

    void renderVexNotationStage({
      host,
      score,
      engravedBars,
      cycleCount: renderedCycleCount,
      cycleBeats: totalScoreBeats,
      evalMap,
      bpm,
      effectiveTheme,
      scale,
      logicalStartX,
      logicalBarWidth,
      visualWidth,
      visualHeight,
      showBeginnerOverlay,
      showStickingLabels,
      showCountSyllables,
    })
      .then((out) => {
        if (cancelled) return;
        setRenderError(out.error);
        setRenderedStageKey(`${score.id}-${renderedCycleCount}`);
        anchorsRef.current = out.anchors;
        idleVisualXRef.current = out.idleVisualX;
        cycleNoteElementsRef.current = out.cycleNoteElements;
        cycleOneVerdictsRef.current.clear();
        defaultNoteColorRef.current = out.defaultNoteColors;
        applyBeatPosition(isPlaying ? currentBeatRef.current : null);
      })
      .catch((err) => {
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : "Unable to load VexFlow renderer");
        }
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    bpm,
    effectiveTheme,
    engravedBars,
    evalMap,
    hideNotation,
    logicalBarWidth,
    logicalHeight,
    logicalStartX,
    renderedCycleCount,
    scale,
    score,
    showBeginnerOverlay,
    showCountSyllables,
    showStickingLabels,
    totalScoreBeats,
    visualHeight,
    visualWidth,
  ]);

  const stageLoading = !hideNotation && renderedStageKey !== `${score.id}-${renderedCycleCount}`;

  return (
    <div
      className={cn(
        "relative isolate overflow-hidden border border-border bg-surface-3 select-none",
        shape.container,
      )}
    >
      {renderError ? (
        <div
          className={cn("border-b border-border/60 px-4 py-2", typeClass("caption"))}
          style={{ backgroundColor: "var(--sf-late-soft)", color: "var(--sf-late)" }}
        >
          Notation notice: {renderError}
        </div>
      ) : null}

      <NotationStageViewport
        hideNotation={hideNotation}
        isCompact={isCompact}
        isPlaying={isPlaying}
        stageLoading={stageLoading}
        visualHeight={visualHeight}
        visualWidth={visualWidth}
        playheadVisualX={playheadVisualX}
        countInText={countInText}
        liveFeedback={liveFeedback}
        effectiveTheme={effectiveTheme}
        trackRef={trackRef}
        vexHostRef={vexHostRef}
      />

      <NotationStageFooter
        isPlaying={isPlaying}
        idlePrompt={idlePrompt}
        liveStatusPrompt={liveStatusPrompt}
      />
    </div>
  );
}

export function NotationPreview({
  score,
  maxBars = 2,
  inkColorOverride,
  theme = "light",
}: {
  score: DrumScore;
  maxBars?: number;
  inkColorOverride?: string;
  theme?: "dark" | "light";
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const previewScore = useMemo(() => {
    const barBeats = beatsPerMeasure(score.timeSignature);
    const bars = Math.min(score.bars, maxBars);
    const maxBeat = bars * barBeats;
    return {
      ...score,
      bars,
      notes: score.notes.filter((n) => n.beat < maxBeat - 1e-4),
    };
  }, [maxBars, score]);

  const engravedBars = useMemo(() => engraveScoreBars(previewScore), [previewScore]);
  const previewKey = `${previewScore.id}-${previewScore.bars}-${previewScore.notes.length}-${theme}`;
  const [renderedKey, setRenderedKey] = useState<string | null>(null);
  const previewHeight = previewScore.mode === "kit" ? 148 : 104;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      void renderVexNotationPreview(
        host,
        previewScore,
        engravedBars,
        inkColorOverride,
        theme,
        () => cancelled,
      )
        .then(() => {
          if (!cancelled) setRenderedKey(previewKey);
        })
        .catch(() => undefined);
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [engravedBars, inkColorOverride, previewKey, previewScore, theme]);

  return (
    <div
      className="relative flex w-full items-center overflow-hidden"
      style={{ minHeight: previewHeight }}
    >
      {renderedKey !== previewKey ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex flex-col justify-center gap-2.5 px-4"
        >
          <div className="h-px w-full bg-border/60" />
          <div className="h-px w-full bg-border/60" />
          <div className="h-px w-full bg-border/60" />
        </div>
      ) : null}
      <div ref={hostRef} className="flex w-full items-center overflow-hidden" />
    </div>
  );
}
