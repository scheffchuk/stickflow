import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  ExternalLink,
  Gauge,
  Headphones,
  Info,
  Mic,
  MicOff,
  Minus,
  Pause,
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
import {
  SessionCueStrip,
  SessionTransitionCard,
  type DailySessionStageConfig,
  type TimedSessionCompletion,
} from "@/components/DailySessionStageParts";
import { KitMonitor, type PadFlashState } from "@/components/KitMonitor";
import {
  NotationStage,
  type LiveFeedbackBanner,
  type NotationStageHandle,
} from "@/components/NotationStage";
import { useResolvedTheme } from "@/components/theme-provider";
import { Badge } from "@/components/ui/badge";
import { Banner, BannerAction, BannerActions, BannerDescription } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { NumberField } from "@/components/ui/number-field";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Tooltip, TooltipGroup } from "@/components/ui/tooltip";
import { useTouchPrimary } from "@/hooks/use-touch-primary";
import { useWakeLock } from "@/hooks/useWakeLock";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import {
  advanceSpeedTrainer,
  classifySingleHit,
  describeUnmatchedHitOffset,
  gradePerformance,
  resolveEffectiveLatencyOffsetMs,
  TIMING_WINDOWS_MS,
  wrapHitTimeForCycle,
  type HitEvent,
  type PerformanceResult,
  type SpeedTrainerState,
  type TimingPreset,
} from "@/domain/grader";
import { getYouTubeUrl, type LessonCoaching } from "@/domain/curriculum";
import { formatTimerClock, resolveSessionTransitionKind } from "@/domain/dailySession";
import {
  micSensitivityToThreshold,
  peakToMeterLevel,
  thresholdToMicSensitivity,
} from "@/domain/onsetDetection";
import type { MetronomeSubdivision } from "@/domain/routines";
import {
  beatsPerMeasure,
  buildPreviewSampleScore,
  clampGapClickConfig,
  DEFAULT_GAP_CLICK,
  DRUM_PIECES,
  extractMissedMeasuresScore,
  LEFT_HAND_KEY_CODES,
  sliceScoreMeasures,
  totalBeats,
  type DrumPiece,
  type DrumScore,
  type GapClickConfig,
  type Hand,
  type InputLane,
} from "@/domain/score";
import {
  applyWaitModeHit,
  createWaitModeState,
  formatWaitSlicePrompt,
  getCurrentWaitSlice,
  type WaitModeState,
} from "@/domain/waitMode";
import { submitDailyScoreToConvex, syncGuestAndPullCloud } from "@/lib/convexSync";
import {
  MIC_THRESHOLD_VERSION,
  recordRoutineStepCompletion,
  recordScoredTake,
  recordSpecialDrillCompletion,
  updatePreferences,
  useStickFlowStore,
  type UserPreferences,
} from "@/storage/progressStore";

export interface PracticeStageNextAction {
  label: string;
  onClick: () => void;
}

interface RoutineBlockConfig {
  routineId: string;
  routineTitle: string;
  stepId: string;
  stepIndex: number;
  totalSteps: number;
  targetDurationSec: number;
  focusCue: string;
  checkpoints: readonly string[];
  steadyTempoRule: string;
  recommendedSubdivision: MetronomeSubdivision;
  recommendCountSyllables?: boolean;
  onBlockComplete?: () => void;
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
  routineBlock?: RoutineBlockConfig;
  dailySession?: DailySessionStageConfig;
  coaching?: LessonCoaching;
  hideNotation?: boolean;
  disablePreview?: boolean;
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

interface CompletedTakeState {
  result: PerformanceResult;
  xpGained: number;
  newlyMastered: boolean;
  takeKey: number;
  appliedBaseLatencyMs: number;
}

const PREVIEW_SAMPLE_BARS = 2;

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

function isEditableElement(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.isContentEditable
  );
}

function dispatchPracticeKey(
  e: KeyboardEvent,
  ctx: {
    mode: DrumScore["mode"];
    isPlaying: boolean;
    isPreviewing: boolean;
    disabledPlay: boolean;
    onStart: () => void;
    onRestart: () => void;
    onStop: () => void;
    onHit: (piece: DrumPiece, velocity: number, hand?: Hand) => void;
  },
): void {
  const isActive = ctx.isPlaying || ctx.isPreviewing;
  if (e.code === "Escape" && isActive) {
    e.preventDefault();
    ctx.onStop();
    return;
  }
  if (e.code === "KeyR" && !e.metaKey && !e.ctrlKey && e.shiftKey) {
    e.preventDefault();
    if (!ctx.disabledPlay) ctx.onRestart();
    return;
  }
  if (e.code === "Enter") {
    e.preventDefault();
    if (isActive) ctx.onStop();
    else if (!ctx.disabledPlay) ctx.onStart();
    return;
  }
  if (ctx.mode === "snare") {
    if (e.code === "Space") {
      e.preventDefault();
      if (isActive) ctx.onStop();
      else if (!ctx.disabledPlay) ctx.onStart();
      return;
    }
    if (!isSnarePlayableKey(e)) return;
    e.preventDefault();
    ctx.onHit("snare", 102, LEFT_HAND_KEY_CODES.has(e.code) ? "L" : "R");
    return;
  }
  const mappedPiece = KEY_TO_PIECE[e.code];
  if (!mappedPiece) return;
  e.preventDefault();
  const hand: Hand | undefined =
    mappedPiece === "kick" || mappedPiece === "hihat-pedal"
      ? undefined
      : LEFT_HAND_KEY_CODES.has(e.code)
        ? "L"
        : "R";
  ctx.onHit(mappedPiece, 104, hand);
}

const TIMING_OPTIONS: readonly { value: TimingPreset; label: string }[] = [
  { value: "strict", label: "Strict" },
  { value: "normal", label: "Normal" },
  { value: "lenient", label: "Lenient" },
];

const SUBDIVISION_OPTIONS: readonly { value: MetronomeSubdivision; label: string }[] = [
  { value: 1, label: "1/4" },
  { value: 2, label: "1/8" },
  { value: 3, label: "1/3" },
  { value: 4, label: "1/16" },
];

function RoutineCueStrip({
  block,
  remainingSec,
  blockFinished,
  finishingPhrase = false,
  onOpenGuide,
}: {
  block: RoutineBlockConfig;
  remainingSec: number;
  blockFinished: boolean;
  finishingPhrase?: boolean;
  onOpenGuide: () => void;
}) {
  const shape = useShape();
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 bg-hover px-3 py-1.5 sm:px-3.5 sm:py-2",
        shape.bg,
      )}
    >
      <div className="flex min-w-0 max-w-full flex-1 items-center gap-2">
        <Badge
          color={blockFinished && !finishingPhrase ? "emerald" : "accent"}
          variant="solid"
          size="compact"
          className="shrink-0"
        >
          Step {block.stepIndex + 1}/{block.totalSteps}
        </Badge>
        <span className={cn(typeClass("caption"), "min-w-0 max-w-full truncate text-foreground")}>
          {block.focusCue}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <span
          className={cn(
            typeClass("caption"),
            "inline-flex items-center gap-1 tabular-nums text-muted-foreground",
          )}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          <Clock size={14} strokeWidth={1.5} />
          {finishingPhrase ? "Final pass" : blockFinished ? "Block done" : formatTimerClock(remainingSec)}
        </span>
        <Button variant="ghost" size="compact" onClick={onOpenGuide}>
          How to practice
        </Button>
      </div>
    </div>
  );
}

function LessonCoachingStrip({
  coaching,
  onOpenGuide,
}: {
  coaching: LessonCoaching;
  onOpenGuide: () => void;
}) {
  const shape = useShape();
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 bg-hover px-3 py-1.5 sm:px-3.5 sm:py-2",
        shape.bg,
      )}
    >
      <span className={cn(typeClass("caption"), "min-w-0 max-w-full flex-1 truncate text-foreground")}>
        {coaching.focusCue}
      </span>
      <Button variant="ghost" size="compact" onClick={onOpenGuide}>
        Lesson guide
      </Button>
    </div>
  );
}

function resolveStageGuideContent(
  routineBlock?: RoutineBlockConfig,
  dailySession?: DailySessionStageConfig,
  coaching?: LessonCoaching,
) {
  if (routineBlock) {
    return {
      title: "How to practice this block",
      focusCue: routineBlock.focusCue,
      checkpoints: routineBlock.checkpoints,
      steadyTempoRule: routineBlock.steadyTempoRule,
      mistakeToAvoid: undefined,
      sourceVideo: undefined,
    };
  }
  if (coaching) {
    return {
      title: dailySession ? `${dailySession.roleLabel} guide` : "Lesson guide",
      focusCue: coaching.focusCue,
      checkpoints: coaching.checkpoints,
      steadyTempoRule: coaching.steadyTempoRule,
      mistakeToAvoid: coaching.mistakeToAvoid,
      sourceVideo: coaching.sourceVideo,
    };
  }
  if (dailySession) {
    return {
      title: `${dailySession.roleLabel} guide`,
      focusCue: dailySession.focusCue,
      checkpoints: dailySession.checkpoints,
      steadyTempoRule: dailySession.steadyTempoRule,
      mistakeToAvoid: undefined,
      sourceVideo: undefined,
    };
  }
  return null;
}

