import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Play, Save, Trash2, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import { NotationPreview } from "@/components/NotationStage";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { useResolvedTheme } from "@/components/theme-provider";
import { ConfirmAlertDialog } from "@/components/ui/alert-dialog";
import { Banner, BannerDescription } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardGroup,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InstrumentPad } from "@/components/ui/instrument-pad";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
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
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import {
  deleteLocalCustomScore,
  saveLocalCustomScore,
  useStickFlowStore,
  type CustomStoredScore,
} from "@/storage/progressStore";

type StrokeBrush = "normal" | "accent" | "flam" | "drag";

interface LibrarySearchParams {
  mode?: ScoreMode;
  ts?: string;
  sub?: "16" | "8";
  bars?: 1 | 2;
  brush?: StrokeBrush;
  hand?: Hand;
}

const VALID_TS = new Set(["4/4", "3/4", "6/8"]);
const VALID_BRUSHES = new Set<StrokeBrush>(["normal", "accent", "flam", "drag"]);

export const Route = createFileRoute("/library")({
  validateSearch: (search: Record<string, unknown>): LibrarySearchParams => ({
    mode: search.mode === "snare" ? "snare" : search.mode === "kit" ? "kit" : undefined,
    ts: typeof search.ts === "string" && VALID_TS.has(search.ts) ? search.ts : undefined,
    sub:
      search.sub === "8" || search.sub === 8
        ? "8"
        : search.sub === "16" || search.sub === 16
          ? "16"
          : undefined,
    bars: search.bars === 2 || search.bars === "2" ? 2 : search.bars === 1 || search.bars === "1" ? 1 : undefined,
    brush:
      typeof search.brush === "string" && VALID_BRUSHES.has(search.brush as StrokeBrush)
        ? (search.brush as StrokeBrush)
        : undefined,
    hand: search.hand === "L" ? "L" : search.hand === "R" ? "R" : undefined,
  }),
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

const BRUSH_OPTIONS: readonly { value: StrokeBrush; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "accent", label: "Accent" },
  { value: "flam", label: "Flam" },
  { value: "drag", label: "Drag" },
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

function formatSourceLabel(source: CustomStoredScore["source"]): string {
  if (source === "midi") return "MIDI";
  if (source === "musicxml") return "MusicXML";
  return "Editor";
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
  const shape = useShape();
  const stepsPerBeat = Math.round(1 / stepBeats);
  const templateCols = `122px repeat(${steps}, minmax(26px, 1fr))`;

  return (
    <div className="scroll-fade-x overflow-x-auto pb-2">
      <div className="flex min-w-[680px] flex-col gap-1.5">
        <div className="grid items-center gap-1" style={{ gridTemplateColumns: templateCols }}>
          <span className={cn(typeClass("caption"), "text-muted-foreground")}>Count</span>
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
                className={cn(
                  typeClass("caption"),
                  "text-center tabular-nums",
                  subIdx === 0 ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {subIdx === 0 ? beatInBar : subLabel}
              </span>
            );
          })}
        </div>

        {rows.map((piece) => {
          const meta = DRUM_PIECES[piece];
          const activeInk = LIGHT_INK_PIECES.has(piece) ? "#ffffff" : "#0a0a0a";
          return (
            <div
              key={piece}
              className="grid items-center gap-1"
              style={{ gridTemplateColumns: templateCols }}
            >
              <span className={cn(typeClass("caption"), "truncate pr-2 text-foreground")}>
                {meta.label}
              </span>
              {Array.from({ length: steps }, (_, s) => {
                const cell = grid[`${piece}:${s}`];
                const isDownbeat = s % stepsPerBeat === 0;
                return (
                  <InstrumentPad
                    key={s}
                    aria-label={`${meta.label} step ${s + 1}`}
                    onClick={() => onToggleCell(piece, s)}
                    className={cn(
                      "h-8 cursor-pointer border font-mono transition-colors duration-80",
                      typeClass("caption"),
                      shape.bg,
                      !cell?.active &&
                        (isDownbeat ? "border-border bg-hover" : "border-border/50 bg-surface-1"),
                    )}
                    style={{
                      backgroundColor: cell?.active ? meta.color : undefined,
                      color: cell?.active ? activeInk : "transparent",
                      borderColor: cell?.active ? meta.color : undefined,
                    }}
                  >
                    {getCellMarker(cell)}
                  </InstrumentPad>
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
  onRequestDelete,
}: {
  customScores: readonly CustomStoredScore[];
  onPlay: (id: string) => void;
  onRequestDelete: (score: { id: string; title: string }) => void;
}) {
  if (customScores.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <h2
        className={cn(typeClass("title"), "text-balance text-foreground")}
        style={{ fontVariationSettings: fontWeights.semibold }}
      >
        Saved grooves
      </h2>

      <CardGroup
        orientation="inline"
        columns={2}
        border="outlined"
        className="!grid-cols-1 lg:!grid-cols-2"
      >
        {customScores.map((item) => (
          <Card
            key={item.score.id}
            label={`Play ${item.score.title}`}
            onClick={() => onPlay(item.score.id)}
          >
            <CardHeader>
              <CardTitle>{item.score.title}</CardTitle>
              <CardDescription>
                <span className="inline-flex items-center gap-3 tabular-nums">
                  <span>{formatSourceLabel(item.source)}</span>
                  <span>
                    {item.score.bars} {item.score.bars === 1 ? "bar" : "bars"}
                  </span>
                  <span>{item.score.bpm} BPM</span>
                </span>
              </CardDescription>
            </CardHeader>
            <CardFooter className="gap-1.5">
              <Tooltip content="Delete groove" side="top">
                <Button
                  size="icon-compact"
                  variant="ghost"
                  aria-label={`Delete ${item.score.title}`}
                  onClick={() =>
                    onRequestDelete({ id: item.score.id, title: item.score.title })
                  }
                >
                  <Trash2 />
                </Button>
              </Tooltip>
              <ChevronRight
                size={16}
                strokeWidth={1.5}
                className="shrink-0 text-muted-foreground"
              />
            </CardFooter>
          </Card>
        ))}
      </CardGroup>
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
    subtitle: `${tsKey} ${bars} ${bars > 1 ? "bars" : "bar"}`,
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
  onClear: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="text"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          aria-label="Groove name"
          className="w-full sm:w-52"
        />

        <Tabs
          selectedIndex={mode === "kit" ? 0 : 1}
          onSelect={(idx) => onModeChange(idx === 0 ? "kit" : "snare")}
          aria-label="Instrument"
        >
          <TabsItem index={0} label="Drum kit" />
          <TabsItem index={1} label="Snare" />
        </Tabs>

        <Tabs
          selectedIndex={Math.max(
            0,
            EDITOR_TIME_SIGS.findIndex((t) => t.key === tsKey),
          )}
          onSelect={(idx) => onTsChange(EDITOR_TIME_SIGS[idx]?.key ?? "4/4")}
          aria-label="Time signature"
        >
          {EDITOR_TIME_SIGS.map((t, idx) => (
            <TabsItem key={t.key} index={idx} label={t.key} />
          ))}
        </Tabs>

        <Tabs
          selectedIndex={subdivision === "16" ? 0 : 1}
          onSelect={(idx) => onSubdivisionChange(idx === 0 ? "16" : "8")}
          aria-label="Subdivision"
        >
          <TabsItem index={0} label="16ths" />
          <TabsItem index={1} label="8ths" />
        </Tabs>

        <Tabs
          selectedIndex={bars === 1 ? 0 : 1}
          onSelect={(idx) => onBarsChange(idx === 0 ? 1 : 2)}
          aria-label="Bar count"
        >
          <TabsItem index={0} label="1 bar" />
          <TabsItem index={1} label="2 bars" />
        </Tabs>
      </div>

      <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-3">
        <Slider
          label="Tempo"
          value={bpm}
          min={50}
          max={200}
          formatValue={(v) => `${v} BPM`}
          onChange={(next) => {
            if (typeof next === "number") onBpmChange(next);
          }}
        />
        <div className="flex flex-wrap items-center gap-3 md:col-span-2 md:justify-end">
          <Tabs
            size="compact"
            selectedIndex={BRUSH_OPTIONS.findIndex((b) => b.value === brush)}
            onSelect={(idx) => onBrushChange(BRUSH_OPTIONS[idx]?.value ?? "normal")}
            aria-label="Stroke style"
          >
            {BRUSH_OPTIONS.map((opt, idx) => (
              <TabsItem key={opt.value} index={idx} label={opt.label} />
            ))}
          </Tabs>

          <Tabs
            size="compact"
            selectedIndex={stickBrush === "R" ? 0 : 1}
            onSelect={(idx) => onStickBrushChange(idx === 0 ? "R" : "L")}
            aria-label="Sticking hand"
          >
            <TabsItem index={0} label="Right" />
            <TabsItem index={1} label="Left" />
          </Tabs>

          <Button size="compact" variant="ghost" onClick={onClear}>
            Clear grid
          </Button>
        </div>
      </div>
    </div>
  );
}

function LibraryEditorPage() {
  const search = Route.useSearch();
  const store = useStickFlowStore();
  const resolvedTheme = useResolvedTheme();
  const navigate = useNavigate();
  const shape = useShape();

  const [title, setTitle] = useState("My Custom Groove");
  const [bpm, setBpm] = useState(96);
  const [grid, setGrid] = useState<Record<string, GridCell>>(() => ({ ...INITIAL_GRID }));
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; title: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const mode: ScoreMode = search.mode ?? "kit";
  const tsKey = search.ts ?? "4/4";
  const subdivision: "16" | "8" = search.sub ?? "16";
  const bars: 1 | 2 = search.bars ?? 1;
  const brush: StrokeBrush = search.brush ?? "normal";
  const stickBrush: Hand = search.hand ?? "R";

  const patchSearch = (patch: Partial<LibrarySearchParams>) => {
    void navigate({
      to: "/library",
      replace: true,
      search: { ...search, ...patch },
    });
  };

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
    setImportSuccess(`Saved "${saved.title}".`);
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
        throw new Error("Unsupported file type. Choose a MIDI or MusicXML file.");
      }

      saveLocalCustomScore(parsed, source);
      void syncCustomScoreToConvex(parsed, source).catch(() => undefined);
      setImportSuccess(`Imported "${parsed.title}".`);
      void navigate({ to: "/play", search: { kind: "custom", id: parsed.id, returnTo: "/library" } });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Failed to import score");
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Groove Studio"
        actions={
          <>
            <Tooltip content="Import MIDI (.mid) or MusicXML (.xml, .mxl) drum charts" side="bottom">
              <Button
                variant="secondary"
                leadingIcon={Upload}
                onClick={() => fileInputRef.current?.click()}
              >
                Import score
              </Button>
            </Tooltip>
            <input
              ref={fileInputRef}
              type="file"
              accept=".mid,.midi,.xml,.musicxml,.mxl"
              onChange={(e) => void handleFileImport(e)}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
            />
            <Button variant="secondary" leadingIcon={Save} onClick={saveCurrentGroove}>
              Save groove
            </Button>
            <Button variant="primary" leadingIcon={Play} onClick={practiceCurrentGroove}>
              Practice groove
            </Button>
          </>
        }
      />

      {importError ? (
        <Banner
          status="error"
          contrast="high"
          dismissible
          onDismiss={() => setImportError(null)}
        >
          <BannerDescription>{importError}</BannerDescription>
        </Banner>
      ) : null}

      {importSuccess ? (
        <Banner
          status="success"
          contrast="high"
          dismissible
          onDismiss={() => setImportSuccess(null)}
        >
          <BannerDescription>{importSuccess}</BannerDescription>
        </Banner>
      ) : null}

      <section className="flex flex-col gap-5">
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
          onModeChange={(next) => patchSearch({ mode: next })}
          onTsChange={(next) => patchSearch({ ts: next })}
          onSubdivisionChange={(next) => patchSearch({ sub: next })}
          onBarsChange={(next) => patchSearch({ bars: next })}
          onBpmChange={setBpm}
          onBrushChange={(next) => patchSearch({ brush: next })}
          onStickBrushChange={(next) => patchSearch({ hand: next })}
          onClear={() => setGrid({})}
        />

        <div className={cn("border border-border bg-surface-3 px-4 py-3", shape.container)}>
          <NotationPreview score={editorScore} maxBars={2} theme={resolvedTheme} />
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
        onRequestDelete={setPendingDelete}
      />

      <ConfirmAlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => (!open ? setPendingDelete(null) : undefined)}
        title="Delete saved groove?"
        description={
          pendingDelete
            ? `"${pendingDelete.title}" will be permanently removed from this device.`
            : ""
        }
        actions={
          <>
            <Button variant="secondary" size="compact" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="compact"
              onClick={() => {
                if (pendingDelete) deleteLocalCustomScore(pendingDelete.id);
                setPendingDelete(null);
              }}
            >
              Delete groove
            </Button>
          </>
        }
      />
    </PageContainer>
  );
}
