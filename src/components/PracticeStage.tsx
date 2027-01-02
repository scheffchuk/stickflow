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
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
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
import { getYouTubeUrl, type LessonCoaching } from "@/domain/curriculum";
import { formatTimerClock, resolveSessionTransitionKind } from "@/domain/dailySession";
import type { MetronomeSubdivision } from "@/domain/routines";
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

interface CompletedTakeState {
  result: PerformanceResult;
  xpGained: number;
  newlyMastered: boolean;
  takeKey: number;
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
    disabledPlay: boolean;
    onStart: () => void;
    onRestart: () => void;
    onStop: () => void;
    onHit: (piece: DrumPiece, velocity: number, hand?: Hand) => void;
  },
): void {
  if (e.code === "Escape" && ctx.isPlaying) {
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
    if (ctx.isPlaying) ctx.onStop();
    else if (!ctx.disabledPlay) ctx.onStart();
    return;
  }
  if (ctx.mode === "snare") {
    if (e.code === "Space") {
      e.preventDefault();
      if (ctx.isPlaying) ctx.onStop();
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
  onOpenGuide,
}: {
  block: RoutineBlockConfig;
  remainingSec: number;
  blockFinished: boolean;
  onOpenGuide: () => void;
}) {
  const shape = useShape();
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 bg-hover px-3.5 py-2",
        shape.bg,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <Badge
          color={blockFinished ? "emerald" : "accent"}
          variant="solid"
          size="compact"
          className="shrink-0"
        >
          Step {block.stepIndex + 1}/{block.totalSteps}
        </Badge>
        <span className={cn(typeClass("caption"), "min-w-0 truncate text-foreground")}>
          {block.focusCue}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span
          className={cn(
            typeClass("caption"),
            "inline-flex items-center gap-1 tabular-nums text-muted-foreground",
          )}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          <Clock size={14} strokeWidth={1.5} />
          {blockFinished ? "Block done" : formatTimerClock(remainingSec)}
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
        "flex flex-wrap items-center justify-between gap-2 bg-hover px-3.5 py-2",
        shape.bg,
      )}
    >
      <span className={cn(typeClass("caption"), "min-w-0 flex-1 truncate text-foreground")}>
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
              <p className={cn(typeClass("caption"), "text-foreground")}>
                {mistakeToAvoid}
              </p>
            </div>
          ) : null}
          <div className="flex flex-col gap-1 border-t border-border/60 pt-3">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>
              Tempo discipline
            </span>
            <p className={cn(typeClass("caption"), "text-foreground")}>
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

