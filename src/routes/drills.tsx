import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Lock,
  Play,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import { NotationPreview } from "@/components/NotationStage";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { useResolvedTheme } from "@/components/theme-provider";
import { Badge } from "@/components/ui/badge";
import { Banner, BannerAction, BannerActions, BannerDescription } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardGroup,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { InstrumentPad } from "@/components/ui/instrument-pad";
import { Kbd } from "@/components/ui/kbd";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { evaluateUnlocks, type UnlockState } from "@/domain/curriculum";
import {
  generateSightReadingScore,
  POLYRHYTHM_STAGES,
  SIGHT_READING_LEVELS,
  type PolyrhythmRatio,
  type PolyrhythmStage,
  type RhythmLevel,
} from "@/domain/generators";
import { gradeDropoutRun, type DropoutResult } from "@/domain/grader";
import type { Hand, ScoreMode, TimeSignature } from "@/domain/score";
import { useWakeLock } from "@/hooks/useWakeLock";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import { recordDropoutCompletion, useStickFlowStore } from "@/storage/progressStore";

type DrillsTab = "overview" | "dropout" | "parrot" | "polyrhythm";

interface DrillsSearchParams {
  tab?: DrillsTab;
  mode?: ScoreMode;
  level?: RhythmLevel;
  ts?: string;
  bars?: number;
  rests?: boolean;
  seed?: number;
  ratio?: PolyrhythmRatio;
  stage?: PolyrhythmStage;
  lead?: Hand;
  silent?: number;
}

const VALID_TABS = new Set<DrillsTab>(["overview", "dropout", "parrot", "polyrhythm"]);
const VALID_RATIOS = new Set<PolyrhythmRatio>(["3:2", "4:3", "5:4", "5:3", "7:4"]);
const VALID_TS = new Set(["4/4", "3/4", "6/8", "5/4", "7/8"]);
const SILENT_OPTIONS = [1, 2, 4, 8, 16, 32] as const;

function parseBounded(raw: unknown, min: number, max: number): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export const Route = createFileRoute("/drills")({
  validateSearch: (search: Record<string, unknown>): DrillsSearchParams => {
    const rawTab = typeof search.tab === "string" ? (search.tab as DrillsTab) : undefined;
    const tab = rawTab && VALID_TABS.has(rawTab) && rawTab !== "overview" ? rawTab : undefined;
    const mode: ScoreMode | undefined =
      search.mode === "kit" ? "kit" : search.mode === "snare" ? "snare" : undefined;
    const level = parseBounded(search.level, 1, 8) as RhythmLevel | undefined;
    const ts = typeof search.ts === "string" && VALID_TS.has(search.ts) ? search.ts : undefined;
    const bars = parseBounded(search.bars, 1, 16);
    const rests =
      search.rests === false || search.rests === "false" || search.rests === "0"
        ? false
        : search.rests === true || search.rests === "true" || search.rests === "1"
          ? true
          : undefined;
    const rawSeed = Number(search.seed);
    const seed =
      search.seed !== undefined && Number.isFinite(rawSeed) ? (Math.trunc(rawSeed) >>> 0) : undefined;
    const ratio =
      typeof search.ratio === "string" && VALID_RATIOS.has(search.ratio as PolyrhythmRatio)
        ? (search.ratio as PolyrhythmRatio)
        : undefined;
    const stage = parseBounded(search.stage, 1, 7) as PolyrhythmStage | undefined;
    const lead: Hand | undefined = search.lead === "L" ? "L" : search.lead === "R" ? "R" : undefined;
    const rawSilent = parseBounded(search.silent, 1, 32);
    const silent =
      rawSilent !== undefined && SILENT_OPTIONS.includes(rawSilent as (typeof SILENT_OPTIONS)[number])
        ? rawSilent
        : undefined;
    return { tab, mode, level, ts, bars, rests, seed, ratio, stage, lead, silent };
  },
  component: DrillsPage,
});

