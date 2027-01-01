import { Link, createFileRoute } from "@tanstack/react-router";
import { Check, Copy, Ear, Headphones, Lock, RefreshCw, Share2, Timer } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import { PracticeStage } from "@/components/PracticeStage";
import {
  StudioButton,
  StudioSegmented,
  StudioSlider,
  StudioSwitch,
  StudioTabs,
  StudioTabsList,
  StudioTabsPanel,
  StudioTabsTab,
} from "@/components/ui/primitives";
import { evaluateUnlocks } from "@/domain/curriculum";
import {
  buildParrotScore,
  buildPolyrhythmScore,
  generateSightReadingScore,
  POLYRHYTHM_STAGES,
  SIGHT_READING_LEVELS,
  type PolyrhythmRatio,
  type PolyrhythmStage,
  type RhythmLevel,
} from "@/domain/generators";
import { gradeDropoutRun, type DropoutResult } from "@/domain/grader";
import type { Hand, ScoreMode, TimeSignature } from "@/domain/score";
import {
  recordDropoutCompletion,
  recordSpecialDrillCompletion,
  useStickFlowStore,
} from "@/storage/progressStore";

export const Route = createFileRoute("/drills")({
  component: DrillsPage,
});

const TIME_SIGNATURES: readonly { key: string; label: string; value: TimeSignature }[] = [
  { key: "4/4", label: "4/4", value: { beats: 4, beatValue: 4 } },
  { key: "3/4", label: "3/4", value: { beats: 3, beatValue: 4 } },
  { key: "6/8", label: "6/8", value: { beats: 6, beatValue: 8 } },
  { key: "5/4", label: "5/4", value: { beats: 5, beatValue: 4 } },
  { key: "7/8", label: "7/8", value: { beats: 7, beatValue: 8 } },
];

type ParrotRevealView = "stop" | "bar" | "scroll";