function StageIdlePrompt({ mode }: { mode: DrumScore["mode"] }) {
  if (mode === "snare") {
    return (
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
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
    <header className="sticky top-0 z-[var(--z-sticky,30)] flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-surface-1/95 px-4 py-2.5 backdrop-blur-md md:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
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

      <div className="flex shrink-0 items-center gap-2">
        {topBarExtra}

        <div
          className={cn(
            "inline-flex items-center gap-0.5 border border-border bg-surface-3 p-0.5",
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
                "min-w-[64px] px-1.5 text-center tabular-nums text-foreground",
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
    </header>
  );
}

function StageTransportStrip({
  isPlaying,
  disabledPlay,
  primaryActionOverride,
  loopEnabled,
  metronomeSubdivision,
  speedTrainer,
  micActive,
  micLevel,
  hasMissedOverride,
  onPlayOrStop,
  onRestart,
  onDisableLoop,
  onCycleSubdivision,
  onDisableSpeed,
  onToggleMic,
  onClearMissedOverride,
}: {
  isPlaying: boolean;
  disabledPlay: boolean;
  primaryActionOverride?: PracticeStageProps["primaryActionOverride"];
  loopEnabled: boolean;
  metronomeSubdivision: MetronomeSubdivision;
  speedTrainer: SpeedTrainerState;
  micActive: boolean;
  micLevel: number;
  hasMissedOverride: boolean;
  onPlayOrStop: () => void;
  onRestart: () => void;
  onDisableLoop: () => void;
  onCycleSubdivision: () => void;
  onDisableSpeed: () => void;
  onToggleMic: () => void;
  onClearMissedOverride: () => void;
}) {
  const subLabel =
    SUBDIVISION_OPTIONS.find((s) => s.value === metronomeSubdivision)?.label ?? "1/4";
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {primaryActionOverride && !isPlaying ? (
        <Button
          variant="primary"
          leadingIcon={Headphones}
          disabled={primaryActionOverride.disabled}
          onClick={primaryActionOverride.onClick}
          className="min-w-[168px]"
        >
          {primaryActionOverride.label}
        </Button>
      ) : (
        <Button
          variant="primary"
          leadingIcon={isPlaying ? Square : Play}
          disabled={!isPlaying && disabledPlay}
          onClick={onPlayOrStop}
          className="min-w-[144px]"
        >
          {isPlaying ? "Stop" : "Play"}
        </Button>
      )}

      <Tooltip content="Restart exercise" shortcut="⇧R" side="top">
        <Button
          variant="secondary"
          leadingIcon={RotateCcw}
          disabled={disabledPlay}
          onClick={onRestart}
          aria-label="Restart exercise"
        >
          Restart
        </Button>
      </Tooltip>

      {loopEnabled ? (
        <Button variant="tertiary" size="compact" leadingIcon={Repeat} onClick={onDisableLoop}>
          Loop on
        </Button>
      ) : null}

      {metronomeSubdivision > 1 ? (
        <Tooltip content="Cycle metronome subdivision click" side="top">
          <Button variant="tertiary" size="compact" onClick={onCycleSubdivision}>
            Click {subLabel}
          </Button>
        </Tooltip>
      ) : null}

      {speedTrainer.enabled ? (
        <Button variant="tertiary" size="compact" leadingIcon={Gauge} onClick={onDisableSpeed}>
          Speed +{speedTrainer.stepBpm}
        </Button>
      ) : null}

      {micActive ? (
        <Button variant="tertiary" size="compact" leadingIcon={Mic} onClick={onToggleMic}>
          Mic {Math.round(micLevel * 100)}%
        </Button>
      ) : null}

      {hasMissedOverride ? (
        <Button size="compact" variant="secondary" onClick={onClearMissedOverride}>
          Full piece
        </Button>
      ) : null}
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

function StageResultsCard({
  take,
  latencyOffsetMs,
  appliedCalibKey,
  nextAction,
  onPracticeMissedBars,
  onTryAgain,
  onApplyCalibration,
  onDismiss,
}: {
  take: CompletedTakeState;
  latencyOffsetMs: number;
  appliedCalibKey: number | null;
  nextAction?: PracticeStageNextAction | null;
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
                className={cn(typeClass("title"), "tabular-nums text-foreground")}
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
              {result.dynamicConsistencyPct !== null ? (
                <span>Dynamics {result.dynamicConsistencyPct}%</span>
              ) : null}
              {result.accentContrastOk !== null ? (
                <span>{result.accentContrastOk ? "Accents clear" : "Boost accents"}</span>
              ) : null}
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
          Show pads
        </Button>
      </div>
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
  overrideGuideNotes,
  loopEnabled,
  metronomeSubdivision,
  speedTrainer,
  activeScoreBars,
  clampedStartBar,
  clampedEndBar,
  inputLane,
  mode,
  micActive,
  micError,
  playAlongSelfCheck,
  onUpdateBpm,
  onToggleLoop,
  onChangeSubdivision,
  onToggleSpeed,
  onChangeStartBar,
  onChangeEndBar,
  onToggleMic,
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
  overrideGuideNotes?: boolean;
  loopEnabled: boolean;
  metronomeSubdivision: MetronomeSubdivision;
  speedTrainer: SpeedTrainerState;
  activeScoreBars: number;
  clampedStartBar: number;
  clampedEndBar: number;
  inputLane: InputLane;
  mode: DrumScore["mode"];
  micActive: boolean;
  micError: string | null;
  playAlongSelfCheck: boolean;
  onUpdateBpm: (bpm: number) => void;
  onToggleLoop: (enabled: boolean) => void;
  onChangeSubdivision: (sub: MetronomeSubdivision) => void;
  onToggleSpeed: (enabled: boolean) => void;
  onChangeStartBar: (bar: number) => void;
  onChangeEndBar: (bar: number) => void;
  onToggleMic: () => void;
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
              {overrideGuideNotes === undefined ? (
                <Switch
                  label="Guide drums"
                  checked={prefs.playGuideNotes}
                  onToggle={() => updatePreferences({ playGuideNotes: !prefs.playGuideNotes })}
                />
              ) : null}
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
          </div>

          <div className="flex flex-col gap-3 border-t border-border/60 pt-4">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>
              Loop and speed trainer
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <Switch
                label="Loop passage"
                checked={loopEnabled}
                onToggle={() => onToggleLoop(!loopEnabled)}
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
                <div>
                  <Button
                    variant={micActive ? "destructive" : "secondary"}
                    size="compact"
                    leadingIcon={micActive ? MicOff : Mic}
                    onClick={onToggleMic}
                  >
                    {micActive ? "Disable microphone" : "Enable microphone"}
                  </Button>
                </div>
                {micActive ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Slider
                      label="Mic sensitivity"
                      value={Math.round(prefs.micThreshold * 100)}
                      min={4}
                      max={35}
                      formatValue={(v) => `${v}%`}
                      onChange={(next) => {
                        if (typeof next === "number") onChangeMicThreshold(next / 100);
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
        </div>
      </DialogContent>
    </Dialog>
  );
}

function usePracticeMic(
  prefs: UserPreferences,
  onHit: (piece: DrumPiece, lane: InputLane, velocity: number, hand?: Hand, audioTimeSec?: number) => void,
  onLaneChange: (lane: InputLane) => void,
) {
  const [micActive, setMicActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const micRef = useRef<MicOnsetDetector | null>(null);

  useEffect(() => () => micRef.current?.stop(), []);

  const toggleMic = async () => {
    if (micActive) {
      micRef.current?.stop();
      setMicActive(false);
      setMicLevel(0);
      onLaneChange("keys");
      return;
    }
    setMicError(null);
    try {
      const ctx = getDrumAudioEngine().ensureContext();
      if (!micRef.current) micRef.current = new MicOnsetDetector();
      micRef.current.setConfig({
        threshold: prefs.micThreshold,
        refractoryMs: prefs.micRefractoryMs,
      });
      await micRef.current.start(ctx, {
        onOnset: (audioTimeSec, amp) => {
          onHit("snare", "mic", Math.round(amp * 127), undefined, audioTimeSec);
        },
        onLevel: setMicLevel,
      });
      setMicActive(true);
      onLaneChange("mic");
    } catch (err) {
      setMicError(err instanceof Error ? err.message : "Could not access microphone");
    }
  };

  const setMicThreshold = (threshold: number) => {
    updatePreferences({ micThreshold: threshold });
    micRef.current?.setConfig({ threshold });
  };

  const setMicRefractory = (refractoryMs: number) => {
    updatePreferences({ micRefractoryMs: refractoryMs });
    micRef.current?.setConfig({ refractoryMs });
  };

  return { micActive, micLevel, micError, toggleMic, setMicThreshold, setMicRefractory };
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
  speedTrainer: SpeedTrainerState;
  metronomeOn: boolean;
  metronomeSubdivision: MetronomeSubdivision;
  playAlongSelfCheck: boolean;
  suppressLoopScoring?: boolean;
  overrideGuideNotes?: boolean;
  lessonMeta?: PracticeStageProps["lessonMeta"];
  rudimentId?: string;
  dailyDateKey?: string;
  placementMeta?: PracticeStageProps["placementMeta"];
  onSpeedTrainerChange: React.Dispatch<React.SetStateAction<SpeedTrainerState>>;
  onBpmBump: (bpm: number) => void;
  onTakeComplete?: PracticeStageProps["onTakeComplete"];
}) {
  const {
    effectiveScore,
    bpm,
    prefs,
    isWholeScore,
    loopEnabled,
    speedTrainer,
    metronomeOn,
    metronomeSubdivision,
    playAlongSelfCheck,
    suppressLoopScoring = false,
    overrideGuideNotes,
    lessonMeta,
    rudimentId,
    dailyDateKey,
    placementMeta,
    onSpeedTrainerChange,
    onBpmBump,
    onTakeComplete,
  } = opts;

  const [inputLane, setInputLane] = useState<InputLane>("keys");
  const [appliedCalibKey, setAppliedCalibKey] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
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
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const flashPad = useCallback((piece: DrumPiece, hand?: Hand) => {
    const id = ++flashIdRef.current;
    setFlashes((prev) => [...prev, { id, piece, hand }]);
    window.setTimeout(() => setFlashes((prev) => prev.filter((f) => f.id !== id)), 180);
  }, []);

  const registerHit = useCallback(
    (piece: DrumPiece, lane: InputLane, velocity: number, hand?: Hand, audioTimeSec?: number) => {
      const engine = getDrumAudioEngine();
      engine.ensureContext();
      if (lane !== "mic") engine.triggerPiece(piece, { velocity });
      flashPad(piece, hand);
      lastHitLaneRef.current = lane;
      setInputLane(lane);

      if (!isPlayingRef.current || playAlongSelfCheck) return;
      const rawRelSec = (audioTimeSec ?? engine.nowSec()) - playStartSecRef.current;
      const isLooped = loopEnabledRef.current || speedTrainerRef.current.enabled;
      const relSec =
        isLooped && cycleSecRef.current > 0
          ? wrapHitTimeForCycle(rawRelSec, cycleSecRef.current)
          : rawRelSec;
      const hit: HitEvent = { timeSec: relSec, piece, hand, velocity, inputLane: lane };
      hitsRef.current.push(hit);

      const currentScore = effectiveScoreRef.current;
      const verdictInfo = classifySingleHit(currentScore, hit, {
        bpm: bpmRef.current,
        preset: prefs.timingPreset,
        latencyOffsetMs: prefs.latencyOffsetMs,
        enforceSticking: currentScore.enforceSticking,
      });
      if (!verdictInfo) return;
      stageRef.current?.markNoteVerdict(verdictInfo.noteId, verdictInfo.verdict);
      feedbackKeyRef.current += 1;
      setLiveFeedback({
        verdict: verdictInfo.verdict,
        offsetMs: verdictInfo.offsetMs,
        pieceLabel: DRUM_PIECES[piece].shortLabel,
        key: feedbackKeyRef.current,
      });
    },
    [flashPad, playAlongSelfCheck, prefs.latencyOffsetMs, prefs.timingPreset],
  );

  const peekLoopAccuracy = useCallback((): number | null => {
    const hitsToGrade =
      lastCompletedCycleHitsRef.current.length > 0
        ? lastCompletedCycleHitsRef.current
        : hitsRef.current;
    if (hitsToGrade.length === 0) return null;
    const target = effectiveScoreRef.current;
    const res = gradePerformance(target, hitsToGrade, {
      bpm: bpmRef.current,
      preset: prefs.timingPreset,
      inputLane: lastHitLaneRef.current,
      latencyOffsetMs: prefs.latencyOffsetMs,
      enforceSticking: target.enforceSticking,
      wrapCycleSec: cycleSecRef.current,
    });
    return res.accuracy;
  }, [prefs.latencyOffsetMs, prefs.timingPreset]);

  const stopPlayback = useCallback(
    (gradeIfLooped = false): boolean => {
      const hitsToGrade =
        lastCompletedCycleHitsRef.current.length > 0
          ? lastCompletedCycleHitsRef.current
          : hitsRef.current;
      const shouldGradeLoop =
        gradeIfLooped &&
        !suppressLoopScoring &&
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

      if (!shouldGradeLoop) return false;
      const target = effectiveScoreRef.current;
      const runBpm = bpmRef.current;
      const result = gradePerformance(target, hitsToGrade, {
        bpm: runBpm,
        preset: prefs.timingPreset,
        inputLane: lastHitLaneRef.current,
        latencyOffsetMs: prefs.latencyOffsetMs,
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
      setLastResult({ result, xpGained, newlyMastered, takeKey: takeKeyRef.current });
      onTakeComplete?.(result, xpGained, newlyMastered);
      return true;
    },
    [
      isWholeScore,
      onTakeComplete,
      playAlongSelfCheck,
      prefs.latencyOffsetMs,
      prefs.timingPreset,
      rudimentId,
      suppressLoopScoring,
    ],
  );

  const finishTake = useCallback(
    (targetScore: DrumScore, usedBpm: number) => {
      stopPlayback(false);
      if (playAlongSelfCheck) return;
      const result = gradePerformance(targetScore, hitsRef.current, {
        bpm: usedBpm,
        preset: prefs.timingPreset,
        inputLane: lastHitLaneRef.current,
        latencyOffsetMs: prefs.latencyOffsetMs,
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
      setLastResult({ result, xpGained, newlyMastered, takeKey: takeKeyRef.current });
      onTakeComplete?.(result, xpGained, newlyMastered);
      syncCloudAfterTake(dailyDateKey, isWholeScore, prefs, result);
    },
    [dailyDateKey, isWholeScore, lessonMeta, onTakeComplete, placementMeta, playAlongSelfCheck, prefs, rudimentId, stopPlayback],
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
      const playGuide = overrideGuideNotes ?? (prefs.playGuideNotes || playAlongSelfCheck);
      const { playStartSec, totalPlaySec } = engine.startTransport({
        score: targetScore,
        bpm: runBpm,
        countInBars: 1,
        playMetronome: metronomeOn,
        metronomeSubdivision,
        playGuideNotes: playGuide,
        loop: isLooped,
        onCycleComplete: () => {
          const cycleHits = hitsRef.current;
          if (cycleHits.length > 0) lastCompletedCycleHitsRef.current = cycleHits;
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
      const cycleBeats = totalBeats(targetScore);
      const tick = () => {
        if (!isPlayingRef.current) return;
        const beatPos = (engine.nowSec() - playStartSec) / (60 / runBpm);
        const displayBeat = isLooped && beatPos >= 0 ? beatPos % cycleBeats : beatPos;
        stageRef.current?.setBeat(displayBeat, formatCountInLabel(beatPos, barBeats));
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    },
    [
      effectiveScore,
      finishTake,
      metronomeOn,
      metronomeSubdivision,
      onBpmBump,
      onSpeedTrainerChange,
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

  const setLane = (lane: InputLane) => {
    lastHitLaneRef.current = lane;
    setInputLane(lane);
  };

  return {
    stageRef,
    isPlaying,
    isPlayingRef,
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
    startPlayback,
    stopPlayback,
  };
}

function usePracticeInputListeners(opts: {
  mode: DrumScore["mode"];
  modalOpen: boolean;
  disabledPlay: boolean;
  isPlayingRef: React.RefObject<boolean>;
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
      if (e.code === "Enter" && !isPlayingRef.current && onEnterTransition) {
        e.preventDefault();
        onEnterTransition();
        return;
      }
      dispatchPracticeKey(e, {
        mode,
        isPlaying: isPlayingRef.current,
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
  }, [active]);

  const resetTimer = useCallback(() => {
    remainingRef.current = targetDurationSec;
    setRemainingSec(targetDurationSec);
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
  canAdvanceWarmUpEarly,
  onAdvanceWarmUpEarly,
  onOpenGuide,
}: {
  routineBlock?: RoutineBlockConfig;
  dailySession?: DailySessionStageConfig;
  coaching?: LessonCoaching;
  remainingSec: number;
  blockFinished: boolean;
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
        onOpenGuide={onOpenGuide}
      />
    );
  }
  if (coaching) {
    return <LessonCoachingStrip coaching={coaching} onOpenGuide={onOpenGuide} />;
  }
  return null;
}

function StageBodyContent({
  routineBlock,
  dailySession,
  lessonMeta,
  coaching,
  remainingSec,
  blockFinished,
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
  disabledPlay,
  primaryActionOverride,
  loopEnabled,
  metronomeSubdivision,
  speedTrainer,
  mic,
  missedOverride,
  onPracticeMissedBars,
  onApplyCalibration,
  onPlayOrStop,
  onRestart,
  onDisableLoop,
  onCycleSubdivision,
  onDisableSpeed,
  onClearMissedOverride,
}: {
  routineBlock?: RoutineBlockConfig;
  dailySession?: DailySessionStageConfig;
  lessonMeta?: PracticeStageProps["lessonMeta"];
  coaching?: LessonCoaching;
  remainingSec: number;
  blockFinished: boolean;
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
  disabledPlay: boolean;
  primaryActionOverride?: PracticeStageProps["primaryActionOverride"];
  loopEnabled: boolean;
  metronomeSubdivision: MetronomeSubdivision;
  speedTrainer: SpeedTrainerState;
  mic: ReturnType<typeof usePracticeMic>;
  missedOverride: DrumScore | null;
  onPracticeMissedBars: (bars: number[]) => void;
  onApplyCalibration: (hintMs: number, key: number) => void;
  onPlayOrStop: () => void;
  onRestart: () => void;
  onDisableLoop: () => void;
  onCycleSubdivision: () => void;
  onDisableSpeed: () => void;
  onClearMissedOverride: () => void;
}) {
  const showSessionTransition = Boolean(
    dailySession && (timedCompletion || session.lastResult),
  );

  return (
    <div className="flex-1 flex flex-col justify-center gap-4 md:gap-6 px-3 sm:px-6 md:px-10 py-4 md:py-6 max-w-6xl w-full mx-auto">
      <StageGuideStrip
        routineBlock={routineBlock}
        dailySession={dailySession}
        coaching={coaching}
        remainingSec={remainingSec}
        blockFinished={blockFinished}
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
        isPlaying={session.isPlaying}
        idlePrompt={idlePrompt}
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
          onPracticeMissedBars={onPracticeMissedBars}
          onTryAgain={() => session.startPlayback()}
          onApplyCalibration={onApplyCalibration}
          onDismiss={() => session.setLastResult(null)}
        />
      ) : (
        <>
          <StageTransportStrip
            isPlaying={session.isPlaying}
            disabledPlay={disabledPlay}
            primaryActionOverride={primaryActionOverride}
            loopEnabled={loopEnabled}
            metronomeSubdivision={metronomeSubdivision}
            speedTrainer={speedTrainer}
            micActive={mic.micActive}
            micLevel={mic.micLevel}
            hasMissedOverride={missedOverride !== null}
            onPlayOrStop={onPlayOrStop}
            onRestart={onRestart}
            onDisableLoop={onDisableLoop}
            onCycleSubdivision={onCycleSubdivision}
            onDisableSpeed={onDisableSpeed}
            onToggleMic={() => void mic.toggleMic()}
            onClearMissedOverride={onClearMissedOverride}
          />

          <KitMonitor
            mode={effectiveScore.mode}
            activeFlashes={session.flashes}
            onTriggerPad={(piece, hand) => session.registerHit(piece, "keys", 104, hand)}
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
    hasLastResult,
    peekLoopAccuracy,
    stopPlayback,
    startPlayback,
  } = opts;

  const [timedCompletion, setTimedCompletion] = useState<TimedSessionCompletion | null>(null);
  const [sessionOutcome, setSessionOutcome] = useState<{ bonusXp: number; completed: boolean }>({
    bonusXp: 0,
    completed: false,
  });
  const stepRecordedRef = useRef(false);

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

  const handleTimedBlockExpired = useCallback(() => {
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
    if (dailySession?.warmUp) {
      if (elapsedSec >= 30) completeWarmUpEarly(false);
      else stopPlayback(false);
      return;
    }
    stopPlayback(true);
  }, [completeWarmUpEarly, dailySession?.warmUp, elapsedSec, stopPlayback]);

  const handleRestart = useCallback(() => {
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
    sessionOutcome,
    routineTimer,
    canAdvanceWarmUpEarly,
    recordDailySessionOnce,
    completeWarmUpEarly,
    handleStopRequest,
    handleRestart,
    handleEnterTransition,
  };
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
  overrideGuideNotes,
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

  const [bpmOverride, setBpmOverride] = useState<number | null>(null);
  const [missedOverride, setMissedOverride] = useState<DrumScore | null>(null);
  const [loopStartBar, setLoopStartBar] = useState(1);
  const [loopEndBar, setLoopEndBar] = useState(score.bars);
  const [loopEnabled, setLoopEnabled] = useState(timedDurationSec > 0);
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

  const recordStepRef = useRef<(elapsedSec: number, creditedTakeXp?: number) => void>(() => {});
  const handleSessionAwareTakeComplete = useCallback(
    (result: PerformanceResult, xpGained: number, newlyMastered: boolean) => {
      onTakeComplete?.(result, xpGained, newlyMastered);
      if (dailySession && !dailySession.warmUp) {
        const takeSec = Math.max(30, Math.round(totalBeats(effectiveScore) * (60 / bpm)));
        recordStepRef.current(takeSec, xpGained);
      }
    },
    [bpm, dailySession, effectiveScore, onTakeComplete],
  );

  const session = usePracticeSession({
    effectiveScore,
    bpm,
    prefs,
    isWholeScore,
    loopEnabled,
    speedTrainer,
    metronomeOn,
    metronomeSubdivision,
    playAlongSelfCheck,
    suppressLoopScoring: Boolean(dailySession?.warmUp),
    overrideGuideNotes,
    lessonMeta,
    rudimentId,
    dailyDateKey,
    placementMeta,
    onSpeedTrainerChange: setSpeedTrainer,
    onBpmBump: setBpmOverride,
    onTakeComplete: handleSessionAwareTakeComplete,
  });

  const mic = usePracticeMic(prefs, session.registerHit, session.setLane);

  const flow = useStageSessionFlow({
    routineBlock,
    dailySession,
    timedDurationSec,
    isPlaying: session.isPlaying,
    hasLastResult: Boolean(session.lastResult),
    peekLoopAccuracy: session.peekLoopAccuracy,
    stopPlayback: session.stopPlayback,
    startPlayback: session.startPlayback,
  });

  useEffect(() => {
    recordStepRef.current = (sec, creditedXp) => {
      flow.recordDailySessionOnce(sec, creditedXp);
    };
  }, [flow]);

  usePracticeInputListeners({
    mode: effectiveScore.mode,
    modalOpen: customizeOpen || guideOpen,
    disabledPlay,
    isPlayingRef: session.isPlayingRef,
    registerHit: session.registerHit,
    startPlayback: session.startPlayback,
    onRestart: flow.handleRestart,
    onStop: flow.handleStopRequest,
    onEnterTransition: flow.handleEnterTransition,
  });

  const stopIfPlaying = () => {
    if (session.isPlayingRef.current) session.stopPlayback(false);
  };

  const updateBpm = (next: number) => {
    const bounded = Math.max(40, Math.min(240, next));
    stopIfPlaying();
    setBpmOverride(bounded);
    setSpeedTrainer((p) => ({ ...p, currentBpm: bounded }));
    onBpmChange?.(bounded);
  };

  const idlePrompt: React.ReactNode = idlePromptOverride ?? (
    <StageIdlePrompt mode={effectiveScore.mode} />
  );

  return (
    <div className="min-h-dvh flex flex-col">
      <StageTopBar
        title={effectiveScore.title}
        subtitle={effectiveScore.subtitle}
        bpm={bpm}
        metronomeOn={metronomeOn}
        backTo={backTo}
        backLabel={backLabel}
        onBack={onBack}
        topBarExtra={topBarExtra}
        onStopBeforeBack={() => session.stopPlayback(false)}
        onUpdateBpm={updateBpm}
        onOpenCustomize={() => setCustomizeOpen(true)}
        onToggleMetronome={() => setMetronomeOn((v) => !v)}
      />

      <StageBodyContent
        routineBlock={routineBlock}
        dailySession={dailySession}
        lessonMeta={lessonMeta}
        coaching={coaching}
        remainingSec={flow.routineTimer.remainingSec}
        blockFinished={flow.routineTimer.blockFinished}
        canAdvanceWarmUpEarly={flow.canAdvanceWarmUpEarly}
        timedCompletion={flow.timedCompletion}
        sessionBonusXp={flow.sessionOutcome.bonusXp}
        sessionCompleted={flow.sessionOutcome.completed}
        onAdvanceWarmUpEarly={() => flow.completeWarmUpEarly(true)}
        onDismissTimedCompletion={() => flow.setTimedCompletion(null)}
        onOpenGuide={() => setGuideOpen(true)}
        stageRef={session.stageRef}
        effectiveScore={effectiveScore}
        bpm={bpm}
        prefs={prefs}
        showCountSyllables={showCountSyllables}
        hideNotation={hideNotation}
        idlePrompt={idlePrompt}
        resolvedTheme={resolvedTheme}
        session={session}
        nextAction={nextAction}
        disabledPlay={disabledPlay}
        primaryActionOverride={primaryActionOverride}
        loopEnabled={loopEnabled}
        metronomeSubdivision={metronomeSubdivision}
        speedTrainer={speedTrainer}
        mic={mic}
        missedOverride={missedOverride}
        onPracticeMissedBars={(bars) => {
          const missed = extractMissedMeasuresScore(effectiveScore, bars);
          setMissedOverride(missed);
          setLoopStartBar(1);
          setLoopEndBar(missed.bars);
          session.setLastResult(null);
        }}
        onApplyCalibration={(hintMs, key) => {
          updatePreferences({ latencyOffsetMs: prefs.latencyOffsetMs + hintMs });
          session.setAppliedCalibKey(key);
        }}
        onPlayOrStop={() =>
          session.isPlaying ? flow.handleStopRequest() : session.startPlayback()
        }
        onRestart={flow.handleRestart}
        onDisableLoop={() => {
          stopIfPlaying();
          setLoopEnabled(false);
        }}
        onCycleSubdivision={() => {
          stopIfPlaying();
          const order: MetronomeSubdivision[] = [1, 2, 3, 4];
          const idx = order.indexOf(metronomeSubdivision);
          setMetronomeSubdivision(order[(idx + 1) % order.length] ?? 1);
        }}
        onDisableSpeed={() => {
          stopIfPlaying();
          setSpeedTrainer((prev) => ({ ...prev, enabled: false }));
        }}
        onClearMissedOverride={() => {
          setMissedOverride(null);
          setLoopStartBar(1);
          setLoopEndBar(score.bars);
        }}
      />

      <StageCustomizeDialog
        open={customizeOpen}
        onOpenChange={setCustomizeOpen}
        bpm={bpm}
        prefs={prefs}
        showCountSyllables={showCountSyllables}
        onToggleCountSyllables={() => {
          const next = !showCountSyllables;
          setCountSyllablesOverride(next);
          updatePreferences({ showCountSyllables: next });
        }}
        overrideGuideNotes={overrideGuideNotes}
        loopEnabled={loopEnabled}
        metronomeSubdivision={metronomeSubdivision}
        speedTrainer={speedTrainer}
        activeScoreBars={activeScore.bars}
        clampedStartBar={clampedStartBar}
        clampedEndBar={clampedEndBar}
        inputLane={session.inputLane}
        mode={effectiveScore.mode}
        micActive={mic.micActive}
        micError={mic.micError}
        playAlongSelfCheck={playAlongSelfCheck}
        onUpdateBpm={updateBpm}
        onToggleLoop={(v) => {
          stopIfPlaying();
          setLoopEnabled(v);
        }}
        onChangeSubdivision={(sub) => {
          stopIfPlaying();
          setMetronomeSubdivision(sub);
        }}
        onToggleSpeed={(v) => {
          stopIfPlaying();
          setSpeedTrainer((prev) => ({ ...prev, enabled: v, currentBpm: bpm, cleanBarsStreak: 0 }));
        }}
        onChangeStartBar={(bar) => {
          stopIfPlaying();
          setLoopStartBar(Math.max(1, Math.min(clampedEndBar, bar)));
        }}
        onChangeEndBar={(bar) => {
          stopIfPlaying();
          setLoopEndBar(Math.max(clampedStartBar, Math.min(activeScore.bars, bar)));
        }}
        onToggleMic={() => void mic.toggleMic()}
        onChangeMicThreshold={mic.setMicThreshold}
        onChangeMicRefractory={mic.setMicRefractory}
        onTogglePlayAlong={setPlayAlongSelfCheck}
      />

      <StageGuideDialog
        open={guideOpen}
        onOpenChange={setGuideOpen}
        routineBlock={routineBlock}
        dailySession={dailySession}
        coaching={coaching}
      />
    </div>
  );
}