const TIME_SIGNATURES: readonly { key: string; label: string; value: TimeSignature }[] = [
  { key: "4/4", label: "4/4", value: { beats: 4, beatValue: 4 } },
  { key: "3/4", label: "3/4", value: { beats: 3, beatValue: 4 } },
  { key: "6/8", label: "6/8", value: { beats: 6, beatValue: 8 } },
  { key: "5/4", label: "5/4", value: { beats: 5, beatValue: 4 } },
  { key: "7/8", label: "7/8", value: { beats: 7, beatValue: 8 } },
];

const BAR_OPTIONS = [4, 8, 16] as const;
const RATIO_OPTIONS: readonly PolyrhythmRatio[] = ["3:2", "4:3", "5:4", "5:3", "7:4"];

function DropoutDriftPlot({ result }: { result: DropoutResult }) {
  const shape = useShape();
  const limit = result.limitMs;
  const plotMax = limit * 1.6;
  const yForMs = (ms: number) => 90 + Math.max(-1, Math.min(1, ms / plotMax)) * 74;

  const coords = result.points.map((pt, idx) => ({
    pt,
    x: 36 + (idx / Math.max(1, result.points.length - 1)) * 528,
    y: pt.driftMs === null ? 90 : yForMs(pt.driftMs),
  }));

  const segments: string[] = [];
  let current: string[] = [];
  for (const c of coords) {
    if (c.pt.driftMs === null) {
      if (current.length >= 2) segments.push(current.join(" "));
      current = [];
    } else {
      current.push(`${c.x},${c.y}`);
    }
  }
  if (current.length >= 2) segments.push(current.join(" "));

  return (
    <div className={cn("flex flex-col gap-3 bg-hover p-5", shape.container)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Badge color={result.passed ? "emerald" : "amber"} variant="solid">
          {result.passed ? "Passed" : "Outside target range"}
        </Badge>
        <div className={cn(typeClass("caption"), "flex items-center gap-4 tabular-nums text-muted-foreground")}>
          <span>Average ±{result.meanAbsDriftMs}ms</span>
          <span>Max ±{result.maxAbsDriftMs}ms</span>
          <span>Limit ±{limit}ms</span>
        </div>
      </div>

      <svg
        viewBox="0 0 600 180"
        role="img"
        aria-label="Per-tap timing drift chart in milliseconds"
        className={cn("h-44 w-full bg-surface-3", shape.container)}
      >
        <line x1="20" x2="580" y1={yForMs(-limit)} y2={yForMs(-limit)} stroke="#0284c7" strokeDasharray="4 4" strokeOpacity="0.55" />
        <line x1="20" x2="580" y1="90" y2="90" stroke="#737373" strokeOpacity="0.45" />
        <line x1="20" x2="580" y1={yForMs(limit)} y2={yForMs(limit)} stroke="#d97706" strokeDasharray="4 4" strokeOpacity="0.55" />
        <text x="24" y={yForMs(-limit) - 4} fill="#0284c7" fontSize="11">
          -{limit}ms early
        </text>
        <text x="24" y="86" fill="#737373" fontSize="11">
          0ms
        </text>
        <text x="24" y={yForMs(limit) + 13} fill="#d97706" fontSize="11">
          +{limit}ms late
        </text>

        {segments.map((pts) => (
          <polyline
            key={pts}
            points={pts}
            fill="none"
            stroke="var(--foreground)"
            strokeOpacity="0.45"
            strokeWidth="1.5"
          />
        ))}

        {coords.map(({ pt, x, y }) => {
          const missed = pt.driftMs === null;
          const size = missed ? 6 : 8;
          const fill = missed
            ? "var(--surface-3)"
            : pt.inBounds
              ? "var(--fluid-accent)"
              : "#d97706";
          const stroke = missed ? "#dc2626" : fill;
          return (
            <rect
              key={pt.beatIndex}
              x={x - size / 2}
              y={y - size / 2}
              width={size}
              height={size}
              fill={fill}
              stroke={stroke}
              strokeWidth="1.5"
            >
              <title>
                Beat {pt.beatIndex}:{" "}
                {missed ? "Missed" : `${pt.driftMs! >= 0 ? "+" : ""}${pt.driftMs}ms`}
              </title>
            </rect>
          );
        })}
      </svg>
    </div>
  );
}

function DropoutDrillView({
  silentBars,
  maxSilentBars,
  latencyOffsetMs,
  onChangeSilentBars,
  onBack,
}: {
  silentBars: number;
  maxSilentBars: number;
  latencyOffsetMs: number;
  onChangeSilentBars: (bars: number) => void;
  onBack: () => void;
}) {
  const shape = useShape();
  const [bpm, setBpm] = useState(96);
  const [running, setRunning] = useState(false);
  useWakeLock(running);
  const [phaseLabel, setPhaseLabel] = useState("Hear 2 bars of click, then tap in silence.");
  const [result, setResult] = useState<DropoutResult | null>(null);
  const [tapPulse, setTapPulse] = useState(false);

  const tapTimesRef = useRef<number[]>([]);
  const startSecRef = useRef(0);
  const silentTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);
  const tapPulseTimerRef = useRef<number | null>(null);
  const clickBars = 2;

  const stopDropout = useCallback(() => {
    getDrumAudioEngine().stop();
    if (silentTimerRef.current !== null) {
      window.clearTimeout(silentTimerRef.current);
      silentTimerRef.current = null;
    }
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
    if (tapPulseTimerRef.current !== null) {
      window.clearTimeout(tapPulseTimerRef.current);
      tapPulseTimerRef.current = null;
    }
    setTapPulse(false);
    setRunning(false);
  }, []);

  useEffect(() => () => stopDropout(), [stopDropout]);

  const startDropout = useCallback(() => {
    stopDropout();
    const engine = getDrumAudioEngine();
    const ctx = engine.ensureContext();
    tapTimesRef.current = [];
    setResult(null);

    const secPerBeat = 60 / bpm;
    const startSec = ctx.currentTime + 0.12;
    startSecRef.current = startSec;
    setRunning(true);
    setPhaseLabel("2 bars of click");

    for (let i = 0; i < clickBars * 4; i++) {
      engine.triggerClick(i % 4 === 0, startSec + i * secPerBeat);
    }

    const silentStartMs = clickBars * 4 * secPerBeat * 1000;
    const totalMs = (clickBars + silentBars) * 4 * secPerBeat * 1000 + 350;

    silentTimerRef.current = window.setTimeout(() => {
      setPhaseLabel(`Click muted for ${silentBars} ${silentBars === 1 ? "bar" : "bars"}`);
    }, silentStartMs);

    finishTimerRef.current = window.setTimeout(() => {
      const graded = gradeDropoutRun({
        bpm,
        clickBars,
        silentBars,
        tapTimesSec: tapTimesRef.current,
        latencyOffsetMs,
      });
      setResult(graded);
      recordDropoutCompletion(silentBars, graded.passed);
      setRunning(false);
      setPhaseLabel(graded.passed ? "Passed" : "Outside target range");
    }, totalMs);
  }, [bpm, latencyOffsetMs, silentBars, stopDropout]);

  const registerTap = () => {
    const engine = getDrumAudioEngine();
    engine.ensureContext();
    engine.triggerPiece("snare", { velocity: 90 });
    setTapPulse(true);
    if (tapPulseTimerRef.current !== null) {
      window.clearTimeout(tapPulseTimerRef.current);
    }
    tapPulseTimerRef.current = window.setTimeout(() => {
      tapPulseTimerRef.current = null;
      setTapPulse(false);
    }, 110);
    if (!running) return;
    tapTimesRef.current.push(engine.nowSec() - startSecRef.current);
  };

  const handleDropoutKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.repeat || !running) return;
    if (e.code === "Space" || e.code === "KeyF" || e.code === "KeyJ") {
      e.preventDefault();
      registerTap();
    }
  });

  useEffect(() => {
    if (!running) return;
    const onKey = (e: KeyboardEvent) => handleDropoutKey(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [running]);

  const silentIndex = Math.max(
    0,
    SILENT_OPTIONS.indexOf(silentBars as (typeof SILENT_OPTIONS)[number]),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="compact" leadingIcon={ArrowLeft} onClick={onBack}>
          All drills
        </Button>
        <Button variant="primary" onClick={running ? stopDropout : startDropout}>
          {running ? "Stop dropout" : "Start dropout"}
        </Button>
      </div>

      <div className="grid grid-cols-1 items-end gap-5 md:grid-cols-2">
        <Slider
          label="Tempo"
          value={bpm}
          min={60}
          max={180}
          formatValue={(v) => `${v} BPM`}
          onChange={(next) => {
            if (typeof next === "number") setBpm(next);
          }}
        />

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>Silent bars</span>
            {maxSilentBars < 32 ? (
              <Link
                to="/curriculum"
                className={cn(typeClass("caption"), "text-muted-foreground underline hover:text-foreground")}
              >
                Unlock up to 32 bars
              </Link>
            ) : null}
          </div>
          <div className="scroll-fade-x max-w-full overflow-x-auto">
            <Tabs
              selectedIndex={silentIndex}
              onSelect={(idx) => {
                const b = SILENT_OPTIONS[idx] ?? 4;
                if (b <= maxSilentBars) onChangeSilentBars(b);
              }}
              aria-label="Silent bars"
            >
              {SILENT_OPTIONS.map((b, idx) => (
                <TabsItem
                  key={b}
                  index={idx}
                  icon={b > maxSilentBars ? Lock : undefined}
                  label={String(b)}
                />
              ))}
            </Tabs>
          </div>
        </div>
      </div>

      <InstrumentPad
        data-lit={tapPulse ? "true" : undefined}
        onPointerDown={(e) => {
          e.preventDefault();
          registerTap();
        }}
        className={cn(
          "sf-dropout-pad flex min-h-[168px] w-full cursor-pointer select-none flex-col items-center justify-center gap-3 border bg-surface-3 p-6 text-center text-foreground",
          shape.container,
        )}
        style={{
          borderColor: tapPulse ? "var(--fluid-accent)" : "var(--border)",
          backgroundColor: tapPulse
            ? "color-mix(in oklab, var(--fluid-accent) 10%, var(--surface-3))"
            : undefined,
        }}
      >
        <span className={cn(typeClass("subtitle"), "text-foreground")}>{phaseLabel}</span>
        <span className={cn(typeClass("caption"), "inline-flex items-center gap-1.5 text-muted-foreground")}>
          Tap here or press <Kbd>Space</Kbd> <Kbd>F</Kbd> <Kbd>J</Kbd>
        </span>
      </InstrumentPad>

      {result ? <DropoutDriftPlot result={result} /> : null}
    </div>
  );
}

function ParrotSetupView({
  search,
  unlocks,
  onPatchSearch,
  onBack,
}: {
  search: DrillsSearchParams;
  unlocks: UnlockState;
  onPatchSearch: (patch: Partial<DrillsSearchParams>) => void;
  onBack: () => void;
}) {
  const navigate = useNavigate();
  const [lockHint, setLockHint] = useState<string | null>(null);

  const parrotMode: ScoreMode =
    search.mode === "kit" && unlocks.parrotKitUnlocked ? "kit" : "snare";
  const parrotLevel: RhythmLevel =
    search.level && search.level <= unlocks.maxSightReadingLevel ? search.level : 1;
  const parrotBars: 1 | 2 = search.bars === 2 ? 2 : 1;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="compact" leadingIcon={ArrowLeft} onClick={onBack}>
          All drills
        </Button>
        <Button
          variant="primary"
          leadingIcon={Play}
          onClick={() =>
            void navigate({
              to: "/play",
              search: {
                kind: "parrot",
                level: parrotLevel,
                mode: parrotMode,
                bars: parrotBars,
                seed: 777,
                returnTo: "/drills?tab=parrot",
              },
            })
          }
        >
          Start Rhythm Parrot
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <Tabs
          selectedIndex={parrotMode === "snare" ? 0 : 1}
          onSelect={(idx) => {
            if (idx === 1 && !unlocks.parrotKitUnlocked) {
              setLockHint("Drum kit echo unlocks after mastering Unit 2 or Placement test stage 1.");
              return;
            }
            setLockHint(null);
            onPatchSearch({ mode: idx === 0 ? "snare" : "kit" });
          }}
          aria-label="Parrot instrument"
        >
          <TabsItem index={0} label="Snare" />
          <TabsItem
            index={1}
            icon={!unlocks.parrotKitUnlocked ? Lock : undefined}
            label="Drum kit"
          />
        </Tabs>

        <Tabs
          selectedIndex={parrotBars === 1 ? 0 : 1}
          onSelect={(idx) => onPatchSearch({ bars: idx === 0 ? 1 : 2 })}
          aria-label="Phrase length"
        >
          <TabsItem index={0} label="1 bar" />
          <TabsItem index={1} label="2 bars" />
        </Tabs>
      </div>

      {lockHint ? (
        <Banner status="warning" contrast="high" size="compact">
          <BannerDescription>{lockHint}</BannerDescription>
          <BannerActions>
            <BannerAction variant="secondary" onClick={() => void navigate({ to: "/curriculum" })}>
              Open Curriculum
            </BannerAction>
          </BannerActions>
        </Banner>
      ) : null}

      <div className="flex flex-col gap-2">
        <span className={cn(typeClass("caption"), "text-muted-foreground")}>Level</span>
        <div className="scroll-fade-x max-w-full overflow-x-auto">
          <Tabs
            selectedIndex={parrotLevel - 1}
            onSelect={(idx) => {
              const nextLevel = (idx + 1) as RhythmLevel;
              if (nextLevel > unlocks.maxSightReadingLevel) {
                const meta = SIGHT_READING_LEVELS.find((x) => x.level === nextLevel);
                setLockHint(
                  `Level ${nextLevel} unlocks after mastering Unit ${meta?.requiredUnit ?? 2}.`,
                );
                return;
              }
              setLockHint(null);
              onPatchSearch({ level: nextLevel });
            }}
            aria-label="Difficulty level"
          >
            {SIGHT_READING_LEVELS.map((lvl, idx) => (
              <TabsItem
                key={lvl.level}
                index={idx}
                icon={lvl.level > unlocks.maxSightReadingLevel ? Lock : undefined}
                label={`L${lvl.level}`}
              />
            ))}
          </Tabs>
        </div>
      </div>
    </div>
  );
}

