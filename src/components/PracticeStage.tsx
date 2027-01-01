import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Flame,
  Gauge,
  Headphones,
  Mic,
  MicOff,
  Minus,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Settings,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import { MicOnsetDetector } from "@/audio/micOnset";
import { getMidiInputManager } from "@/audio/midiInput";
import { KitMonitor, type PadFlashState } from "@/components/KitMonitor";
import {
  NotationStage,
  type LiveFeedbackBanner,
  type NotationStageHandle,
} from "@/components/NotationStage";
import {
  StudioButton,
  StudioDialog,
  StudioSegmented,
  StudioSlider,
  StudioSwitch,
} from "@/components/ui/primitives";
import {
  advanceSpeedTrainer,
  classifySingleHit,
  gradePerformance,
  TIMING_WINDOWS_MS,
  wrapHitTimeForCycle,
  type HitEvent,
  type PerformanceResult,
  type SpeedTrainerState,
  type TimingPreset,
} from "@/domain/grader";
import {
  beatsPerMeasure,
  DRUM_PIECES,
  extractMissedMeasuresScore,
  LEFT_HAND_KEY_CODES,
  sliceScoreMeasures,
  totalBeats,
  type DrumPiece,
  type DrumScore,
  type Hand,
  type InputLane,
} from "@/domain/score";
import { submitDailyScoreToConvex, syncGuestAndPullCloud } from "@/lib/convexSync";
import {
  recordScoredTake,
  recordSpecialDrillCompletion,
  updatePreferences,
  useStickFlowStore,
} from "@/storage/progressStore";

export interface PracticeStageNextAction {
  label: string;
  onClick: () => void;
}

export interface PracticeStageProps {
  score: DrumScore;
  backTo?: string;
  backLabel?: string;
  onBack?: () => void;
  topBarExtra?: React.ReactNode;
  lessonMeta?: {
    lessonId: string;
    targetBpm: number;
    minAccuracy: number;
  };
  rudimentId?: string;
  dailyDateKey?: string;
  placementMeta?: {
    stage: 1 | 2 | 3;
    targetBpm: number;
    minAccuracy: number;
  };
  hideNotation?: boolean;
  overrideGuideNotes?: boolean;
  disabledPlay?: boolean;
  idlePromptOverride?: string;
  primaryActionOverride?: {
    label: string;
    onClick: () => void;
    disabled?: boolean;
  } | null;
  onBpmChange?: (bpm: number) => void;
  nextAction?: PracticeStageNextAction | null;
  onTakeComplete?: (result: PerformanceResult, xpGained: number, newlyMastered: boolean) => void;
}

const KEY_TO_PIECE: Record<string, DrumPiece> = Object.fromEntries(
  Object.values(DRUM_PIECES).map((m) => [m.defaultKeyCode, m.piece]),
);

function isSnarePlayableKey(e: KeyboardEvent): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  if (
    e.code === "Tab" ||
    e.code === "Escape" ||
    e.code === "Enter" ||
    e.code === "Space" ||
    e.code === "Backspace" ||
    e.code === "CapsLock" ||
    e.code.startsWith("Shift") ||
    e.code.startsWith("Control") ||
    e.code.startsWith("Alt") ||
    e.code.startsWith("Meta") ||
    e.code.startsWith("Arrow") ||
    e.code.startsWith("F")
  ) {
    return false;
  }
  return e.key.length === 1;
}

export function PracticeStage(props: PracticeStageProps) {
  return <PracticeStageInner key={props.score.id} {...props} />;
}

