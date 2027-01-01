import {
  Flame,
  Gauge,
  Mic,
  MicOff,
  Play,
  Repeat,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import { MicOnsetDetector } from "@/audio/micOnset";
import { getMidiInputManager } from "@/audio/midiInput";
import { KitMonitor, type PadFlashState } from "@/components/KitMonitor";
import { type LiveFeedbackBanner, NotationStage } from "@/components/NotationStage";
import { StudioButton, StudioSlider, StudioSwitch } from "@/components/ui/primitives";
import {
  advanceSpeedTrainer,
  classifySingleHit,
  gradePerformance,
  wrapHitTimeForCycle,
  type HitEvent,
  type PerformanceResult,
  type SpeedTrainerState,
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

interface PracticeStageProps {
  score: DrumScore;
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
  onTakeComplete?: (result: PerformanceResult, xpGained: number, newlyMastered: boolean) => void;
}

const KEY_TO_PIECE: Record<string, DrumPiece> = Object.fromEntries(
  Object.values(DRUM_PIECES).map((m) => [m.defaultKeyCode, m.piece]),
);

export function PracticeStage(props: PracticeStageProps) {
  return <PracticeStageInner key={props.score.id} {...props} />;
}

function PracticeStageInner({
  score,
  lessonMeta,
  rudimentId,
  dailyDateKey,
  placementMeta,
  hideNotation = false,
  overrideGuideNotes,
  disabledPlay = false,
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
  const [inputLane, setInputLane] = useState<InputLane>("keys");
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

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
  const [currentBeat, setCurrentBeat] = useState(0);
  const [flashes, setFlashes] = useState<PadFlashState[]>([]);
  const [liveFeedback, setLiveFeedback] = useState<LiveFeedbackBanner | null>(null);
  const [lastResult, setLastResult] = useState<{
    result: PerformanceResult;
    xpGained: number;
    newlyMastered: boolean;
  } | null>(null);

  const effectiveScore = useMemo(() => {
    if (clampedStartBar === 1 && clampedEndBar === activeScore.bars) return activeScore;
    return sliceScoreMeasures(activeScore, clampedStartBar, clampedEndBar);
  }, [activeScore, clampedEndBar, clampedStartBar]);

  const isWholeScore =
    missedOverride === null && clampedStartBar === 1 && clampedEndBar === score.bars;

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

  const stopPlayback = useCallback((gradeIfLooped = false) => {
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
      setLastResult({ result, xpGained, newlyMastered });
      onTakeComplete?.(result, xpGained, newlyMastered);
    }
  }, [
    isWholeScore,
    onTakeComplete,
    playAlongSelfCheck,
    prefs.latencyOffsetMs,
    prefs.timingPreset,
    rudimentId,
  ]);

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
      setLastResult({ result, xpGained, newlyMastered });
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
        const displayBeat =
          isLooped && beatPos >= 0 ? beatPos % cycleBeats : Math.max(-barBeats, beatPos);
        setCurrentBeat(displayBeat);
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
      if (e.repeat) return;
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
        if (e.metaKey || e.ctrlKey || e.altKey) return;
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
  }, [disabledPlay, effectiveScore.mode, registerHit, startPlayback, stopPlayback]);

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
    setBpmOverride(bounded);
    setSpeedTrainer((p) => ({ ...p, currentBpm: bounded }));
  };

  return (
    <div className="space-y-4">
      <div className="sf-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <StudioButton
              variant="primary"
              disabled={!isPlaying && disabledPlay}
              onClick={() => (isPlaying ? stopPlayback(true) : startPlayback())}
            >
              {isPlaying ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {isPlaying ? "Stop" : "Play (Enter)"}
            </StudioButton>
            <StudioButton variant="secondary" disabled={disabledPlay} onClick={() => startPlayback()}>
              <RotateCcw className="h-3.5 w-3.5" />
              Restart
            </StudioButton>
            <StudioButton
              variant={loopEnabled ? "primary" : "secondary"}
              size="sm"
              onClick={() => setLoopEnabled((v) => !v)}
            >
              <Repeat className="h-3.5 w-3.5" />
              Loop
            </StudioButton>
            <StudioButton
              variant={speedTrainer.enabled ? "primary" : "secondary"}
              size="sm"
              onClick={() =>
                setSpeedTrainer((prev) => ({
                  ...prev,
                  enabled: !prev.enabled,
                  currentBpm: bpm,
                  cleanBarsStreak: 0,
                }))
              }
            >
              <Gauge className="h-3.5 w-3.5" />
              Speed Trainer (+5)
            </StudioButton>
            {effectiveScore.mode === "snare" ? (
              <StudioButton
                variant={micActive ? "danger" : "secondary"}
                size="sm"
                onClick={() => {
                  void toggleMic();
                }}
              >
                {micActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                {micActive ? "Mic On" : "Pad Mic"}
              </StudioButton>
            ) : (
              <StudioButton
                variant={playAlongSelfCheck ? "primary" : "secondary"}
                size="sm"
                onClick={() => setPlayAlongSelfCheck((v) => !v)}
              >
                Acoustic Play-Along
              </StudioButton>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-md bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-2 py-1 text-[11px] font-mono text-[var(--sf-muted)] uppercase">
              Lane: {inputLane}
            </span>
            <StudioButton
              variant="ghost"
              size="sm"
              onClick={() => setMetronomeOn((v) => !v)}
              aria-label="Toggle metronome"
            >
              {metronomeOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              Click
            </StudioButton>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[var(--sf-border)]">
          <div className="space-y-1">
            <StudioSlider
              label="Tempo (BPM)"
              value={bpm}
              min={40}
              max={240}
              valueLabel={`${bpm} BPM`}
              onChange={updateBpm}
            />
            <div className="flex gap-1.5">
              {[-10, -5, 5, 10].map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => updateBpm(bpm + delta)}
                  className="px-2 py-0.5 text-[11px] font-mono rounded bg-[var(--sf-surface-2)] border border-[var(--sf-border)] text-[var(--sf-muted)] hover:text-[var(--sf-text)] cursor-pointer"
                >
                  {delta > 0 ? `+${delta}` : delta}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <StudioSwitch
              label="Color Lanes"
              checked={prefs.showBeginnerOverlay}
              onCheckedChange={(v) => updatePreferences({ showBeginnerOverlay: v })}
            />
            <StudioSwitch
              label="R/L Sticking"
              checked={prefs.showStickingLabels}
              onCheckedChange={(v) => updatePreferences({ showStickingLabels: v })}
            />
            <StudioSwitch
              label="Count (1 e & a)"
              checked={prefs.showCountSyllables}
              onCheckedChange={(v) => updatePreferences({ showCountSyllables: v })}
            />
            {overrideGuideNotes === undefined ? (
              <StudioSwitch
                label="Guide Drums"
                checked={prefs.playGuideNotes}
                onCheckedChange={(v) => updatePreferences({ playGuideNotes: v })}
              />
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-2 text-xs">
            <span className="text-[var(--sf-muted)]">Bars:</span>
            <input
              type="number"
              aria-label="Start bar"
              min={1}
              max={activeScore.bars}
              value={clampedStartBar}
              onChange={(e) =>
                setLoopStartBar(
                  Math.max(1, Math.min(clampedEndBar, Number(e.target.value) || 1)),
                )
              }
              className="w-14 rounded-md bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-2 py-1 font-mono text-center"
            />
            <span className="text-[var(--sf-muted)]">to</span>
            <input
              type="number"
              aria-label="End bar"
              min={clampedStartBar}
              max={activeScore.bars}
              value={clampedEndBar}
              onChange={(e) =>
                setLoopEndBar(
                  Math.max(
                    clampedStartBar,
                    Math.min(activeScore.bars, Number(e.target.value) || activeScore.bars),
                  ),
                )
              }
              className="w-14 rounded-md bg-[var(--sf-surface-2)] border border-[var(--sf-border)] px-2 py-1 font-mono text-center"
            />
            {missedOverride !== null ? (
              <StudioButton
                size="sm"
                variant="ghost"
                onClick={() => {
                  setMissedOverride(null);
                  setLoopStartBar(1);
                  setLoopEndBar(score.bars);
                }}
              >
                Whole Piece
              </StudioButton>
            ) : null}
          </div>
        </div>

        {micActive ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[var(--sf-border)] text-xs">
            <div className="flex items-center gap-3 text-[var(--sf-muted)]">
              <span>Mic level:</span>
              <div className="h-2 flex-1 rounded-full bg-[var(--sf-surface-2)] overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-[width] duration-75"
                  style={{ width: `${Math.round(micLevel * 100)}%` }}
                />
              </div>
            </div>
            <StudioSlider
              label="Mic Sensitivity Threshold"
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
              label="Mic Refractory Cooldown"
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
        {micError ? <p className="text-xs text-red-400">{micError}</p> : null}
      </div>

      <NotationStage
        score={effectiveScore}
        currentBeat={currentBeat}
        showBeginnerOverlay={prefs.showBeginnerOverlay}
        showStickingLabels={prefs.showStickingLabels}
        showCountSyllables={prefs.showCountSyllables}
        evaluations={lastResult?.result.evaluations}
        liveFeedback={liveFeedback}
        hideNotation={hideNotation}
        theme={prefs.theme}
      />

      <KitMonitor
        mode={effectiveScore.mode}
        activeFlashes={flashes}
        enforceSticking={effectiveScore.enforceSticking}
        onTriggerPad={(piece, hand) => registerHit(piece, "keys", 104, hand)}
      />

      {lastResult ? (
        <div className="sf-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="h-14 w-14 rounded-2xl bg-[var(--sf-accent)]/15 border-2 border-[var(--sf-accent)] flex items-center justify-center text-2xl font-black text-[var(--sf-accent)]">
                {lastResult.result.grade === "TRY_AGAIN" ? "—" : lastResult.result.grade}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-[var(--sf-text)]">
                    {lastResult.result.accuracy}% Accuracy
                  </h3>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-400">
                    <Flame className="h-3 w-3" /> +{lastResult.xpGained} XP
                  </span>
                  {lastResult.newlyMastered ? (
                    <span className="rounded-full bg-[var(--sf-accent)] px-2 py-0.5 text-xs font-bold text-[var(--sf-accent-ink)]">
                      Mastered! Next Lesson Unlocked
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-[var(--sf-muted)] mt-0.5 font-mono">
                  {lastResult.result.bpm} BPM · Max Combo {lastResult.result.maxCombo} · Avg Offset{" "}
                  {lastResult.result.averageOffsetMs >= 0 ? "+" : ""}
                  {lastResult.result.averageOffsetMs}ms
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {lastResult.result.missedBars.length > 0 ? (
                <StudioButton
                  variant="primary"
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
              <StudioButton
                variant="secondary"
                size="sm"
                disabled={disabledPlay}
                onClick={() => startPlayback()}
              >
                Play Again
              </StudioButton>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs">
            {[
              { label: "Perfect", val: lastResult.result.perfectCount, color: "text-emerald-400" },
              { label: "Early", val: lastResult.result.earlyCount, color: "text-sky-400" },
              { label: "Late", val: lastResult.result.lateCount, color: "text-orange-400" },
              { label: "Wrong Hand", val: lastResult.result.wrongHandCount, color: "text-red-400" },
              { label: "Wrong Piece", val: lastResult.result.wrongPieceCount, color: "text-red-400" },
              { label: "Missed", val: lastResult.result.missCount, color: "text-rose-400" },
            ].map((stat) => (
              <div key={stat.label} className="sf-card-elevated py-2 px-2">
                <div className={`text-base font-bold font-mono ${stat.color}`}>{stat.val}</div>
                <div className="text-[11px] text-[var(--sf-muted)]">{stat.label}</div>
              </div>
            ))}
          </div>

          {lastResult.result.calibrationHintMs !== null ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs">
              <span className="text-[var(--sf-text)]">
                Consistent audio delay detected: your hits averaged{" "}
                <strong className="font-mono">
                  {lastResult.result.calibrationHintMs >= 0 ? "+" : ""}
                  {lastResult.result.calibrationHintMs} ms
                </strong>
                .
              </span>
              <StudioButton
                size="sm"
                variant="primary"
                onClick={() =>
                  updatePreferences({
                    latencyOffsetMs:
                      prefs.latencyOffsetMs + (lastResult.result.calibrationHintMs ?? 0),
                  })
                }
              >
                Apply Offset Correction
              </StudioButton>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