function PolyrhythmSetupView({
  search,
  unlocks,
  onPatchSearch,
  onBack,
}: {
  search: DrillsSearchParams;
  unlocks: UnlockState;
  onPatchSearch: (patch: Partial<DrillsSearchParams>) => void;
  onBack: () => void;
}) {
  const navigate = useNavigate();
  const shape = useShape();
  const polyMode: ScoreMode = search.mode ?? "snare";
  const polyRatio: PolyrhythmRatio = search.ratio ?? "3:2";
  const polyStage: PolyrhythmStage = search.stage ?? 1;
  const polyLead: Hand = search.lead ?? "R";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="compact" leadingIcon={ArrowLeft} onClick={onBack}>
          All drills
        </Button>
        {unlocks.polyrhythmUnlocked ? (
          <Button
            variant="primary"
            leadingIcon={Play}
            onClick={() =>
              void navigate({
                to: "/play",
                search: {
                  kind: "poly",
                  ratio: polyRatio,
                  stage: polyStage,
                  mode: polyMode,
                  lead: polyLead,
                  returnTo: "/drills?tab=polyrhythm",
                },
              })
            }
          >
            Play {polyRatio} stage {polyStage}
          </Button>
        ) : null}
      </div>

      {!unlocks.polyrhythmUnlocked ? (
        <div
          className={cn(
            "flex flex-col items-start gap-4 border border-border bg-surface-3 p-6",
            shape.container,
          )}
        >
          <div className="flex items-center gap-2 text-foreground">
            <Lock size={16} strokeWidth={1.5} className="shrink-0 text-muted-foreground" />
            <h2
              className={cn(typeClass("title"), "text-balance")}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              Requires Unit 3 mastery or Placement test stage 2
            </h2>
          </div>
          <Button variant="primary" render={<Link to="/curriculum" />} nativeButton={false}>
            Open Curriculum
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-4">
            <Tabs
              selectedIndex={polyMode === "snare" ? 0 : 1}
              onSelect={(idx) => onPatchSearch({ mode: idx === 0 ? "snare" : "kit" })}
              aria-label="Polyrhythm instrument"
            >
              <TabsItem index={0} label="Snare" />
              <TabsItem index={1} label="Drum kit" />
            </Tabs>

            <Tabs
              selectedIndex={RATIO_OPTIONS.indexOf(polyRatio)}
              onSelect={(idx) => onPatchSearch({ ratio: RATIO_OPTIONS[idx] ?? "3:2" })}
              aria-label="Polyrhythm ratio"
            >
              {RATIO_OPTIONS.map((ratio, idx) => (
                <TabsItem key={ratio} index={idx} label={ratio} />
              ))}
            </Tabs>

            <Tabs
              selectedIndex={polyLead === "R" ? 0 : 1}
              onSelect={(idx) => onPatchSearch({ lead: idx === 0 ? "R" : "L" })}
              aria-label="Lead hand"
            >
              <TabsItem index={0} label="Right lead" />
              <TabsItem index={1} label="Left lead" />
            </Tabs>
          </div>

          <CardGroup
            columns={7}
            separated
            border="outlined"
            className="!grid-cols-2 sm:!grid-cols-4 lg:!grid-cols-7"
          >
            {POLYRHYTHM_STAGES.map((st) => (
              <Card
                key={st.stage}
                size="compact"
                selected={polyStage === st.stage}
                label={`Stage ${st.stage}: ${st.title}`}
                onClick={() => onPatchSearch({ stage: st.stage })}
              >
                <CardHeader>
                  <CardTitle>Stage {st.stage}</CardTitle>
                  <CardDescription>{st.title}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </CardGroup>
        </div>
      )}
    </div>
  );
}

function SightReadingSection({
  search,
  unlocks,
  theme,
  onPatchSearch,
}: {
  search: DrillsSearchParams;
  unlocks: UnlockState;
  theme: "light" | "dark";
  onPatchSearch: (patch: Partial<DrillsSearchParams>) => void;
}) {
  const navigate = useNavigate();
  const shape = useShape();
  const [copiedLink, setCopiedLink] = useState(false);
  const [lockedHint, setLockedHint] = useState<string | null>(null);

  const srMode: ScoreMode = search.mode ?? "snare";
  const srLevel: RhythmLevel =
    search.level && search.level <= unlocks.maxSightReadingLevel ? search.level : 1;
  const srTsKey = search.ts ?? "4/4";
  const srBars: 4 | 8 | 16 = search.bars === 8 || search.bars === 16 ? search.bars : 4;
  const srRests = search.rests ?? true;
  const srSeed = search.seed ?? 1042;

  const sightPreviewScore = useMemo(() => {
    const ts =
      TIME_SIGNATURES.find((t) => t.key === srTsKey)?.value ?? { beats: 4, beatValue: 4 as const };
    return generateSightReadingScore({
      seed: srSeed,
      level: srLevel,
      mode: srMode,
      bars: srBars,
      bpm: 92,
      timeSignature: ts,
      includeRests: srRests,
    });
  }, [srBars, srLevel, srMode, srRests, srSeed, srTsKey]);

  const activeLevelMeta =
    SIGHT_READING_LEVELS.find((l) => l.level === srLevel) ?? SIGHT_READING_LEVELS[0]!;

  const copySightChallenge = async () => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/daily?seed=${srSeed}&level=${srLevel}&mode=${srMode}&bpm=92`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setCopiedLink(false);
    }
  };

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2
            className={cn(typeClass("title"), "text-balance text-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            Sight-reading
          </h2>
          <span className={cn(typeClass("caption"), "text-muted-foreground")}>
            {activeLevelMeta.summary}
          </span>
        </div>

        <Button
          variant="primary"
          leadingIcon={Play}
          onClick={() =>
            void navigate({
              to: "/play",
              search: {
                kind: "sight",
                seed: srSeed,
                level: srLevel,
                mode: srMode,
                bars: srBars,
                ts: srTsKey,
                rests: srRests,
                bpm: 92,
                returnTo: "/drills",
              },
            })
          }
        >
          Play sight-reading
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="scroll-fade-x max-w-full overflow-x-auto">
          <Tabs
            size="compact"
            selectedIndex={srLevel - 1}
            onSelect={(idx) => {
              const lvl = SIGHT_READING_LEVELS[idx];
              if (!lvl) return;
              if (lvl.level > unlocks.maxSightReadingLevel) {
                setLockedHint(
                  `Level ${lvl.level} unlocks after mastering Unit ${lvl.requiredUnit} or passing the placement test.`,
                );
                return;
              }
              setLockedHint(null);
              onPatchSearch({ level: lvl.level });
            }}
            aria-label="Sight-reading level"
          >
            {SIGHT_READING_LEVELS.map((lvl, idx) => (
              <TabsItem
                key={lvl.level}
                index={idx}
                icon={lvl.level > unlocks.maxSightReadingLevel ? Lock : undefined}
                label={`L${lvl.level}`}
              />
            ))}
          </Tabs>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Tabs
            size="compact"
            selectedIndex={srMode === "snare" ? 0 : 1}
            onSelect={(idx) => onPatchSearch({ mode: idx === 0 ? "snare" : "kit" })}
            aria-label="Sight-reading instrument"
          >
            <TabsItem index={0} label="Snare" />
            <TabsItem index={1} label="Drum kit" />
          </Tabs>

          <Tabs
            size="compact"
            selectedIndex={Math.max(
              0,
              TIME_SIGNATURES.findIndex((t) => t.key === srTsKey),
            )}
            onSelect={(idx) => onPatchSearch({ ts: TIME_SIGNATURES[idx]?.key ?? "4/4" })}
            aria-label="Time signature"
          >
            {TIME_SIGNATURES.map((t, idx) => (
              <TabsItem key={t.key} index={idx} label={t.label} />
            ))}
          </Tabs>

          <Tabs
            size="compact"
            selectedIndex={BAR_OPTIONS.indexOf(srBars)}
            onSelect={(idx) => onPatchSearch({ bars: BAR_OPTIONS[idx] ?? 4 })}
            aria-label="Bar length"
          >
            {BAR_OPTIONS.map((b, idx) => (
              <TabsItem key={b} index={idx} label={`${b} bars`} />
            ))}
          </Tabs>
        </div>
      </div>

      {lockedHint ? (
        <Banner status="warning" contrast="high" size="compact">
          <BannerDescription>{lockedHint}</BannerDescription>
          <BannerActions>
            <BannerAction variant="secondary" onClick={() => void navigate({ to: "/curriculum" })}>
              Open Curriculum
            </BannerAction>
          </BannerActions>
        </Banner>
      ) : null}

      <div className={cn("border border-border bg-surface-3 px-4 py-4", shape.container)}>
        <NotationPreview score={sightPreviewScore} maxBars={4} theme={theme} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="compact"
            leadingIcon={RefreshCw}
            onClick={() => onPatchSearch({ seed: srSeed + 37 })}
          >
            New rhythm
          </Button>
          <Tooltip content="Copy a link to challenge someone with this exact rhythm" side="top">
            <Button
              variant="ghost"
              size="compact"
              leadingIcon={copiedLink ? Check : Copy}
              onClick={() => void copySightChallenge()}
            >
              {copiedLink ? "Link copied" : "Copy link"}
            </Button>
          </Tooltip>
        </div>

        <Switch
          size="compact"
          label="Include rests"
          checked={srRests}
          onToggle={() => onPatchSearch({ rests: !srRests })}
        />
      </div>
    </section>
  );
}

function SpecialtyDrillsGrid({
  unlocks,
  onSelectTab,
}: {
  unlocks: UnlockState;
  onSelectTab: (tab: DrillsTab) => void;
}) {
  const cards = [
    {
      tab: "dropout" as const,
      title: "Dropout",
      desc: "Hold steady time while the click drops out.",
      status: `Up to ${unlocks.maxDropoutBars} silent bars`,
      locked: false,
    },
    {
      tab: "parrot" as const,
      title: "Rhythm Parrot",
      desc: "Listen to a phrase and play it back by ear.",
      status: unlocks.parrotKitUnlocked ? "Snare and drum kit" : "Snare",
      locked: false,
    },
    {
      tab: "polyrhythm" as const,
      title: "Polyrhythm",
      desc: "Build cross-rhythm independence across 7 stages.",
      status: unlocks.polyrhythmUnlocked ? "5 ratios" : "Requires Unit 3",
      locked: !unlocks.polyrhythmUnlocked,
    },
  ];

  return (
    <section className="flex flex-col gap-3">
      <h2
        className={cn(typeClass("title"), "text-balance text-foreground")}
        style={{ fontVariationSettings: fontWeights.semibold }}
      >
        Focused drills
      </h2>
      <CardGroup
        columns={3}
        separated
        border="outlined"
        className="!grid-cols-1 md:!grid-cols-3"
      >
        {cards.map((card) => (
          <Card
            key={card.tab}
            label={card.title}
            onClick={() => onSelectTab(card.tab)}
            className="justify-between"
          >
            <CardHeader>
              <CardTitle>{card.title}</CardTitle>
              {card.locked ? (
                <CardAction>
                  <Lock size={15} strokeWidth={1.5} className="text-muted-foreground" />
                </CardAction>
              ) : null}
              <CardDescription>{card.desc}</CardDescription>
            </CardHeader>
            <CardFooter className="justify-between">
              <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
                {card.status}
              </span>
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

function DrillsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const store = useStickFlowStore();
  const resolvedTheme = useResolvedTheme();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);
  const activeTab: DrillsTab = search.tab ?? "overview";

  const patchSearch = (patch: Partial<DrillsSearchParams>) => {
    void navigate({
      to: "/drills",
      replace: true,
      search: { ...search, ...patch },
    });
  };

  const setTab = (tab: DrillsTab) => {
    void navigate({
      to: "/drills",
      search: tab === "overview" ? {} : { tab },
    });
  };

  const silentBars = Math.min(search.silent ?? 4, unlocks.maxDropoutBars);

  const pageTitle =
    activeTab === "dropout"
      ? "Dropout"
      : activeTab === "parrot"
        ? "Rhythm Parrot"
        : activeTab === "polyrhythm"
          ? "Polyrhythm"
          : "Drills";

  return (
    <PageContainer>
      <PageHeader title={pageTitle} />

      {activeTab === "dropout" ? (
        <DropoutDrillView
          silentBars={silentBars}
          maxSilentBars={unlocks.maxDropoutBars}
          latencyOffsetMs={store.preferences.latencyOffsetMs}
          onChangeSilentBars={(bars) => patchSearch({ silent: bars })}
          onBack={() => setTab("overview")}
        />
      ) : activeTab === "parrot" ? (
        <ParrotSetupView
          search={search}
          unlocks={unlocks}
          onPatchSearch={patchSearch}
          onBack={() => setTab("overview")}
        />
      ) : activeTab === "polyrhythm" ? (
        <PolyrhythmSetupView
          search={search}
          unlocks={unlocks}
          onPatchSearch={patchSearch}
          onBack={() => setTab("overview")}
        />
      ) : (
        <div className="flex flex-col gap-10">
          <SightReadingSection
            search={search}
            unlocks={unlocks}
            theme={resolvedTheme}
            onPatchSearch={patchSearch}
          />
          <SpecialtyDrillsGrid unlocks={unlocks} onSelectTab={setTab} />
        </div>
      )}
    </PageContainer>
  );
}