function StageGuideDialog({
  open,
  onOpenChange,
  routineBlock,
  dailySession,
  coaching,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  routineBlock?: RoutineBlockConfig;
  dailySession?: DailySessionStageConfig;
  coaching?: LessonCoaching;
}) {
  const shape = useShape();
  const guide = resolveStageGuideContent(routineBlock, dailySession, coaching);
  if (!guide) return null;
  const { title, focusCue, checkpoints, mistakeToAvoid, steadyTempoRule, sourceVideo } = guide;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className={cn("bg-hover px-3.5 py-2.5", shape.bg)}>
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>
              Primary focus
            </span>
            <p
              className={cn(typeClass("body"), "mt-0.5 text-foreground")}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              {focusCue}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>
              Technique checkpoints
            </span>
            <ul className="flex flex-col gap-1.5 pl-4 list-disc">
              {checkpoints.map((cp) => (
                <li key={cp} className={cn(typeClass("body"), "text-foreground")}>
                  {cp}
                </li>
              ))}
            </ul>
          </div>
          {mistakeToAvoid ? (
            <div className="flex flex-col gap-1 border-t border-border/60 pt-3">
              <span className={cn(typeClass("caption"), "text-muted-foreground")}>
                Mistake to avoid
              </span>
              <p className={cn(typeClass("caption"), "text-pretty text-foreground")}>
                {mistakeToAvoid}
              </p>
            </div>
          ) : null}
          <div className="flex flex-col gap-1 border-t border-border/60 pt-3">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>
              Tempo discipline
            </span>
            <p className={cn(typeClass("caption"), "text-pretty text-foreground")}>
              {steadyTempoRule}
            </p>
          </div>
          {sourceVideo ? (
            <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
              <span className={cn(typeClass("caption"), "truncate text-muted-foreground")}>
                {sourceVideo.title}
              </span>
              <Button
                variant="secondary"
                size="compact"
                trailingIcon={ExternalLink}
                render={
                  <a
                    href={getYouTubeUrl(sourceVideo)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Watch ${sourceVideo.title} on YouTube`}
                  />
                }
                nativeButton={false}
              >
                Watch
              </Button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function formatInputLane(lane: InputLane): string {
  switch (lane) {
    case "midi":
      return "MIDI";
    case "mic":
      return "Mic";
    case "keys":
      return "Keyboard";
  }
}

interface MicLevelSource {
  getLevel: () => number;
  subscribe: (listener: (level: number) => void) => () => void;
  subscribeHit: (listener: () => void) => () => void;
}

function MicLevelMeter({
  levelSource,
  threshold,
  showHitDot = false,
}: {
  levelSource: MicLevelSource;
  threshold?: number;
  showHitDot?: boolean;
}) {
  const fillRef = useRef<HTMLSpanElement | null>(null);
  const dotRef = useRef<HTMLSpanElement | null>(null);
  const thresholdPct =
    threshold !== undefined
      ? Math.max(4, Math.min(96, Math.round(peakToMeterLevel(threshold) * 100)))
      : null;

  useEffect(() => {
    const apply = (level: number) => {
      if (!fillRef.current) return;
      const clamped = Math.max(0, Math.min(1, level));
      fillRef.current.style.transform = `scaleX(${clamped})`;
    };
    apply(levelSource.getLevel());
    return levelSource.subscribe(apply);
  }, [levelSource]);

  useEffect(() => {
    if (!showHitDot) return;
    let timerId: number | null = null;
    const unsub = levelSource.subscribeHit(() => {
      if (!dotRef.current) return;
      dotRef.current.style.opacity = "1";
      dotRef.current.style.transform = "scale(1.25)";
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        if (!dotRef.current) return;
        dotRef.current.style.opacity = "0.25";
        dotRef.current.style.transform = "scale(1)";
        timerId = null;
      }, 150);
    });
    return () => {
      unsub();
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [levelSource, showHitDot]);

  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center gap-1.5">
      <span className="relative inline-block h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-hover">
        <span
          ref={fillRef}
          className="block h-full w-full origin-left rounded-full transition-transform duration-75 motion-reduce:transition-none"
          style={{
            transform: "scaleX(0)",
            backgroundColor: "var(--fluid-accent)",
          }}
        />
        {thresholdPct !== null ? (
          <span
            className="absolute inset-y-0 w-0.5 bg-foreground/60"
            style={{ left: `${thresholdPct}%` }}
          />
        ) : null}
      </span>
      {showHitDot ? (
        <span
          ref={dotRef}
          className="inline-block size-2 shrink-0 rounded-full transition-[opacity,transform] duration-100 motion-reduce:transition-none"
          style={{
            opacity: 0.25,
            backgroundColor: "var(--fluid-accent)",
          }}
        />
      ) : null}
    </span>
  );
}

function SnareIdlePrompt({
  micActive,
  micLevelSource,
  micThreshold,
  micError,
  preferredInputMode,
  isTouchPrimary,
}: {
  micActive: boolean;
  micLevelSource: MicLevelSource;
  micThreshold: number;
  micError: string | null;
  preferredInputMode: UserPreferences["preferredInputMode"];
  isTouchPrimary: boolean;
}) {
  if (micActive) {
    return (
      <div className="flex min-w-0 items-center justify-center gap-2 whitespace-nowrap">
        <span className="inline-flex shrink-0 items-center gap-1.5 text-foreground">
          <Mic
            size={13}
            strokeWidth={2}
            className="shrink-0"
            style={{ color: "var(--fluid-accent)" }}
          />
          Mic listening
        </span>
        <MicLevelMeter levelSource={micLevelSource} threshold={micThreshold} showHitDot />
        <span className="hidden truncate sm:inline">Hit your practice pad or snare</span>
      </div>
    );
  }
  if (micError) {
    return (
      <span className="truncate">
        Mic unavailable · using {isTouchPrimary ? "snare pad" : "keyboard / snare"}
      </span>
    );
  }
  if (preferredInputMode === "mic") {
    return (
      <div className="flex min-w-0 items-center justify-center gap-2 whitespace-nowrap">
        <span className="inline-flex shrink-0 items-center gap-1.5 text-foreground">
          <Mic
            size={13}
            strokeWidth={2}
            className="shrink-0"
            style={{ color: "var(--fluid-accent)" }}
          />
          Mic ready
        </span>
        <span className="truncate">
          {isTouchPrimary
            ? "· Press Play or tap snare"
            : "· Press Play or use D/F & J/K"}
        </span>
      </div>
    );
  }
  if (isTouchPrimary) {
    return <span className="truncate">Tap left or right half of the snare</span>;
  }
  return (
    <div className="flex items-center justify-center gap-3 whitespace-nowrap">
      <span className="inline-flex items-center gap-1.5">
        <Kbd>Space</Kbd> Start
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Kbd>D</Kbd>
        <Kbd>F</Kbd> Left
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Kbd>J</Kbd>
        <Kbd>K</Kbd> Right
      </span>
    </div>
  );
}

function StageLiveStatus({
  isPreviewing,
  mode,
  micActive,
  micLevelSource,
  micThreshold,
}: {
  isPreviewing: boolean;
  mode: DrumScore["mode"];
  micActive: boolean;
  micLevelSource: MicLevelSource;
  micThreshold: number;
}) {
  if (isPreviewing) {
    return <span className="truncate">Listening to sample preview</span>;
  }
  if (mode === "snare" && micActive) {
    return (
      <div className="flex min-w-0 items-center justify-center gap-2 whitespace-nowrap">
        <span className="inline-flex shrink-0 items-center gap-1.5 text-foreground">
          <Mic
            size={13}
            strokeWidth={2}
            className="shrink-0"
            style={{ color: "var(--fluid-accent)" }}
          />
          Mic listening
        </span>
        <MicLevelMeter levelSource={micLevelSource} threshold={micThreshold} showHitDot />
        <span className="hidden truncate sm:inline">Hit your practice pad or snare</span>
      </div>
    );
  }
  return (
    <span className="truncate">
      {mode === "snare" ? "Playing · Tap snare or use keys" : "Playing · Follow the notation"}
    </span>
  );
}

function StageIdlePrompt({
  mode,
  micActive,
  micLevelSource,
  micThreshold,
  micError,
  preferredInputMode,
}: {
  mode: DrumScore["mode"];
  micActive: boolean;
  micLevelSource: MicLevelSource;
  micThreshold: number;
  micError: string | null;
  preferredInputMode: UserPreferences["preferredInputMode"];
}) {
  const isTouchPrimary = useTouchPrimary();

  if (mode === "snare") {
    return (
      <SnareIdlePrompt
        micActive={micActive}
        micLevelSource={micLevelSource}
        micThreshold={micThreshold}
        micError={micError}
        preferredInputMode={preferredInputMode}
        isTouchPrimary={isTouchPrimary}
      />
    );
  }
  if (isTouchPrimary) {
    return <span>Tap the drum pads below to play</span>;
  }
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
      <span className="inline-flex items-center gap-1.5">
        <Kbd>Enter</Kbd> Start
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Kbd>Space</Kbd> Kick
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Kbd>F</Kbd> Snare
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Kbd>J</Kbd> Hi-hat
      </span>
    </div>
  );
}

function StageTopBar({
  title,
  subtitle,
  bpm,
  metronomeOn,
  backTo,
  backLabel,
  onBack,
  topBarExtra,
  onStopBeforeBack,
  onUpdateBpm,
  onOpenCustomize,
  onToggleMetronome,
}: {
  title: string;
  subtitle?: string;
  bpm: number;
  metronomeOn: boolean;
  backTo?: string;
  backLabel: string;
  onBack?: () => void;
  topBarExtra?: React.ReactNode;
  onStopBeforeBack: () => void;
  onUpdateBpm: (bpm: number) => void;
  onOpenCustomize: () => void;
  onToggleMetronome: () => void;
}) {
  const shape = useShape();
  return (
    <header className="sticky top-0 z-[var(--z-sticky,30)] flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-surface-1/95 px-3 py-2 backdrop-blur-md sm:px-4 sm:py-2.5 md:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
        {onBack ? (
          <Tooltip content={backLabel} side="bottom">
            <Button
              variant="ghost"
              size="icon"
              aria-label={backLabel}
              onClick={() => {
                onStopBeforeBack();
                onBack();
              }}
            >
              <ArrowLeft />
            </Button>
          </Tooltip>
        ) : backTo ? (
          <Tooltip content={backLabel} side="bottom">
            <Button
              variant="ghost"
              size="icon"
              aria-label={backLabel}
              render={<Link to={backTo} onClick={onStopBeforeBack} />}
              nativeButton={false}
            >
              <ArrowLeft />
            </Button>
          </Tooltip>
        ) : null}

        <div className="flex min-w-0 flex-col">
          <h1
            className={cn(typeClass("title"), "truncate text-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            {title}
          </h1>
          {subtitle ? (
            <p className={cn(typeClass("caption"), "truncate text-muted-foreground")}>
              {subtitle}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex w-full min-w-0 max-w-full flex-wrap items-center justify-between gap-1.5 sm:w-auto sm:flex-nowrap sm:justify-end sm:gap-2">
        {topBarExtra}

        <div
          className={cn(
            "inline-flex shrink-0 items-center gap-0.5 border border-border bg-surface-3 p-0.5",
            shape.bg,
          )}
        >
          <TooltipGroup>
            <Tooltip content="Decrease 5 BPM" side="bottom">
              <Button
                variant="ghost"
                size="icon-compact"
                aria-label="Decrease tempo by 5 BPM"
                onClick={() => onUpdateBpm(bpm - 5)}
              >
                <Minus />
              </Button>
            </Tooltip>
            <span
              className={cn(
                typeClass("caption"),
                "min-w-[54px] px-1 text-center tabular-nums text-foreground sm:min-w-[64px] sm:px-1.5",
              )}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              {bpm} BPM
            </span>
            <Tooltip content="Increase 5 BPM" side="bottom">
              <Button
                variant="ghost"
                size="icon-compact"
                aria-label="Increase tempo by 5 BPM"
                onClick={() => onUpdateBpm(bpm + 5)}
              >
                <Plus />
              </Button>
            </Tooltip>
          </TooltipGroup>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <Button
            variant="tertiary"
            size="compact"
            leadingIcon={SlidersHorizontal}
            onClick={onOpenCustomize}
          >
            Customize
          </Button>

          <TooltipGroup>
            <Tooltip
              content={metronomeOn ? "Mute metronome click" : "Enable metronome click"}
              side="bottom"
            >
              <Button
                variant="tertiary"
                size="icon-compact"
                aria-label={metronomeOn ? "Mute metronome click" : "Enable metronome click"}
                onClick={onToggleMetronome}
              >
                {metronomeOn ? <Volume2 /> : <VolumeX className="text-muted-foreground" />}
              </Button>
            </Tooltip>

            <Tooltip content="Settings" side="bottom">
              <Button
                variant="tertiary"
                size="icon-compact"
                aria-label="Settings"
                render={<Link to="/settings" />}
                nativeButton={false}
                className="hidden sm:inline-flex"
              >
                <Settings />
              </Button>
            </Tooltip>
          </TooltipGroup>
        </div>
      </div>
    </header>
  );
}

function MicTransportButton({
  micActive,
  onToggleMic,
}: {
  micActive: boolean;
  onToggleMic: () => void;
}) {
  return (
    <Tooltip
      content={
        micActive
          ? "Microphone active (Recommended) — tap to switch to touch/keyboard"
          : "Enable microphone input (Recommended for practice pads and snare)"
      }
      side="top"
    >
      <Button
        variant={micActive ? "tertiary" : "secondary"}
        size="compact"
        leadingIcon={micActive ? Mic : MicOff}
        onClick={onToggleMic}
      >
        <span className="inline-flex items-center gap-1.5">
          <span>Mic</span>
          <span
            aria-hidden="true"
            className="inline-block size-1.5 rounded-full transition-colors duration-150"
            style={{
              backgroundColor: micActive ? "var(--fluid-accent)" : "var(--muted-foreground)",
              opacity: micActive ? 1 : 0.35,
            }}
          />
        </span>
      </Button>
    </Tooltip>
  );
}

function PreviewTransportButton({
  isPreviewing,
  previewBars,
  totalScoreBars,
  disabled,
  onTogglePreview,
}: {
  isPreviewing: boolean;
  previewBars: number;
  totalScoreBars: number;
  disabled: boolean;
  onTogglePreview: () => void;
}) {
  const barWord = previewBars === 1 ? "bar" : "bars";
  const tooltip = isPreviewing
    ? "Stop sample preview"
    : previewBars < totalScoreBars
      ? `Hear the first ${previewBars} ${barWord} as a sample`
      : "Hear a sample of this pattern";

  return (
    <Tooltip content={tooltip} side="top">
      <Button
        variant={isPreviewing ? "tertiary" : "secondary"}
        leadingIcon={isPreviewing ? Square : Headphones}
        disabled={disabled}
        onClick={onTogglePreview}
      >
        <span className="inline-grid">
          <span
            aria-hidden={isPreviewing || undefined}
            className={cn("col-start-1 row-start-1", isPreviewing && "invisible")}
          >
            Preview
          </span>
          <span
            aria-hidden={!isPreviewing || undefined}
            className={cn("col-start-1 row-start-1", !isPreviewing && "invisible")}
          >
            Stop
          </span>
        </span>
      </Button>
    </Tooltip>
  );
}

function StageActiveModeChips({
  loopEnabled,
  waitMode,
  metronomeOn,
  metronomeSubdivision,
  gapClick,
  speedTrainer,
  hasMissedOverride,
  onDisableLoop,
  onDisableWaitMode,
  onCycleSubdivision,
  onDisableGapClick,
  onDisableSpeed,
  onClearMissedOverride,
}: {
  loopEnabled: boolean;
  waitMode: boolean;
  metronomeOn: boolean;
  metronomeSubdivision: MetronomeSubdivision;
  gapClick: GapClickConfig;
  speedTrainer: SpeedTrainerState;
  hasMissedOverride: boolean;
  onDisableLoop: () => void;
  onDisableWaitMode: () => void;
  onCycleSubdivision: () => void;
  onDisableGapClick: () => void;
  onDisableSpeed: () => void;
  onClearMissedOverride: () => void;
}) {
  const subLabel =
    SUBDIVISION_OPTIONS.find((s) => s.value === metronomeSubdivision)?.label ?? "1/4";

  return (
    <>
      {loopEnabled ? (
        <Button variant="tertiary" size="compact" leadingIcon={Repeat} onClick={onDisableLoop}>
          Loop<span className="hidden sm:inline"> on</span>
        </Button>
      ) : null}

      {waitMode ? (
        <Button variant="tertiary" size="compact" leadingIcon={Pause} onClick={onDisableWaitMode}>
          Wait<span className="hidden sm:inline"> mode</span>
        </Button>
      ) : null}

      {metronomeSubdivision > 1 && !waitMode ? (
        <Tooltip content="Cycle metronome subdivision click" side="top">
          <Button variant="tertiary" size="compact" onClick={onCycleSubdivision}>
            <span className="hidden sm:inline">Click </span>
            {subLabel}
          </Button>
        </Tooltip>
      ) : null}

      {gapClick.enabled && metronomeOn && !waitMode ? (
        <Button
          variant="tertiary"
          size="compact"
          leadingIcon={VolumeX}
          onClick={onDisableGapClick}
        >
          <span className="tabular-nums">
            Gap {gapClick.playBars}/{gapClick.muteBars}
          </span>
        </Button>
      ) : null}

      {speedTrainer.enabled ? (
        <Button variant="tertiary" size="compact" leadingIcon={Gauge} onClick={onDisableSpeed}>
          Speed +{speedTrainer.stepBpm}
        </Button>
      ) : null}

      {hasMissedOverride ? (
        <Button size="compact" variant="secondary" onClick={onClearMissedOverride}>
          Full piece
        </Button>
      ) : null}
    </>
  );
}

function StageTransportStrip({
  mode,
  isPlaying,
  isPreviewing,
  canPreview,
  previewBars,
  totalScoreBars,
  disabledPlay,
  primaryActionOverride,
  loopEnabled,
  waitMode,
  metronomeOn,
  metronomeSubdivision,
  gapClick,
  speedTrainer,
  micActive,
  hasMissedOverride,
  onPlayOrStop,
  onTogglePreview,
  onRestart,
  onDisableLoop,
  onDisableWaitMode,
  onCycleSubdivision,
  onDisableGapClick,
  onDisableSpeed,
  onToggleMic,
  onClearMissedOverride,
}: {
  mode: DrumScore["mode"];
  isPlaying: boolean;
  isPreviewing: boolean;
  canPreview: boolean;
  previewBars: number;
  totalScoreBars: number;
  disabledPlay: boolean;
  primaryActionOverride?: PracticeStageProps["primaryActionOverride"];
  loopEnabled: boolean;
  waitMode: boolean;
  metronomeOn: boolean;
  metronomeSubdivision: MetronomeSubdivision;
  gapClick: GapClickConfig;
  speedTrainer: SpeedTrainerState;
  micActive: boolean;
  hasMissedOverride: boolean;
  onPlayOrStop: () => void;
  onTogglePreview: () => void;
  onRestart: () => void;
  onDisableLoop: () => void;
  onDisableWaitMode: () => void;
  onCycleSubdivision: () => void;
  onDisableGapClick: () => void;
  onDisableSpeed: () => void;
  onToggleMic: () => void;
  onClearMissedOverride: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
      {primaryActionOverride && !isPlaying ? (
        <Button
          variant="primary"
          leadingIcon={Headphones}
          disabled={primaryActionOverride.disabled}
          onClick={primaryActionOverride.onClick}
          className="min-w-[132px] sm:min-w-[168px]"
        >
          {primaryActionOverride.label}
        </Button>
      ) : (
        <Button
          variant="primary"
          leadingIcon={isPlaying ? Square : Play}
          disabled={!isPlaying && disabledPlay}
          onClick={onPlayOrStop}
          className="min-w-[84px] sm:min-w-[144px]"
        >
          {isPlaying ? "Stop" : "Play"}
        </Button>
      )}

      {canPreview ? (
        <PreviewTransportButton
          isPreviewing={isPreviewing}
          previewBars={previewBars}
          totalScoreBars={totalScoreBars}
          disabled={isPlaying || disabledPlay}
          onTogglePreview={onTogglePreview}
        />
      ) : null}

      <Tooltip content="Restart exercise" shortcut="⇧R" side="top">
        <Button
          variant="secondary"
          size="icon"
          disabled={disabledPlay}
          onClick={onRestart}
          aria-label="Restart exercise"
          className="sm:hidden"
        >
          <RotateCcw />
        </Button>
      </Tooltip>

      <Tooltip content="Restart exercise" shortcut="⇧R" side="top">
        <Button
          variant="secondary"
          leadingIcon={RotateCcw}
          disabled={disabledPlay}
          onClick={onRestart}
          aria-label="Restart exercise"
          className="hidden sm:inline-flex"
        >
          Restart
        </Button>
      </Tooltip>

      {mode === "snare" ? (
        <MicTransportButton micActive={micActive} onToggleMic={onToggleMic} />
      ) : null}

      <StageActiveModeChips
        loopEnabled={loopEnabled}
        waitMode={waitMode}
        metronomeOn={metronomeOn}
        metronomeSubdivision={metronomeSubdivision}
        gapClick={gapClick}
        speedTrainer={speedTrainer}
        hasMissedOverride={hasMissedOverride}
        onDisableLoop={onDisableLoop}
        onDisableWaitMode={onDisableWaitMode}
        onCycleSubdivision={onCycleSubdivision}
        onDisableGapClick={onDisableGapClick}
        onDisableSpeed={onDisableSpeed}
        onClearMissedOverride={onClearMissedOverride}
      />
    </div>
  );
}

function ResultsCalibrationBanner({
  calibrationHintMs,
  takeKey,
  appliedCalibKey,
  latencyOffsetMs,
  onApplyCalibration,
}: {
  calibrationHintMs: number | null;
  takeKey: number;
  appliedCalibKey: number | null;
  latencyOffsetMs: number;
  onApplyCalibration: (hintMs: number, takeKey: number) => void;
}) {
  if (appliedCalibKey === takeKey) {
    return (
      <Banner status="success" contrast="high" size="compact" icon={Check}>
        <BannerDescription>
          Latency offset updated to {latencyOffsetMs >= 0 ? "+" : ""}
          {latencyOffsetMs}ms.
        </BannerDescription>
      </Banner>
    );
  }
  if (calibrationHintMs === null) return null;

  return (
    <Banner status="warning" contrast="high" size="compact">
      <BannerDescription>
        Hits averaged{" "}
        <strong className="tabular-nums">
          {calibrationHintMs >= 0 ? "+" : ""}
          {calibrationHintMs}ms
        </strong>
        . Adjust latency offset?
      </BannerDescription>
      <BannerActions>
        <BannerAction
          variant="secondary"
          onClick={() => onApplyCalibration(calibrationHintMs, takeKey)}
        >
          Apply correction
        </BannerAction>
      </BannerActions>
    </Banner>
  );
}

function ResultsDynamicsSummary({ result }: { result: PerformanceResult }) {
  return (
    <>
      {result.dynamicConsistencyPct !== null ? (
        <span>Dynamics {result.dynamicConsistencyPct}%</span>
      ) : null}
      {result.dynamicTargetCount > 0 && result.dynamicAccuracyPct !== null ? (
        <span>
          Dynamic cues {result.dynamicAccuracyPct}%
          {result.dynamicIssueCount > 0 ? ` (${result.dynamicIssueCount} off)` : ""}
        </span>
      ) : null}
      {result.accentContrastOk !== null ? (
        <span>{result.accentContrastOk ? "Accents clear" : "Boost accents"}</span>
      ) : null}
    </>
  );
}

function StageResultsCard({
  take,
  latencyOffsetMs,
  appliedCalibKey,
  nextAction,
  hidePads = false,
  onPracticeMissedBars,
  onTryAgain,
  onApplyCalibration,
  onDismiss,
}: {
  take: CompletedTakeState;
  latencyOffsetMs: number;
  appliedCalibKey: number | null;
  nextAction?: PracticeStageNextAction | null;
  hidePads?: boolean;
  onPracticeMissedBars: (bars: number[]) => void;
  onTryAgain: () => void;
  onApplyCalibration: (hintMs: number, takeKey: number) => void;
  onDismiss: () => void;
}) {
  const shape = useShape();
  const { result, xpGained, newlyMastered, takeKey } = take;
  const passed = result.accuracy >= 85;
  const gradeLabel = result.grade === "TRY_AGAIN" ? "—" : result.grade;
  const avgLabel = `${result.averageOffsetMs >= 0 ? "+" : ""}${result.averageOffsetMs}ms`;

  const stats = [
    { label: "Perfect", val: result.perfectCount, color: "var(--sf-perfect)" },
    { label: "Early", val: result.earlyCount, color: "var(--sf-early)" },
    { label: "Late", val: result.lateCount, color: "var(--sf-late)" },
    { label: "Missed", val: result.missCount, color: "var(--sf-miss)" },
    { label: "Wrong hand", val: result.wrongHandCount, color: "var(--sf-miss)" },
    { label: "Extra hits", val: result.extraHitCount, color: "var(--muted-foreground)" },
  ];

  return (
    <div
      className={cn(
        "sf-animate-pop mx-auto flex w-full max-w-3xl flex-col gap-5 border border-border bg-surface-3 p-5 md:p-6",
        shape.container,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div
            className={cn(
              "flex size-16 shrink-0 items-center justify-center tabular-nums",
              typeClass("display"),
              shape.container,
            )}
            style={{
              backgroundColor: passed ? "var(--sf-perfect-soft)" : "var(--sf-late-soft)",
              color: passed ? "var(--sf-perfect)" : "var(--sf-late)",
              fontVariationSettings: fontWeights.bold,
            }}
          >
            {gradeLabel}
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                className={cn(typeClass("title"), "text-balance tabular-nums text-foreground")}
                style={{ fontVariationSettings: fontWeights.semibold }}
              >
                {result.accuracy}% accuracy
              </h2>
              <span
                className={cn(typeClass("caption"), "tabular-nums")}
                style={{ color: "var(--fluid-accent)", fontVariationSettings: fontWeights.semibold }}
              >
                +{xpGained} XP
              </span>
              {newlyMastered ? (
                <Badge color="emerald" variant="solid" size="compact">
                  Mastered
                </Badge>
              ) : null}
            </div>
            <div
              className={cn(
                typeClass("caption"),
                "flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums text-muted-foreground",
              )}
            >
              <span>{result.bpm} BPM</span>
              <span>Max combo {result.maxCombo}</span>
              <span>Average {avgLabel}</span>
              <ResultsDynamicsSummary result={result} />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {result.missedBars.length > 0 ? (
            <Button
              variant="secondary"
              size="compact"
              onClick={() => onPracticeMissedBars(result.missedBars)}
            >
              Practice bars {result.missedBars.join(", ")}
            </Button>
          ) : null}
          <Button
            variant={nextAction ? "secondary" : "primary"}
            size="compact"
            leadingIcon={RotateCcw}
            onClick={onTryAgain}
          >
            Try again
          </Button>
          {nextAction ? (
            <Button
              variant="primary"
              size="compact"
              trailingIcon={ArrowRight}
              onClick={nextAction.onClick}
            >
              {nextAction.label}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center sm:grid-cols-6">
        {stats.map((stat) => (
          <div key={stat.label} className={cn("bg-hover px-2 py-2.5", shape.bg)}>
            <div
              className={cn(typeClass("title"), "tabular-nums")}
              style={{ color: stat.color, fontVariationSettings: fontWeights.semibold }}
            >
              {stat.val}
            </div>
            <div className={cn(typeClass("caption"), "text-muted-foreground")}>{stat.label}</div>
          </div>
        ))}
      </div>

      <ResultsCalibrationBanner
        calibrationHintMs={result.calibrationHintMs}
        takeKey={takeKey}
        appliedCalibKey={appliedCalibKey}
        latencyOffsetMs={latencyOffsetMs}
        onApplyCalibration={onApplyCalibration}
      />

      <div className="flex justify-center">
        <Button variant="ghost" size="compact" onClick={onDismiss}>
          {hidePads ? "Back to stage" : "Show pads"}
        </Button>
      </div>
    </div>
  );
}

function StageCustomizeInputSection({
  mode,
  prefs,
  inputLane,
  micActive,
  micLevelSource,
  micError,
  playAlongSelfCheck,
  onSelectInputMode,
  onChangeMicThreshold,
  onChangeMicRefractory,
  onTogglePlayAlong,
}: {
  mode: DrumScore["mode"];
  prefs: UserPreferences;
  inputLane: InputLane;
  micActive: boolean;
  micLevelSource: MicLevelSource;
  micError: string | null;
  playAlongSelfCheck: boolean;
  onSelectInputMode: (mode: UserPreferences["preferredInputMode"]) => void;
  onChangeMicThreshold: (threshold: number) => void;
  onChangeMicRefractory: (ms: number) => void;
  onTogglePlayAlong: (checked: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-3 border-t border-border/60 pt-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <span className={cn(typeClass("caption"), "text-muted-foreground")}>
            Timing strictness
          </span>
          <Tooltip
            content={`Strict ±${TIMING_WINDOWS_MS.strict.perfect}ms, Normal ±${TIMING_WINDOWS_MS.normal.perfect}ms, Lenient ±${TIMING_WINDOWS_MS.lenient.perfect}ms`}
            side="top"
          >
            <Button variant="ghost" size="icon-compact" aria-label="Timing window sizes">
              <Info />
            </Button>
          </Tooltip>
        </div>
        <span className={cn(typeClass("caption"), "text-muted-foreground")}>
          Input: {formatInputLane(inputLane)}
        </span>
      </div>

      <Tabs
        size="compact"
        selectedIndex={Math.max(
          0,
          TIMING_OPTIONS.findIndex((t) => t.value === prefs.timingPreset),
        )}
        onSelect={(idx) =>
          updatePreferences({ timingPreset: TIMING_OPTIONS[idx]?.value ?? "normal" })
        }
        aria-label="Timing strictness"
      >
        {TIMING_OPTIONS.map((opt, idx) => (
          <TabsItem key={opt.value} index={idx} label={opt.label} />
        ))}
      </Tabs>

      {mode === "snare" ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className={cn(typeClass("caption"), "text-muted-foreground")}>
                Input source
              </span>
              <Badge color="emerald" variant="ghost" size="compact">
                Mic recommended
              </Badge>
            </div>
            {micActive ? (
              <div className="flex items-center gap-2">
                <span className={cn(typeClass("caption"), "text-muted-foreground")}>
                  Live level
                </span>
                <MicLevelMeter levelSource={micLevelSource} threshold={prefs.micThreshold} showHitDot />
              </div>
            ) : null}
          </div>

          <Tabs
            size="compact"
            selectedIndex={prefs.preferredInputMode === "mic" ? 0 : 1}
            onSelect={(idx) => onSelectInputMode(idx === 0 ? "mic" : "touch")}
            aria-label="Snare input source"
          >
            <TabsItem index={0} label="Microphone (Recommended)" />
            <TabsItem index={1} label="Touch / Keyboard" />
          </Tabs>

          <p className={cn(typeClass("caption"), "text-pretty text-muted-foreground")}>
            Use your microphone to play on a real practice pad or acoustic snare.
          </p>

          {micActive ? (
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
              <Slider
                label="Mic sensitivity"
                value={thresholdToMicSensitivity(prefs.micThreshold)}
                min={0}
                max={100}
                formatValue={(v) => `${v}%`}
                onChange={(next) => {
                  if (typeof next === "number") {
                    onChangeMicThreshold(micSensitivityToThreshold(next));
                  }
                }}
              />
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  <span className={cn(typeClass("caption"), "text-muted-foreground")}>
                    Double-hit filter
                  </span>
                  <Tooltip content="Ignores stick bounce within this window." side="top">
                    <Button
                      variant="ghost"
                      size="icon-compact"
                      aria-label="About double-hit filter"
                    >
                      <Info />
                    </Button>
                  </Tooltip>
                </div>
                <Slider
                  aria-label="Double-hit filter"
                  value={prefs.micRefractoryMs}
                  min={25}
                  max={120}
                  step={5}
                  formatValue={(v) => `${v} ms`}
                  onChange={(next) => {
                    if (typeof next === "number") onChangeMicRefractory(next);
                  }}
                />
              </div>
            </div>
          ) : null}
          {micError ? (
            <Banner status="error" contrast="high" size="compact">
              <BannerDescription>{micError}</BannerDescription>
            </Banner>
          ) : null}
        </div>
      ) : (
        <Switch
          label="Play along without grading"
          checked={playAlongSelfCheck}
          onToggle={() => onTogglePlayAlong(!playAlongSelfCheck)}
        />
      )}
    </div>
  );
}

function StageCustomizeDialog({
  open,
  onOpenChange,
  bpm,
  prefs,
  showCountSyllables,
  onToggleCountSyllables,
  loopEnabled,
  waitMode,
  metronomeSubdivision,
  gapClick,
  speedTrainer,
  activeScoreBars,
  clampedStartBar,
  clampedEndBar,
  inputLane,
  mode,
  micActive,
  micLevelSource,
  micError,
  playAlongSelfCheck,
  onUpdateBpm,
  onToggleLoop,
  onToggleWaitMode,
  onChangeSubdivision,
  onChangeGapClick,
  onToggleSpeed,
  onChangeStartBar,
  onChangeEndBar,
  onSelectInputMode,
  onChangeMicThreshold,
  onChangeMicRefractory,
  onTogglePlayAlong,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bpm: number;
  prefs: UserPreferences;
  showCountSyllables: boolean;
  onToggleCountSyllables: () => void;
  loopEnabled: boolean;
  waitMode: boolean;
  metronomeSubdivision: MetronomeSubdivision;
  gapClick: GapClickConfig;
  speedTrainer: SpeedTrainerState;
  activeScoreBars: number;
  clampedStartBar: number;
  clampedEndBar: number;
  inputLane: InputLane;
  mode: DrumScore["mode"];
  micActive: boolean;
  micLevelSource: MicLevelSource;
  micError: string | null;
  playAlongSelfCheck: boolean;
  onUpdateBpm: (bpm: number) => void;
  onToggleLoop: (enabled: boolean) => void;
  onToggleWaitMode: (enabled: boolean) => void;
  onChangeSubdivision: (sub: MetronomeSubdivision) => void;
  onChangeGapClick: (patch: Partial<GapClickConfig>) => void;
  onToggleSpeed: (enabled: boolean) => void;
  onChangeStartBar: (bar: number) => void;
  onChangeEndBar: (bar: number) => void;
  onSelectInputMode: (mode: UserPreferences["preferredInputMode"]) => void;
  onChangeMicThreshold: (threshold: number) => void;
  onChangeMicRefractory: (ms: number) => void;
  onTogglePlayAlong: (checked: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" className="max-h-[88dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Practice settings</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2.5">
            <Slider
              label="Tempo"
              value={bpm}
              min={40}
              max={240}
              formatValue={(v) => `${v} BPM`}
              onChange={(next) => {
                if (typeof next === "number") onUpdateBpm(next);
              }}
            />
            <div className="flex gap-1.5">
              {[-10, -5, 5, 10].map((delta) => (
                <Button
                  key={delta}
                  size="compact"
                  variant="secondary"
                  onClick={() => onUpdateBpm(bpm + delta)}
                >
                  {delta > 0 ? `+${delta}` : delta}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-border/60 pt-4">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>Notation</span>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              <Switch
                label="Sticking (R / L)"
                checked={prefs.showStickingLabels}
                onToggle={() =>
                  updatePreferences({ showStickingLabels: !prefs.showStickingLabels })
                }
              />
              <Switch
                label="Count syllables"
                checked={showCountSyllables}
                onToggle={onToggleCountSyllables}
              />
              <Switch
                label="Color-coded notes"
                checked={prefs.showBeginnerOverlay}
                onToggle={() =>
                  updatePreferences({ showBeginnerOverlay: !prefs.showBeginnerOverlay })
                }
              />
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-border/60 pt-4">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>
              Metronome subdivision
            </span>
            <Tabs
              size="compact"
              selectedIndex={Math.max(
                0,
                SUBDIVISION_OPTIONS.findIndex((opt) => opt.value === metronomeSubdivision),
              )}
              onSelect={(idx) =>
                onChangeSubdivision(SUBDIVISION_OPTIONS[idx]?.value ?? 1)
              }
              aria-label="Metronome subdivision"
            >
              {SUBDIVISION_OPTIONS.map((opt, idx) => (
                <TabsItem key={opt.value} index={idx} label={opt.label} />
              ))}
            </Tabs>

            <Switch
              label="Gap click (silent bars)"
              checked={gapClick.enabled}
              onToggle={() => onChangeGapClick({ enabled: !gapClick.enabled })}
            />

            {gapClick.enabled ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <span className={cn(typeClass("caption"), "text-muted-foreground")}>
                  Click bars
                </span>
                <NumberField
                  aria-label="Gap click bars"
                  size="compact"
                  value={gapClick.playBars}
                  min={1}
                  max={8}
                  onValueChange={(v) => onChangeGapClick({ playBars: v ?? 3 })}
                  className="w-24"
                />
                <span className={cn(typeClass("caption"), "text-muted-foreground")}>
                  Silent bars
                </span>
                <NumberField
                  aria-label="Gap silent bars"
                  size="compact"
                  value={gapClick.muteBars}
                  min={1}
                  max={4}
                  onValueChange={(v) => onChangeGapClick({ muteBars: v ?? 1 })}
                  className="w-24"
                />
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-3 border-t border-border/60 pt-4">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>
              Practice mode and loop
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <Switch
                label="Loop passage"
                checked={loopEnabled}
                onToggle={() => onToggleLoop(!loopEnabled)}
              />
              <Switch
                label="Wait mode (step-by-step)"
                checked={waitMode}
                onToggle={() => onToggleWaitMode(!waitMode)}
              />
              <Switch
                label="Speed trainer (+5 BPM)"
                checked={speedTrainer.enabled}
                onToggle={() => onToggleSpeed(!speedTrainer.enabled)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <span className={cn(typeClass("caption"), "text-muted-foreground")}>
                Practice bars
              </span>
              <NumberField
                aria-label="Start bar"
                size="compact"
                value={clampedStartBar}
                min={1}
                max={activeScoreBars}
                onValueChange={(v) => onChangeStartBar(v ?? 1)}
                className="w-28"
              />
              <span className={cn(typeClass("caption"), "text-muted-foreground")}>to</span>
              <NumberField
                aria-label="End bar"
                size="compact"
                value={clampedEndBar}
                min={clampedStartBar}
                max={activeScoreBars}
                onValueChange={(v) => onChangeEndBar(v ?? activeScoreBars)}
                className="w-28"
              />
            </div>
          </div>

          <StageCustomizeInputSection
            mode={mode}
            prefs={prefs}
            inputLane={inputLane}
            micActive={micActive}
            micLevelSource={micLevelSource}
            micError={micError}
            playAlongSelfCheck={playAlongSelfCheck}
            onSelectInputMode={onSelectInputMode}
            onChangeMicThreshold={onChangeMicThreshold}
            onChangeMicRefractory={onChangeMicRefractory}
            onTogglePlayAlong={onTogglePlayAlong}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function usePracticeMic(
  mode: DrumScore["mode"],
  prefs: UserPreferences,
  onHit: (piece: DrumPiece, lane: InputLane, velocity: number, hand?: Hand, audioTimeSec?: number) => void,
  onLaneChange: (lane: InputLane) => void,
) {
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const micRef = useRef<MicOnsetDetector | null>(null);
  const micActiveRef = useRef(false);
  const micLevelRef = useRef(0);
  const micLevelListenersRef = useRef<Set<(level: number) => void>>(new Set());
  const micHitListenersRef = useRef<Set<() => void>>(new Set());
  const startPromiseRef = useRef<Promise<boolean> | null>(null);
  const autoTriedRef = useRef(false);
  const onHitRef = useRef(onHit);
  const onLaneChangeRef = useRef(onLaneChange);
  const configRef = useRef({
    threshold: prefs.micThreshold,
    refractoryMs: prefs.micRefractoryMs,
  });

  const emitMicLevel = useCallback((level: number) => {
    micLevelRef.current = level;
    for (const listener of micLevelListenersRef.current) {
      listener(level);
    }
  }, []);

  const emitMicHit = useCallback(() => {
    for (const listener of micHitListenersRef.current) {
      listener();
    }
  }, []);

  const micLevelSource = useMemo<MicLevelSource>(
    () => ({
      getLevel: () => micLevelRef.current,
      subscribe: (listener) => {
        micLevelListenersRef.current.add(listener);
        return () => {
          micLevelListenersRef.current.delete(listener);
        };
      },
      subscribeHit: (listener) => {
        micHitListenersRef.current.add(listener);
        return () => {
          micHitListenersRef.current.delete(listener);
        };
      },
    }),
    [],
  );

  useEffect(() => {
    onHitRef.current = onHit;
    onLaneChangeRef.current = onLaneChange;
  }, [onHit, onLaneChange]);

  useEffect(() => {
    configRef.current = {
      threshold: prefs.micThreshold,
      refractoryMs: prefs.micRefractoryMs,
    };
    micRef.current?.setConfig(configRef.current);
  }, [prefs.micThreshold, prefs.micRefractoryMs]);

  useEffect(() => () => {
    micRef.current?.stop();
    micActiveRef.current = false;
  }, []);

  const stopMic = useCallback(() => {
    micRef.current?.stop();
    micActiveRef.current = false;
    setMicActive(false);
    emitMicLevel(0);
    onLaneChangeRef.current("keys");
  }, [emitMicLevel]);

  const startMic = useCallback(async (): Promise<boolean> => {
    if (micActiveRef.current) return true;
    if (startPromiseRef.current) return startPromiseRef.current;

    const run = (async () => {
      setMicError(null);
      try {
        const ctx = getDrumAudioEngine().ensureContext();
        if (!micRef.current) micRef.current = new MicOnsetDetector();
        micRef.current.setConfig(configRef.current);
        await micRef.current.start(ctx, {
          onOnset: (audioTimeSec, amp) => {
            emitMicHit();
            onHitRef.current("snare", "mic", Math.round(amp * 127), undefined, audioTimeSec);
          },
          onLevel: emitMicLevel,
          onEnded: () => {
            micActiveRef.current = false;
            autoTriedRef.current = false;
            setMicActive(false);
            emitMicLevel(0);
            setMicError("Microphone paused by browser — press Play or Mic to reconnect");
            onLaneChangeRef.current("keys");
          },
        });
        if (!micRef.current?.isActive()) return false;
        micActiveRef.current = true;
        setMicActive(true);
        onLaneChangeRef.current("mic");
        return true;
      } catch (err) {
        micActiveRef.current = false;
        setMicActive(false);
        emitMicLevel(0);
        setMicError(err instanceof Error ? err.message : "Could not access microphone");
        return false;
      } finally {
        startPromiseRef.current = null;
      }
    })();

    startPromiseRef.current = run;
    return run;
  }, [emitMicHit, emitMicLevel]);

  useEffect(() => {
    if (mode !== "snare" || prefs.preferredInputMode !== "mic" || micActiveRef.current) return;
    if (typeof navigator === "undefined" || !navigator.permissions?.query) return;
    let cancelled = false;
    void navigator.permissions
      .query({ name: "microphone" as PermissionName })
      .then((status) => {
        if (!cancelled && status.state === "granted") {
          void startMic();
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [mode, prefs.preferredInputMode, startMic]);

  const toggleMic = useCallback(async () => {
    if (micActiveRef.current) {
      updatePreferences({ preferredInputMode: "touch" });
      stopMic();
      return;
    }
    updatePreferences({ preferredInputMode: "mic" });
    autoTriedRef.current = true;
    await startMic();
  }, [startMic, stopMic]);

  const selectInputMode = useCallback(
    async (nextMode: UserPreferences["preferredInputMode"]) => {
      updatePreferences({ preferredInputMode: nextMode });
      if (nextMode === "mic") {
        autoTriedRef.current = true;
        await startMic();
      } else {
        stopMic();
      }
    },
    [startMic, stopMic],
  );

  const needsStartBeforePlay = useCallback(
    () =>
      mode === "snare" &&
      prefs.preferredInputMode === "mic" &&
      !micActiveRef.current &&
      !autoTriedRef.current,
    [mode, prefs.preferredInputMode],
  );

  const ensurePreferredMicForPlay = useCallback(async () => {
    if (mode !== "snare" || prefs.preferredInputMode !== "mic") return;
    if (micActiveRef.current || autoTriedRef.current) return;
    autoTriedRef.current = true;
    await startMic();
  }, [mode, prefs.preferredInputMode, startMic]);

  const setMicThreshold = (threshold: number) => {
    updatePreferences({ micThreshold: threshold, micThresholdVersion: MIC_THRESHOLD_VERSION });
    micRef.current?.setConfig({ threshold });
  };

  const setMicRefractory = (refractoryMs: number) => {
    updatePreferences({ micRefractoryMs: refractoryMs });
    micRef.current?.setConfig({ refractoryMs });
  };

  return {
    micActive,
    micActiveRef,
    micLevelSource,
    micError,
    toggleMic,
    selectInputMode,
    needsStartBeforePlay,
    ensurePreferredMicForPlay,
    setMicThreshold,
    setMicRefractory,
  };
}

function syncCloudAfterTake(
  dailyDateKey: string | undefined,
  isWholeScore: boolean,
  prefs: UserPreferences,
  result: PerformanceResult,
): void {
  void syncGuestAndPullCloud()
    .then(() => {
      if (dailyDateKey && isWholeScore && prefs.leaderboardOptIn) {
        return submitDailyScoreToConvex({
          dateKey: dailyDateKey,
          displayName: prefs.displayName,
          accuracy: result.accuracy,
          bpm: result.bpm,
          inputLane: result.inputLane,
        });
      }
    })
    .catch(() => undefined);
}

function formatCountInLabel(beatPos: number, barBeats: number): string | null {
  if (beatPos >= 0) return null;
  const countNum = Math.max(1, Math.min(Math.ceil(barBeats), Math.floor(barBeats + beatPos) + 1));
  return `Count-in ${countNum}`;
}

function usePracticeSession(opts: {
  effectiveScore: DrumScore;
  bpm: number;
  prefs: UserPreferences;
  isWholeScore: boolean;
  loopEnabled: boolean;
  waitMode: boolean;
  gapClick: GapClickConfig;
  speedTrainer: SpeedTrainerState;
  metronomeOn: boolean;
  metronomeSubdivision: MetronomeSubdivision;
  playAlongSelfCheck: boolean;
  suppressLoopScoring?: boolean;
  lessonMeta?: PracticeStageProps["lessonMeta"];
  rudimentId?: string;
  dailyDateKey?: string;
  placementMeta?: PracticeStageProps["placementMeta"];
  onSpeedTrainerChange: React.Dispatch<React.SetStateAction<SpeedTrainerState>>;
  onBpmBump: (bpm: number) => void;
  onTakeComplete?: PracticeStageProps["onTakeComplete"];
  onCycleBoundaryRef?: React.RefObject<(() => boolean) | null>;
}) {
  const {
    effectiveScore,
    bpm,
    prefs,
    isWholeScore,
    loopEnabled,
    waitMode,
    gapClick,
    speedTrainer,
    metronomeOn,
    metronomeSubdivision,
    playAlongSelfCheck,
    suppressLoopScoring = false,
    lessonMeta,
    rudimentId,
    dailyDateKey,
    placementMeta,
    onSpeedTrainerChange,
    onBpmBump,
    onTakeComplete,
    onCycleBoundaryRef,
  } = opts;

  const [inputLane, setInputLane] = useState<InputLane>("keys");
  const [appliedCalibKey, setAppliedCalibKey] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [flashes, setFlashes] = useState<PadFlashState[]>([]);
  const [liveFeedback, setLiveFeedback] = useState<LiveFeedbackBanner | null>(null);
  const [lastResult, setLastResult] = useState<CompletedTakeState | null>(null);

  const stageRef = useRef<NotationStageHandle | null>(null);
  const hitsRef = useRef<HitEvent[]>([]);
  const lastCompletedCycleHitsRef = useRef<HitEvent[]>([]);
  const playStartSecRef = useRef(0);
  const cycleSecRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const isPlayingRef = useRef(false);
  const isPreviewingRef = useRef(false);
  const previewFlashTimersRef = useRef<Set<number>>(new Set());
  const bpmRef = useRef(bpm);
  const effectiveScoreRef = useRef(effectiveScore);
  const loopEnabledRef = useRef(loopEnabled);
  const waitModeRef = useRef(waitMode);
  const waitStateRef = useRef<WaitModeState | null>(null);
  const speedTrainerRef = useRef(speedTrainer);
  const lastHitLaneRef = useRef<InputLane>(inputLane);
  const flashIdRef = useRef(0);
  const takeKeyRef = useRef(0);
  const startPlaybackRef = useRef<(overrideBpm?: number) => void>(() => {});

  const clearPreviewTimers = useCallback(() => {
    for (const id of previewFlashTimersRef.current) {
      window.clearTimeout(id);
    }
    previewFlashTimersRef.current.clear();
  }, []);

  useEffect(() => {
    bpmRef.current = bpm;
    effectiveScoreRef.current = effectiveScore;
    loopEnabledRef.current = loopEnabled;
    waitModeRef.current = waitMode;
    speedTrainerRef.current = speedTrainer;
  }, [bpm, effectiveScore, loopEnabled, speedTrainer, waitMode]);

  useEffect(() => {
    return () => {
      clearPreviewTimers();
      getDrumAudioEngine().stop();
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, [clearPreviewTimers]);

  const flashPad = useCallback((piece: DrumPiece, hand?: Hand, intensity?: number) => {
    const id = ++flashIdRef.current;
    setFlashes((prev) => [...prev, { id, piece, hand, intensity }]);
    window.setTimeout(() => setFlashes((prev) => prev.filter((f) => f.id !== id)), 180);
  }, []);

  const getEffectiveLatencyOffsetMs = useCallback(
    (lane: InputLane) =>
      resolveEffectiveLatencyOffsetMs(
        prefs.latencyOffsetMs,
        lane,
        getDrumAudioEngine().getEstimatedOutputLatencyMs(),
      ),
    [prefs.latencyOffsetMs],
  );

  const registerHit = useCallback(
    (
      piece: DrumPiece,
      lane: InputLane,
      velocity: number,
      hand?: Hand,
      audioTimeSec?: number,
      velocitySensitive?: boolean,
    ) => {
      if (lane === "mic" && isPreviewingRef.current) return;
      const engine = getDrumAudioEngine();
      engine.ensureContext();
      if (lane !== "mic" && !(lane === "midi" && prefs.muteMidiLocalHits)) {
        const hiHatCcValue =
          lane === "midi" && prefs.midiHiHatCcEnabled
            ? getMidiInputManager().getHiHatCcValue()
            : null;
        engine.triggerPiece(piece, {
          velocity,
          bus: "user",
          hiHatCcValue,
          hiHatClosedThreshold: prefs.midiHiHatClosedThreshold,
        });
      }
      const intensity = Math.max(0.35, Math.min(1.25, velocity / 100));
      flashPad(piece, hand, intensity);
      lastHitLaneRef.current = lane;
      setInputLane(lane);

      if (!isPlayingRef.current) return;

      if (waitModeRef.current && waitStateRef.current) {
        const currentScore = effectiveScoreRef.current;
        const { next, outcome } = applyWaitModeHit(
          waitStateRef.current,
          { piece, hand, inputLane: lane },
          {
            mode: currentScore.mode,
            enforceSticking: currentScore.enforceSticking,
            loop: loopEnabledRef.current,
          },
        );
        waitStateRef.current = next;

        if (outcome.kind === "wrong-piece" || outcome.kind === "wrong-hand") {
          const curSlice = getCurrentWaitSlice(next);
          if (curSlice) {
            const prompt = formatWaitSlicePrompt(next, {
              mode: currentScore.mode,
              enforceSticking: currentScore.enforceSticking,
              inputLane: lane,
            });
            const prefix = outcome.kind === "wrong-hand" ? "Wrong hand" : "Wrong drum";
            stageRef.current?.setBeat(curSlice.beat, `${prefix} · ${prompt}`);
          }
          return;
        }

        for (const nid of outcome.completedNoteIds) {
          stageRef.current?.markNoteVerdict(nid, "perfect");
        }

        if (outcome.kind === "score-complete") {
          waitStateRef.current = null;
          isPlayingRef.current = false;
          setIsPlaying(false);
          stageRef.current?.setBeat(null, "Step practice complete");
          return;
        }

        if (outcome.wrappedLoop) {
          stageRef.current?.resetLiveMarks();
        }
        const nextSlice = getCurrentWaitSlice(next);
        if (nextSlice) {
          const prompt = formatWaitSlicePrompt(next, {
            mode: currentScore.mode,
            enforceSticking: currentScore.enforceSticking,
            inputLane: lane,
          });
          stageRef.current?.setBeat(nextSlice.beat, prompt);
        }
        return;
      }

      if (playAlongSelfCheck) return;
      const rawRelSec = (audioTimeSec ?? engine.nowSec()) - playStartSecRef.current;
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
        velocitySensitive: velocitySensitive ?? lane === "midi",
      };
      hitsRef.current.push(hit);

      const currentScore = effectiveScoreRef.current;
      const effectiveLatencyMs = getEffectiveLatencyOffsetMs(lane);
      const verdictInfo = classifySingleHit(currentScore, hit, {
        bpm: bpmRef.current,
        preset: prefs.timingPreset,
        latencyOffsetMs: effectiveLatencyMs,
        enforceSticking: currentScore.enforceSticking,
      });
      if (verdictInfo) {
        stageRef.current?.markNoteVerdict(verdictInfo.noteId, verdictInfo.verdict);
        setLiveFeedback({
          verdict: verdictInfo.verdict,
          dynamicVerdict: verdictInfo.dynamicVerdict,
          offsetMs: verdictInfo.offsetMs,
          pieceLabel: DRUM_PIECES[piece].shortLabel,
        });
        return;
      }

      const nearMiss = describeUnmatchedHitOffset(currentScore, hit, {
        bpm: bpmRef.current,
        latencyOffsetMs: effectiveLatencyMs,
      });
      if (nearMiss) {
        setLiveFeedback({
          verdict: nearMiss.offsetMs > 0 ? "late" : "early",
          offsetMs: nearMiss.offsetMs,
          pieceLabel: DRUM_PIECES[piece].shortLabel,
          labelOverride: nearMiss.offsetMs > 0 ? "Too late" : "Too early",
        });
      } else if (lane === "mic") {
        setLiveFeedback({
          verdict: "early",
          offsetMs: null,
          pieceLabel: DRUM_PIECES[piece].shortLabel,
          labelOverride: "Stroke heard",
        });
      }
    },
    [
      flashPad,
      getEffectiveLatencyOffsetMs,
      playAlongSelfCheck,
      prefs.midiHiHatCcEnabled,
      prefs.midiHiHatClosedThreshold,
      prefs.muteMidiLocalHits,
      prefs.timingPreset,
    ],
  );

  const peekLoopAccuracy = useCallback((): number | null => {
    const hitsToGrade =
      lastCompletedCycleHitsRef.current.length > 0
        ? lastCompletedCycleHitsRef.current
        : hitsRef.current;
    if (hitsToGrade.length === 0) return null;
    const target = effectiveScoreRef.current;
    const lane = lastHitLaneRef.current;
    const res = gradePerformance(target, hitsToGrade, {
      bpm: bpmRef.current,
      preset: prefs.timingPreset,
      inputLane: lane,
      latencyOffsetMs: getEffectiveLatencyOffsetMs(lane),
      enforceSticking: target.enforceSticking,
      wrapCycleSec: cycleSecRef.current,
    });
    return res.accuracy;
  }, [getEffectiveLatencyOffsetMs, prefs.timingPreset]);

  const stopPreview = useCallback(() => {
    clearPreviewTimers();
    if (!isPreviewingRef.current) return;
    getDrumAudioEngine().stop();
    isPreviewingRef.current = false;
    setIsPreviewing(false);
    stageRef.current?.setBeat(null, null);
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, [clearPreviewTimers]);

  const stopPlayback = useCallback(
    (gradeIfLooped = false): boolean => {
      clearPreviewTimers();
      const hitsToGrade =
        lastCompletedCycleHitsRef.current.length > 0
          ? lastCompletedCycleHitsRef.current
          : hitsRef.current;
      const shouldGradeLoop =
        gradeIfLooped &&
        !suppressLoopScoring &&
        !waitModeRef.current &&
        isPlayingRef.current &&
        (loopEnabledRef.current || speedTrainerRef.current.enabled) &&
        hitsToGrade.length > 0 &&
        !playAlongSelfCheck;

      getDrumAudioEngine().stop();
      waitStateRef.current = null;
      isPlayingRef.current = false;
      setIsPlaying(false);
      isPreviewingRef.current = false;
      setIsPreviewing(false);
      stageRef.current?.setBeat(null, null);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      if (!shouldGradeLoop) return false;
      const target = effectiveScoreRef.current;
      const runBpm = bpmRef.current;
      const lane = lastHitLaneRef.current;
      const appliedBaseLatencyMs = getEffectiveLatencyOffsetMs(lane);
      const result = gradePerformance(target, hitsToGrade, {
        bpm: runBpm,
        preset: prefs.timingPreset,
        inputLane: lane,
        latencyOffsetMs: appliedBaseLatencyMs,
        enforceSticking: target.enforceSticking,
        wrapCycleSec: cycleSecRef.current,
      });
      const durationMin = Math.max(0.5, (totalBeats(target) * (60 / runBpm)) / 60);
      const { xpGained, newlyMastered } = recordScoredTake({
        result,
        durationMinutes: durationMin,
        rudimentId: isWholeScore ? rudimentId : undefined,
      });
      takeKeyRef.current += 1;
      setLastResult({
        result,
        xpGained,
        newlyMastered,
        takeKey: takeKeyRef.current,
        appliedBaseLatencyMs,
      });
      onTakeComplete?.(result, xpGained, newlyMastered);
      return true;
    },
    [
      clearPreviewTimers,
      getEffectiveLatencyOffsetMs,
      isWholeScore,
      onTakeComplete,
      playAlongSelfCheck,
      prefs.timingPreset,
      rudimentId,
      suppressLoopScoring,
    ],
  );

  const finishTake = useCallback(
    (targetScore: DrumScore, usedBpm: number) => {
      stopPlayback(false);
      if (playAlongSelfCheck) return;
      const lane = lastHitLaneRef.current;
      const appliedBaseLatencyMs = getEffectiveLatencyOffsetMs(lane);
      const result = gradePerformance(targetScore, hitsRef.current, {
        bpm: usedBpm,
        preset: prefs.timingPreset,
        inputLane: lane,
        latencyOffsetMs: appliedBaseLatencyMs,
        enforceSticking: targetScore.enforceSticking,
      });
      const durationMinutes = Math.max(0.5, (totalBeats(targetScore) * (60 / usedBpm)) / 60);
      const { xpGained, newlyMastered } = recordScoredTake({
        result,
        durationMinutes,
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
      setLastResult({
        result,
        xpGained,
        newlyMastered,
        takeKey: takeKeyRef.current,
        appliedBaseLatencyMs,
      });
      onTakeComplete?.(result, xpGained, newlyMastered);
      syncCloudAfterTake(dailyDateKey, isWholeScore, prefs, result);
    },
    [
      dailyDateKey,
      getEffectiveLatencyOffsetMs,
      isWholeScore,
      lessonMeta,
      onTakeComplete,
      placementMeta,
      playAlongSelfCheck,
      prefs,
      rudimentId,
      stopPlayback,
    ],
  );

  const startPreview = useCallback(() => {
    const targetScore = effectiveScore;
    if (targetScore.notes.length === 0) return;
    stopPlayback(false);
    const previewScore = buildPreviewSampleScore(targetScore, PREVIEW_SAMPLE_BARS);
    const runBpm = bpmRef.current;
    const engine = getDrumAudioEngine();
    engine.ensureContext();
    setLastResult(null);
    setLiveFeedback(null);
    stageRef.current?.resetLiveMarks();

    const { playStartSec } = engine.startTransport({
      score: previewScore,
      bpm: runBpm,
      countInBars: 0,
      playMetronome: metronomeOn,
      metronomeSubdivision,
      playGuideNotes: true,
      loop: false,
      onGuideHit: (note, whenSec) => {
        const delayMs = Math.max(0, Math.round((whenSec - engine.nowSec()) * 1000));
        const intensity = note.accent ? 1.15 : note.ghost ? 0.45 : 0.85;
        const timerId = window.setTimeout(() => {
          previewFlashTimersRef.current.delete(timerId);
          if (!isPreviewingRef.current) return;
          flashPad(note.piece, note.hand, intensity);
        }, delayMs);
        previewFlashTimersRef.current.add(timerId);
      },
      onComplete: () => stopPreview(),
    });

    isPreviewingRef.current = true;
    setIsPreviewing(true);

    const tick = () => {
      if (!isPreviewingRef.current) return;
      const beatPos = Math.max(0, (engine.nowSec() - playStartSec) / (60 / runBpm));
      stageRef.current?.setBeat(beatPos, "Preview");
      rafRef.current = window.requestAnimationFrame(tick);
    };
    rafRef.current = window.requestAnimationFrame(tick);
  }, [effectiveScore, flashPad, metronomeOn, metronomeSubdivision, stopPlayback, stopPreview]);

  const startPlayback = useCallback(
    (overrideBpm?: number) => {
      const targetScore = effectiveScore;
      const runBpm = overrideBpm ?? bpmRef.current;
      clearPreviewTimers();
      isPreviewingRef.current = false;
      setIsPreviewing(false);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      const engine = getDrumAudioEngine();
      engine.ensureContext();
      hitsRef.current = [];
      lastCompletedCycleHitsRef.current = [];
      setLastResult(null);
      setLiveFeedback(null);
      setAppliedCalibKey(null);
      stageRef.current?.resetLiveMarks();

      if (waitModeRef.current) {
        engine.stop();
        const initialWait = createWaitModeState(targetScore);
        const firstSlice = getCurrentWaitSlice(initialWait);
        if (!firstSlice) return;
        waitStateRef.current = initialWait;
        isPlayingRef.current = true;
        setIsPlaying(true);
        const prompt = formatWaitSlicePrompt(initialWait, {
          mode: targetScore.mode,
          enforceSticking: targetScore.enforceSticking,
          inputLane: lastHitLaneRef.current,
        });
        stageRef.current?.setBeat(firstSlice.beat, prompt);
        return;
      }

      const isLooped = loopEnabledRef.current || speedTrainerRef.current.enabled;
      const { playStartSec, totalPlaySec } = engine.startTransport({
        score: targetScore,
        bpm: runBpm,
        countInBars: 1,
        playMetronome: metronomeOn,
        metronomeSubdivision,
        gapClick,
        playGuideNotes: false,
        loop: isLooped,
        onCycleComplete: () => {
          const cycleHits = hitsRef.current;
          if (cycleHits.length > 0) lastCompletedCycleHitsRef.current = cycleHits;
          hitsRef.current = [];
          if (onCycleBoundaryRef?.current?.()) return;
          if (!speedTrainerRef.current.enabled || playAlongSelfCheck) return;
          const lane = lastHitLaneRef.current;
          const cycleRes = gradePerformance(targetScore, cycleHits, {
            bpm: runBpm,
            preset: prefs.timingPreset,
            inputLane: lane,
            latencyOffsetMs: getEffectiveLatencyOffsetMs(lane),
            enforceSticking: targetScore.enforceSticking,
            wrapCycleSec: totalPlaySec,
          });
          const { next, bumped } = advanceSpeedTrainer(speedTrainerRef.current, cycleRes.accuracy);
          onSpeedTrainerChange(next);
          if (bumped) {
            onBpmBump(next.currentBpm);
            recordSpecialDrillCompletion("speed-bump");
            startPlaybackRef.current(next.currentBpm);
          }
        },
        onComplete: () => finishTake(targetScore, runBpm),
      });

      playStartSecRef.current = playStartSec;
      cycleSecRef.current = totalPlaySec;
      isPlayingRef.current = true;
      setIsPlaying(true);

      const barBeats = beatsPerMeasure(targetScore.timeSignature);
      const tick = () => {
        if (!isPlayingRef.current) return;
        const beatPos = (engine.nowSec() - playStartSec) / (60 / runBpm);
        stageRef.current?.setBeat(beatPos, formatCountInLabel(beatPos, barBeats));
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    },
    [
      clearPreviewTimers,
      effectiveScore,
      finishTake,
      gapClick,
      getEffectiveLatencyOffsetMs,
      metronomeOn,
      metronomeSubdivision,
      onBpmBump,
      onCycleBoundaryRef,
      onSpeedTrainerChange,
      playAlongSelfCheck,
      prefs.timingPreset,
    ],
  );

  useEffect(() => {
    startPlaybackRef.current = startPlayback;
  }, [startPlayback]);

  const setLane = (lane: InputLane) => {
    lastHitLaneRef.current = lane;
    setInputLane(lane);
  };

  return {
    stageRef,
    isPlaying,
    isPlayingRef,
    isPreviewing,
    isPreviewingRef,
    flashes,
    liveFeedback,
    lastResult,
    setLastResult,
    inputLane,
    setLane,
    appliedCalibKey,
    setAppliedCalibKey,
    registerHit,
    peekLoopAccuracy,
    startPreview,
    stopPreview,
    startPlayback,
    stopPlayback,
  };
}

function usePracticeInputListeners(opts: {
  mode: DrumScore["mode"];
  modalOpen: boolean;
  disabledPlay: boolean;
  isPlayingRef: React.RefObject<boolean>;
  isPreviewingRef: React.RefObject<boolean>;
  registerHit: (
    piece: DrumPiece,
    lane: InputLane,
    velocity: number,
    hand?: Hand,
  ) => void;
  startPlayback: () => void;
  onRestart: () => void;
  onStop: () => void;
  onEnterTransition?: () => void;
}) {
  const {
    mode,
    modalOpen,
    disabledPlay,
    isPlayingRef,
    isPreviewingRef,
    registerHit,
    startPlayback,
    onRestart,
    onStop,
    onEnterTransition,
  } = opts;

  useEffect(() => {
    return getMidiInputManager().onHit((p) => registerHit(p.piece, "midi", p.velocity, p.hand));
  }, [registerHit]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || modalOpen || isEditableElement(e.target)) return;
      if (e.code === "Enter" && !isPlayingRef.current && !isPreviewingRef.current && onEnterTransition) {
        e.preventDefault();
        onEnterTransition();
        return;
      }
      dispatchPracticeKey(e, {
        mode,
        isPlaying: isPlayingRef.current,
        isPreviewing: isPreviewingRef.current,
        disabledPlay,
        onStart: () => startPlayback(),
        onRestart,
        onStop,
        onHit: (piece, velocity, hand) => registerHit(piece, "keys", velocity, hand),
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    disabledPlay,
    isPlayingRef,
    isPreviewingRef,
    modalOpen,
    mode,
    onEnterTransition,
    onRestart,
    onStop,
    registerHit,
    startPlayback,
  ]);
}

function useRoutineBlockTimer(
  targetDurationSec: number,
  active: boolean,
  onExpired: () => void,
) {
  const [remainingSec, setRemainingSec] = useState(targetDurationSec);
  const [timerEpoch, setTimerEpoch] = useState(0);
  const remainingRef = useRef(targetDurationSec);
  const onExpiredRef = useRef(onExpired);

  useEffect(() => {
    onExpiredRef.current = onExpired;
  }, [onExpired]);

  useEffect(() => {
    if (!active || remainingRef.current <= 0) return;
    const id = window.setInterval(() => {
      const next = Math.max(0, remainingRef.current - 1);
      remainingRef.current = next;
      setRemainingSec(next);
      if (next === 0) {
        window.clearInterval(id);
        onExpiredRef.current();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [active, timerEpoch]);

  const resetTimer = useCallback(() => {
    remainingRef.current = targetDurationSec;
    setRemainingSec(targetDurationSec);
    setTimerEpoch((prev) => prev + 1);
  }, [targetDurationSec]);

  return {
    remainingSec,
    blockFinished: targetDurationSec > 0 && remainingSec === 0,
    resetTimer,
  };
}

function StageGuideStrip({
  routineBlock,
  dailySession,
  coaching,
  remainingSec,
  blockFinished,
  finishingPhrase,
  canAdvanceWarmUpEarly,
  onAdvanceWarmUpEarly,
  onOpenGuide,
}: {
  routineBlock?: RoutineBlockConfig;
  dailySession?: DailySessionStageConfig;
  coaching?: LessonCoaching;
  remainingSec: number;
  blockFinished: boolean;
  finishingPhrase: boolean;
  canAdvanceWarmUpEarly: boolean;
  onAdvanceWarmUpEarly: () => void;
  onOpenGuide: () => void;
}) {
  if (dailySession) {
    return (
      <SessionCueStrip
        session={dailySession}
        remainingSec={remainingSec}
        blockFinished={blockFinished}
        finishingPhrase={finishingPhrase}
        canAdvanceWarmUpEarly={canAdvanceWarmUpEarly}
        onAdvanceWarmUpEarly={onAdvanceWarmUpEarly}
        onOpenGuide={onOpenGuide}
      />
    );
  }
  if (routineBlock) {
    return (
      <RoutineCueStrip
        block={routineBlock}
        remainingSec={remainingSec}
        blockFinished={blockFinished}
        finishingPhrase={finishingPhrase}
        onOpenGuide={onOpenGuide}
      />
    );
  }
  if (coaching) {
    return <LessonCoachingStrip coaching={coaching} onOpenGuide={onOpenGuide} />;
  }
  return null;
}

function resolveLiveStatusPrompt(
  isPlaying: boolean,
  isPreviewing: boolean,
  mode: DrumScore["mode"],
  mic: ReturnType<typeof usePracticeMic>,
  micThreshold: number,
): React.ReactNode {
  if (!isPlaying && !isPreviewing) {
    return undefined;
  }
  return (
    <StageLiveStatus
      isPreviewing={isPreviewing}
      mode={mode}
      micActive={mic.micActive}
      micLevelSource={mic.micLevelSource}
      micThreshold={micThreshold}
    />
  );
}

function StageBodyContent({
  routineBlock,
  dailySession,
  lessonMeta,
  coaching,
  remainingSec,
  blockFinished,
  finishingPhrase,
  canAdvanceWarmUpEarly,
  timedCompletion,
  sessionBonusXp,
  sessionCompleted,
  onAdvanceWarmUpEarly,
  onDismissTimedCompletion,
  onOpenGuide,
  stageRef,
  effectiveScore,
  bpm,
  prefs,
  showCountSyllables,
  hideNotation,
  idlePrompt,
  resolvedTheme,
  session,
  nextAction,
  disablePreview,
  disabledPlay,
  primaryActionOverride,
  loopEnabled,
  waitMode,
  metronomeOn,
  metronomeSubdivision,
  gapClick,
  speedTrainer,
  mic,
  missedOverride,
  onPracticeMissedBars,
  onApplyCalibration,
  onPlayOrStop,
  onTogglePreview,
  onRestart,
  onDisableLoop,
  onDisableWaitMode,
  onCycleSubdivision,
  onDisableGapClick,
  onDisableSpeed,
  onClearMissedOverride,
}: {
  routineBlock?: RoutineBlockConfig;
  dailySession?: DailySessionStageConfig;
  lessonMeta?: PracticeStageProps["lessonMeta"];
  coaching?: LessonCoaching;
  remainingSec: number;
  blockFinished: boolean;
  finishingPhrase: boolean;
  canAdvanceWarmUpEarly: boolean;
  timedCompletion: TimedSessionCompletion | null;
  sessionBonusXp: number;
  sessionCompleted: boolean;
  onAdvanceWarmUpEarly: () => void;
  onDismissTimedCompletion: () => void;
  onOpenGuide: () => void;
  stageRef: React.RefObject<NotationStageHandle | null>;
  effectiveScore: DrumScore;
  bpm: number;
  prefs: UserPreferences;
  showCountSyllables: boolean;
  hideNotation: boolean;
  idlePrompt: React.ReactNode;
  resolvedTheme: "dark" | "light";
  session: ReturnType<typeof usePracticeSession>;
  nextAction?: PracticeStageNextAction | null;
  disablePreview: boolean;
  disabledPlay: boolean;
  primaryActionOverride?: PracticeStageProps["primaryActionOverride"];
  loopEnabled: boolean;
  waitMode: boolean;
  metronomeOn: boolean;
  metronomeSubdivision: MetronomeSubdivision;
  gapClick: GapClickConfig;
  speedTrainer: SpeedTrainerState;
  mic: ReturnType<typeof usePracticeMic>;
  missedOverride: DrumScore | null;
  onPracticeMissedBars: (bars: number[]) => void;
  onApplyCalibration: (hintMs: number, key: number) => void;
  onPlayOrStop: () => void;
  onTogglePreview: () => void;
  onRestart: () => void;
  onDisableLoop: () => void;
  onDisableWaitMode: () => void;
  onCycleSubdivision: () => void;
  onDisableGapClick: () => void;
  onDisableSpeed: () => void;
  onClearMissedOverride: () => void;
}) {
  const showSessionTransition = Boolean(
    dailySession && (timedCompletion || session.lastResult),
  );
  const canPreview =
    !disablePreview && !primaryActionOverride && effectiveScore.notes.length > 0;
  const previewBars = canPreview
    ? buildPreviewSampleScore(effectiveScore, PREVIEW_SAMPLE_BARS).bars
    : 0;
  const liveStatusPrompt = resolveLiveStatusPrompt(
    session.isPlaying,
    session.isPreviewing,
    effectiveScore.mode,
    mic,
    prefs.micThreshold,
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-start gap-2.5 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-6 md:gap-6 md:px-10 md:py-8">
      <StageGuideStrip
        routineBlock={routineBlock}
        dailySession={dailySession}
        coaching={coaching}
        remainingSec={remainingSec}
        blockFinished={blockFinished}
        finishingPhrase={finishingPhrase}
        canAdvanceWarmUpEarly={canAdvanceWarmUpEarly}
        onAdvanceWarmUpEarly={onAdvanceWarmUpEarly}
        onOpenGuide={onOpenGuide}
      />

      <NotationStage
        ref={stageRef}
        score={effectiveScore}
        bpm={bpm}
        showBeginnerOverlay={prefs.showBeginnerOverlay}
        showStickingLabels={prefs.showStickingLabels}
        showCountSyllables={showCountSyllables}
        evaluations={session.lastResult?.result.evaluations}
        liveFeedback={session.liveFeedback}
        hideNotation={hideNotation}
        isPlaying={session.isPlaying || session.isPreviewing}
        continuousLoop={!waitMode && (loopEnabled || speedTrainer.enabled)}
        idlePrompt={idlePrompt}
        liveStatusPrompt={liveStatusPrompt}
        theme={resolvedTheme}
      />

      {showSessionTransition && dailySession ? (
        <SessionTransitionCard
          session={dailySession}
          timedCompletion={timedCompletion}
          take={session.lastResult}
          lessonMeta={lessonMeta}
          sessionBonusXp={sessionBonusXp}
          sessionCompleted={sessionCompleted}
          hidePads={effectiveScore.mode === "snare" && mic.micActive}
          calibrationBanner={
            session.lastResult ? (
              <ResultsCalibrationBanner
                calibrationHintMs={session.lastResult.result.calibrationHintMs}
                takeKey={session.lastResult.takeKey}
                appliedCalibKey={session.appliedCalibKey}
                latencyOffsetMs={prefs.latencyOffsetMs}
                onApplyCalibration={onApplyCalibration}
              />
            ) : null
          }
          onPracticeMissedBars={onPracticeMissedBars}
          onTryAgain={() => {
            onDismissTimedCompletion();
            onRestart();
          }}
          onDismiss={() => {
            onDismissTimedCompletion();
            session.setLastResult(null);
          }}
        />
      ) : session.lastResult ? (
        <StageResultsCard
          take={session.lastResult}
          latencyOffsetMs={prefs.latencyOffsetMs}
          appliedCalibKey={session.appliedCalibKey}
          nextAction={nextAction}
          hidePads={effectiveScore.mode === "snare" && mic.micActive}
          onPracticeMissedBars={onPracticeMissedBars}
          onTryAgain={() => session.startPlayback()}
          onApplyCalibration={onApplyCalibration}
          onDismiss={() => session.setLastResult(null)}
        />
      ) : (
        <>
          <StageTransportStrip
            mode={effectiveScore.mode}
            isPlaying={session.isPlaying}
            isPreviewing={session.isPreviewing}
            canPreview={canPreview}
            previewBars={previewBars}
            totalScoreBars={effectiveScore.bars}
            disabledPlay={disabledPlay}
            primaryActionOverride={primaryActionOverride}
            loopEnabled={loopEnabled}
            waitMode={waitMode}
            metronomeOn={metronomeOn}
            metronomeSubdivision={metronomeSubdivision}
            gapClick={gapClick}
            speedTrainer={speedTrainer}
            micActive={mic.micActive}
            hasMissedOverride={missedOverride !== null}
            onPlayOrStop={onPlayOrStop}
            onTogglePreview={onTogglePreview}
            onRestart={onRestart}
            onDisableLoop={onDisableLoop}
            onDisableWaitMode={onDisableWaitMode}
            onCycleSubdivision={onCycleSubdivision}
            onDisableGapClick={onDisableGapClick}
            onDisableSpeed={onDisableSpeed}
            onToggleMic={() => void mic.toggleMic()}
            onClearMissedOverride={onClearMissedOverride}
          />

          <KitMonitor
            mode={effectiveScore.mode}
            activeFlashes={session.flashes}
            hideSnare={mic.micActive}
            onTriggerPad={(piece, hand, velocity) =>
              session.registerHit(
                piece,
                "keys",
                velocity ?? 104,
                hand,
                undefined,
                velocity !== undefined,
              )
            }
          />
        </>
      )}
    </div>
  );
}

export function PracticeStage(props: PracticeStageProps) {
  const stageKey = props.dailySession
    ? `${props.score.id}-session-${props.dailySession.stepId}-${props.dailySession.stepIndex}-${props.dailySession.targetDurationSec ?? 0}`
    : props.routineBlock
      ? `${props.score.id}-${props.routineBlock.routineId}-${props.routineBlock.stepId}-${props.routineBlock.targetDurationSec}`
      : props.score.id;
  return <PracticeStageInner key={stageKey} {...props} />;
}

function resolveInitialSubdivision(
  routineBlock?: RoutineBlockConfig,
  dailySession?: DailySessionStageConfig,
  coaching?: LessonCoaching,
): MetronomeSubdivision {
  if (routineBlock) return routineBlock.recommendedSubdivision;
  if (dailySession) return dailySession.recommendedSubdivision;
  return coaching?.recommendedSubdivision ?? 1;
}

function resolveInitialCountSyllables(
  routineBlock?: RoutineBlockConfig,
  dailySession?: DailySessionStageConfig,
  coaching?: LessonCoaching,
): boolean | null {
  if (
    routineBlock?.recommendCountSyllables ||
    dailySession?.recommendCountSyllables ||
    coaching?.recommendCountSyllables
  ) {
    return true;
  }
  return null;
}

function useStageSessionFlow(opts: {
  routineBlock?: RoutineBlockConfig;
  dailySession?: DailySessionStageConfig;
  timedDurationSec: number;
  isPlaying: boolean;
  isPlayingRef: React.RefObject<boolean>;
  hasLastResult: boolean;
  peekLoopAccuracy: () => number | null;
  stopPlayback: (gradeIfLooped: boolean) => boolean;
  startPlayback: () => void;
}) {
  const {
    routineBlock,
    dailySession,
    timedDurationSec,
    isPlaying,
    isPlayingRef,
    hasLastResult,
    peekLoopAccuracy,
    stopPlayback,
    startPlayback,
  } = opts;

  const [timedCompletion, setTimedCompletion] = useState<TimedSessionCompletion | null>(null);
  const [finishingPhrase, setFinishingPhrase] = useState(false);
  const [sessionOutcome, setSessionOutcome] = useState<{ bonusXp: number; completed: boolean }>({
    bonusXp: 0,
    completed: false,
  });
  const stepRecordedRef = useRef(false);
  const pendingPhraseEndRef = useRef(false);

  const recordRoutineOnce = useCallback(
    (durationMinutes: number) => {
      if (!routineBlock || stepRecordedRef.current) return;
      stepRecordedRef.current = true;
      recordRoutineStepCompletion({
        routineId: routineBlock.routineId,
        stepId: routineBlock.stepId,
        totalSteps: routineBlock.totalSteps,
        durationMinutes,
      });
      routineBlock.onBlockComplete?.();
      void syncGuestAndPullCloud().catch(() => undefined);
    },
    [routineBlock],
  );

  const recordDailySessionOnce = useCallback(
    (elapsedSec: number, creditedTakeXp?: number) => {
      if (!dailySession) return { sessionJustCompleted: false, xpGained: 0 };
      if (stepRecordedRef.current) {
        setSessionOutcome((prev) => (prev.bonusXp === 0 ? prev : { ...prev, bonusXp: 0 }));
        return { sessionJustCompleted: sessionOutcome.completed, xpGained: 0 };
      }
      stepRecordedRef.current = true;
      const res = dailySession.onRecordStepComplete(elapsedSec, creditedTakeXp);
      setSessionOutcome({ bonusXp: res.xpGained, completed: res.sessionJustCompleted });
      void syncGuestAndPullCloud().catch(() => undefined);
      return res;
    },
    [dailySession, sessionOutcome.completed],
  );

  const completeTimedBlock = useCallback(() => {
    pendingPhraseEndRef.current = false;
    setFinishingPhrase(false);
    if (dailySession) {
      const acc = peekLoopAccuracy();
      const graded = dailySession.warmUp ? false : stopPlayback(true);
      if (dailySession.warmUp) stopPlayback(false);
      if (!graded) {
        recordDailySessionOnce(timedDurationSec);
        setTimedCompletion({
          elapsedSec: timedDurationSec,
          accuracy: acc,
        });
      }
      return;
    }
    if (!routineBlock) return;
    recordRoutineOnce(Math.max(0.5, routineBlock.targetDurationSec / 60));
    stopPlayback(true);
  }, [
    dailySession,
    peekLoopAccuracy,
    recordDailySessionOnce,
    recordRoutineOnce,
    routineBlock,
    stopPlayback,
    timedDurationSec,
  ]);

  const handleTimedBlockExpired = useCallback(() => {
    if (isPlayingRef.current) {
      pendingPhraseEndRef.current = true;
      setFinishingPhrase(true);
      return;
    }
    completeTimedBlock();
  }, [completeTimedBlock, isPlayingRef]);

  const handleCycleBoundary = useCallback((): boolean => {
    if (!pendingPhraseEndRef.current) return false;
    completeTimedBlock();
    return true;
  }, [completeTimedBlock]);

  const handleTakeFinished = useCallback(
    (takeSec: number, creditedXp?: number) => {
      const wasFinishingPhrase = pendingPhraseEndRef.current;
      pendingPhraseEndRef.current = false;
      setFinishingPhrase(false);
      if (dailySession) {
        if (!dailySession.warmUp) {
          recordDailySessionOnce(takeSec, creditedXp);
        } else if (wasFinishingPhrase) {
          recordDailySessionOnce(timedDurationSec);
          setTimedCompletion({
            elapsedSec: timedDurationSec,
            accuracy: null,
          });
        }
        return;
      }
      if (routineBlock && wasFinishingPhrase) {
        recordRoutineOnce(Math.max(0.5, routineBlock.targetDurationSec / 60));
      }
    },
    [dailySession, recordDailySessionOnce, recordRoutineOnce, routineBlock, timedDurationSec],
  );

  const routineTimer = useRoutineBlockTimer(
    timedDurationSec,
    timedDurationSec > 0 && isPlaying,
    handleTimedBlockExpired,
  );

  const elapsedSec = Math.max(0, timedDurationSec - routineTimer.remainingSec);
  const canAdvanceWarmUpEarly = Boolean(dailySession?.warmUp && elapsedSec >= 30);

  const completeWarmUpEarly = useCallback(
    (advanceImmediately: boolean) => {
      if (!dailySession?.warmUp) return;
      pendingPhraseEndRef.current = false;
      setFinishingPhrase(false);
      const acc = peekLoopAccuracy();
      stopPlayback(false);
      const playedSec = Math.max(30, elapsedSec);
      recordDailySessionOnce(playedSec);
      if (advanceImmediately) {
        dailySession.onAdvanceNext();
        return;
      }
      setTimedCompletion({
        elapsedSec: playedSec,
        accuracy: acc,
      });
    },
    [dailySession, elapsedSec, peekLoopAccuracy, recordDailySessionOnce, stopPlayback],
  );

  const handleStopRequest = useCallback(() => {
    if (pendingPhraseEndRef.current) {
      completeTimedBlock();
      return;
    }
    if (dailySession?.warmUp) {
      if (elapsedSec >= 30) completeWarmUpEarly(false);
      else stopPlayback(false);
      return;
    }
    stopPlayback(true);
  }, [completeTimedBlock, completeWarmUpEarly, dailySession?.warmUp, elapsedSec, stopPlayback]);

  const handleRestart = useCallback(() => {
    pendingPhraseEndRef.current = false;
    setFinishingPhrase(false);
    setTimedCompletion(null);
    if (stepRecordedRef.current) {
      setSessionOutcome((prev) => (prev.bonusXp === 0 ? prev : { ...prev, bonusXp: 0 }));
    }
    if (timedDurationSec > 0) routineTimer.resetTimer();
    startPlayback();
  }, [routineTimer, startPlayback, timedDurationSec]);

  const hasTransition = Boolean(dailySession && (timedCompletion || hasLastResult));
  const handleEnterTransition = useMemo(() => {
    if (!hasTransition || !dailySession) return undefined;
    return () => {
      const kind = resolveSessionTransitionKind({
        hasNextStep: Boolean(dailySession.nextStepLabel),
        sessionCompleted: sessionOutcome.completed,
        dailyChallengeDone: dailySession.dailyChallengeDone,
      });
      if (kind === "next-step") dailySession.onAdvanceNext();
      else if (kind === "daily-challenge") dailySession.onStartDailyChallenge();
      else dailySession.onFinishSession();
    };
  }, [dailySession, hasTransition, sessionOutcome.completed]);

  return {
    timedCompletion,
    setTimedCompletion,
    finishingPhrase,
    sessionOutcome,
    routineTimer,
    canAdvanceWarmUpEarly,
    handleCycleBoundary,
    handleTakeFinished,
    completeWarmUpEarly,
    handleStopRequest,
    handleRestart,
    handleEnterTransition,
  };
}

function useStageControlState(opts: {
  score: DrumScore;
  prefs: UserPreferences;
  timedDurationSec: number;
  routineBlock?: RoutineBlockConfig;
  dailySession?: DailySessionStageConfig;
  coaching?: LessonCoaching;
}) {
  const { score, prefs, timedDurationSec, routineBlock, dailySession, coaching } = opts;
  const [bpmOverride, setBpmOverride] = useState<number | null>(null);
  const [missedOverride, setMissedOverride] = useState<DrumScore | null>(null);
  const [loopStartBar, setLoopStartBar] = useState(1);
  const [loopEndBar, setLoopEndBar] = useState(score.bars);
  const [loopEnabled, setLoopEnabled] = useState(timedDurationSec > 0);
  const [waitMode, setWaitMode] = useState(false);
  const [gapClick, setGapClick] = useState<GapClickConfig>({ ...DEFAULT_GAP_CLICK });
  const [metronomeSubdivision, setMetronomeSubdivision] = useState<MetronomeSubdivision>(() =>
    resolveInitialSubdivision(routineBlock, dailySession, coaching),
  );
  const [countSyllablesOverride, setCountSyllablesOverride] = useState<boolean | null>(() =>
    resolveInitialCountSyllables(routineBlock, dailySession, coaching),
  );
  const [playAlongSelfCheck, setPlayAlongSelfCheck] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(true);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [speedTrainer, setSpeedTrainer] = useState<SpeedTrainerState>({
    enabled: false,
    currentBpm: score.bpm,
    maxBpm: Math.min(240, score.bpm + 60),
    stepBpm: 5,
    barsPerStep: 2,
    cleanBarsStreak: 0,
  });

  const bpm = bpmOverride ?? score.bpm;
  const showCountSyllables = countSyllablesOverride ?? prefs.showCountSyllables;
  const activeScore = missedOverride ?? score;
  const clampedEndBar = Math.min(loopEndBar, activeScore.bars);
  const clampedStartBar = Math.min(loopStartBar, clampedEndBar);
  const effectiveScore = useMemo(() => {
    if (clampedStartBar === 1 && clampedEndBar === activeScore.bars) return activeScore;
    return sliceScoreMeasures(activeScore, clampedStartBar, clampedEndBar);
  }, [activeScore, clampedEndBar, clampedStartBar]);
  const isWholeScore =
    missedOverride === null && clampedStartBar === 1 && clampedEndBar === score.bars;

  return {
    bpm,
    setBpmOverride,
    missedOverride,
    setMissedOverride,
    setLoopStartBar,
    setLoopEndBar,
    loopEnabled,
    setLoopEnabled,
    waitMode,
    setWaitMode,
    gapClick,
    setGapClick,
    metronomeSubdivision,
    setMetronomeSubdivision,
    showCountSyllables,
    setCountSyllablesOverride,
    playAlongSelfCheck,
    setPlayAlongSelfCheck,
    metronomeOn,
    setMetronomeOn,
    customizeOpen,
    setCustomizeOpen,
    guideOpen,
    setGuideOpen,
    speedTrainer,
    setSpeedTrainer,
    activeScore,
    clampedStartBar,
    clampedEndBar,
    effectiveScore,
    isWholeScore,
  };
}

function buildStageControlActions(opts: {
  ctrl: ReturnType<typeof useStageControlState>;
  session: ReturnType<typeof usePracticeSession>;
  prefs: UserPreferences;
  scoreBars: number;
  onBpmChange?: (bpm: number) => void;
}) {
  const { ctrl, session, prefs, scoreBars, onBpmChange } = opts;

  const stopIfPlaying = () => {
    if (session.isPlayingRef.current || session.isPreviewingRef.current) {
      session.stopPlayback(false);
    }
  };

  return {
    stopIfPlaying,
    updateBpm: (next: number) => {
      const bounded = Math.max(40, Math.min(240, next));
      stopIfPlaying();
      ctrl.setBpmOverride(bounded);
      ctrl.setSpeedTrainer((p) => ({ ...p, currentBpm: bounded }));
      onBpmChange?.(bounded);
    },
    practiceMissedBars: (bars: number[]) => {
      const missed = extractMissedMeasuresScore(ctrl.effectiveScore, bars);
      ctrl.setMissedOverride(missed);
      ctrl.setLoopStartBar(1);
      ctrl.setLoopEndBar(missed.bars);
      session.setLastResult(null);
    },
    applyCalibration: (hintMs: number, key: number) => {
      const baseLatencyMs = session.lastResult?.appliedBaseLatencyMs ?? prefs.latencyOffsetMs;
      const nextLatency = Math.max(-250, Math.min(400, baseLatencyMs + hintMs));
      updatePreferences({ latencyOffsetMs: nextLatency });
      session.setAppliedCalibKey(key);
    },
    toggleCountSyllables: () => {
      const next = !ctrl.showCountSyllables;
      ctrl.setCountSyllablesOverride(next);
      updatePreferences({ showCountSyllables: next });
    },
    toggleLoop: (v: boolean) => {
      stopIfPlaying();
      ctrl.setLoopEnabled(v);
    },
    toggleWaitMode: (v: boolean) => {
      stopIfPlaying();
      ctrl.setWaitMode(v);
      if (v) ctrl.setSpeedTrainer((prev) => ({ ...prev, enabled: false }));
      else session.stageRef.current?.setBeat(null, null);
    },
    changeSubdivision: (sub: MetronomeSubdivision) => {
      stopIfPlaying();
      ctrl.setMetronomeSubdivision(sub);
    },
    cycleSubdivision: () => {
      stopIfPlaying();
      const order: MetronomeSubdivision[] = [1, 2, 3, 4];
      const idx = order.indexOf(ctrl.metronomeSubdivision);
      ctrl.setMetronomeSubdivision(order[(idx + 1) % order.length] ?? 1);
    },
    changeGapClick: (patch: Partial<GapClickConfig>) => {
      stopIfPlaying();
      ctrl.setGapClick((prev) => clampGapClickConfig(patch, prev));
    },
    toggleSpeed: (v: boolean) => {
      stopIfPlaying();
      if (v) ctrl.setWaitMode(false);
      ctrl.setSpeedTrainer((prev) => ({
        ...prev,
        enabled: v,
        currentBpm: ctrl.bpm,
        cleanBarsStreak: 0,
      }));
    },
    changeStartBar: (bar: number) => {
      stopIfPlaying();
      ctrl.setLoopStartBar(Math.max(1, Math.min(ctrl.clampedEndBar, bar)));
    },
    changeEndBar: (bar: number) => {
      stopIfPlaying();
      ctrl.setLoopEndBar(Math.max(ctrl.clampedStartBar, Math.min(ctrl.activeScore.bars, bar)));
    },
    clearMissedOverride: () => {
      stopIfPlaying();
      ctrl.setMissedOverride(null);
      ctrl.setLoopStartBar(1);
      ctrl.setLoopEndBar(scoreBars);
    },
  };
}

function StageDialogs({
  ctrl,
  actions,
  prefs,
  inputLane,
  mic,
  routineBlock,
  dailySession,
  coaching,
}: {
  ctrl: ReturnType<typeof useStageControlState>;
  actions: ReturnType<typeof buildStageControlActions>;
  prefs: UserPreferences;
  inputLane: InputLane;
  mic: ReturnType<typeof usePracticeMic>;
  routineBlock?: RoutineBlockConfig;
  dailySession?: DailySessionStageConfig;
  coaching?: LessonCoaching;
}) {
  return (
    <>
      <StageCustomizeDialog
        open={ctrl.customizeOpen}
        onOpenChange={ctrl.setCustomizeOpen}
        bpm={ctrl.bpm}
        prefs={prefs}
        showCountSyllables={ctrl.showCountSyllables}
        onToggleCountSyllables={actions.toggleCountSyllables}
        loopEnabled={ctrl.loopEnabled}
        waitMode={ctrl.waitMode}
        metronomeSubdivision={ctrl.metronomeSubdivision}
        gapClick={ctrl.gapClick}
        speedTrainer={ctrl.speedTrainer}
        activeScoreBars={ctrl.activeScore.bars}
        clampedStartBar={ctrl.clampedStartBar}
        clampedEndBar={ctrl.clampedEndBar}
        inputLane={inputLane}
        mode={ctrl.effectiveScore.mode}
        micActive={mic.micActive}
        micLevelSource={mic.micLevelSource}
        micError={mic.micError}
        playAlongSelfCheck={ctrl.playAlongSelfCheck}
        onUpdateBpm={actions.updateBpm}
        onToggleLoop={actions.toggleLoop}
        onToggleWaitMode={actions.toggleWaitMode}
        onChangeSubdivision={actions.changeSubdivision}
        onChangeGapClick={actions.changeGapClick}
        onToggleSpeed={actions.toggleSpeed}
        onChangeStartBar={actions.changeStartBar}
        onChangeEndBar={actions.changeEndBar}
        onSelectInputMode={(nextMode) => void mic.selectInputMode(nextMode)}
        onChangeMicThreshold={mic.setMicThreshold}
        onChangeMicRefractory={mic.setMicRefractory}
        onTogglePlayAlong={ctrl.setPlayAlongSelfCheck}
      />

      <StageGuideDialog
        open={ctrl.guideOpen}
        onOpenChange={ctrl.setGuideOpen}
        routineBlock={routineBlock}
        dailySession={dailySession}
        coaching={coaching}
      />
    </>
  );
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
  routineBlock,
  dailySession,
  coaching,
  hideNotation = false,
  disablePreview = false,
  disabledPlay = false,
  idlePromptOverride,
  primaryActionOverride,
  onBpmChange,
  nextAction,
  onTakeComplete,
}: PracticeStageProps) {
  const store = useStickFlowStore();
  const resolvedTheme = useResolvedTheme();
  const prefs = store.preferences;

  const timedDurationSec =
    routineBlock?.targetDurationSec ?? dailySession?.targetDurationSec ?? 0;

  const ctrl = useStageControlState({
    score,
    prefs,
    timedDurationSec,
    routineBlock,
    dailySession,
    coaching,
  });

  const takeFinishedRef = useRef<(elapsedSec: number, creditedTakeXp?: number) => void>(() => {});
  const cycleBoundaryRef = useRef<(() => boolean) | null>(null);
  const handleSessionAwareTakeComplete = useCallback(
    (result: PerformanceResult, xpGained: number, newlyMastered: boolean) => {
      onTakeComplete?.(result, xpGained, newlyMastered);
      const takeSec = Math.max(30, Math.round(totalBeats(ctrl.effectiveScore) * (60 / ctrl.bpm)));
      takeFinishedRef.current(takeSec, xpGained);
    },
    [ctrl.bpm, ctrl.effectiveScore, onTakeComplete],
  );

  const session = usePracticeSession({
    effectiveScore: ctrl.effectiveScore,
    bpm: ctrl.bpm,
    prefs,
    isWholeScore: ctrl.isWholeScore,
    loopEnabled: ctrl.loopEnabled,
    waitMode: ctrl.waitMode,
    gapClick: ctrl.gapClick,
    speedTrainer: ctrl.speedTrainer,
    metronomeOn: ctrl.metronomeOn,
    metronomeSubdivision: ctrl.metronomeSubdivision,
    playAlongSelfCheck: ctrl.playAlongSelfCheck,
    suppressLoopScoring: Boolean(dailySession?.warmUp),
    lessonMeta,
    rudimentId,
    dailyDateKey,
    placementMeta,
    onSpeedTrainerChange: ctrl.setSpeedTrainer,
    onBpmBump: ctrl.setBpmOverride,
    onTakeComplete: handleSessionAwareTakeComplete,
    onCycleBoundaryRef: cycleBoundaryRef,
  });

  const mic = usePracticeMic(
    ctrl.effectiveScore.mode,
    prefs,
    session.registerHit,
    session.setLane,
  );

  useWakeLock(session.isPlaying || session.isPreviewing);

  const startPlaybackWithMic = useCallback(() => {
    getDrumAudioEngine().ensureContext();
    if (mic.needsStartBeforePlay()) {
      void mic.ensurePreferredMicForPlay().finally(() => {
        if (mic.micActiveRef.current) session.setLane("mic");
        session.startPlayback();
      });
      return;
    }
    if (mic.micActiveRef.current) session.setLane("mic");
    session.startPlayback();
  }, [mic, session]);

  const flow = useStageSessionFlow({
    routineBlock,
    dailySession,
    timedDurationSec,
    isPlaying: session.isPlaying,
    isPlayingRef: session.isPlayingRef,
    hasLastResult: Boolean(session.lastResult),
    peekLoopAccuracy: session.peekLoopAccuracy,
    stopPlayback: session.stopPlayback,
    startPlayback: startPlaybackWithMic,
  });

  useEffect(() => {
    takeFinishedRef.current = flow.handleTakeFinished;
    cycleBoundaryRef.current = flow.handleCycleBoundary;
  }, [flow.handleCycleBoundary, flow.handleTakeFinished]);

  usePracticeInputListeners({
    mode: ctrl.effectiveScore.mode,
    modalOpen: ctrl.customizeOpen || ctrl.guideOpen,
    disabledPlay,
    isPlayingRef: session.isPlayingRef,
    isPreviewingRef: session.isPreviewingRef,
    registerHit: session.registerHit,
    startPlayback: startPlaybackWithMic,
    onRestart: flow.handleRestart,
    onStop: () => {
      if (session.isPreviewingRef.current) session.stopPreview();
      else flow.handleStopRequest();
    },
    onEnterTransition: flow.handleEnterTransition,
  });

  const actions = buildStageControlActions({
    ctrl,
    session,
    prefs,
    scoreBars: score.bars,
    onBpmChange,
  });

  const idlePrompt: React.ReactNode = idlePromptOverride ?? (
    <StageIdlePrompt
      mode={ctrl.effectiveScore.mode}
      micActive={mic.micActive}
      micLevelSource={mic.micLevelSource}
      micThreshold={prefs.micThreshold}
      micError={mic.micError}
      preferredInputMode={prefs.preferredInputMode}
    />
  );

  return (
    <div className="min-h-svh flex flex-col">
      <StageTopBar
        title={ctrl.effectiveScore.title}
        subtitle={ctrl.effectiveScore.subtitle}
        bpm={ctrl.bpm}
        metronomeOn={ctrl.metronomeOn}
        backTo={backTo}
        backLabel={backLabel}
        onBack={onBack}
        topBarExtra={topBarExtra}
        onStopBeforeBack={() => session.stopPlayback(false)}
        onUpdateBpm={actions.updateBpm}
        onOpenCustomize={() => ctrl.setCustomizeOpen(true)}
        onToggleMetronome={() => ctrl.setMetronomeOn((v) => !v)}
      />

      <StageBodyContent
        routineBlock={routineBlock}
        dailySession={dailySession}
        lessonMeta={lessonMeta}
        coaching={coaching}
        remainingSec={flow.routineTimer.remainingSec}
        blockFinished={flow.routineTimer.blockFinished}
        finishingPhrase={flow.finishingPhrase}
        canAdvanceWarmUpEarly={flow.canAdvanceWarmUpEarly}
        timedCompletion={flow.timedCompletion}
        sessionBonusXp={flow.sessionOutcome.bonusXp}
        sessionCompleted={flow.sessionOutcome.completed}
        onAdvanceWarmUpEarly={() => flow.completeWarmUpEarly(true)}
        onDismissTimedCompletion={() => flow.setTimedCompletion(null)}
        onOpenGuide={() => ctrl.setGuideOpen(true)}
        stageRef={session.stageRef}
        effectiveScore={ctrl.effectiveScore}
        bpm={ctrl.bpm}
        prefs={prefs}
        showCountSyllables={ctrl.showCountSyllables}
        hideNotation={hideNotation}
        idlePrompt={idlePrompt}
        resolvedTheme={resolvedTheme}
        session={session}
        nextAction={nextAction}
        disablePreview={disablePreview}
        disabledPlay={disabledPlay}
        primaryActionOverride={primaryActionOverride}
        loopEnabled={ctrl.loopEnabled}
        waitMode={ctrl.waitMode}
        metronomeOn={ctrl.metronomeOn}
        metronomeSubdivision={ctrl.metronomeSubdivision}
        gapClick={ctrl.gapClick}
        speedTrainer={ctrl.speedTrainer}
        mic={mic}
        missedOverride={ctrl.missedOverride}
        onPracticeMissedBars={actions.practiceMissedBars}
        onApplyCalibration={actions.applyCalibration}
        onPlayOrStop={() =>
          session.isPlaying ? flow.handleStopRequest() : startPlaybackWithMic()
        }
        onTogglePreview={() =>
          session.isPreviewing ? session.stopPreview() : session.startPreview()
        }
        onRestart={flow.handleRestart}
        onDisableLoop={() => actions.toggleLoop(false)}
        onDisableWaitMode={() => actions.toggleWaitMode(false)}
        onCycleSubdivision={actions.cycleSubdivision}
        onDisableGapClick={() => actions.changeGapClick({ enabled: false })}
        onDisableSpeed={() => actions.toggleSpeed(false)}
        onClearMissedOverride={actions.clearMissedOverride}
      />

      <StageDialogs
        ctrl={ctrl}
        actions={actions}
        prefs={prefs}
        inputLane={session.inputLane}
        mic={mic}
        routineBlock={routineBlock}
        dailySession={dailySession}
        coaching={coaching}
      />
    </div>
  );
}
