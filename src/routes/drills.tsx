import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  Copy,
  Lock,
  Play,
  RefreshCw,
  Share2,
  Timer,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import { NotationPreview } from "@/components/NotationStage";
import { DrillArtwork, SectionBanner } from "@/components/SectionArt";
import {
  StudioButton,
  StudioSegmented,
  StudioSlider,
  StudioSwitch,
} from "@/components/ui/primitives";
import { evaluateUnlocks } from "@/domain/curriculum";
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
import { recordDropoutCompletion, useStickFlowStore } from "@/storage/progressStore";

type DrillsTab = "overview" | "dropout" | "parrot" | "polyrhythm";

interface DrillsSearchParams {
  tab?: DrillsTab;
}

const VALID_TABS = new Set<DrillsTab>(["overview", "dropout", "parrot", "polyrhythm"]);

export const Route = createFileRoute("/drills")({
  validateSearch: (search: Record<string, unknown>): DrillsSearchParams => {
    const raw = typeof search.tab === "string" ? (search.tab as DrillsTab) : undefined;
    return raw && VALID_TABS.has(raw) ? { tab: raw } : {};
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

function DropoutDrillView({
  maxSilentBars,
  latencyOffsetMs,
  onBack,
}: {
  maxSilentBars: number;
  latencyOffsetMs: number;
  onBack: () => void;
}) {
  const [bpm, setBpm] = useState(96);
  const [silentBars, setSilentBars] = useState<number>(() => Math.min(4, maxSilentBars));
  const [running, setRunning] = useState(false);
  const [phaseLabel, setPhaseLabel] = useState(
    "Press Start, hear 2 bars of click, then keep tapping the pulse in silence.",
  );
  const [result, setResult] = useState<DropoutResult | null>(null);
  const [tapPulse, setTapPulse] = useState(false);

  const tapTimesRef = useRef<number[]>([]);
  const startSecRef = useRef(0);
  const silentTimerRef = useRef<number | null>(null);
  const finishTimerRef = useRef<number | null>(null);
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
    setPhaseLabel("2 bars of click — lock into the tempo...");

    for (let i = 0; i < clickBars * 4; i++) {
      engine.triggerClick(i % 4 === 0, startSec + i * secPerBeat);
    }

    const silentStartMs = clickBars * 4 * secPerBeat * 1000;
    const totalMs = (clickBars + silentBars) * 4 * secPerBeat * 1000 + 350;

    silentTimerRef.current = window.setTimeout(() => {
      setPhaseLabel(`CLICK MUTED! Keep steady pulse for ${silentBars} bars...`);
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
      setPhaseLabel(graded.passed ? "Internal clock locked!" : "Drifted outside bounds — try again!");
    }, totalMs);
  }, [bpm, latencyOffsetMs, silentBars, stopDropout]);

  const registerTap = useCallback(() => {
    const engine = getDrumAudioEngine();
    engine.ensureContext();
    engine.triggerPiece("snare", { velocity: 90 });
    setTapPulse(true);
    window.setTimeout(() => setTapPulse(false), 110);
    if (!running) return;
    tapTimesRef.current.push(engine.nowSec() - startSecRef.current);
  }, [running]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || !running) return;
      if (e.code === "Space" || e.code === "KeyF" || e.code === "KeyJ") {
        e.preventDefault();
        registerTap();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [registerTap, running]);

  const limit = result?.limitMs ?? 70;
  const plotMax = limit * 1.6;
  const yForMs = (ms: number) => 90 + Math.max(-1, Math.min(1, ms / plotMax)) * 74;

  return (
    <div className="max-w-4xl mx-auto px-4 md:px-10 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <StudioButton variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" /> All Drills
        </StudioButton>
        <span className="text-xs font-mono font-bold text-[var(--sf-muted)]">
          Latency offset: {latencyOffsetMs >= 0 ? "+" : ""}
          {latencyOffsetMs}ms
        </span>
      </div>

      <div className="sf-card p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-[var(--sf-text)] flex items-center gap-2">
              <Timer className="h-5 w-5" style={{ color: "var(--sf-accent-text)" }} />
              Dropout — Internal Clock Trainer
            </h2>
            <p className="text-sm font-medium text-[var(--sf-muted)] mt-0.5">
              Keep quarter-note time while the metronome drops out.
            </p>
          </div>
          <StudioButton variant="primary" size="md" onClick={running ? stopDropout : startDropout}>
            {running ? "Stop" : "Start Dropout"}
          </StudioButton>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <StudioSlider
            label="Tempo (BPM)"
            value={bpm}
            min={60}
            max={180}
            valueLabel={`${bpm} BPM`}
            onChange={setBpm}
          />
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[var(--sf-muted)]">Silent Bars</span>
              {maxSilentBars < 32 ? (
                <Link to="/curriculum" className="font-bold text-[var(--sf-accent-text)] hover:underline">
                  Unlock up to 32 bars in Curriculum →
                </Link>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 4, 8, 16, 32].map((b) => {
                const locked = b > maxSilentBars;
                return (
                  <button
                    key={b}
                    type="button"
                    disabled={locked}
                    onClick={() => setSilentBars(b)}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border text-xs font-mono font-bold transition ${
                      locked
                        ? "opacity-45 cursor-not-allowed border-[var(--sf-border)] text-[var(--sf-muted)]"
                        : silentBars === b
                          ? "bg-[var(--sf-accent)] text-[var(--sf-accent-ink)] border-[var(--sf-accent)] cursor-pointer"
                          : "bg-[var(--sf-surface-2)] border-[var(--sf-border)] text-[var(--sf-text)] cursor-pointer"
                    }`}
                  >
                    {locked ? <Lock className="h-3 w-3" /> : null}
                    {b} {b === 1 ? "bar" : "bars"}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="sf-card-subtle p-5 text-center space-y-4">
          <p className="text-sm font-extrabold text-[var(--sf-text)]">{phaseLabel}</p>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              registerTap();
            }}
            className="w-full max-w-md mx-auto h-28 rounded-2xl border-2 text-base font-extrabold transition cursor-pointer select-none"
            style={{
              borderColor: tapPulse ? "var(--sf-accent)" : "var(--sf-border)",
              backgroundColor: tapPulse ? "var(--sf-accent-soft)" : "var(--sf-surface)",
              color: "var(--sf-text)",
              transform: tapPulse ? "scale(0.985)" : "scale(1)",
            }}
          >
            Tap Here or Press Space / F / J on Every Beat
          </button>
        </div>

        {result ? (
          <div className="sf-card-subtle p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span
                className="font-extrabold"
                style={{ color: result.passed ? "var(--sf-perfect)" : "var(--sf-late)" }}
              >
                {result.passed ? "PASS — Steady Internal Clock!" : "Drifted outside bounds — try again"}
              </span>
              <span className="font-mono text-xs font-bold text-[var(--sf-muted)]">
                Avg ±{result.meanAbsDriftMs}ms · Max ±{result.maxAbsDriftMs}ms (limit ±{result.limitMs}ms)
              </span>
            </div>

            <svg
              viewBox="0 0 600 180"
              role="img"
              aria-label="Per-tap timing drift plot in milliseconds"
              className="w-full h-44 rounded-xl bg-[var(--sf-score-bg)] border border-[var(--sf-border-subtle)]"
            >
              <line x1="20" x2="580" y1={yForMs(-limit)} y2={yForMs(-limit)} stroke="#0284c7" strokeDasharray="4 4" strokeOpacity="0.6" />
              <line x1="20" x2="580" y1="90" y2="90" stroke="#64748b" strokeOpacity="0.5" />
              <line x1="20" x2="580" y1={yForMs(limit)} y2={yForMs(limit)} stroke="#d97706" strokeDasharray="4 4" strokeOpacity="0.6" />
              <text x="24" y={yForMs(-limit) - 4} fill="#0284c7" fontSize="11" fontWeight="700">
                -{limit}ms (early)
              </text>
              <text x="24" y="86" fill="#64748b" fontSize="11" fontWeight="700">
                0ms (on beat)
              </text>
              <text x="24" y={yForMs(limit) + 13} fill="#d97706" fontSize="11" fontWeight="700">
                +{limit}ms (late)
              </text>
              {result.points.map((pt, idx) => {
                const x = 30 + (idx / Math.max(1, result.points.length - 1)) * 540;
                const y = pt.driftMs === null ? 90 : yForMs(pt.driftMs);
                const fill =
                  pt.driftMs === null ? "#dc2626" : pt.inBounds ? "#16a34a" : "#d97706";
                return (
                  <circle key={pt.beatIndex} cx={x} cy={y} r={pt.driftMs === null ? 3.5 : 5} fill={fill}>
                    <title>
                      Beat {pt.beatIndex}:{" "}
                      {pt.driftMs === null ? "Missed" : `${pt.driftMs >= 0 ? "+" : ""}${pt.driftMs}ms`}
                    </title>
                  </circle>
                );
              })}
            </svg>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function DrillsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const store = useStickFlowStore();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);

  const activeTab: DrillsTab = search.tab ?? "overview";

  // Sight-reading card state
  const [srMode, setSrMode] = useState<ScoreMode>("snare");
  const [srLevel, setSrLevel] = useState<RhythmLevel>(1);
  const [srTsKey, setSrTsKey] = useState("4/4");
  const [srBars, setSrBars] = useState<4 | 8 | 16>(4);
  const [srRests, setSrRests] = useState(true);
  const [srSeed, setSrSeed] = useState(1042);
  const [copiedLink, setCopiedLink] = useState(false);
  const [lockedHint, setLockedHint] = useState<string | null>(null);

  // Parrot setup state
  const [parrotMode, setParrotMode] = useState<ScoreMode>("snare");
  const [parrotLevel, setParrotLevel] = useState<RhythmLevel>(1);
  const [parrotBars, setParrotBars] = useState<1 | 2>(1);
  const [parrotLockHint, setParrotLockHint] = useState<string | null>(null);

  // Polyrhythm setup state
  const [polyMode, setPolyMode] = useState<ScoreMode>("snare");
  const [polyRatio, setPolyRatio] = useState<PolyrhythmRatio>("3:2");
  const [polyStage, setPolyStage] = useState<PolyrhythmStage>(1);
  const [polyLead, setPolyLead] = useState<Hand>("R");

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

  const setTab = (tab: DrillsTab) => {
    void navigate({
      to: "/drills",
      search: tab === "overview" ? {} : { tab },
    });
  };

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
    <div className="space-y-6">
      <SectionBanner
        tone="drills"
        title="Sight-Reading & Drills"
        subtitle="A fresh rhythmic passage every time, plus Dropout internal clock, Rhythm Parrot, and Polyrhythm independence."
      />

      {activeTab === "dropout" ? (
        <DropoutDrillView
          maxSilentBars={unlocks.maxDropoutBars}
          latencyOffsetMs={store.preferences.latencyOffsetMs}
          onBack={() => setTab("overview")}
        />
      ) : activeTab === "parrot" ? (
        <div className="max-w-4xl mx-auto px-4 md:px-10 space-y-5">
          <StudioButton variant="ghost" size="sm" onClick={() => setTab("overview")}>
            <ArrowLeft className="h-4 w-4" /> All Drills
          </StudioButton>

          <div className="sf-card overflow-hidden">
            <div
              className="text-white p-6 flex items-center justify-between gap-4"
              style={{ backgroundColor: "var(--sf-card-emerald)" }}
            >
              <div>
                <h2 className="text-2xl font-extrabold">Rhythm Parrot</h2>
                <p className="text-sm font-semibold text-white/80 mt-0.5">
                  Listen to a rhythmic call, then play it back by ear before the notation is revealed.
                </p>
              </div>
              <div className="h-20 w-28 shrink-0 hidden sm:block">
                <DrillArtwork kind="parrot" />
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center rounded-xl bg-[var(--sf-surface-2)] p-1 border border-[var(--sf-border-subtle)] gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setParrotMode("snare");
                      setParrotLockHint(null);
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                      parrotMode === "snare"
                        ? "bg-[var(--sf-surface)] text-[var(--sf-text)] shadow-xs"
                        : "text-[var(--sf-muted)]"
                    }`}
                  >
                    Snare Echo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!unlocks.parrotKitUnlocked) {
                        setParrotLockHint(
                          "Kit Groove Echo unlocks after mastering Unit 2 (or passing Placement Test Stage 1).",
                        );
                        return;
                      }
                      setParrotMode("kit");
                      setParrotLockHint(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                      parrotMode === "kit"
                        ? "bg-[var(--sf-surface)] text-[var(--sf-text)] shadow-xs"
                        : "text-[var(--sf-muted)]"
                    }`}
                  >
                    {!unlocks.parrotKitUnlocked ? <Lock className="h-3.5 w-3.5" /> : null}
                    Kit Groove Echo
                  </button>
                </div>

                <StudioSegmented
                  ariaLabel="Parrot length"
                  value={String(parrotBars)}
                  onValueChange={(v) => setParrotBars(Number(v) as 1 | 2)}
                  options={[
                    { value: "1", label: "1 Bar" },
                    { value: "2", label: "2 Bars" },
                  ]}
                />
              </div>

              {parrotLockHint ? (
                <div
                  className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-bold"
                  style={{ backgroundColor: "var(--sf-accent-soft)", color: "var(--sf-text)" }}
                >
                  <span>{parrotLockHint}</span>
                  <Link to="/curriculum" className="text-[var(--sf-accent-text)] underline">
                    Go to Curriculum →
                  </Link>
                </div>
              ) : null}

              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wide text-[var(--sf-muted)]">
                  Difficulty Level
                </div>
                <div className="flex flex-wrap gap-2">
                  {([1, 2, 3, 4, 5, 6, 7, 8] as RhythmLevel[]).map((l) => {
                    const locked = l > unlocks.maxSightReadingLevel;
                    const meta = SIGHT_READING_LEVELS.find((x) => x.level === l);
                    return (
                      <button
                        key={l}
                        type="button"
                        onClick={() => {
                          if (locked) {
                            setParrotLockHint(
                              `Level ${l} unlocks after mastering Unit ${meta?.requiredUnit ?? 2} in Curriculum.`,
                            );
                            return;
                          }
                          setParrotLevel(l);
                          setParrotLockHint(null);
                        }}
                        className={`h-10 min-w-[44px] px-3 rounded-xl font-extrabold text-sm transition cursor-pointer inline-flex items-center justify-center gap-1 ${
                          locked
                            ? "bg-[var(--sf-surface-2)] text-[var(--sf-muted)] opacity-55"
                            : parrotLevel === l
                              ? "bg-[#166534] text-white shadow-xs"
                              : "bg-[var(--sf-surface-2)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-hover)]"
                        }`}
                      >
                        {locked ? <Lock className="h-3 w-3" /> : null}
                        {l}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2">
                <StudioButton
                  variant="primary"
                  size="lg"
                  onClick={() =>
                    void navigate({
                      to: "/play",
                      search: {
                        kind: "parrot",
                        level: parrotLevel,
                        mode: parrotMode,
                        bars: parrotBars,
                        seed: 777,
                        returnTo: "/drills",
                      },
                    })
                  }
                >
                  <Play className="h-4 w-4 fill-current" />
                  Start Rhythm Parrot
                </StudioButton>
              </div>
            </div>
          </div>
        </div>
      ) : activeTab === "polyrhythm" ? (
        <div className="max-w-4xl mx-auto px-4 md:px-10 space-y-5">
          <StudioButton variant="ghost" size="sm" onClick={() => setTab("overview")}>
            <ArrowLeft className="h-4 w-4" /> All Drills
          </StudioButton>

          {!unlocks.polyrhythmUnlocked ? (
            <div className="sf-card p-8 text-center space-y-4">
              <div
                className="h-14 w-14 rounded-2xl mx-auto flex items-center justify-center"
                style={{
                  backgroundColor: "var(--sf-accent-soft)",
                  color: "var(--sf-accent-text)",
                }}
              >
                <Lock className="h-7 w-7" />
              </div>
              <h2 className="text-xl font-extrabold text-[var(--sf-text)]">
                Polyrhythm Trainer unlocks at Unit 3 Mastery
              </h2>
              <p className="text-sm font-medium text-[var(--sf-muted)] max-w-md mx-auto">
                Master Unit 3 (Essential Rudiments &amp; Sticking)—or pass Placement Test Stage 2—to
                unlock the 7-stage Snare &amp; Kit Polyrhythm Trainer.
              </p>
              <Link to="/curriculum" className="inline-block no-underline">
                <StudioButton variant="primary">Go to Curriculum &amp; Placement Test</StudioButton>
              </Link>
            </div>
          ) : (
            <div className="sf-card overflow-hidden">
              <div
                className="text-white p-6 flex items-center justify-between gap-4"
                style={{ backgroundColor: "var(--sf-card-teal)" }}
              >
                <div>
                  <h2 className="text-2xl font-extrabold">Polyrhythm Trainer</h2>
                  <p className="text-sm font-semibold text-white/80 mt-0.5">
                    Learn each hand separately, feel the composite rhythm, then combine both limbs across 7 guided stages.
                  </p>
                </div>
                <div className="h-20 w-28 shrink-0 hidden sm:block">
                  <DrillArtwork kind="polyrhythm" />
                </div>
              </div>

              <div className="p-6 space-y-5">
                <div className="flex flex-wrap items-center gap-3">
                  <StudioSegmented
                    ariaLabel="Polyrhythm mode"
                    value={polyMode}
                    onValueChange={setPolyMode}
                    options={[
                      { value: "snare", label: "Hands (Snare / Pad)" },
                      { value: "kit", label: "Kit Independence" },
                    ]}
                  />
                  <StudioSegmented
                    ariaLabel="Polyrhythm ratio"
                    value={polyRatio}
                    onValueChange={setPolyRatio}
                    options={[
                      { value: "3:2", label: "3:2" },
                      { value: "4:3", label: "4:3" },
                      { value: "5:4", label: "5:4" },
                      { value: "5:3", label: "5:3" },
                      { value: "7:4", label: "7:4" },
                    ]}
                  />
                  <StudioSegmented
                    ariaLabel="Lead hand"
                    value={polyLead}
                    onValueChange={setPolyLead}
                    options={[
                      { value: "R", label: "R Lead" },
                      { value: "L", label: "L Lead" },
                    ]}
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                  {POLYRHYTHM_STAGES.map((st) => (
                    <button
                      key={st.stage}
                      type="button"
                      onClick={() => setPolyStage(st.stage)}
                      className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                        polyStage === st.stage
                          ? "bg-[#0f766e]/12 border-[#0f766e]"
                          : "bg-[var(--sf-surface-2)] border-[var(--sf-border-subtle)]"
                      }`}
                    >
                      <div className="text-xs font-extrabold text-[var(--sf-text)]">
                        Stage {st.stage}
                      </div>
                      <div className="text-xs font-medium text-[var(--sf-muted)] mt-0.5">
                        {st.title}
                      </div>
                    </button>
                  ))}
                </div>

                <StudioButton
                  variant="primary"
                  size="lg"
                  onClick={() =>
                    void navigate({
                      to: "/play",
                      search: {
                        kind: "poly",
                        ratio: polyRatio,
                        stage: polyStage,
                        mode: polyMode,
                        lead: polyLead,
                        returnTo: "/drills",
                      },
                    })
                  }
                >
                  <Play className="h-4 w-4 fill-current" />
                  Play {polyRatio} Stage {polyStage}
                </StudioButton>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="max-w-6xl mx-auto px-4 md:px-10 space-y-8">
          {/* Featured Glisso-Style Sight-Reading Generator Card */}
          <section className="sf-card overflow-hidden">
            <div
              className="text-white px-6 py-5 flex items-center justify-between gap-4"
              style={{ backgroundColor: "var(--sf-card-crimson)" }}
            >
              <div>
                <h2 className="text-2xl font-extrabold">Sight-Reading Generator</h2>
                <p className="text-sm font-semibold text-white/85 mt-0.5">
                  Infinite musical sight-reading across 8 progressive rhythmic levels.
                </p>
              </div>
              <div className="h-20 w-36 shrink-0 hidden sm:block">
                <DrillArtwork kind="sightreading" />
              </div>
            </div>

            <div className="p-5 md:p-6 space-y-5">
              {/* Glisso 1–8 Level Chips */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {SIGHT_READING_LEVELS.map((lvl) => {
                    const locked = lvl.level > unlocks.maxSightReadingLevel;
                    const selected = srLevel === lvl.level;
                    return (
                      <button
                        key={lvl.level}
                        type="button"
                        onClick={() => {
                          if (locked) {
                            setLockedHint(
                              `Sight-Reading Level ${lvl.level} (${lvl.summary}) unlocks after mastering Unit ${lvl.requiredUnit} or passing the Placement Test.`,
                            );
                            return;
                          }
                          setSrLevel(lvl.level);
                          setLockedHint(null);
                        }}
                        className={`h-10 min-w-[44px] px-3 rounded-xl font-extrabold text-sm transition cursor-pointer inline-flex items-center justify-center gap-1 ${
                          locked
                            ? "bg-[var(--sf-surface-2)] text-[var(--sf-muted)] opacity-60"
                            : selected
                              ? "text-white shadow-xs"
                              : "bg-[var(--sf-surface-2)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-hover)]"
                        }`}
                        style={
                          !locked && selected
                            ? { backgroundColor: "var(--sf-card-crimson)" }
                            : undefined
                        }
                      >
                        {locked ? <Lock className="h-3 w-3" /> : null}
                        {lvl.level}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <div>
                    <strong className="font-extrabold text-[var(--sf-text)]">
                      Level {activeLevelMeta.level}
                    </strong>{" "}
                    <span className="font-semibold text-[var(--sf-muted)]">
                      {activeLevelMeta.summary}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StudioSegmented
                      ariaLabel="Sight-reading mode"
                      value={srMode}
                      onValueChange={setSrMode}
                      options={[
                        { value: "snare", label: "Snare / Pad" },
                        { value: "kit", label: "Full Kit" },
                      ]}
                    />
                    <StudioSegmented
                      ariaLabel="Time signature"
                      value={srTsKey}
                      onValueChange={setSrTsKey}
                      options={TIME_SIGNATURES.map((t) => ({ value: t.key, label: t.label }))}
                    />
                    <StudioSegmented
                      ariaLabel="Bar length"
                      value={String(srBars)}
                      onValueChange={(v) => setSrBars(Number(v) as 4 | 8 | 16)}
                      options={[
                        { value: "4", label: "4 bars" },
                        { value: "8", label: "8 bars" },
                        { value: "16", label: "16 bars" },
                      ]}
                    />
                  </div>
                </div>

                {lockedHint ? (
                  <div
                    className="rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold"
                    style={{ backgroundColor: "var(--sf-accent-soft)", color: "var(--sf-text)" }}
                  >
                    <span>{lockedHint}</span>
                    <Link to="/curriculum" className="text-[var(--sf-accent-text)] underline">
                      Open Curriculum →
                    </Link>
                  </div>
                ) : null}
              </div>

              {/* Live Engraved Preview right on the Browse Card! */}
              <div className="rounded-2xl border border-[var(--sf-border-subtle)] bg-[var(--sf-score-bg)] px-4 py-3">
                <NotationPreview score={sightPreviewScore} maxBars={4} theme={store.preferences.theme} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <StudioButton
                    variant="primary"
                    size="lg"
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
                    <Play className="h-4 w-4 fill-current" />
                    Play Sight-Reading
                  </StudioButton>

                  <StudioButton
                    variant="secondary"
                    size="md"
                    onClick={() => setSrSeed((s) => s + 37)}
                  >
                    <RefreshCw className="h-4 w-4" />
                    New Rhythm
                  </StudioButton>

                  <StudioButton
                    variant="ghost"
                    size="md"
                    onClick={() => void copySightChallenge()}
                  >
                    {copiedLink ? (
                      <Check className="h-4 w-4" style={{ color: "var(--sf-perfect)" }} />
                    ) : (
                      <Share2 className="h-4 w-4" />
                    )}
                    {copiedLink ? "Link Copied" : "Share"}
                    {!copiedLink ? <Copy className="h-3.5 w-3.5 opacity-60" /> : null}
                  </StudioButton>
                </div>

                <StudioSwitch label="Include Rests" checked={srRests} onCheckedChange={setSrRests} />
              </div>
            </div>
          </section>

          {/* Glisso Minigames-Style Illustrated Specialty Drill Cards */}
          <section className="space-y-3.5">
            <h2 className="text-xl font-extrabold text-[var(--sf-text)]">Specialty Drills</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  tab: "dropout" as const,
                  title: "Dropout",
                  desc: "Keep tapping in time while the metronome goes silent, then inspect your millisecond drift.",
                  bg: "var(--sf-card-slate)",
                  art: "dropout" as const,
                  badge: `Up to ${unlocks.maxDropoutBars} silent bars`,
                },
                {
                  tab: "parrot" as const,
                  title: "Rhythm Parrot",
                  desc: "Hear a groove or snare phrase, then echo it back purely by ear before revealing the notes.",
                  bg: "var(--sf-card-emerald)",
                  art: "parrot" as const,
                  badge: unlocks.parrotKitUnlocked ? "Snare & Kit" : "Snare (Kit at Unit 2)",
                },
                {
                  tab: "polyrhythm" as const,
                  title: "Polyrhythm",
                  desc: "Build 3:2, 4:3, 5:4, and 7:4 independence across 7 guided single-limb to combined stages.",
                  bg: "var(--sf-card-teal)",
                  art: "polyrhythm" as const,
                  badge: unlocks.polyrhythmUnlocked ? "7 stages · 5 ratios" : "Unlocks at Unit 3",
                },
              ].map((card) => (
                <button
                  key={card.tab}
                  type="button"
                  onClick={() => setTab(card.tab)}
                  className="sf-card overflow-hidden text-left group hover:-translate-y-0.5 transition duration-150 cursor-pointer flex flex-col"
                >
                  <div className="h-40 p-4 flex items-center justify-center" style={{ backgroundColor: card.bg }}>
                    <DrillArtwork kind={card.art} />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-extrabold text-[var(--sf-text)] group-hover:underline">
                          {card.title}
                        </h3>
                        {card.tab === "polyrhythm" && !unlocks.polyrhythmUnlocked ? (
                          <Lock className="h-4 w-4 text-[var(--sf-muted)]" />
                        ) : null}
                      </div>
                      <p className="text-sm font-medium text-[var(--sf-muted)] leading-snug">
                        {card.desc}
                      </p>
                    </div>
                    <div className="text-xs font-bold text-[var(--sf-accent-text)]">
                      {card.badge} →
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
