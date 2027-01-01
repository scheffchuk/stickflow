import { useEffect, useMemo, useRef, useState } from "react";
import type { NoteEvaluation, NoteVerdictKind } from "@/domain/grader";
import {
  beatsPerMeasure,
  DRUM_PIECES,
  KIT_LANES,
  totalBeats,
  type DrumNote,
  type DrumScore,
} from "@/domain/score";

export interface LiveFeedbackBanner {
  verdict: NoteVerdictKind;
  offsetMs: number | null;
  pieceLabel: string;
  key: number;
}

interface BarLayoutSpan {
  startBeat: number;
  endBeat: number;
  startX: number;
  endX: number;
}

interface NotationStageProps {
  score: DrumScore;
  currentBeat: number;
  showBeginnerOverlay: boolean;
  showStickingLabels: boolean;
  showCountSyllables: boolean;
  evaluations?: readonly NoteEvaluation[];
  liveFeedback?: LiveFeedbackBanner | null;
  hideNotation?: boolean;
  theme: "dark" | "light";
}

const PIXELS_PER_BEAT = 92;
const PLAYHEAD_X = 136;

function durationToVex(dur: number): string {
  if (dur >= 3.5) return "w";
  if (dur >= 1.75) return "h";
  if (dur >= 1.3) return "qd";
  if (dur >= 0.85) return "q";
  if (dur >= 0.65) return "8d";
  if (dur >= 0.36) return "8";
  if (dur >= 0.2) return "16";
  return "32";
}

function verdictColor(verdict: NoteVerdictKind): string {
  switch (verdict) {
    case "perfect":
      return "#22c55e";
    case "early":
      return "#38bdf8";
    case "late":
      return "#f97316";
    case "wrong-hand":
    case "wrong-piece":
    case "miss":
      return "#ef4444";
  }
}

function beatToLayoutX(
  beat: number,
  spans: readonly BarLayoutSpan[],
  barBeats: number,
  barWidth: number,
): number {
  if (spans.length === 0) return PLAYHEAD_X + beat * (barWidth / Math.max(1, barBeats));
  const first = spans[0]!;
  if (beat < 0) {
    const pxPerBeat = (first.endX - first.startX) / Math.max(1, first.endBeat - first.startBeat);
    return first.startX + beat * pxPerBeat;
  }
  for (const span of spans) {
    if (beat <= span.endBeat + 1e-4) {
      const ratio = Math.max(
        0,
        Math.min(1, (beat - span.startBeat) / Math.max(0.01, span.endBeat - span.startBeat)),
      );
      return span.startX + ratio * (span.endX - span.startX);
    }
  }
  const last = spans[spans.length - 1]!;
  const pxPerBeat = (last.endX - last.startX) / Math.max(1, last.endBeat - last.startBeat);
  return last.endX + (beat - last.endBeat) * pxPerBeat;
}

