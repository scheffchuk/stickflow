import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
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
  type UserPreferences,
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
    if (!ctx.disabledPlay) ctx.onStart();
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
  speedTrainer,
  micActive,
  micLevel,
  hasMissedOverride,
  onPlayOrStop,
  onRestart,
  onDisableLoop,
  onDisableSpeed,
  onToggleMic,
  onClearMissedOverride,
}: {
  isPlaying: boolean;
  disabledPlay: boolean;
  primaryActionOverride?: PracticeStageProps["primaryActionOverride"];
  loopEnabled: boolean;
  speedTrainer: SpeedTrainerState;
  micActive: boolean;
  micLevel: number;
  hasMissedOverride: boolean;
  onPlayOrStop: () => void;
  onRestart: () => void;
  onDisableLoop: () => void;
  onDisableSpeed: () => void;
  onToggleMic: () => void;
  onClearMissedOverride: () => void;
}) {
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
  overrideGuideNotes,
  loopEnabled,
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
  overrideGuideNotes?: boolean;
  loopEnabled: boolean;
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
                checked={prefs.showCountSyllables}
                onToggle={() =>
                  updatePreferences({ showCountSyllables: !prefs.showCountSyllables })
                }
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
  playAlongSelfCheck: boolean;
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
    playAlongSelfCheck,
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

      if (!shouldGradeLoop) return;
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
      const { xpGained, newlyMastered } = recordScoredTake({
        result,
        durationMinutes: Math.max(0.5, (totalBeats(target) * (60 / runBpm)) / 60),
        rudimentId: isWholeScore ? rudimentId : undefined,
      });
      takeKeyRef.current += 1;
      setLastResult({ result, xpGained, newlyMastered, takeKey: takeKeyRef.current });
      onTakeComplete?.(result, xpGained, newlyMastered);
    },
    [isWholeScore, onTakeComplete, playAlongSelfCheck, prefs.latencyOffsetMs, prefs.timingPreset, rudimentId],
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
    startPlayback,
    stopPlayback,
  };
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
  const resolvedTheme = useResolvedTheme();
  const prefs = store.preferences;

  const [bpmOverride, setBpmOverride] = useState<number | null>(null);
  const [missedOverride, setMissedOverride] = useState<DrumScore | null>(null);
  const [loopStartBar, setLoopStartBar] = useState(1);
  const [loopEndBar, setLoopEndBar] = useState(score.bars);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [playAlongSelfCheck, setPlayAlongSelfCheck] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(true);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [speedTrainer, setSpeedTrainer] = useState<SpeedTrainerState>({
    enabled: false,
    currentBpm: score.bpm,
    maxBpm: Math.min(240, score.bpm + 60),
    stepBpm: 5,
    barsPerStep: 2,
    cleanBarsStreak: 0,
  });

  const bpm = bpmOverride ?? score.bpm;
  const activeScore = missedOverride ?? score;
  const clampedEndBar = Math.min(loopEndBar, activeScore.bars);
  const clampedStartBar = Math.min(loopStartBar, clampedEndBar);
  const effectiveScore = useMemo(() => {
    if (clampedStartBar === 1 && clampedEndBar === activeScore.bars) return activeScore;
    return sliceScoreMeasures(activeScore, clampedStartBar, clampedEndBar);
  }, [activeScore, clampedEndBar, clampedStartBar]);
  const isWholeScore =
    missedOverride === null && clampedStartBar === 1 && clampedEndBar === score.bars;

  const session = usePracticeSession({
    effectiveScore,
    bpm,
    prefs,
    isWholeScore,
    loopEnabled,
    speedTrainer,
    metronomeOn,
    playAlongSelfCheck,
    overrideGuideNotes,
    lessonMeta,
    rudimentId,
    dailyDateKey,
    placementMeta,
    onSpeedTrainerChange: setSpeedTrainer,
    onBpmBump: setBpmOverride,
    onTakeComplete,
  });

  const { registerHit, startPlayback, stopPlayback, isPlayingRef } = session;
  const mic = usePracticeMic(prefs, registerHit, session.setLane);

  useEffect(() => {
    return getMidiInputManager().onHit((p) => registerHit(p.piece, "midi", p.velocity, p.hand));
  }, [registerHit]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || customizeOpen || isEditableElement(e.target)) return;
      dispatchPracticeKey(e, {
        mode: effectiveScore.mode,
        isPlaying: isPlayingRef.current,
        disabledPlay,
        onStart: () => startPlayback(),
        onStop: () => stopPlayback(true),
        onHit: (piece, velocity, hand) => registerHit(piece, "keys", velocity, hand),
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [customizeOpen, disabledPlay, effectiveScore.mode, isPlayingRef, registerHit, startPlayback, stopPlayback]);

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

      <div className="flex-1 flex flex-col justify-center gap-4 md:gap-6 px-3 sm:px-6 md:px-10 py-4 md:py-6 max-w-6xl w-full mx-auto">
        <NotationStage
          ref={session.stageRef}
          score={effectiveScore}
          bpm={bpm}
          showBeginnerOverlay={prefs.showBeginnerOverlay}
          showStickingLabels={prefs.showStickingLabels}
          showCountSyllables={prefs.showCountSyllables}
          evaluations={session.lastResult?.result.evaluations}
          liveFeedback={session.liveFeedback}
          hideNotation={hideNotation}
          isPlaying={session.isPlaying}
          idlePrompt={idlePrompt}
          theme={resolvedTheme}
        />

        {session.lastResult ? (
          <StageResultsCard
            take={session.lastResult}
            latencyOffsetMs={prefs.latencyOffsetMs}
            appliedCalibKey={session.appliedCalibKey}
            nextAction={nextAction}
            onPracticeMissedBars={(bars) => {
              const missed = extractMissedMeasuresScore(effectiveScore, bars);
              setMissedOverride(missed);
              setLoopStartBar(1);
              setLoopEndBar(missed.bars);
              session.setLastResult(null);
            }}
            onTryAgain={() => session.startPlayback()}
            onApplyCalibration={(hintMs, key) => {
              updatePreferences({ latencyOffsetMs: prefs.latencyOffsetMs + hintMs });
              session.setAppliedCalibKey(key);
            }}
            onDismiss={() => session.setLastResult(null)}
          />
        ) : (
          <>
            <StageTransportStrip
              isPlaying={session.isPlaying}
              disabledPlay={disabledPlay}
              primaryActionOverride={primaryActionOverride}
              loopEnabled={loopEnabled}
              speedTrainer={speedTrainer}
              micActive={mic.micActive}
              micLevel={mic.micLevel}
              hasMissedOverride={missedOverride !== null}
              onPlayOrStop={() =>
                session.isPlaying ? session.stopPlayback(true) : session.startPlayback()
              }
              onRestart={() => session.startPlayback()}
              onDisableLoop={() => {
                stopIfPlaying();
                setLoopEnabled(false);
              }}
              onDisableSpeed={() => {
                stopIfPlaying();
                setSpeedTrainer((prev) => ({ ...prev, enabled: false }));
              }}
              onToggleMic={() => void mic.toggleMic()}
              onClearMissedOverride={() => {
                setMissedOverride(null);
                setLoopStartBar(1);
                setLoopEndBar(score.bars);
              }}
            />

            <KitMonitor
              mode={effectiveScore.mode}
              activeFlashes={session.flashes}
              onTriggerPad={(piece, hand) => session.registerHit(piece, "keys", 104, hand)}
            />
          </>
        )}
      </div>

      <StageCustomizeDialog
        open={customizeOpen}
        onOpenChange={setCustomizeOpen}
        bpm={bpm}
        prefs={prefs}
        overrideGuideNotes={overrideGuideNotes}
        loopEnabled={loopEnabled}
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
    </div>
  );
}