function DropoutDrillPanel({
  maxSilentBars,
  latencyOffsetMs,
}: {
  maxSilentBars: number;
  latencyOffsetMs: number;
}) {
  const [bpm, setBpm] = useState(96);
  const [silentBars, setSilentBars] = useState<number>(() => Math.min(4, maxSilentBars));
  const [running, setRunning] = useState(false);
  const [phaseLabel, setPhaseLabel] = useState("Ready — tap Space or the pad below on every beat");
  const [result, setResult] = useState<DropoutResult | null>(null);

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
    <div className="space-y-4">
      <div className="sf-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[var(--sf-text)] flex items-center gap-2">
              <Timer className="h-4 w-4 text-[var(--sf-accent)]" />
              Dropout — Internal Clock Trainer
            </h2>
            <p className="text-xs text-[var(--sf-muted)]">
              Hear 2 bars of click, then keep tapping the quarter-note pulse in silence (calibrated
              with your {latencyOffsetMs >= 0 ? "+" : ""}
              {latencyOffsetMs}ms offset).
            </p>
          </div>
          <div className="flex gap-2">
            <StudioButton variant="primary" onClick={running ? stopDropout : startDropout}>
              {running ? "Stop" : "Start Dropout"}
            </StudioButton>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <StudioSlider
            label="Tempo (BPM)"
            value={bpm}
            min={60}
            max={180}
            valueLabel={`${bpm} BPM`}
            onChange={setBpm}
          />
          <div className="space-y-1.5">
            <div className="text-xs text-[var(--sf-muted)] font-medium">
              Silent Bars (max unlocked: {maxSilentBars})
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 4, 8, 16, 32].map((b) => {
                const locked = b > maxSilentBars;
                return (
                  <button
                    key={b}
                    type="button"
                    disabled={locked}
                    onClick={() => setSilentBars(b)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono transition ${
                      locked
                        ? "opacity-45 cursor-not-allowed border-[var(--sf-border)] text-[var(--sf-muted)]"
                        : silentBars === b
                          ? "bg-[var(--sf-accent)] text-[var(--sf-accent-ink)] font-bold border-[var(--sf-accent)] cursor-pointer"
                          : "bg-[var(--sf-surface-2)] border-[var(--sf-border)] text-[var(--sf-text)] cursor-pointer"
                    }`}
                  >
                    {locked ? `🔒 ${b}` : `${b} bars`}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="sf-card-elevated p-4 text-center space-y-3">
          <p className="text-sm font-semibold text-[var(--sf-text)]">{phaseLabel}</p>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              registerTap();
            }}
            className="w-full max-w-md mx-auto h-24 rounded-2xl border-2 border-[var(--sf-accent)]/60 bg-[var(--sf-accent)]/10 hover:bg-[var(--sf-accent)]/20 active:scale-[0.99] transition text-base font-bold text-[var(--sf-accent)] cursor-pointer select-none"
          >
            Tap Here or Press Space / F / J on Every Beat
          </button>
        </div>

        {result ? (
          <div className="sf-card-elevated p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className={`font-bold ${result.passed ? "text-emerald-400" : "text-orange-400"}`}>
                {result.passed ? "PASS — Steady Internal Clock!" : "Needs Work — Keep Practicing"}
              </span>
              <span className="font-mono text-xs text-[var(--sf-muted)]">
                Avg Drift: ±{result.meanAbsDriftMs}ms · Max Drift: ±{result.maxAbsDriftMs}ms (limit ±{result.limitMs}ms)
              </span>
            </div>

            <svg
              viewBox="0 0 600 180"
              role="img"
              aria-label="Per-tap timing drift plot in milliseconds"
              className="w-full h-44 rounded-lg bg-[var(--sf-score-bg)] border border-[var(--sf-border)]"
            >
              <line x1="20" x2="580" y1={yForMs(-limit)} y2={yForMs(-limit)} stroke="#38bdf8" strokeDasharray="4 4" strokeOpacity="0.6" />
              <line x1="20" x2="580" y1="90" y2="90" stroke="#94a3b8" strokeOpacity="0.5" />
              <line x1="20" x2="580" y1={yForMs(limit)} y2={yForMs(limit)} stroke="#f97316" strokeDasharray="4 4" strokeOpacity="0.6" />
              <text x="24" y={yForMs(-limit) - 4} fill="#38bdf8" fontSize="10">-{limit}ms (early)</text>
              <text x="24" y="86" fill="#94a3b8" fontSize="10">0ms (on beat)</text>
              <text x="24" y={yForMs(limit) + 12} fill="#f97316" fontSize="10">+{limit}ms (late)</text>
              {result.points.map((pt, idx) => {
                const x =
                  30 + (idx / Math.max(1, result.points.length - 1)) * 540;
                const y = pt.driftMs === null ? 90 : yForMs(pt.driftMs);
                const fill =
                  pt.driftMs === null ? "#ef4444" : pt.inBounds ? "#22c55e" : "#f97316";
                return (
                  <circle key={pt.beatIndex} cx={x} cy={y} r={pt.driftMs === null ? 3 : 4.5} fill={fill}>
                    <title>
                      Beat {pt.beatIndex}: {pt.driftMs === null ? "Missed" : `${pt.driftMs >= 0 ? "+" : ""}${pt.driftMs}ms`}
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

function ParrotDrillPanel({
  maxLevel,
  kitUnlocked,
}: {
  maxLevel: number;
  kitUnlocked: boolean;
}) {
  const [mode, setMode] = useState<ScoreMode>("snare");
  const [level, setLevel] = useState<RhythmLevel>(1);
  const [bars, setBars] = useState<1 | 2>(1);
  const [seed, setSeed] = useState(777);
  const [revealView, setRevealView] = useState<ParrotRevealView>("bar");
  const [phase, setPhase] = useState<"listen" | "echo" | "revealed">("listen");
  const [listening, setListening] = useState(false);

  const score = useMemo(
    () =>
      buildParrotScore({
        seed,
        level,
        mode,
        bpm: 88,
        bars,
      }),
    [bars, level, mode, seed],
  );

  const resetParrotListen = () => {
    getDrumAudioEngine().stop();
    setListening(false);
    setPhase("listen");
  };

  const listenPhrase = () => {
    const engine = getDrumAudioEngine();
    engine.ensureContext();
    setListening(true);
    setPhase("listen");
    engine.startTransport({
      score,
      bpm: score.bpm,
      countInBars: 1,
      playMetronome: true,
      playGuideNotes: true,
      loop: false,
      onComplete: () => {
        setListening(false);
        setPhase("echo");
      },
    });
  };

  const hideNotation =
    revealView === "stop" || (revealView === "bar" && phase !== "revealed");

  return (
    <div className="space-y-4">
      <div className="sf-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Ear className="h-4 w-4 text-[var(--sf-accent)]" />
              Rhythm Parrot (Call &amp; Response)
            </div>
            <StudioSegmented
              ariaLabel="Parrot mode"
              value={mode}
              onValueChange={(next) => {
                if (next === "kit" && !kitUnlocked) return;
                setMode(next);
                resetParrotListen();
              }}
              options={[
                { value: "snare", label: "Snare Echo" },
                {
                  value: "kit",
                  label: kitUnlocked ? "Kit Groove Echo" : "🔒 Kit Echo (Unit 2)",
                },
              ]}
            />
            <StudioSegmented
              ariaLabel="Parrot bar count"
              value={String(bars)}
              onValueChange={(v) => {
                setBars(Number(v) as 1 | 2);
                resetParrotListen();
              }}
              options={[
                { value: "1", label: "1 Bar" },
                { value: "2", label: "2 Bars" },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StudioSegmented<ParrotRevealView>
              ariaLabel="Parrot reveal view"
              value={revealView}
              onValueChange={setRevealView}
              options={[
                { value: "stop", label: "Stop (Hidden)" },
                { value: "bar", label: "Bar (Reveal After)" },
                { value: "scroll", label: "Scroll (Peek)" },
              ]}
            />
            <StudioButton
              size="sm"
              variant="secondary"
              onClick={() => {
                setSeed((s) => s + 19);
                resetParrotListen();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" /> New Phrase
            </StudioButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--sf-border)]">
          <div className="flex flex-wrap gap-1.5">
            {([1, 2, 3, 4, 5, 6, 7, 8] as RhythmLevel[]).map((l) => {
              const locked = l > maxLevel;
              return (
                <button
                  key={l}
                  type="button"
                  disabled={locked}
                  onClick={() => {
                    setLevel(l);
                    resetParrotListen();
                  }}
                  className={`px-2.5 py-1 rounded-md border text-xs font-mono ${
                    locked
                      ? "opacity-45 cursor-not-allowed border-[var(--sf-border)] text-[var(--sf-muted)]"
                      : level === l
                        ? "bg-[var(--sf-accent)] text-[var(--sf-accent-ink)] font-bold border-[var(--sf-accent)] cursor-pointer"
                        : "bg-[var(--sf-surface-2)] border-[var(--sf-border)] text-[var(--sf-text)] cursor-pointer"
                  }`}
                >
                  {locked ? `🔒 L${l}` : `L${l}`}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <StudioButton variant="primary" size="sm" disabled={listening} onClick={listenPhrase}>
              <Headphones className="h-3.5 w-3.5" />
              {listening ? "Listening..." : "1. Listen to Phrase"}
            </StudioButton>
            <span className="text-xs text-[var(--sf-muted)]">
              {phase === "listen"
                ? "Step 1: Listen first"
                : phase === "echo"
                  ? "Step 2: Press Play below to echo by ear (guide drums muted)"
                  : "Phrase revealed!"}
            </span>
          </div>
        </div>
      </div>

      <PracticeStage
        score={score}
        hideNotation={hideNotation}
        overrideGuideNotes={false}
        disabledPlay={listening || phase === "listen"}
        onTakeComplete={(res) => {
          setPhase("revealed");
          if (res.accuracy >= 85) {
            recordSpecialDrillCompletion("parrot");
          }
        }}
      />
    </div>
  );
}

function DrillsPage() {
  const store = useStickFlowStore();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);

  const [srMode, setSrMode] = useState<ScoreMode>("snare");
  const [srLevel, setSrLevel] = useState<RhythmLevel>(1);
  const [srTsKey, setSrTsKey] = useState("4/4");
  const [srBars, setSrBars] = useState<4 | 8 | 16>(4);
  const [srRests, setSrRests] = useState(true);
  const [srSeed, setSrSeed] = useState(1042);
  const [copiedLink, setCopiedLink] = useState(false);

  const [polyMode, setPolyMode] = useState<ScoreMode>("snare");
  const [polyRatio, setPolyRatio] = useState<PolyrhythmRatio>("3:2");
  const [polyStage, setPolyStage] = useState<PolyrhythmStage>(1);
  const [polyLead, setPolyLead] = useState<Hand>("R");

  const sightReadingScore = useMemo(() => {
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
  }, [srSeed, srLevel, srMode, srBars, srTsKey, srRests]);

  const polyScore = useMemo(
    () =>
      buildPolyrhythmScore({
        ratio: polyRatio,
        stage: polyStage,
        mode: polyMode,
        lead: polyLead,
        bpm: 86,
      }),
    [polyRatio, polyStage, polyMode, polyLead],
  );

  const copySightReadingChallenge = async () => {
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
      <div>
        <h1 className="text-2xl font-black tracking-tight text-[var(--sf-text)]">
          Rhythm &amp; Kit Drills
        </h1>
        <p className="text-sm text-[var(--sf-muted)]">
          8-Level Sight-Reading Generator, Dropout Internal Clock, Rhythm Parrot Ear Echo, and
          7-Stage Polyrhythm Independence.
        </p>
      </div>

      <StudioTabs defaultValue="sightreading" className="space-y-4">
        <StudioTabsList className="flex flex-wrap gap-2 border-b border-[var(--sf-border)] pb-3">
          {[
            { value: "sightreading", label: "Sight-Reading (8 Levels)" },
            { value: "dropout", label: "Dropout (Internal Clock)" },
            { value: "parrot", label: "Rhythm Parrot (Echo)" },
            { value: "polyrhythm", label: "Polyrhythm Trainer" },
          ].map((tab) => (
            <StudioTabsTab
              key={tab.value}
              value={tab.value}
              className="px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-muted)] data-[selected]:bg-[var(--sf-accent)] data-[selected]:text-[var(--sf-accent-ink)] data-[selected]:border-[var(--sf-accent)] cursor-pointer transition"
            >
              {tab.label}
            </StudioTabsTab>
          ))}
        </StudioTabsList>

        <StudioTabsPanel value="sightreading" className="space-y-4">
          <div className="sf-card p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <StudioSegmented
                  ariaLabel="Sight-reading mode"
                  value={srMode}
                  onValueChange={setSrMode}
                  options={[
                    { value: "snare", label: "Snare / Pad" },
                    { value: "kit", label: "Full Drum Kit" },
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

              <div className="flex flex-wrap items-center gap-2">
                <StudioSwitch label="Rests" checked={srRests} onCheckedChange={setSrRests} />
                <StudioButton size="sm" variant="secondary" onClick={() => setSrSeed((s) => s + 37)}>
                  <RefreshCw className="h-3.5 w-3.5" /> New Rhythm
                </StudioButton>
                <StudioButton
                  size="sm"
                  variant="ghost"
                  onClick={() => void copySightReadingChallenge()}
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
                  {copiedLink ? "Copied" : "Share"}
                  {!copiedLink ? <Copy className="h-3 w-3 opacity-60" /> : null}
                </StudioButton>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
              {SIGHT_READING_LEVELS.map((lvl) => {
                const locked = lvl.level > unlocks.maxSightReadingLevel;
                return (
                  <button
                    key={lvl.level}
                    type="button"
                    disabled={locked}
                    onClick={() => setSrLevel(lvl.level)}
                    className={`rounded-lg border p-2 text-left transition ${
                      locked
                        ? "opacity-45 cursor-not-allowed border-[var(--sf-border)] bg-[var(--sf-surface-2)]/40"
                        : srLevel === lvl.level
                          ? "bg-[var(--sf-accent)]/15 border-[var(--sf-accent)] cursor-pointer"
                          : "bg-[var(--sf-surface-2)] border-[var(--sf-border)] cursor-pointer"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>L{lvl.level}</span>
                      {locked ? <Lock className="h-3 w-3" /> : null}
                    </div>
                    <div className="text-[10px] text-[var(--sf-muted)] line-clamp-2 mt-0.5">
                      {locked ? `Unit ${lvl.requiredUnit} mastery` : lvl.summary}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <PracticeStage score={sightReadingScore} />
        </StudioTabsPanel>

        <StudioTabsPanel value="dropout">
          <DropoutDrillPanel
            maxSilentBars={unlocks.maxDropoutBars}
            latencyOffsetMs={store.preferences.latencyOffsetMs}
          />
        </StudioTabsPanel>

        <StudioTabsPanel value="parrot">
          <ParrotDrillPanel
            maxLevel={unlocks.maxSightReadingLevel}
            kitUnlocked={unlocks.parrotKitUnlocked}
          />
        </StudioTabsPanel>

        <StudioTabsPanel value="polyrhythm" className="space-y-4">
          {!unlocks.polyrhythmUnlocked ? (
            <div className="sf-card p-6 text-center space-y-3">
              <Lock className="h-8 w-8 text-[var(--sf-accent)] mx-auto" />
              <h2 className="text-lg font-bold text-[var(--sf-text)]">
                Polyrhythm Trainer Unlocks at Unit 3 Mastery
              </h2>
              <p className="text-sm text-[var(--sf-muted)] max-w-md mx-auto">
                Master Unit 3 (Essential Rudiments &amp; Sticking)—or pass Placement Test Stage 2—to
                unlock the 7-stage Snare &amp; Full-Kit Polyrhythm Trainer.
              </p>
              <Link to="/curriculum" className="inline-block no-underline">
                <StudioButton variant="primary">Go to Curriculum / Placement Test</StudioButton>
              </Link>
            </div>
          ) : (
            <>
              <div className="sf-card p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <StudioSegmented
                    ariaLabel="Polyrhythm mode"
                    value={polyMode}
                    onValueChange={setPolyMode}
                    options={[
                      { value: "snare", label: "Hands (Snare/Pad)" },
                      { value: "kit", label: "Kit Independence (Ride vs. Kick/Snare)" },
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
                      className={`rounded-lg border p-2 text-left transition cursor-pointer ${
                        polyStage === st.stage
                          ? "bg-[var(--sf-accent)]/15 border-[var(--sf-accent)]"
                          : "bg-[var(--sf-surface-2)] border-[var(--sf-border)]"
                      }`}
                    >
                      <div className="text-xs font-bold">Stage {st.stage}</div>
                      <div className="text-[10px] text-[var(--sf-muted)] mt-0.5">{st.title}</div>
                    </button>
                  ))}
                </div>
              </div>

              <PracticeStage
                score={polyScore}
                onTakeComplete={(res) => {
                  if (res.accuracy >= 85) recordSpecialDrillCompletion("polyrhythm");
                }}
              />
            </>
          )}
        </StudioTabsPanel>
      </StudioTabs>
    </div>
  );
}
