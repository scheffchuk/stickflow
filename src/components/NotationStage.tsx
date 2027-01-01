import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import {
  engraveScoreBars,
  interpolatePlayheadX,
  type EngravedEvent,
  type PlayheadAnchor,
} from "@/domain/engraving";
import type { NoteEvaluation, NoteVerdictKind } from "@/domain/grader";
import {
  beatsPerMeasure,
  DRUM_PIECES,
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
  idlePrompt?: string;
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
      return theme === "dark" ? "#4ade80" : "#16a34a";
    case "early":
      return theme === "dark" ? "#38bdf8" : "#0284c7";
    case "late":
      return theme === "dark" ? "#fb923c" : "#d97706";
    case "wrong-hand":
    case "wrong-piece":
    case "miss":
      return theme === "dark" ? "#f87171" : "#dc2626";
  }
}

function stickingHex(hand: "R" | "L", theme: "dark" | "light"): string {
  if (hand === "L") return theme === "dark" ? "#38bdf8" : "#0284c7";
  return theme === "dark" ? "#f7c100" : "#b45309";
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
  idlePrompt,
  theme,
}: NotationStageProps) {
  const [renderError, setRenderError] = useState<string | null>(null);
  const [countInText, setCountInText] = useState<string | null>(null);
  const [isCompact, setIsCompact] = useState(false);

  useEffect(() => {
    const updateViewport = () => {
      setIsCompact(window.innerWidth < 640);
    };
    updateViewport();
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  // Keep effectiveTheme aligned with pre-paint DOM attribute before store hydrates
  const effectiveTheme: "dark" | "light" =
    typeof document !== "undefined" &&
    (document.documentElement.dataset.theme === "dark" ||
      document.documentElement.dataset.theme === "light")
      ? (document.documentElement.dataset.theme as "dark" | "light")
      : theme;

  const scale = isCompact ? MOBILE_SCALE : DESKTOP_SCALE;
  const playheadVisualX = isCompact ? MOBILE_PLAYHEAD_X : DESKTOP_PLAYHEAD_X;

  const vexHostRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const anchorsRef = useRef<PlayheadAnchor[]>([]);
  const noteElementsRef = useRef<Map<string, SVGElement>>(new Map());
  const defaultNoteColorRef = useRef<Map<string, string>>(new Map());
  const currentBeatRef = useRef<number | null>(null);
  const idleVisualXRef = useRef<number | null>(null);
  const playheadXRef = useRef(playheadVisualX);
  const scaleRef = useRef(scale);

  const barBeats = beatsPerMeasure(score.timeSignature);
  const totalScoreBeats = totalBeats(score);
  const logicalBarWidth = Math.max(300, Math.round(barBeats * LOGICAL_PX_PER_BEAT));
  const logicalStartX = Math.round(DESKTOP_PLAYHEAD_X / DESKTOP_SCALE);
  const logicalWidth = logicalStartX + score.bars * logicalBarWidth + 240;
  const visualWidth = Math.ceil(logicalWidth * scale);
  const logicalHeight = score.mode === "kit" ? 228 : 194;
  const visualHeight = Math.ceil(logicalHeight * scale);

  const engravedBars = useMemo(() => engraveScoreBars(score), [score]);

  const evalMap = useMemo(() => {
    const m = new Map<string, NoteEvaluation>();
    for (const ev of evaluations ?? []) {
      m.set(ev.noteId, ev);
    }
    return m;
  }, [evaluations]);

  const applyBeatPosition = (beat: number | null) => {
    currentBeatRef.current = beat;
    const phX = playheadXRef.current;
    const curScale = scaleRef.current;
    const track = trackRef.current;
    if (track) {
      const targetVisualX =
        beat === null && idleVisualXRef.current !== null
          ? idleVisualXRef.current
          : interpolatePlayheadX(
              beat ?? 0,
              anchorsRef.current,
              LOGICAL_PX_PER_BEAT * curScale,
              phX + 60,
            );
      const offsetPx = targetVisualX - phX;
      track.style.transform = `translate3d(${-offsetPx}px, 0, 0)`;
    }
    const progressEl = progressBarRef.current;
    if (progressEl) {
      const pct =
        beat === null
          ? 0
          : Math.max(0, Math.min(100, (Math.max(0, beat) / Math.max(1, totalScoreBeats)) * 100));
      progressEl.style.width = `${pct}%`;
    }
  };

  useEffect(() => {
    playheadXRef.current = playheadVisualX;
    scaleRef.current = scale;
    applyBeatPosition(currentBeatRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playheadVisualX, scale]);

  useImperativeHandle(
    ref,
    () => ({
      setBeat: (beat: number | null, countInLabel?: string | null) => {
        applyBeatPosition(beat);
        setCountInText((prev) => {
          const next = countInLabel ?? null;
          return prev === next ? prev : next;
        });
      },
      markNoteVerdict: (noteId: string, verdict: NoteVerdictKind) => {
        const el = noteElementsRef.current.get(noteId);
        if (!el) return;
        const color = verdictHex(verdict, effectiveTheme);
        el.querySelectorAll("path, rect, ellipse, circle").forEach((node) => {
          (node as SVGElement).style.fill = color;
          (node as SVGElement).style.stroke = color;
        });
      },
      resetLiveMarks: () => {
        noteElementsRef.current.forEach((el, noteId) => {
          const base =
            defaultNoteColorRef.current.get(noteId) ??
            (effectiveTheme === "dark" ? "#f1f5f9" : "#111827");
          el.querySelectorAll("path, rect, ellipse, circle").forEach((node) => {
            (node as SVGElement).style.fill = base;
            (node as SVGElement).style.stroke = base;
          });
        });
        setCountInText(null);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveTheme, totalScoreBeats],
  );

  useEffect(() => {
    const host = vexHostRef.current;
    if (!host || hideNotation) return;
    let cancelled = false;

    void loadVexWithFonts()
      .then(
        ({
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
        }) => {
          if (cancelled) return;
          host.innerHTML = "";
          setRenderError(null);
          noteElementsRef.current.clear();
          defaultNoteColorRef.current.clear();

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
          const svgDomMap: {
            noteIds: string[];
            color: string;
            staveNote: InstanceType<typeof StaveNote>;
          }[] = [];

          const buildVexTickables = (
            events: readonly EngravedEvent[],
            stemDir: 1 | -1,
            voiceType: "snare" | "hands" | "feet",
            barStartBeat: number,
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
                const restNote = new StaveNote({
                  keys: [restKey],
                  duration: `${ev.vexDuration}r`,
                });
                if (ev.dotted) {
                  Dot.buildAndAttach([restNote], { all: true });
                }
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

              const staveNote = new StaveNote({
                keys,
                duration: ev.vexDuration,
                stemDirection: stemDir,
              });

              if (ev.dotted) {
                Dot.buildAndAttach([staveNote], { all: true });
              }

              const evVerdict = chord.map((c) => evalMap.get(c.id)).find(Boolean);
              const noteColor = evVerdict
                ? verdictHex(evVerdict.verdict, effectiveTheme)
                : showBeginnerOverlay
                  ? voiceType === "snare" && primary.hand
                    ? stickingHex(primary.hand, effectiveTheme)
                    : DRUM_PIECES[primary.piece].color
                  : inkColor;

              staveNote.setStyle({ fillStyle: noteColor, strokeStyle: noteColor });

              if (chord.some((c) => c.ghost)) {
                Parenthesis.buildAndAttach([staveNote]);
              }
              if (chord.some((c) => c.accent)) {
                // Place accent below notehead when inside a top-bracketed tuplet so '>' never collides with '3'
                const accentPos =
                  ev.tupletGroupId && stemDir === 1 ? 4 : stemDir === 1 ? 3 : 4;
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
                  .setFont("Nunito", 11, "800")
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
                  .setFont("Nunito", 11, "800")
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
                  .setFont("Nunito", 10, "700")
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
              svgDomMap.push({
                noteIds: chord.map((c) => c.id),
                color: noteColor,
                staveNote,
              });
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

          for (const bar of engravedBars) {
            const x = logicalStartX + bar.barIndex * logicalBarWidth;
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
            if (bar.barIndex === 0) {
              stave.addClef("percussion");
              stave.addTimeSignature(`${score.timeSignature.beats}/${score.timeSignature.beatValue}`);
              stave.setTempo({ duration: "q", bpm, dots: 0 }, score.mode === "kit" ? -46 : -38);
            }
            stave.setMeasure(bar.barIndex + 1);
            stave.setStyle({ strokeStyle: lineColor, fillStyle: inkColor });
            stave.setContext(context).draw();
            if (bar.barIndex === 0) {
              firstBarNoteStartVisualX = stave.getNoteStartX() * scale;
            }

            const upper = buildVexTickables(
              bar.upperVoice,
              1,
              score.mode === "snare" ? "snare" : "hands",
              bar.barStartBeat,
            );
            const lower = bar.lowerVoice
              ? buildVexTickables(bar.lowerVoice, -1, "feet", bar.barStartBeat)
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

              // Pass ALL tickables (including rests) with beamRests: false so beat grouping stays intact after rests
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

              const formatWidth = Math.max(
                140,
                logicalBarWidth - (bar.barIndex === 0 ? 94 : 30),
              );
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
                if (!measuredAnchorMap.has(key)) {
                  measuredAnchorMap.set(key, centerX);
                }
              }

              const barEndKey = Math.round((bar.barStartBeat + bar.barBeats) * 1000) / 1000;
              if (!measuredAnchorMap.has(barEndKey)) {
                measuredAnchorMap.set(barEndKey, stave.getNoteEndX() * scale);
              }
            } catch (err) {
              setRenderError(err instanceof Error ? err.message : "Unable to format bar notation");
            }
          }

          for (const item of svgDomMap) {
            const svgEl = item.staveNote.getSVGElement();
            if (!svgEl) continue;
            for (const nid of item.noteIds) {
              noteElementsRef.current.set(nid, svgEl);
              defaultNoteColorRef.current.set(nid, item.color);
            }
          }

          anchorsRef.current = [...measuredAnchorMap.entries()]
            .sort((a, b) => a[0] - b[0])
            .map(([beat, x]) => ({ beat, x }));

          const firstAnchorX = anchorsRef.current[0]?.x ?? null;
          if (firstAnchorX !== null && firstBarNoteStartVisualX !== null) {
            // Sit cleanly in the open gutter between the 4/4 time signature and Beat 1
            idleVisualXRef.current = Math.max(
              firstBarNoteStartVisualX + 4 * scale,
              firstAnchorX - 18 * scale,
            );
          } else if (firstAnchorX !== null) {
            idleVisualXRef.current = firstAnchorX - 18 * scale;
          } else {
            idleVisualXRef.current = null;
          }

          applyBeatPosition(isPlaying ? currentBeatRef.current : null);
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
    scale,
    score.enforceSticking,
    score.mode,
    score.timeSignature.beatValue,
    score.timeSignature.beats,
    showBeginnerOverlay,
    showCountSyllables,
    showStickingLabels,
    visualHeight,
    visualWidth,
  ]);

  return (
    <div className="sf-sheet-stage relative overflow-hidden select-none">
      {renderError ? (
        <div
          className="px-4 py-2 text-xs font-semibold border-b border-[var(--sf-border-subtle)]"
          style={{ backgroundColor: "var(--sf-late-soft)", color: "var(--sf-late)" }}
        >
          Notation notice: {renderError}
        </div>
      ) : null}

      <div className="relative overflow-hidden" style={{ minHeight: visualHeight + 8 }}>
        {/* Fixed Playhead Bar — stays at exact playheadVisualX (no jump on Play) and clears tempo mark */}
        {!hideNotation ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-5 z-20 w-[4px] rounded-full transition-opacity"
            style={{
              top: isCompact ? "56px" : "76px",
              left: `${playheadVisualX}px`,
              backgroundColor: "var(--sf-accent)",
              opacity: isPlaying ? 0.95 : 0.65,
              boxShadow: isPlaying ? "0 0 12px var(--sf-accent)" : "none",
            }}
          />
        ) : null}

        {/* Count-in indicator above playhead */}
        {countInText ? (
          <div
            className="sf-animate-pop pointer-events-none absolute top-3 z-30 -translate-x-1/2 rounded-full px-3 py-1 text-xs font-extrabold tracking-wide shadow"
            style={{
              left: `${playheadVisualX}px`,
              backgroundColor: "var(--sf-accent)",
              color: "var(--sf-accent-ink)",
            }}
          >
            {countInText}
          </div>
        ) : null}

        {/* Live timing verdict pill right above playhead */}
        {liveFeedback && !countInText ? (
          <div
            key={liveFeedback.key}
            className="sf-animate-pop pointer-events-none absolute top-3 z-30 -translate-x-1/2 rounded-full px-3 py-1 text-xs font-extrabold uppercase tracking-wide shadow-sm"
            style={{
              left: `${playheadVisualX}px`,
              backgroundColor: `${verdictHex(liveFeedback.verdict, effectiveTheme)}1f`,
              color: verdictHex(liveFeedback.verdict, effectiveTheme),
              border: `1.5px solid ${verdictHex(liveFeedback.verdict, effectiveTheme)}`,
            }}
          >
            {liveFeedback.verdict.replace("-", " ")}
            {liveFeedback.offsetMs !== null
              ? ` ${liveFeedback.offsetMs >= 0 ? "+" : ""}${liveFeedback.offsetMs}ms`
              : ""}
          </div>
        ) : null}

        {/* Right-edge soft fade like Glisso */}
        {!hideNotation ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16"
            style={{
              background: `linear-gradient(90deg, transparent, var(--sf-score-fade))`,
            }}
          />
        ) : null}

        {hideNotation ? (
          <div
            className="flex flex-col items-center justify-center text-center px-6"
            style={{ minHeight: visualHeight + 8 }}
          >
            <p className="text-lg font-extrabold text-[var(--sf-text)]">
              Listen &amp; Echo Mode — Notation Hidden
            </p>
            <p className="text-sm text-[var(--sf-muted)] mt-1 max-w-md">
              Listen carefully to the phrase, then tap it back by ear when it&apos;s your turn.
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

      {idlePrompt && !isPlaying ? (
        <div className="flex items-center justify-center py-2 px-4 border-t border-[var(--sf-border-subtle)] bg-[var(--sf-surface-2)]/55 text-xs font-bold text-[var(--sf-muted)] text-center">
          {idlePrompt}
        </div>
      ) : null}

      {/* Subtle bottom progress bar */}
      <div className="h-1.5 w-full bg-[var(--sf-surface-2)]">
        <div
          ref={progressBarRef}
          className="h-full bg-[var(--sf-accent)]"
          style={{ width: "0%" }}
        />
      </div>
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

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;

    void loadVexWithFonts().then(
      ({
        Articulation,
        Beam,
        Dot,
        Formatter,
        Renderer,
        Stave,
        StaveNote,
        Tuplet,
        Voice,
      }) => {
        if (cancelled) return;
        host.innerHTML = "";

        const resolvedTheme =
          typeof document !== "undefined" &&
          (document.documentElement.dataset.theme === "dark" ||
            document.documentElement.dataset.theme === "light")
            ? (document.documentElement.dataset.theme as "dark" | "light")
            : theme;
        const ink = inkColorOverride ?? (resolvedTheme === "dark" ? "#f1f5f9" : "#111827");

        // Dynamic bar widths proportional to event density so 16ths never crowd barlines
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
      },
    );

    return () => {
      cancelled = true;
    };
  }, [engravedBars, inkColorOverride, previewScore, theme]);

  return <div ref={hostRef} className="w-full overflow-hidden flex items-center" />;
}
