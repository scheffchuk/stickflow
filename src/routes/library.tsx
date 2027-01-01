import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FileMusic, Play, Save, Trash2, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import { NotationPreview } from "@/components/NotationStage";
import { SectionBanner } from "@/components/SectionArt";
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
  type CustomStoredScore,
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

const LIGHT_INK_PIECES = new Set<DrumPiece>(["tom-floor", "tom-high", "tom-mid", "kick"]);

const INITIAL_GRID: Record<string, GridCell> = {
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
};

type StrokeBrush = "normal" | "accent" | "flam" | "drag";

interface GridCell {
  active: boolean;
  accent: boolean;
  grace?: GraceType;
  hand?: Hand;
}

function getCellMarker(cell?: GridCell): string {
  if (!cell) return "•";
  if (cell.grace === "flam") return "f";
  if (cell.grace === "drag") return "d";
  if (cell.accent) return ">";
  return cell.hand ?? "•";
}

function StepGridMatrix({
  rows,
  steps,
  stepsPerBar,
  stepBeats,
  subdivision,
  grid,
  onToggleCell,
}: {
  rows: readonly DrumPiece[];
  steps: number;
  stepsPerBar: number;
  stepBeats: number;
  subdivision: "16" | "8";
  grid: Record<string, GridCell>;
  onToggleCell: (piece: DrumPiece, step: number) => void;
}) {
  const stepsPerBeat = Math.round(1 / stepBeats);
  const templateCols = `122px repeat(${steps}, minmax(26px, 1fr))`;

  return (
    <div className="overflow-x-auto pb-2">
      <div className="min-w-[680px] space-y-1.5">
        <div className="grid gap-1 items-center" style={{ gridTemplateColumns: templateCols }}>
          <span className="text-xs font-mono font-bold text-[var(--sf-muted)]">Count</span>
          {Array.from({ length: steps }, (_, s) => {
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
                className={`text-center text-xs font-mono ${
                  subIdx === 0
                    ? "text-[var(--sf-text)] font-extrabold"
                    : "text-[var(--sf-muted)] font-semibold"
                }`}
              >
                {subIdx === 0 ? beatInBar : subLabel}
              </span>
            );
          })}
        </div>

        {rows.map((piece) => {
          const meta = DRUM_PIECES[piece];
          const activeInk = LIGHT_INK_PIECES.has(piece) ? "#ffffff" : "#0b0d12";
          return (
            <div
              key={piece}
              className="grid gap-1 items-center"
              style={{ gridTemplateColumns: templateCols }}
            >
              <span className="text-xs font-bold truncate pr-2 text-[var(--sf-text)]">
                {meta.label}
              </span>
              {Array.from({ length: steps }, (_, s) => {
                const cell = grid[`${piece}:${s}`];
                const isDownbeat = s % stepsPerBeat === 0;
                return (
                  <button
                    key={s}
                    type="button"
                    aria-label={`${meta.label} step ${s + 1}`}
                    onClick={() => onToggleCell(piece, s)}
                    className="h-8 rounded-lg border text-xs font-extrabold transition cursor-pointer"
                    style={{
                      backgroundColor: cell?.active ? meta.color : "var(--sf-surface-2)",
                      color: cell?.active ? activeInk : "transparent",
                      borderColor:
                        isDownbeat && !cell?.active
                          ? "var(--sf-border)"
                          : "var(--sf-border-subtle)",
                    }}
                  >
                    {getCellMarker(cell)}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SavedGroovesSection({
  customScores,
  onPlay,
  onDelete,
}: {
  customScores: readonly CustomStoredScore[];
  onPlay: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <section className="sf-card p-5 md:p-6 space-y-4">
      <h2 className="text-lg font-extrabold text-[var(--sf-text)] flex items-center gap-2">
        <FileMusic className="h-5 w-5" style={{ color: "var(--sf-accent-text)" }} />
        Saved Grooves &amp; Imported Scores ({customScores.length})
      </h2>

      {customScores.length === 0 ? (
        <div className="sf-card-subtle py-8 px-4 text-center text-sm font-semibold text-[var(--sf-muted)]">
          Save your groove above or import a{" "}
          <code className="font-mono text-xs text-[var(--sf-text)]">.mid</code>,{" "}
          <code className="font-mono text-xs text-[var(--sf-text)]">.xml</code>, or{" "}
          <code className="font-mono text-xs text-[var(--sf-text)]">.mxl</code> file to build your
          library.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {customScores.map((item) => (
            <div
              key={item.score.id}
              className="sf-card-subtle p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-[var(--sf-text)] truncate">
                  {item.score.title}
                </div>
                <div className="text-xs font-mono text-[var(--sf-muted)] mt-0.5">
                  {item.source.toUpperCase()} · {item.score.bars} bars · {item.score.bpm} BPM
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <StudioButton size="sm" variant="primary" onClick={() => onPlay(item.score.id)}>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Play
                </StudioButton>
                <StudioButton
                  size="sm"
                  variant="ghost"
                  aria-label="Delete saved score"
                  onClick={() => onDelete(item.score.id)}
                >
                  <Trash2 className="h-4 w-4" style={{ color: "var(--sf-miss)" }} />
                </StudioButton>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function buildGridScore(params: {
  title: string;
  mode: ScoreMode;
  bpm: number;
  bars: 1 | 2;
  tsKey: string;
  timeSignature: TimeSignature;
  rows: readonly DrumPiece[];
  steps: number;
  stepBeats: number;
  grid: Record<string, GridCell>;
}): DrumScore {
  const { title, mode, bpm, bars, tsKey, timeSignature, rows, steps, stepBeats, grid } = params;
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
    id: "editor-draft",
    title: title.trim() || "Custom Groove",
    subtitle: `Groove Studio · ${tsKey} · ${bars} bar${bars > 1 ? "s" : ""} · ${bpm} BPM`,
    mode,
    timeSignature,
    bars,
    bpm,
    enforceSticking: mode === "snare",
    notes,
    tags: ["custom"],
  };
}

function EditorControlsToolbar({
  title,
  mode,
  tsKey,
  subdivision,
  bars,
  bpm,
  brush,
  stickBrush,
  onTitleChange,
  onModeChange,
  onTsChange,
  onSubdivisionChange,
  onBarsChange,
  onBpmChange,
  onBrushChange,
  onStickBrushChange,
  onPractice,
  onSave,
  onClear,
}: {
  title: string;
  mode: ScoreMode;
  tsKey: string;
  subdivision: "16" | "8";
  bars: 1 | 2;
  bpm: number;
  brush: StrokeBrush;
  stickBrush: Hand;
  onTitleChange: (title: string) => void;
  onModeChange: (mode: ScoreMode) => void;
  onTsChange: (tsKey: string) => void;
  onSubdivisionChange: (sub: "16" | "8") => void;
  onBarsChange: (bars: 1 | 2) => void;
  onBpmChange: (bpm: number) => void;
  onBrushChange: (brush: StrokeBrush) => void;
  onStickBrushChange: (hand: Hand) => void;
  onPractice: () => void;
  onSave: () => void;
  onClear: () => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            aria-label="Pattern title"
            className="rounded-xl bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-3.5 py-2 text-sm font-extrabold text-[var(--sf-text)] w-52"
          />
          <StudioSegmented
            ariaLabel="Editor mode"
            value={mode}
            onValueChange={onModeChange}
            options={[
              { value: "kit", label: "Full Kit" },
              { value: "snare", label: "Snare / Pad" },
            ]}
          />
          <StudioSegmented
            ariaLabel="Editor time signature"
            value={tsKey}
            onValueChange={onTsChange}
            options={EDITOR_TIME_SIGS.map((t) => ({ value: t.key, label: t.key }))}
          />
          <StudioSegmented
            ariaLabel="Grid subdivision"
            value={subdivision}
            onValueChange={onSubdivisionChange}
            options={[
              { value: "16", label: "16ths" },
              { value: "8", label: "8ths" },
            ]}
          />
          <StudioSegmented
            ariaLabel="Editor bar count"
            value={String(bars)}
            onValueChange={(v) => onBarsChange(Number(v) as 1 | 2)}
            options={[
              { value: "1", label: "1 Bar" },
              { value: "2", label: "2 Bars" },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StudioButton variant="primary" size="md" onClick={onPractice}>
            <Play className="h-4 w-4 fill-current" />
            Practice Groove
          </StudioButton>
          <StudioButton variant="secondary" size="md" onClick={onSave}>
            <Save className="h-4 w-4" />
            Save
          </StudioButton>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
        <StudioSlider
          label="Tempo (BPM)"
          value={bpm}
          min={50}
          max={200}
          valueLabel={`${bpm} BPM`}
          onChange={onBpmChange}
        />
        <div className="flex flex-wrap items-center gap-2 md:col-span-2 md:justify-end">
          <StudioSegmented<StrokeBrush>
            ariaLabel="Stroke articulation brush"
            value={brush}
            onValueChange={onBrushChange}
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
            onValueChange={onStickBrushChange}
            options={[
              { value: "R", label: "R Hand" },
              { value: "L", label: "L Hand" },
            ]}
          />
          <StudioButton size="sm" variant="ghost" onClick={onClear}>
            Clear Grid
          </StudioButton>
        </div>
      </div>
    </>
  );
}

function LibraryEditorPage() {
  const store = useStickFlowStore();
  const navigate = useNavigate();

  const [title, setTitle] = useState("My Custom Groove");
  const [mode, setMode] = useState<ScoreMode>("kit");
  const [bpm, setBpm] = useState(96);
  const [bars, setBars] = useState<1 | 2>(1);
  const [tsKey, setTsKey] = useState("4/4");
  const [subdivision, setSubdivision] = useState<"16" | "8">("16");
  const [brush, setBrush] = useState<StrokeBrush>("normal");
  const [stickBrush, setStickBrush] = useState<Hand>("R");
  const [grid, setGrid] = useState<Record<string, GridCell>>(() => ({ ...INITIAL_GRID }));
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const timeSignature =
    EDITOR_TIME_SIGS.find((t) => t.key === tsKey)?.value ?? EDITOR_TIME_SIGS[0]!.value;
  const stepBeats = subdivision === "16" ? 0.25 : 0.5;
  const stepsPerBar = Math.round(beatsPerMeasure(timeSignature) / stepBeats);
  const steps = bars * stepsPerBar;
  const rows: readonly DrumPiece[] = mode === "snare" ? SNARE_ONLY_ROWS : EDITOR_ROWS;

  const editorScore = useMemo(
    () =>
      buildGridScore({
        title,
        mode,
        bpm,
        bars,
        tsKey,
        timeSignature,
        rows,
        steps,
        stepBeats,
        grid,
      }),
    [bars, bpm, grid, mode, rows, stepBeats, steps, timeSignature, title, tsKey],
  );

  const toggleCell = (piece: DrumPiece, step: number) => {
    const key = `${piece}:${step}`;
    setGrid((prev) => {
      const nextActive = !prev[key]?.active;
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

  const buildSavedScore = (): DrumScore => ({
    ...editorScore,
    id: `custom-${(title.trim() || "groove").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${mode}-${tsKey.replace("/", "-")}`,
  });

  const practiceCurrentGroove = () => {
    const saved = buildSavedScore();
    saveLocalCustomScore(saved, "editor");
    void syncCustomScoreToConvex(saved, "editor").catch(() => undefined);
    void navigate({ to: "/play", search: { kind: "custom", id: saved.id, returnTo: "/library" } });
  };

  const saveCurrentGroove = () => {
    const saved = buildSavedScore();
    saveLocalCustomScore(saved, "editor");
    void syncCustomScoreToConvex(saved, "editor").catch(() => undefined);
    setImportSuccess(`Saved "${saved.title}" to your Library.`);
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
      } else if (lower.endsWith(".xml") || lower.endsWith(".musicxml") || lower.endsWith(".mxl")) {
        parsed = await parseMusicXmlFileBuffer(buffer, file.name);
        source = "musicxml";
      } else {
        throw new Error("Unsupported file type. Choose a .mid, .xml, .musicxml, or .mxl file.");
      }

      saveLocalCustomScore(parsed, source);
      void syncCustomScoreToConvex(parsed, source).catch(() => undefined);
      setImportSuccess(`Imported "${parsed.title}" (${parsed.bars} bars, ${parsed.notes.length} notes).`);
      void navigate({ to: "/play", search: { kind: "custom", id: parsed.id, returnTo: "/library" } });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Failed to import score");
    }
  };

  return (
    <div className="space-y-6">
      <SectionBanner
        tone="library"
        title="Groove Studio"
        subtitle="Write custom kit grooves or snare exercises, or import real MIDI and MusicXML drum charts."
        actions={
          <>
            <StudioButton variant="primary" size="md" onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-4 w-4" />
              Import .MID / MusicXML
            </StudioButton>
            <input
              ref={fileInputRef}
              type="file"
              accept=".mid,.midi,.xml,.musicxml,.mxl"
              onChange={(e) => void handleFileImport(e)}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
            />
          </>
        }
      />

      <div className="max-w-6xl mx-auto px-4 md:px-10 space-y-6">
        {importError ? (
          <div
            className="rounded-xl px-4 py-3 text-sm font-bold"
            style={{ backgroundColor: "var(--sf-miss-soft)", color: "var(--sf-miss)" }}
          >
            {importError}
          </div>
        ) : null}
        {importSuccess ? (
          <div
            className="rounded-xl px-4 py-3 text-sm font-bold"
            style={{ backgroundColor: "var(--sf-perfect-soft)", color: "var(--sf-perfect)" }}
          >
            {importSuccess}
          </div>
        ) : null}

        <section className="sf-card p-5 md:p-6 space-y-5">
          <EditorControlsToolbar
            title={title}
            mode={mode}
            tsKey={tsKey}
            subdivision={subdivision}
            bars={bars}
            bpm={bpm}
            brush={brush}
            stickBrush={stickBrush}
            onTitleChange={setTitle}
            onModeChange={setMode}
            onTsChange={setTsKey}
            onSubdivisionChange={setSubdivision}
            onBarsChange={setBars}
            onBpmChange={setBpm}
            onBrushChange={setBrush}
            onStickBrushChange={setStickBrush}
            onPractice={practiceCurrentGroove}
            onSave={saveCurrentGroove}
            onClear={() => setGrid({})}
          />

          <div className="rounded-2xl border border-[var(--sf-border-subtle)] bg-[var(--sf-score-bg)] px-4 py-3">
            <NotationPreview score={editorScore} maxBars={2} theme={store.preferences.theme} />
          </div>

          <StepGridMatrix
            rows={rows}
            steps={steps}
            stepsPerBar={stepsPerBar}
            stepBeats={stepBeats}
            subdivision={subdivision}
            grid={grid}
            onToggleCell={toggleCell}
          />
        </section>

        <SavedGroovesSection
          customScores={store.customScores}
          onPlay={(id) =>
            void navigate({ to: "/play", search: { kind: "custom", id, returnTo: "/library" } })
          }
          onDelete={(id) => deleteLocalCustomScore(id)}
        />
      </div>
    </div>
  );
}
