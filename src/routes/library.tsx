import { createFileRoute } from "@tanstack/react-router";
import { FileMusic, Play, Plus, Save, Trash2, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import { PracticeStage } from "@/components/PracticeStage";
import { StudioButton, StudioSegmented, StudioSlider } from "@/components/ui/primitives";
import { parseMidiDrumBuffer } from "@/domain/parsers/midiParser";
import { parseMusicXmlFileBuffer } from "@/domain/parsers/musicXmlParser";
import {
  beatsPerMeasure,
  DRUM_PIECES,
  getCountSyllable,
  type DrumNote,
  type DrumPiece,
  type DrumScore,
  type GraceType,
  type Hand,
  type ScoreMode,
  type TimeSignature,
} from "@/domain/score";
import { syncCustomScoreToConvex } from "@/lib/convexSync";
import {
  deleteLocalCustomScore,
  saveLocalCustomScore,
  useStickFlowStore,
} from "@/storage/progressStore";

export const Route = createFileRoute("/library")({
  component: LibraryEditorPage,
});

const EDITOR_ROWS: readonly DrumPiece[] = [
  "crash",
  "ride",
  "ride-bell",
  "hihat-open",
  "hihat-closed",
  "tom-high",
  "tom-mid",
  "snare",
  "snare-ghost",
  "snare-rimshot",
  "tom-floor",
  "kick",
  "hihat-pedal",
];

const SNARE_ONLY_ROWS: readonly DrumPiece[] = ["snare"];

const EDITOR_TIME_SIGS: readonly { key: string; value: TimeSignature }[] = [
  { key: "4/4", value: { beats: 4, beatValue: 4 } },
  { key: "3/4", value: { beats: 3, beatValue: 4 } },
  { key: "6/8", value: { beats: 6, beatValue: 8 } },
];

type StrokeBrush = "normal" | "accent" | "flam" | "drag";

interface GridCell {
  active: boolean;
  accent: boolean;
  grace?: GraceType;
  hand?: Hand;
}

function LibraryEditorPage() {
  const store = useStickFlowStore();
  const [title, setTitle] = useState("My Custom Groove");
  const [mode, setMode] = useState<ScoreMode>("kit");
  const [bpm, setBpm] = useState(96);
  const [bars, setBars] = useState<1 | 2>(1);
  const [tsKey, setTsKey] = useState("4/4");
  const [subdivision, setSubdivision] = useState<"16" | "8">("16");
  const [brush, setBrush] = useState<StrokeBrush>("normal");
  const [stickBrush, setStickBrush] = useState<Hand>("R");
  const [grid, setGrid] = useState<Record<string, GridCell>>(() => ({
    "hihat-closed:0": { active: true, accent: false },
    "hihat-closed:2": { active: true, accent: false },
    "hihat-closed:4": { active: true, accent: false },
    "hihat-closed:6": { active: true, accent: false },
    "hihat-closed:8": { active: true, accent: false },
    "hihat-closed:10": { active: true, accent: false },
    "hihat-closed:12": { active: true, accent: false },
    "hihat-closed:14": { active: true, accent: false },
    "kick:0": { active: true, accent: false },
    "kick:8": { active: true, accent: false },
    "kick:10": { active: true, accent: false },
    "snare:4": { active: true, accent: true },
    "snare:12": { active: true, accent: true },
  }));

  const [selectedPlayScore, setSelectedPlayScore] = useState<DrumScore | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const timeSignature =
    EDITOR_TIME_SIGS.find((t) => t.key === tsKey)?.value ?? EDITOR_TIME_SIGS[0]!.value;
  const stepBeats = subdivision === "16" ? 0.25 : 0.5;
  const stepsPerBar = Math.round(beatsPerMeasure(timeSignature) / stepBeats);
  const steps = bars * stepsPerBar;
  const rows: readonly DrumPiece[] = mode === "snare" ? SNARE_ONLY_ROWS : EDITOR_ROWS;

  const editorScore = useMemo((): DrumScore => {
    const notes: DrumNote[] = [];
    let idx = 0;
    const barBeats = beatsPerMeasure(timeSignature);
    for (let step = 0; step < steps; step++) {
      const beat = Number((step * stepBeats).toFixed(4));
      for (const piece of rows) {
        const cell = grid[`${piece}:${step}`];
        if (!cell?.active) continue;
        const isFootPiece = piece === "kick" || piece === "hihat-pedal";
        notes.push({
          id: `ed-${idx++}`,
          beat,
          duration: stepBeats,
          piece,
          hand: isFootPiece
            ? undefined
            : (cell.hand ?? (mode === "snare" ? (step % 2 === 0 ? "R" : "L") : undefined)),
          accent: cell.accent,
          ghost: piece === "snare-ghost",
          grace: cell.grace,
          syllable: getCountSyllable(beat % barBeats),
        });
      }
    }
    return {
      id: `custom-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${mode}-${tsKey}-${subdivision}-${bars}b`,
      title: title.trim() || "Custom Groove",
      subtitle: `Custom Editor · ${tsKey} · ${bars} bar${bars > 1 ? "s" : ""} · ${bpm} BPM`,
      mode,
      timeSignature,
      bars,
      bpm,
      enforceSticking: mode === "snare",
      notes,
      tags: ["custom"],
    };
  }, [bars, bpm, grid, mode, rows, stepBeats, steps, subdivision, timeSignature, title, tsKey]);

  const toggleCell = (piece: DrumPiece, step: number) => {
    const key = `${piece}:${step}`;
    setGrid((prev) => {
      const curr = prev[key];
      const nextActive = !curr?.active;
      const grace: GraceType | undefined =
        brush === "flam" || brush === "drag" ? brush : undefined;
      if (nextActive) {
        getDrumAudioEngine().triggerPiece(piece, {
          velocity: brush === "accent" ? 118 : piece === "snare-ghost" ? 42 : 92,
          grace,
        });
      }
      const isFootPiece = piece === "kick" || piece === "hihat-pedal";
      return {
        ...prev,
        [key]: {
          active: nextActive,
          accent: brush === "accent",
          grace,
          hand: isFootPiece ? undefined : stickBrush,
        },
      };
    });
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportError(null);
    setImportSuccess(null);

    try {
      const buffer = await file.arrayBuffer();
      const lower = file.name.toLowerCase();
      let parsed: DrumScore;
      let source: "midi" | "musicxml";

      if (lower.endsWith(".mid") || lower.endsWith(".midi")) {
        parsed = parseMidiDrumBuffer(buffer, file.name);
        source = "midi";
      } else if (
        lower.endsWith(".xml") ||
        lower.endsWith(".musicxml") ||
        lower.endsWith(".mxl")
      ) {
        parsed = await parseMusicXmlFileBuffer(buffer, file.name);
        source = "musicxml";
      } else {
        throw new Error("Unsupported file type. Choose a .mid, .xml, .musicxml, or .mxl file.");
      }

      saveLocalCustomScore(parsed, source);
      void syncCustomScoreToConvex(parsed, source).catch(() => undefined);
      setSelectedPlayScore(parsed);
      setImportSuccess(
        `Imported "${parsed.title}" (${parsed.bars} bars, ${parsed.notes.length} notes)!`,
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Failed to import score");
    }
  };

  const activeStageScore = selectedPlayScore ?? editorScore;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[var(--sf-text)]">
            Groove Grid Editor &amp; Score Import
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            Build custom drum kit grooves or snare exercises, or import MIDI (
            <code className="font-mono text-xs">.mid</code>) and MusicXML (
            <code className="font-mono text-xs">.xml</code> /{" "}
            <code className="font-mono text-xs">.mxl</code>) percussion transcriptions.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--sf-accent)] text-[var(--sf-accent-ink)] text-sm font-semibold cursor-pointer hover:brightness-110 transition">
          <Upload className="h-4 w-4" />
          Import .MID / .XML / .MXL
          <input
            type="file"
            accept=".mid,.midi,.xml,.musicxml,.mxl"
            onChange={(e) => void handleFileImport(e)}
            className="hidden"
          />
        </label>
      </div>

      {importError ? (
        <div className="rounded-xl bg-red-500/10 border border-red-500/40 px-4 py-3 text-xs text-red-300">
          {importError}
        </div>
      ) : null}
      {importSuccess ? (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/40 px-4 py-3 text-xs text-emerald-300">
          {importSuccess}
        </div>
      ) : null}

      <section className="sf-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              aria-label="Pattern title"
              className="rounded-lg bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-3 py-1.5 text-sm font-semibold w-48"
            />
            <StudioSegmented
              ariaLabel="Editor mode"
              value={mode}
              onValueChange={setMode}
              options={[
                { value: "kit", label: "Full Kit" },
                { value: "snare", label: "Snare / Pad" },
              ]}
            />
            <StudioSegmented
              ariaLabel="Editor time signature"
              value={tsKey}
              onValueChange={setTsKey}
              options={EDITOR_TIME_SIGS.map((t) => ({ value: t.key, label: t.key }))}
            />
            <StudioSegmented
              ariaLabel="Grid subdivision"
              value={subdivision}
              onValueChange={setSubdivision}
              options={[
                { value: "16", label: "16ths" },
                { value: "8", label: "8ths" },
              ]}
            />
            <StudioSegmented
              ariaLabel="Editor bar count"
              value={String(bars)}
              onValueChange={(v) => setBars(Number(v) as 1 | 2)}
              options={[
                { value: "1", label: "1 Bar" },
                { value: "2", label: "2 Bars" },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StudioSegmented<StrokeBrush>
              ariaLabel="Stroke articulation brush"
              value={brush}
              onValueChange={setBrush}
              options={[
                { value: "normal", label: "Normal" },
                { value: "accent", label: "Accent >" },
                { value: "flam", label: "Flam" },
                { value: "drag", label: "Drag" },
              ]}
            />
            <StudioSegmented<Hand>
              ariaLabel="Sticking brush hand"
              value={stickBrush}
              onValueChange={setStickBrush}
              options={[
                { value: "R", label: "R Hand" },
                { value: "L", label: "L Hand" },
              ]}
            />
            <StudioButton size="sm" variant="ghost" onClick={() => setGrid({})}>
              Clear Grid
            </StudioButton>
            <StudioButton
              size="sm"
              variant="primary"
              onClick={() => {
                saveLocalCustomScore(editorScore, "editor");
                void syncCustomScoreToConvex(editorScore, "editor").catch(() => undefined);
                setSelectedPlayScore(editorScore);
                setImportSuccess(`Saved "${editorScore.title}" to your Library.`);
              }}
            >
              <Save className="h-3.5 w-3.5" /> Save to Library
            </StudioButton>
          </div>
        </div>

        <div className="max-w-xs">
          <StudioSlider
            label="Pattern BPM"
            value={bpm}
            min={50}
            max={200}
            valueLabel={`${bpm} BPM`}
            onChange={setBpm}
          />
        </div>

        <div className="overflow-x-auto pb-2">
          <div className="min-w-[680px] space-y-1.5">
            <div
              className="grid gap-1 items-center"
              style={{ gridTemplateColumns: `118px repeat(${steps}, minmax(26px, 1fr))` }}
            >
              <span className="text-[11px] font-mono text-[var(--sf-muted)]">Count</span>
              {Array.from({ length: steps }, (_, s) => {
                const stepsPerBeat = Math.round(1 / stepBeats);
                const beatInBar = Math.floor((s % stepsPerBar) / stepsPerBeat) + 1;
                const subIdx = s % stepsPerBeat;
                const subLabel =
                  subdivision === "16"
                    ? (["1", "e", "&", "a"][subIdx] ?? "")
                    : subIdx === 0
                      ? "1"
                      : "&";
                return (
                  <span
                    key={s}
                    className={`text-center text-[10px] font-mono ${
                      subIdx === 0 ? "text-[var(--sf-accent)] font-bold" : "text-[var(--sf-muted)]"
                    }`}
                  >
                    {subIdx === 0 ? beatInBar : subLabel}
                  </span>
                );
              })}
            </div>

            {rows.map((piece) => {
              const meta = DRUM_PIECES[piece];
              return (
                <div
                  key={piece}
                  className="grid gap-1 items-center"
                  style={{ gridTemplateColumns: `118px repeat(${steps}, minmax(26px, 1fr))` }}
                >
                  <span className="text-xs font-medium truncate pr-2" style={{ color: meta.color }}>
                    {meta.label}
                  </span>
                  {Array.from({ length: steps }, (_, s) => {
                    const cell = grid[`${piece}:${s}`];
                    const marker = cell?.grace === "flam"
                      ? "f"
                      : cell?.grace === "drag"
                        ? "d"
                        : cell?.accent
                          ? ">"
                          : cell?.hand
                            ? cell.hand
                            : "•";
                    return (
                      <button
                        key={s}
                        type="button"
                        aria-label={`${meta.label} step ${s + 1}`}
                        onClick={() => toggleCell(piece, s)}
                        className="h-7 rounded-md border text-[10px] font-bold transition cursor-pointer"
                        style={{
                          backgroundColor: cell?.active ? meta.color : "var(--sf-surface-2)",
                          color: cell?.active ? "#0b0d12" : "transparent",
                          borderColor:
                            s % Math.round(1 / stepBeats) === 0 && !cell?.active
                              ? "var(--sf-muted)"
                              : "var(--sf-border)",
                          opacity: cell?.active ? 1 : 0.75,
                        }}
                      >
                        {marker}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[var(--sf-text)]">
            Interactive Practice Stage — {activeStageScore.title}
          </h2>
          {selectedPlayScore ? (
            <StudioButton size="sm" variant="ghost" onClick={() => setSelectedPlayScore(null)}>
              <Plus className="h-3.5 w-3.5" /> Back to Live Editor Pattern
            </StudioButton>
          ) : null}
        </div>
        <PracticeStage score={activeStageScore} />
      </section>

      <section className="sf-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[var(--sf-text)] flex items-center gap-2">
            <FileMusic className="h-4 w-4 text-[var(--sf-accent)]" />
            My Saved Grooves &amp; Imported Scores ({store.customScores.length})
          </h2>
        </div>

        {store.customScores.length === 0 ? (
          <p className="text-xs text-[var(--sf-muted)] py-4 text-center">
            Save your pattern above or import a `.mid` / `.xml` / `.mxl` drum file to build your library.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {store.customScores.map((item) => (
              <div
                key={item.score.id}
                className="sf-card-elevated p-3.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--sf-text)] truncate">
                    {item.score.title}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--sf-muted)]">
                    {item.source.toUpperCase()} · {item.score.bars} bars · {item.score.bpm} BPM
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <StudioButton
                    size="sm"
                    variant="primary"
                    onClick={() => setSelectedPlayScore(item.score)}
                  >
                    <Play className="h-3 w-3" />
                  </StudioButton>
                  <StudioButton
                    size="sm"
                    variant="ghost"
                    aria-label="Delete saved score"
                    onClick={() => deleteLocalCustomScore(item.score.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-400" />
                  </StudioButton>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