export function NotationStage({
  score,
  currentBeat,
  showBeginnerOverlay,
  showStickingLabels,
  showCountSyllables,
  evaluations,
  liveFeedback,
  hideNotation = false,
  theme,
}: NotationStageProps) {
  const [noteXMap, setNoteXMap] = useState<Record<string, number>>({});
  const [barSpans, setBarSpans] = useState<BarLayoutSpan[]>([]);
  const [renderError, setRenderError] = useState<string | null>(null);
  const vexHostRef = useRef<HTMLDivElement | null>(null);

  const barBeats = beatsPerMeasure(score.timeSignature);
  const totalScoreBeats = totalBeats(score);
  const barWidth = Math.max(260, Math.round(barBeats * PIXELS_PER_BEAT));
  const totalWidth = PLAYHEAD_X + score.bars * barWidth + 240;

  const evalMap = useMemo(() => {
    const m = new Map<string, NoteEvaluation>();
    for (const ev of evaluations ?? []) {
      m.set(ev.noteId, ev);
    }
    return m;
  }, [evaluations]);

  useEffect(() => {
    const host = vexHostRef.current;
    if (!host || hideNotation) return;
    let cancelled = false;

    void import("vexflow")
      .then(
        ({
          Annotation,
          Articulation,
          Beam,
          Formatter,
          GraceNote,
          GraceNoteGroup,
          Renderer,
          Stave,
          StaveNote,
          Voice,
        }) => {
          if (cancelled) return;
          host.innerHTML = "";
          setRenderError(null);

          const inkColor = theme === "dark" ? "#e5ebf5" : "#141821";
          const lineColor = theme === "dark" ? "#475569" : "#64748b";
          const stageHeight = score.mode === "kit" ? 196 : 158;

          const renderer = new Renderer(host, Renderer.Backends.SVG);
          renderer.resize(totalWidth, stageHeight);
          const context = renderer.getContext();
          context.setFillStyle(inkColor);
          context.setStrokeStyle(inkColor);

          const measuredX: Record<string, number> = {};
          const measuredSpans: BarLayoutSpan[] = [];

          for (let barIdx = 0; barIdx < score.bars; barIdx++) {
            const x = PLAYHEAD_X + barIdx * barWidth;
            const y = score.mode === "kit" ? 36 : 24;
            const stave = new Stave(x, y, barWidth);
            if (score.mode === "snare") {
              stave.setConfigForLines([
                { visible: false },
                { visible: false },
                { visible: true },
                { visible: false },
                { visible: false },
              ]);
            }
            if (barIdx === 0) {
              stave.addClef("percussion");
              stave.addTimeSignature(`${score.timeSignature.beats}/${score.timeSignature.beatValue}`);
            }
            stave.setStyle({ strokeStyle: lineColor, fillStyle: lineColor });
            stave.setContext(context).draw();

            const barStart = barIdx * barBeats;
            const barEnd = barStart + barBeats;
            measuredSpans.push({
              startBeat: barStart,
              endBeat: barEnd,
              startX: stave.getNoteStartX() + 10,
              endX: stave.getNoteEndX(),
            });

            const barNotes = score.notes.filter(
              (n) => n.beat >= barStart - 1e-4 && n.beat < barEnd - 1e-4,
            );

            const grouped = new Map<number, DrumNote[]>();
            for (const n of barNotes) {
              const key = Math.round((n.beat - barStart) * 1000) / 1000;
              const list = grouped.get(key) ?? [];
              list.push(n);
              grouped.set(key, list);
            }

            const sortedBeats = [...grouped.keys()].sort((a, b) => a - b);
            const vexNotes: InstanceType<typeof StaveNote>[] = [];
            const chordGroups: { vexNote: InstanceType<typeof StaveNote>; notes: DrumNote[] }[] = [];

            if (sortedBeats.length === 0) {
              const rest = new StaveNote({ keys: ["b/4"], duration: "wr" });
              rest.setStyle({ fillStyle: lineColor, strokeStyle: lineColor });
              vexNotes.push(rest);
            } else {
              let cursor = 0;
              for (let i = 0; i < sortedBeats.length; i++) {
                const beatOffset = sortedBeats[i]!;
                if (beatOffset - cursor >= 0.24) {
                  const gap = beatOffset - cursor;
                  const restDur = `${durationToVex(gap)}r`;
                  const restNote = new StaveNote({ keys: ["b/4"], duration: restDur });
                  restNote.setStyle({ fillStyle: lineColor, strokeStyle: lineColor });
                  vexNotes.push(restNote);
                }

                const chord = grouped.get(beatOffset) ?? [];
                const nextBeat = sortedBeats[i + 1] ?? barBeats;
                const slotDur = Math.max(
                  0.125,
                  Math.min(chord[0]?.duration ?? 0.5, nextBeat - beatOffset),
                );
                const keys =
                  score.mode === "snare"
                    ? ["b/4"]
                    : [...new Set(chord.map((c) => DRUM_PIECES[c.piece].vexKey))];
                const primary = chord[0]!;
                const staveNote = new StaveNote({
                  keys,
                  duration: durationToVex(slotDur),
                  stemDirection:
                    score.mode === "snare" ? 1 : DRUM_PIECES[primary.piece].stemDirection,
                });

                const ev = chord.map((c) => evalMap.get(c.id)).find(Boolean);
                const noteColor = ev
                  ? verdictColor(ev.verdict)
                  : showBeginnerOverlay
                    ? DRUM_PIECES[primary.piece].color
                    : inkColor;
                staveNote.setStyle({ fillStyle: noteColor, strokeStyle: noteColor });

                if (chord.some((c) => c.accent)) {
                  staveNote.addModifier(new Articulation("a>").setPosition(3));
                }
                if (primary.grace === "flam" || primary.grace === "drag") {
                  const count = primary.grace === "drag" ? 2 : 1;
                  const gNotes = Array.from(
                    { length: count },
                    () => new GraceNote({ keys: ["b/4"], duration: "16", slash: true }),
                  );
                  staveNote.addModifier(new GraceNoteGroup(gNotes, true).beamNotes());
                }
                if (showStickingLabels && primary.hand) {
                  const ann = new Annotation(primary.hand)
                    .setFont("Inter", 11, "700")
                    .setVerticalJustification(Annotation.VerticalJustify.BOTTOM);
                  staveNote.addModifier(ann);
                }
                if (showCountSyllables && primary.syllable) {
                  const ann = new Annotation(primary.syllable)
                    .setFont("Inter", 10, "500")
                    .setVerticalJustification(Annotation.VerticalJustify.TOP);
                  staveNote.addModifier(ann);
                }

                vexNotes.push(staveNote);
                chordGroups.push({ vexNote: staveNote, notes: chord });
                cursor = beatOffset + slotDur;
              }
            }

            try {
              const voice = new Voice({
                numBeats: score.timeSignature.beats,
                beatValue: score.timeSignature.beatValue,
              }).setStrict(false);
              voice.addTickables(vexNotes);

              const beams = Beam.generateBeams(vexNotes.filter((n) => !n.isRest()));
              new Formatter()
                .joinVoices([voice])
                .format([voice], Math.max(120, barWidth - (barIdx === 0 ? 78 : 26)));
              voice.draw(context, stave);
              for (const beam of beams) {
                beam.setStyle({ fillStyle: inkColor, strokeStyle: inkColor });
                beam.setContext(context).draw();
              }
              for (const g of chordGroups) {
                const absX = g.vexNote.getAbsoluteX();
                for (const dn of g.notes) {
                  measuredX[dn.id] = absX;
                }
              }
            } catch (err) {
              setRenderError(err instanceof Error ? err.message : "Unable to format bar notation");
            }
          }
          setNoteXMap(measuredX);
          setBarSpans(measuredSpans);
        },
      )
      .catch((err) => {
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : "Unable to load VexFlow renderer");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    score,
    barWidth,
    totalWidth,
    barBeats,
    theme,
    showBeginnerOverlay,
    showStickingLabels,
    showCountSyllables,
    evalMap,
    hideNotation,
  ]);

  const targetX = beatToLayoutX(currentBeat, barSpans, barBeats, barWidth);
  const scrollOffsetPx = Math.max(-PLAYHEAD_X + 20, targetX - PLAYHEAD_X);
  const progressPct = Math.max(0, Math.min(100, (currentBeat / Math.max(1, totalScoreBeats)) * 100));

  return (
    <div className="sf-score-stage relative overflow-hidden select-none">
      <div className="flex items-center justify-between px-4 py-2 border-b border-[var(--sf-border)] text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-[var(--sf-text)] truncate">{score.title}</span>
          {score.subtitle ? (
            <span className="text-[var(--sf-muted)] hidden sm:inline truncate">· {score.subtitle}</span>
          ) : null}
        </div>
        <div className="flex items-center gap-3 shrink-0 font-mono">
          {liveFeedback ? (
            <span
              key={liveFeedback.key}
              className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide"
              style={{
                backgroundColor: `${verdictColor(liveFeedback.verdict)}22`,
                color: verdictColor(liveFeedback.verdict),
                border: `1px solid ${verdictColor(liveFeedback.verdict)}66`,
              }}
            >
              {liveFeedback.verdict.replace("-", " ")}
              {liveFeedback.offsetMs !== null
                ? ` (${liveFeedback.offsetMs >= 0 ? "+" : ""}${liveFeedback.offsetMs}ms)`
                : ""}
            </span>
          ) : null}
          <span className="text-[var(--sf-muted)]">
            {score.timeSignature.beats}/{score.timeSignature.beatValue} · {score.bars} bars
          </span>
        </div>
      </div>

      {renderError ? (
        <div className="px-4 py-2 text-xs text-amber-300 bg-amber-500/10 border-b border-amber-500/30">
          Notation notice: {renderError}
        </div>
      ) : null}

      <div className="relative overflow-hidden" style={{ minHeight: score.mode === "kit" ? 210 : 172 }}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 z-20 w-[3px]"
          style={{
            left: `${PLAYHEAD_X}px`,
            background: "linear-gradient(180deg, transparent, var(--sf-accent), transparent)",
            boxShadow: "0 0 14px var(--sf-accent)",
          }}
        />

        {hideNotation ? (
          <div className="flex flex-col items-center justify-center h-44 text-center px-6">
            <p className="text-sm font-semibold text-[var(--sf-text)]">
              Listen &amp; Echo Mode — Notation Hidden
            </p>
            <p className="text-xs text-[var(--sf-muted)] mt-1">
              Absorb the phrase by ear, then play it back without guide audio.
            </p>
          </div>
        ) : (
          <div
            className="relative"
            style={{
              width: `${totalWidth}px`,
              transform: `translate3d(${-scrollOffsetPx}px, 0, 0)`,
            }}
          >
            <div ref={vexHostRef} className="relative z-0" />

            {showBeginnerOverlay ? (
              <div
                aria-hidden="true"
                className="pointer-events-none relative border-t border-[var(--sf-border)]/60 bg-[var(--sf-surface)]/40"
                style={{ height: score.mode === "kit" ? 56 : 34 }}
              >
                {score.notes.map((n) => {
                  const meta = DRUM_PIECES[n.piece];
                  const ev = evalMap.get(n.id);
                  const laneRatio =
                    score.mode === "snare"
                      ? 0.5
                      : Math.max(0, KIT_LANES.indexOf(n.piece)) / Math.max(1, KIT_LANES.length - 1);
                  const xPx =
                    noteXMap[n.id] ?? beatToLayoutX(n.beat, barSpans, barBeats, barWidth);
                  const color = ev ? verdictColor(ev.verdict) : meta.color;
                  return (
                    <span
                      key={n.id}
                      className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full text-[9px] font-bold flex items-center justify-center shadow"
                      style={{
                        left: `${xPx + 5}px`,
                        top: `${score.mode === "snare" ? 17 : 10 + laneRatio * 36}px`,
                        width: n.accent ? 20 : 17,
                        height: n.accent ? 20 : 17,
                        backgroundColor: color,
                        color: "#0b0d12",
                        opacity: n.ghost ? 0.55 : 0.95,
                      }}
                    >
                      {score.mode === "snare" ? (n.hand ?? "•") : meta.shortLabel}
                    </span>
                  );
                })}
              </div>
            ) : null}
          </div>
        )}
      </div>

      <div className="h-1 w-full bg-[var(--sf-surface-2)]">
        <div
          className="h-full bg-[var(--sf-accent)] transition-[width] duration-75"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}