function PracticeStageInner({
  score,
  backTo,
  backLabel = "Back",
  onBack,
  topBarExtra,
  lessonMeta,
  rudimentId,
  dailyDateKey,
  placementMeta,
  hideNotation = false,
  overrideGuideNotes,
  disabledPlay = false,
  idlePromptOverride,
  primaryActionOverride,
  onBpmChange,
  nextAction,
  onTakeComplete,
}: PracticeStageProps) {
  const store = useStickFlowStore();
  const prefs = store.preferences;

  const [bpmOverride, setBpmOverride] = useState<number | null>(null);
  const [missedOverride, setMissedOverride] = useState<DrumScore | null>(null);
  const [loopStartBar, setLoopStartBar] = useState(1);
  const [loopEndBar, setLoopEndBar] = useState(score.bars);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [playAlongSelfCheck, setPlayAlongSelfCheck] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(true);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [inputLane, setInputLane] = useState<InputLane>("keys");
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [appliedCalibKey, setAppliedCalibKey] = useState<number | null>(null);

  const bpm = bpmOverride ?? score.bpm;
  const activeScore = missedOverride ?? score;
  const clampedEndBar = Math.min(loopEndBar, activeScore.bars);
  const clampedStartBar = Math.min(loopStartBar, clampedEndBar);

  const [speedTrainer, setSpeedTrainer] = useState<SpeedTrainerState>({
    enabled: false,
    currentBpm: score.bpm,
    maxBpm: Math.min(240, score.bpm + 60),
    stepBpm: 5,
    barsPerStep: 2,
    cleanBarsStreak: 0,
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [flashes, setFlashes] = useState<PadFlashState[]>([]);
  const [liveFeedback, setLiveFeedback] = useState<LiveFeedbackBanner | null>(null);
  const [lastResult, setLastResult] = useState<{
    result: PerformanceResult;
    xpGained: number;
    newlyMastered: boolean;
    takeKey: number;
  } | null>(null);

  const effectiveScore = useMemo(() => {
    if (clampedStartBar === 1 && clampedEndBar === activeScore.bars) return activeScore;
    return sliceScoreMeasures(activeScore, clampedStartBar, clampedEndBar);
  }, [activeScore, clampedEndBar, clampedStartBar]);

  const isWholeScore =
    missedOverride === null && clampedStartBar === 1 && clampedEndBar === score.bars;

  const stageRef = useRef<NotationStageHandle | null>(null);
  const hitsRef = useRef<HitEvent[]>([]);
  const lastCompletedCycleHitsRef = useRef<HitEvent[]>([]);
  const playStartSecRef = useRef(0);
  const cycleSecRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const micRef = useRef<MicOnsetDetector | null>(null);
  const isPlayingRef = useRef(false);
  const bpmRef = useRef(bpm);
  const effectiveScoreRef = useRef(effectiveScore);
  const loopEnabledRef = useRef(loopEnabled);
  const speedTrainerRef = useRef(speedTrainer);
  const lastHitLaneRef = useRef<InputLane>(inputLane);
  const feedbackKeyRef = useRef(0);
  const flashIdRef = useRef(0);
  const takeKeyRef = useRef(0);
  const startPlaybackRef = useRef<(overrideBpm?: number) => void>(() => {});

  useEffect(() => {
    bpmRef.current = bpm;
    effectiveScoreRef.current = effectiveScore;
    loopEnabledRef.current = loopEnabled;
    speedTrainerRef.current = speedTrainer;
  }, [bpm, effectiveScore, loopEnabled, speedTrainer]);

  useEffect(() => {
    return () => {
      getDrumAudioEngine().stop();
      micRef.current?.stop();
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const flashPad = useCallback((piece: DrumPiece, hand?: Hand) => {
    const id = ++flashIdRef.current;
    setFlashes((prev) => [...prev, { id, piece, hand }]);
    window.setTimeout(() => {
      setFlashes((prev) => prev.filter((f) => f.id !== id));
    }, 180);
  }, []);

  const registerHit = useCallback(
    (piece: DrumPiece, lane: InputLane, velocity: number, hand?: Hand, audioTimeSec?: number) => {
      const engine = getDrumAudioEngine();
      engine.ensureContext();
      if (lane !== "mic") {
        engine.triggerPiece(piece, { velocity });
      }
      flashPad(piece, hand);
      lastHitLaneRef.current = lane;
      setInputLane(lane);

      if (!isPlayingRef.current || playAlongSelfCheck) return;
      const nowSec = audioTimeSec ?? engine.nowSec();
      const rawRelSec = nowSec - playStartSecRef.current;
      const isLooped = loopEnabledRef.current || speedTrainerRef.current.enabled;
      const relSec =
        isLooped && cycleSecRef.current > 0
          ? wrapHitTimeForCycle(rawRelSec, cycleSecRef.current)
          : rawRelSec;

      const hit: HitEvent = {
        timeSec: relSec,
        piece,
        hand,
        velocity,
        inputLane: lane,
      };
      hitsRef.current.push(hit);

      const currentScore = effectiveScoreRef.current;
      const verdictInfo = classifySingleHit(currentScore, hit, {
        bpm: bpmRef.current,
        preset: prefs.timingPreset,
        latencyOffsetMs: prefs.latencyOffsetMs,
        enforceSticking: currentScore.enforceSticking,
      });

      if (verdictInfo) {
        stageRef.current?.markNoteVerdict(verdictInfo.noteId, verdictInfo.verdict);
        feedbackKeyRef.current += 1;
        setLiveFeedback({
          verdict: verdictInfo.verdict,
          offsetMs: verdictInfo.offsetMs,
          pieceLabel: DRUM_PIECES[piece].shortLabel,
          key: feedbackKeyRef.current,
        });
      }
    },
    [flashPad, playAlongSelfCheck, prefs.latencyOffsetMs, prefs.timingPreset],
  );

  const stopPlayback = useCallback(
    (gradeIfLooped = false) => {
      const hitsToGrade =
        hitsRef.current.length > 0 ? hitsRef.current : lastCompletedCycleHitsRef.current;
      const shouldGradeLoop =
        gradeIfLooped &&
        isPlayingRef.current &&
        (loopEnabledRef.current || speedTrainerRef.current.enabled) &&
        hitsToGrade.length > 0 &&
        !playAlongSelfCheck;

      getDrumAudioEngine().stop();
      isPlayingRef.current = false;
      setIsPlaying(false);
      stageRef.current?.setBeat(null, null);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      if (shouldGradeLoop) {
        const target = effectiveScoreRef.current;
        const runBpm = bpmRef.current;
        const lane = lastHitLaneRef.current;
        const result = gradePerformance(target, hitsToGrade, {
          bpm: runBpm,
          preset: prefs.timingPreset,
          inputLane: lane,
          latencyOffsetMs: prefs.latencyOffsetMs,
          enforceSticking: target.enforceSticking,
          wrapCycleSec: cycleSecRef.current,
        });
        const { xpGained, newlyMastered } = recordScoredTake({
          result,
          durationMinutes: Math.max(0.5, (totalBeats(target) * (60 / runBpm)) / 60),
          rudimentId: isWholeScore ? rudimentId : undefined,
        });
        takeKeyRef.current += 1;
        setLastResult({ result, xpGained, newlyMastered, takeKey: takeKeyRef.current });
        onTakeComplete?.(result, xpGained, newlyMastered);
      }
    },
    [
      isWholeScore,
      onTakeComplete,
      playAlongSelfCheck,
      prefs.latencyOffsetMs,
      prefs.timingPreset,
      rudimentId,
    ],
  );

  const finishTake = useCallback(
    (targetScore: DrumScore, usedBpm: number) => {
      stopPlayback(false);
      if (playAlongSelfCheck) return;
      const lane = lastHitLaneRef.current;
      const result = gradePerformance(targetScore, hitsRef.current, {
        bpm: usedBpm,
        preset: prefs.timingPreset,
        inputLane: lane,
        latencyOffsetMs: prefs.latencyOffsetMs,
        enforceSticking: targetScore.enforceSticking,
      });

      const durationMin = Math.max(0.5, (totalBeats(targetScore) * (60 / usedBpm)) / 60);
      const { xpGained, newlyMastered } = recordScoredTake({
        result,
        durationMinutes: durationMin,
        lessonId: isWholeScore ? lessonMeta?.lessonId : undefined,
        lessonTargetBpm: lessonMeta?.targetBpm,
        lessonMinAccuracy: lessonMeta?.minAccuracy,
        rudimentId: isWholeScore ? rudimentId : undefined,
        dailyDateKey: isWholeScore ? dailyDateKey : undefined,
        placementStage: isWholeScore ? placementMeta?.stage : undefined,
        placementTargetBpm: placementMeta?.targetBpm,
        placementMinAccuracy: placementMeta?.minAccuracy,
      });
      takeKeyRef.current += 1;
      setLastResult({ result, xpGained, newlyMastered, takeKey: takeKeyRef.current });
      onTakeComplete?.(result, xpGained, newlyMastered);

      void (async () => {
        try {
          await syncGuestAndPullCloud();
          if (dailyDateKey && isWholeScore && prefs.leaderboardOptIn) {
            await submitDailyScoreToConvex({
              dateKey: dailyDateKey,
              displayName: prefs.displayName,
              accuracy: result.accuracy,
              bpm: result.bpm,
              inputLane: result.inputLane,
            });
          }
        } catch {
          return;
        }
      })();
    },
    [
      dailyDateKey,
      isWholeScore,
      lessonMeta?.lessonId,
      lessonMeta?.minAccuracy,
      lessonMeta?.targetBpm,
      onTakeComplete,
      placementMeta?.minAccuracy,
      placementMeta?.stage,
      placementMeta?.targetBpm,
      playAlongSelfCheck,
      prefs.displayName,
      prefs.latencyOffsetMs,
      prefs.leaderboardOptIn,
      prefs.timingPreset,
      rudimentId,
      stopPlayback,
    ],
  );

  const startPlayback = useCallback(
    (overrideBpm?: number) => {
      const targetScore = effectiveScore;
      const runBpm = overrideBpm ?? bpmRef.current;
      const engine = getDrumAudioEngine();
      engine.ensureContext();
      hitsRef.current = [];
      lastCompletedCycleHitsRef.current = [];
      setLastResult(null);
      setLiveFeedback(null);
      setAppliedCalibKey(null);
      stageRef.current?.resetLiveMarks();

      const isLooped = loopEnabledRef.current || speedTrainerRef.current.enabled;
      const playGuide =
        overrideGuideNotes !== undefined
          ? overrideGuideNotes
          : prefs.playGuideNotes || playAlongSelfCheck;

      const { playStartSec, totalPlaySec } = engine.startTransport({
        score: targetScore,
        bpm: runBpm,
        countInBars: 1,
        playMetronome: metronomeOn,
        playGuideNotes: playGuide,
        loop: isLooped,
        onCycleComplete: () => {
          const cycleHits = hitsRef.current;
          if (cycleHits.length > 0) {
            lastCompletedCycleHitsRef.current = cycleHits;
          }
          hitsRef.current = [];
          stageRef.current?.resetLiveMarks();
          if (!speedTrainerRef.current.enabled || playAlongSelfCheck) return;
          const cycleRes = gradePerformance(targetScore, cycleHits, {
            bpm: runBpm,
            preset: prefs.timingPreset,
            inputLane: lastHitLaneRef.current,
            latencyOffsetMs: prefs.latencyOffsetMs,
            enforceSticking: targetScore.enforceSticking,
            wrapCycleSec: totalPlaySec,
          });
          const { next, bumped } = advanceSpeedTrainer(speedTrainerRef.current, cycleRes.accuracy);
          setSpeedTrainer(next);
          if (bumped) {
            setBpmOverride(next.currentBpm);
            recordSpecialDrillCompletion("speed-bump");
            startPlaybackRef.current(next.currentBpm);
          }
        },
        onComplete: () => {
          finishTake(targetScore, runBpm);
        },
      });

      playStartSecRef.current = playStartSec;
      cycleSecRef.current = totalPlaySec;
      isPlayingRef.current = true;
      setIsPlaying(true);

      const barBeats = beatsPerMeasure(targetScore.timeSignature);
      const cycleBeats = totalBeats(targetScore);
      const tick = () => {
        if (!isPlayingRef.current) return;
        const elapsedSec = engine.nowSec() - playStartSec;
        const beatPos = elapsedSec / (60 / runBpm);
        const displayBeat = isLooped && beatPos >= 0 ? beatPos % cycleBeats : beatPos;
        let countLabel: string | null = null;
        if (beatPos < 0) {
          const countBeatNum = Math.max(
            1,
            Math.min(Math.ceil(barBeats), Math.floor(barBeats + beatPos) + 1),
          );
          countLabel = `Count-in · ${countBeatNum}`;
        }
        stageRef.current?.setBeat(displayBeat, countLabel);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    },
    [
      effectiveScore,
      finishTake,
      metronomeOn,
      overrideGuideNotes,
      playAlongSelfCheck,
      prefs.latencyOffsetMs,
      prefs.playGuideNotes,
      prefs.timingPreset,
    ],
  );

  useEffect(() => {
    startPlaybackRef.current = startPlayback;
  }, [startPlayback]);

  useEffect(() => {
    const midi = getMidiInputManager();
    const unsub = midi.onHit((payload) => {
      registerHit(payload.piece, "midi", payload.velocity, payload.hand);
    });
    return unsub;
  }, [registerHit]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || customizeOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === "Escape" && isPlayingRef.current) {
        e.preventDefault();
        stopPlayback(true);
        return;
      }

      if (e.code === "KeyR" && !e.metaKey && !e.ctrlKey && e.shiftKey) {
        e.preventDefault();
        if (!disabledPlay) startPlayback();
        return;
      }

      if (e.code === "Enter") {
        e.preventDefault();
        if (isPlayingRef.current) stopPlayback(true);
        else if (!disabledPlay) startPlayback();
        return;
      }

      if (effectiveScore.mode === "snare") {
        if (e.code === "Space") {
          e.preventDefault();
          if (isPlayingRef.current) stopPlayback(true);
          else if (!disabledPlay) startPlayback();
          return;
        }
        if (!isSnarePlayableKey(e)) return;
        e.preventDefault();
        const hand: Hand = LEFT_HAND_KEY_CODES.has(e.code) ? "L" : "R";
        registerHit("snare", "keys", 102, hand);
        return;
      }

      const mappedPiece = KEY_TO_PIECE[e.code];
      if (mappedPiece) {
        e.preventDefault();
        const hand: Hand | undefined =
          mappedPiece === "kick" || mappedPiece === "hihat-pedal"
            ? undefined
            : LEFT_HAND_KEY_CODES.has(e.code)
              ? "L"
              : "R";
        registerHit(mappedPiece, "keys", 104, hand);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [customizeOpen, disabledPlay, effectiveScore.mode, registerHit, startPlayback, stopPlayback]);

  const toggleMic = async () => {
    if (micActive) {
      micRef.current?.stop();
      setMicActive(false);
      setMicLevel(0);
      lastHitLaneRef.current = "keys";
      setInputLane("keys");
      return;
    }
    setMicError(null);
    try {
      const engine = getDrumAudioEngine();
      const ctx = engine.ensureContext();
      if (!micRef.current) micRef.current = new MicOnsetDetector();
      micRef.current.setConfig({
        threshold: prefs.micThreshold,
        refractoryMs: prefs.micRefractoryMs,
      });
      await micRef.current.start(ctx, {
        onOnset: (audioTimeSec, amp) => {
          registerHit("snare", "mic", Math.round(amp * 127), undefined, audioTimeSec);
        },
        onLevel: (lvl) => setMicLevel(lvl),
      });
      setMicActive(true);
      lastHitLaneRef.current = "mic";
      setInputLane("mic");
    } catch (err) {
      setMicError(err instanceof Error ? err.message : "Could not access microphone");
    }
  };

  const updateBpm = (next: number) => {
    const bounded = Math.max(40, Math.min(240, next));
    if (isPlayingRef.current) {
      stopPlayback(false);
    }
    setBpmOverride(bounded);
    setSpeedTrainer((p) => ({ ...p, currentBpm: bounded }));
    onBpmChange?.(bounded);
  };

  const idlePrompt =
    idlePromptOverride ??
    (effectiveScore.mode === "snare"
      ? "Press Space to start · Left half keys (D/F) = L · Right half (J/K) = R · Tap drum or connect MIDI/Mic"
      : "Press Enter to start · Space = Kick · F = Snare · J = Hi-Hat · Tap any drum or connect MIDI");

  const calibrationHintMs = lastResult?.result.calibrationHintMs ?? null;
  const calibrationNeeded =
    lastResult !== null &&
    calibrationHintMs !== null &&
    appliedCalibKey !== lastResult.takeKey;

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Glisso-style minimal 1-row top bar */}
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 px-4 md:px-7 py-3 bg-[var(--sf-bg)]/95 backdrop-blur-xs border-b border-[var(--sf-border-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBack ? (
            <button
              type="button"
              onClick={() => {
                stopPlayback(false);
                onBack();
              }}
              aria-label={backLabel}
              className="h-9 w-9 rounded-xl flex items-center justify-center text-[var(--sf-text)] hover:bg-[var(--sf-surface)] transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          ) : backTo ? (
            <Link
              to={backTo}
              aria-label={backLabel}
              onClick={() => stopPlayback(false)}
              className="h-9 w-9 rounded-xl flex items-center justify-center text-[var(--sf-text)] hover:bg-[var(--sf-surface)] transition shrink-0"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
          ) : null}

          <div className="min-w-0">
            <h1 className="text-base md:text-lg font-extrabold text-[var(--sf-text)] truncate leading-tight">
              {effectiveScore.title}
            </h1>
            {effectiveScore.subtitle ? (
              <p className="text-xs font-semibold text-[var(--sf-muted)] truncate leading-tight">
                {effectiveScore.subtitle}
              </p>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {topBarExtra}

          {/* Compact BPM Stepper */}
          <div className="inline-flex items-center rounded-xl bg-[var(--sf-surface)] border border-[var(--sf-border)] px-1 py-1 gap-1 shadow-xs">
            <button
              type="button"
              aria-label="Decrease tempo by 5 BPM"
              onClick={() => updateBpm(bpm - 5)}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)] cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="font-mono text-xs font-bold text-[var(--sf-text)] px-1.5 min-w-[60px] text-center">
              {bpm} BPM
            </span>
            <button
              type="button"
              aria-label="Increase tempo by 5 BPM"
              onClick={() => updateBpm(bpm + 5)}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <StudioButton
            variant="secondary"
            size="sm"
            onClick={() => setCustomizeOpen(true)}
            className="bg-[var(--sf-surface)]"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span className="hidden sm:inline">Customize</span>
          </StudioButton>

          <button
            type="button"
            aria-label={metronomeOn ? "Mute metronome click" : "Enable metronome click"}
            title={metronomeOn ? "Click On" : "Click Off"}
            onClick={() => setMetronomeOn((v) => !v)}
            className="h-9 w-9 rounded-xl flex items-center justify-center border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)] cursor-pointer transition"
          >
            {metronomeOn ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4 text-[var(--sf-muted)]" />
            )}
          </button>

          <Link
            to="/settings"
            aria-label="Studio settings"
            title="Settings"
            className="hidden sm:flex h-9 w-9 rounded-xl items-center justify-center border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)] transition"
          >
            <Settings className="h-4 w-4" />
          </Link>
        </div>
      </header>

      {/* Main Stage Area — Notation Hero + Play Controls + Visual Instrument */}
      <div className="flex-1 flex flex-col justify-center gap-4 md:gap-6 px-3 sm:px-6 md:px-10 py-4 md:py-6 max-w-6xl w-full mx-auto">
        <NotationStage
          ref={stageRef}
          score={effectiveScore}
          bpm={bpm}
          showBeginnerOverlay={prefs.showBeginnerOverlay}
          showStickingLabels={prefs.showStickingLabels}
          showCountSyllables={prefs.showCountSyllables}
          evaluations={lastResult?.result.evaluations}
          liveFeedback={liveFeedback}
          hideNotation={hideNotation}
          isPlaying={isPlaying}
          idlePrompt={idlePrompt}
          theme={prefs.theme}
        />

        {/* Compact Centered Transport Strip */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {primaryActionOverride && !isPlaying ? (
            <StudioButton
              variant="primary"
              size="lg"
              disabled={primaryActionOverride.disabled}
              onClick={primaryActionOverride.onClick}
              className="min-w-[168px]"
            >
              <Headphones className="h-4 w-4" />
              {primaryActionOverride.label}
            </StudioButton>
          ) : (
            <StudioButton
              variant="primary"
              size="lg"
              disabled={!isPlaying && disabledPlay}
              onClick={() => (isPlaying ? stopPlayback(true) : startPlayback())}
              className="min-w-[148px]"
            >
              {isPlaying ? (
                <Square className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4 fill-current" />
              )}
              {isPlaying ? "Stop" : "Play"}
            </StudioButton>
          )}

          <StudioButton
            variant="secondary"
            size="md"
            disabled={disabledPlay}
            onClick={() => startPlayback()}
            aria-label="Restart exercise"
            title="Restart (Shift+R)"
          >
            <RotateCcw className="h-4 w-4" />
            <span className="hidden sm:inline">Restart</span>
          </StudioButton>

          {/* Active mode pills (stop playback cleanly so transport stays synced) */}
          {loopEnabled ? (
            <button
              type="button"
              onClick={() => {
                if (isPlayingRef.current) stopPlayback(false);
                setLoopEnabled(false);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer"
              style={{
                backgroundColor: "var(--sf-accent-soft)",
                color: "var(--sf-accent-text)",
              }}
            >
              <Repeat className="h-3.5 w-3.5" /> Loop On
            </button>
          ) : null}

          {speedTrainer.enabled ? (
            <button
              type="button"
              onClick={() => {
                if (isPlayingRef.current) stopPlayback(false);
                setSpeedTrainer((prev) => ({ ...prev, enabled: false }));
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer"
              style={{
                backgroundColor: "var(--sf-early-soft)",
                color: "var(--sf-early)",
              }}
            >
              <Gauge className="h-3.5 w-3.5" /> Speed Trainer (+{speedTrainer.stepBpm})
            </button>
          ) : null}

          {micActive ? (
            <button
              type="button"
              onClick={() => void toggleMic()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer"
              style={{
                backgroundColor: "var(--sf-perfect-soft)",
                color: "var(--sf-perfect)",
              }}
            >
              <Mic className="h-3.5 w-3.5" /> Pad Mic ({Math.round(micLevel * 100)}%)
            </button>
          ) : null}

          {missedOverride !== null ? (
            <StudioButton
              size="sm"
              variant="secondary"
              onClick={() => {
                setMissedOverride(null);
                setLoopStartBar(1);
                setLoopEndBar(score.bars);
              }}
            >
              Back to Full Piece
            </StudioButton>
          ) : null}
        </div>

        {/* Above-the-fold Post-Take Results Card OR Visual Instrument Monitor */}
        {lastResult ? (
          <section className="sf-card sf-animate-pop p-5 md:p-6 max-w-3xl w-full mx-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div
                  className="h-16 w-16 rounded-2xl flex items-center justify-center text-3xl font-black shrink-0"
                  style={{
                    backgroundColor:
                      lastResult.result.accuracy >= 85
                        ? "var(--sf-perfect-soft)"
                        : "var(--sf-late-soft)",
                    color:
                      lastResult.result.accuracy >= 85 ? "var(--sf-perfect)" : "var(--sf-late)",
                  }}
                >
                  {lastResult.result.grade === "TRY_AGAIN" ? "—" : lastResult.result.grade}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-extrabold text-[var(--sf-text)]">
                      {lastResult.result.accuracy}% Accuracy
                    </h2>
                    <span
                      className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold"
                      style={{
                        backgroundColor: "var(--sf-perfect-soft)",
                        color: "var(--sf-perfect)",
                      }}
                    >
                      <Flame className="h-3.5 w-3.5" /> +{lastResult.xpGained} XP
                    </span>
                    {lastResult.newlyMastered ? (
                      <span
                        className="rounded-full px-2.5 py-0.5 text-xs font-extrabold"
                        style={{
                          backgroundColor: "var(--sf-accent)",
                          color: "var(--sf-accent-ink)",
                        }}
                      >
                        Mastered!
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs font-mono text-[var(--sf-muted)] mt-1">
                    {lastResult.result.bpm} BPM · Max Combo {lastResult.result.maxCombo} · Avg{" "}
                    {lastResult.result.averageOffsetMs >= 0 ? "+" : ""}
                    {lastResult.result.averageOffsetMs}ms
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {lastResult.result.missedBars.length > 0 ? (
                  <StudioButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const missed = extractMissedMeasuresScore(
                        effectiveScore,
                        lastResult.result.missedBars,
                      );
                      setMissedOverride(missed);
                      setLoopStartBar(1);
                      setLoopEndBar(missed.bars);
                      setLastResult(null);
                    }}
                  >
                    Practice Missed Bars ({lastResult.result.missedBars.join(", ")})
                  </StudioButton>
                ) : null}
                <StudioButton variant="secondary" size="sm" onClick={() => startPlayback()}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Try Again
                </StudioButton>
                {nextAction ? (
                  <StudioButton variant="primary" size="sm" onClick={nextAction.onClick}>
                    {nextAction.label}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </StudioButton>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
              {[
                { label: "Perfect", val: lastResult.result.perfectCount, color: "var(--sf-perfect)" },
                { label: "Early", val: lastResult.result.earlyCount, color: "var(--sf-early)" },
                { label: "Late", val: lastResult.result.lateCount, color: "var(--sf-late)" },
                { label: "Missed", val: lastResult.result.missCount, color: "var(--sf-miss)" },
                { label: "Wrong Hand", val: lastResult.result.wrongHandCount, color: "var(--sf-miss)" },
                { label: "Extra Hits", val: lastResult.result.extraHitCount, color: "var(--sf-muted)" },
              ].map((stat) => (
                <div key={stat.label} className="sf-card-subtle py-2.5 px-2">
                  <div className="text-lg font-extrabold font-mono" style={{ color: stat.color }}>
                    {stat.val}
                  </div>
                  <div className="text-xs font-semibold text-[var(--sf-muted)]">{stat.label}</div>
                </div>
              ))}
            </div>

            {calibrationNeeded && calibrationHintMs !== null ? (
              <div
                className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-semibold"
                style={{
                  backgroundColor: "var(--sf-late-soft)",
                  color: "var(--sf-text)",
                }}
              >
                <span>
                  Your hits averaged{" "}
                  <strong className="font-mono">
                    {calibrationHintMs >= 0 ? "+" : ""}
                    {calibrationHintMs}ms
                  </strong>
                  . Adjust latency offset automatically?
                </span>
                <StudioButton
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    updatePreferences({
                      latencyOffsetMs: prefs.latencyOffsetMs + calibrationHintMs,
                    });
                    setAppliedCalibKey(lastResult.takeKey);
                  }}
                >
                  Apply Correction
                </StudioButton>
              </div>
            ) : appliedCalibKey === lastResult.takeKey ? (
              <div
                className="rounded-xl px-4 py-2.5 flex items-center gap-2 text-xs font-bold"
                style={{
                  backgroundColor: "var(--sf-perfect-soft)",
                  color: "var(--sf-perfect)",
                }}
              >
                <Check className="h-4 w-4" />
                Latency offset updated to {prefs.latencyOffsetMs >= 0 ? "+" : ""}
                {prefs.latencyOffsetMs}ms.
              </div>
            ) : null}

            <div className="text-center">
              <button
                type="button"
                onClick={() => setLastResult(null)}
                className="text-xs font-bold text-[var(--sf-muted)] hover:text-[var(--sf-text)] cursor-pointer"
              >
                Return to instrument pad
              </button>
            </div>
          </section>
        ) : (
          <KitMonitor
            mode={effectiveScore.mode}
            activeFlashes={flashes}
            onTriggerPad={(piece, hand) => registerHit(piece, "keys", 104, hand)}
          />
        )}
      </div>

      {/* Customize Dialog — keeps secondary controls out of the Stage! */}
      <StudioDialog
        open={customizeOpen}
        onOpenChange={setCustomizeOpen}
        title="Practice Settings"
        description="Customize tempo, notation overlays, loop range, speed trainer, and input mode."
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <StudioSlider
              label="Tempo (BPM)"
              value={bpm}
              min={40}
              max={240}
              valueLabel={`${bpm} BPM`}
              onChange={updateBpm}
            />
            <div className="flex gap-2">
              {[-10, -5, 5, 10].map((delta) => (
                <StudioButton
                  key={delta}
                  size="sm"
                  variant="secondary"
                  onClick={() => updateBpm(bpm + delta)}
                >
                  {delta > 0 ? `+${delta}` : delta}
                </StudioButton>
              ))}
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-[var(--sf-border-subtle)]">
            <div className="text-xs font-extrabold uppercase tracking-wide text-[var(--sf-muted)]">
              Notation Overlays
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <StudioSwitch
                label="R / L Sticking"
                checked={prefs.showStickingLabels}
                onCheckedChange={(v) => updatePreferences({ showStickingLabels: v })}
              />
              <StudioSwitch
                label="Count (1 e & a)"
                checked={prefs.showCountSyllables}
                onCheckedChange={(v) => updatePreferences({ showCountSyllables: v })}
              />
              <StudioSwitch
                label="Color-Coded Notes"
                checked={prefs.showBeginnerOverlay}
                onCheckedChange={(v) => updatePreferences({ showBeginnerOverlay: v })}
              />
              {overrideGuideNotes === undefined ? (
                <StudioSwitch
                  label="Guide Drums"
                  checked={prefs.playGuideNotes}
                  onCheckedChange={(v) => updatePreferences({ playGuideNotes: v })}
                />
              ) : null}
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-[var(--sf-border-subtle)]">
            <div className="text-xs font-extrabold uppercase tracking-wide text-[var(--sf-muted)]">
              Loop &amp; Speed Trainer
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <StudioSwitch
                label="Loop Passage"
                checked={loopEnabled}
                onCheckedChange={(v) => {
                  if (isPlayingRef.current) stopPlayback(false);
                  setLoopEnabled(v);
                }}
              />
              <StudioSwitch
                label="Speed Trainer (+5 BPM)"
                checked={speedTrainer.enabled}
                onCheckedChange={(v) => {
                  if (isPlayingRef.current) stopPlayback(false);
                  setSpeedTrainer((prev) => ({
                    ...prev,
                    enabled: v,
                    currentBpm: bpm,
                    cleanBarsStreak: 0,
                  }));
                }}
              />
            </div>

            <div className="flex items-center gap-2.5 text-sm">
              <span className="font-bold text-[var(--sf-muted)]">Practice Bars:</span>
              <input
                type="number"
                aria-label="Start bar"
                min={1}
                max={activeScore.bars}
                value={clampedStartBar}
                onChange={(e) => {
                  if (isPlayingRef.current) stopPlayback(false);
                  setLoopStartBar(
                    Math.max(1, Math.min(clampedEndBar, Number(e.target.value) || 1)),
                  );
                }}
                className="w-16 rounded-xl bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-2.5 py-1.5 font-mono font-bold text-center text-[var(--sf-text)]"
              />
              <span className="text-[var(--sf-muted)]">to</span>
              <input
                type="number"
                aria-label="End bar"
                min={clampedStartBar}
                max={activeScore.bars}
                value={clampedEndBar}
                onChange={(e) => {
                  if (isPlayingRef.current) stopPlayback(false);
                  setLoopEndBar(
                    Math.max(
                      clampedStartBar,
                      Math.min(activeScore.bars, Number(e.target.value) || activeScore.bars),
                    ),
                  );
                }}
                className="w-16 rounded-xl bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-2.5 py-1.5 font-mono font-bold text-center text-[var(--sf-text)]"
              />
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-[var(--sf-border-subtle)]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wide text-[var(--sf-muted)]">
                Input &amp; Timing
              </span>
              <span className="text-xs font-mono font-bold text-[var(--sf-muted)] uppercase">
                Active: {inputLane}
              </span>
            </div>

            <StudioSegmented<TimingPreset>
              ariaLabel="Timing strictness"
              value={prefs.timingPreset}
              onValueChange={(v) => updatePreferences({ timingPreset: v })}
              options={[
                { value: "strict", label: `Strict ±${TIMING_WINDOWS_MS.strict.perfect}ms` },
                { value: "normal", label: `Normal ±${TIMING_WINDOWS_MS.normal.perfect}ms` },
                { value: "lenient", label: `Lenient ±${TIMING_WINDOWS_MS.lenient.perfect}ms` },
              ]}
            />

            {effectiveScore.mode === "snare" ? (
              <div className="space-y-3">
                <StudioButton
                  variant={micActive ? "danger" : "secondary"}
                  size="sm"
                  onClick={() => void toggleMic()}
                >
                  {micActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {micActive ? "Disable Practice-Pad Microphone" : "Use Practice-Pad Microphone"}
                </StudioButton>
                {micActive ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <StudioSlider
                      label="Mic Sensitivity"
                      value={Math.round(prefs.micThreshold * 100)}
                      min={4}
                      max={35}
                      valueLabel={`${Math.round(prefs.micThreshold * 100)}%`}
                      onChange={(pct) => {
                        const threshold = pct / 100;
                        updatePreferences({ micThreshold: threshold });
                        micRef.current?.setConfig({ threshold });
                      }}
                    />
                    <StudioSlider
                      label="Refractory Cooldown"
                      value={prefs.micRefractoryMs}
                      min={25}
                      max={120}
                      step={5}
                      valueLabel={`${prefs.micRefractoryMs} ms`}
                      onChange={(ms) => {
                        updatePreferences({ micRefractoryMs: ms });
                        micRef.current?.setConfig({ refractoryMs: ms });
                      }}
                    />
                  </div>
                ) : null}
                {micError ? (
                  <p className="text-xs font-semibold" style={{ color: "var(--sf-miss)" }}>
                    {micError}
                  </p>
                ) : null}
              </div>
            ) : (
              <StudioSwitch
                label="Acoustic Play-Along (Self-Check, No Grading)"
                checked={playAlongSelfCheck}
                onCheckedChange={setPlayAlongSelfCheck}
              />
            )}
          </div>
        </div>
      </StudioDialog>
    </div>
  );
}
