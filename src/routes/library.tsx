import { createFileRoute } from "@tanstack/react-router";
import { FileMusic, Play, Plus, Save, Trash2, Upload } from "lucide-react";
import { useMemo, useState } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import { PracticeStage } from "@/components/PracticeStage";
import { StudioButton, StudioSegmented, StudioSlider } from "@/components/ui/primitives";
import { parseMidiDrumBuffer } from "@/domain/parsers/midiParser";
import { parseMusicXmlFileBuffer } from "@/domain/parsers/musicXmlParser";
import {
  DRUM_PIECES,
  getCountSyllable,
  type DrumNote,
  type DrumPiece,
  type DrumScore,
  type ScoreMode,
} from "@/domain/score";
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
  "hihat-open",
  "hihat-closed",
  "tom-high",
  "tom-mid",
  "snare",
  "tom-floor",
  "kick",
];

const SNARE_ONLY_ROWS: readonly DrumPiece[] = ["snare"];

interface GridCell {
  active: boolean;
  accent: boolean;
}

function LibraryEditorPage() {
  const store = useStickFlowStore();
  const [title, setTitle] = useState("My Custom Groove");
  const [mode, setMode] = useState<ScoreMode>("kit");
  const [bpm, setBpm] = useState(96);
  const [bars, setBars] = useState<1 | 2>(1);
  const [accentBrush, setAccentBrush] = useState(false);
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

  const steps = bars * 16;
  const rows: readonly DrumPiece[] = mode === "snare" ? SNARE_ONLY_ROWS : EDITOR_ROWS;

  const editorScore = useMemo((): DrumScore => {
    const notes: DrumNote[] = [];
    let idx = 0;
    for (let step = 0; step < steps; step++) {
      const beat = step * 0.25;
      for (const piece of rows) {
        const cell = grid[`${piece}:${step}`];
        if (!cell?.active) continue;
        notes.push({
          id: `ed-${idx++}`,
          beat,
          duration: 0.25,
          piece,
          hand: mode === "snare" ? (step % 2 === 0 ? "R" : "L") : undefined,
          accent: cell.accent,
          syllable: getCountSyllable(beat % 4),
        });
      }
    }
    return {
      id: `custom-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${bars}b`,
      title: title.trim() || "Custom Groove",
      subtitle: `Custom Editor · ${bars} bar${bars > 1 ? "s" : ""} · ${bpm} BPM`,
      mode,
      timeSignature: { beats: 4, beatValue: 4 },
      bars,
      bpm,
      enforceSticking: mode === "snare",
      notes,
      tags: ["custom"],
    };
  }, [bars, bpm, grid, mode, rows, steps, title]);

  const toggleCell = (piece: DrumPiece, step: number) => {
    const key = `${piece}:${step}`;
    setGrid((prev) => {
      const curr = prev[key];
      const nextActive = !curr?.active;
      if (nextActive) {
        getDrumAudioEngine().triggerPiece(piece, { velocity: accentBrush ? 118 : 92 });
      }
      return {
        ...prev,
        [key]: { active: nextActive, accent: accentBrush },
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
              className="rounded-lg bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-3 py-1.5 text-sm font-semibold w-52"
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
            <StudioButton
              size="sm"
              variant={accentBrush ? "primary" : "secondary"}
              onClick={() => setAccentBrush((v) => !v)}
            >
              Accent Brush (&gt;)
            </StudioButton>
            <StudioButton size="sm" variant="ghost" onClick={() => setGrid({})}>
              Clear Grid
            </StudioButton>
            <StudioButton
              size="sm"
              variant="primary"
              onClick={() => {
                saveLocalCustomScore(editorScore, "editor");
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
            <div className="grid gap-1 items-center" style={{ gridTemplateColumns: `112px repeat(${steps}, minmax(26px, 1fr))` }}>
              <span className="text-[11px] font-mono text-[var(--sf-muted)]">Count</span>
              {Array.from({ length: steps }, (_, s) => {
                const sub = ["1", "e", "&", "a"][s % 4] ?? "";
                const beatNum = Math.floor((s % 16) / 4) + 1;
                return (
                  <span
                    key={s}
                    className={`text-center text-[10px] font-mono ${
                      s % 4 === 0 ? "text-[var(--sf-accent)] font-bold" : "text-[var(--sf-muted)]"
                    }`}
                  >
                    {s % 4 === 0 ? beatNum : sub}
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
                  style={{ gridTemplateColumns: `112px repeat(${steps}, minmax(26px, 1fr))` }}
                >
                  <span className="text-xs font-medium truncate pr-2" style={{ color: meta.color }}>
                    {meta.label}
                  </span>
                  {Array.from({ length: steps }, (_, s) => {
                    const cell = grid[`${piece}:${s}`];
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
                            s % 4 === 0 && !cell?.active ? "var(--sf-muted)" : "var(--sf-border)",
                          opacity: cell?.active ? 1 : 0.75,
                        }}
                      >
                        {cell?.accent ? ">" : "•"}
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
