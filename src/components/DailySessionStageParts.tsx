import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  Flame,
  RotateCcw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { formatTimerClock, resolveSessionTransitionKind } from "@/domain/dailySession";
import type { PerformanceResult } from "@/domain/grader";
import type { MetronomeSubdivision } from "@/domain/routines";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";

interface DailySessionStepOverview {
  id: string;
  roleLabel: string;
  done: boolean;
  current: boolean;
}

export interface DailySessionStageConfig {
  stepId: string;
  stepIndex: number;
  roleLabel: string;
  warmUp: boolean;
  stepsOverview: readonly DailySessionStepOverview[];
  dailyChallengeDone: boolean;
  targetDurationSec?: number;
  focusCue: string;
  checkpoints: readonly string[];
  steadyTempoRule: string;
  recommendedSubdivision: MetronomeSubdivision;
  recommendCountSyllables?: boolean;
  nextStepLabel?: string;
  onAdvanceNext: () => void;
  onStartDailyChallenge: () => void;
  onFinishSession: () => void;
  onRecordStepComplete: (
    elapsedSec: number,
    creditedTakeXp?: number,
  ) => {
    sessionJustCompleted: boolean;
    xpGained: number;
  };
}

export interface TimedSessionCompletion {
  elapsedSec: number;
  accuracy: number | null;
}

interface LessonMetaSummary {
  lessonId: string;
  targetBpm: number;
  minAccuracy: number;
}

interface TakeSummary {
  result: PerformanceResult;
  xpGained: number;
  newlyMastered: boolean;
}

function formatElapsedLabel(seconds: number): string {
  const rounded = Math.max(1, Math.round(seconds));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins === 0) return `${secs}s`;
  return secs === 0 ? `${mins} min` : `${mins}m ${secs}s`;
}

function SessionStepPills({
  steps,
  markCurrentDone = false,
}: {
  steps: readonly DailySessionStepOverview[];
  markCurrentDone?: boolean;
}) {
  return (
    <ol className="flex flex-wrap items-center gap-1.5" aria-label="Session progress">
      {steps.map((step, idx) => {
        const done = step.done || (markCurrentDone && step.current);
        const active = !done && step.current;
        return (
          <li key={step.id} className="inline-flex items-center gap-1.5">
            {idx > 0 ? (
              <span className="text-muted-foreground" aria-hidden="true">
                /
              </span>
            ) : null}
            <span
              className={cn(
                typeClass("caption"),
                "inline-flex items-center gap-1",
                done || active ? "text-foreground" : "text-muted-foreground",
              )}
              style={{
                fontVariationSettings: active || done ? fontWeights.semibold : fontWeights.normal,
              }}
            >
              {done ? (
                <Check
                  size={13}
                  strokeWidth={2}
                  className="shrink-0"
                  style={{ color: "var(--fluid-accent)" }}
                />
              ) : (
                <span
                  className="inline-block size-1.5 rounded-full"
                  style={{
                    backgroundColor: active ? "var(--fluid-accent)" : "var(--muted-foreground)",
                    opacity: active ? 1 : 0.45,
                  }}
                />
              )}
              {step.roleLabel}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function SessionCueStrip({
  session,
  remainingSec,
  blockFinished,
  finishingPhrase = false,
  canAdvanceWarmUpEarly,
  onAdvanceWarmUpEarly,
  onOpenGuide,
}: {
  session: DailySessionStageConfig;
  remainingSec: number;
  blockFinished: boolean;
  finishingPhrase?: boolean;
  canAdvanceWarmUpEarly: boolean;
  onAdvanceWarmUpEarly: () => void;
  onOpenGuide: () => void;
}) {
  const shape = useShape();
  const isTimed = Boolean(session.targetDurationSec && session.targetDurationSec > 0);

  return (
    <div
      className={cn(
        "flex flex-col gap-1.5 bg-hover px-3 py-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2 sm:px-3.5 sm:py-2",
        shape.bg,
      )}
    >
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-1 sm:flex-1">
        <SessionStepPills steps={session.stepsOverview} />
        <span
          className={cn(
            typeClass("caption"),
            "hidden min-w-0 max-w-full truncate text-muted-foreground sm:inline",
          )}
        >
          {session.focusCue}
        </span>
      </div>

      <div className="flex min-w-0 items-center justify-between gap-2 sm:shrink-0 sm:justify-end">
        <span
          className={cn(
            typeClass("caption"),
            "min-w-0 flex-1 truncate text-muted-foreground sm:hidden",
          )}
        >
          {session.focusCue}
        </span>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {isTimed ? (
            <span
              className={cn(
                typeClass("caption"),
                "inline-flex items-center gap-1 tabular-nums text-muted-foreground",
              )}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              <Clock size={14} strokeWidth={1.5} className="shrink-0" />
              {finishingPhrase ? "Final pass" : blockFinished ? "Done" : formatTimerClock(remainingSec)}
            </span>
          ) : null}

          {session.warmUp && canAdvanceWarmUpEarly ? (
            <Button
              variant="secondary"
              size="compact"
              trailingIcon={ArrowRight}
              onClick={onAdvanceWarmUpEarly}
            >
              I&apos;m warm — Next
            </Button>
          ) : null}

          <Button variant="ghost" size="compact" onClick={onOpenGuide}>
            Guide
          </Button>
        </div>
      </div>
    </div>
  );
}

function resolvePrimaryTransitionAction(
  session: DailySessionStageConfig,
  sessionCompleted: boolean,
) {
  const kind = resolveSessionTransitionKind({
    hasNextStep: Boolean(session.nextStepLabel),
    sessionCompleted,
    dailyChallengeDone: session.dailyChallengeDone,
  });
  if (kind === "next-step" && session.nextStepLabel) {
    return {
      label: `Next: ${session.nextStepLabel}`,
      icon: ArrowRight,
      onClick: session.onAdvanceNext,
    };
  }
  if (kind === "daily-challenge") {
    return {
      label: "Play Daily Challenge",
      icon: CalendarDays,
      onClick: session.onStartDailyChallenge,
    };
  }
  return {
    label: "Back to Today",
    icon: Check,
    onClick: session.onFinishSession,
  };
}

function resolveTransitionHeadline(
  session: DailySessionStageConfig,
  take: TakeSummary | null,
  sessionCompleted: boolean,
): string {
  if (session.warmUp) return "Hands are warm!";
  if (sessionCompleted) return "Today's session complete!";
  if (take) return `${take.result.accuracy}% accuracy`;
  return `${session.roleLabel} complete`;
}

function resolveRetryLabel(
  isWarmUp: boolean,
  lessonMeta: LessonMetaSummary | undefined,
  passedMastery: boolean,
): string {
  if (isWarmUp) return "Keep warming up";
  if (lessonMeta && !passedMastery) return "Retry for mastery";
  return "Play again";
}

function TransitionStatusBadge({
  take,
  sessionCompleted,
  lessonMeta,
  passedMastery,
}: {
  take: TakeSummary | null;
  sessionCompleted: boolean;
  lessonMeta?: LessonMetaSummary;
  passedMastery: boolean;
}) {
  if (take?.newlyMastered) {
    return (
      <Badge color="emerald" variant="solid" size="compact">
        Mastered
      </Badge>
    );
  }
  if (sessionCompleted) {
    return (
      <Badge color="emerald" variant="solid" size="compact">
        Streak secured
      </Badge>
    );
  }
  if (lessonMeta && !passedMastery) {
    return (
      <Badge color="accent" variant="ghost" size="compact">
        Daily step logged
      </Badge>
    );
  }
  return null;
}

function TransitionSubtitle({
  session,
  timedCompletion,
  take,
  lessonMeta,
  passedMastery,
}: {
  session: DailySessionStageConfig;
  timedCompletion: TimedSessionCompletion | null;
  take: TakeSummary | null;
  lessonMeta?: LessonMetaSummary;
  passedMastery: boolean;
}) {
  if (session.warmUp && timedCompletion) {
    return (
      <p className={cn(typeClass("caption"), "text-pretty tabular-nums text-muted-foreground")}>
        {formatElapsedLabel(timedCompletion.elapsedSec)} warm-up logged
        {timedCompletion.accuracy !== null ? ` · ${timedCompletion.accuracy}% timing` : ""}
        {session.nextStepLabel ? ` · Up next: ${session.nextStepLabel}` : ""}
      </p>
    );
  }
  if (lessonMeta && take && !passedMastery) {
    return (
      <p className={cn(typeClass("caption"), "text-pretty tabular-nums text-muted-foreground")}>
        Counted for today&apos;s routine. Score {lessonMeta.minAccuracy}%+ at{" "}
        {lessonMeta.targetBpm} BPM whenever you&apos;re ready to unlock the next lesson.
      </p>
    );
  }
  if (take) {
    return (
      <div
        className={cn(
          typeClass("caption"),
          "flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums text-muted-foreground",
        )}
      >
        <span>{take.result.bpm} BPM</span>
        <span>Max combo {take.result.maxCombo}</span>
        <span>
          Average {take.result.averageOffsetMs >= 0 ? "+" : ""}
          {take.result.averageOffsetMs}ms
        </span>
      </div>
    );
  }
  if (timedCompletion) {
    return (
      <p className={cn(typeClass("caption"), "text-pretty tabular-nums text-muted-foreground")}>
        {formatElapsedLabel(timedCompletion.elapsedSec)} practice block completed.
      </p>
    );
  }
  return null;
}

function TransitionGradeGlyph({
  isWarmUp,
  take,
}: {
  isWarmUp: boolean;
  take: TakeSummary | null;
}) {
  if (isWarmUp) return <Flame size={28} strokeWidth={1.5} className="shrink-0" />;
  if (take) return <>{take.result.grade === "TRY_AGAIN" ? "✓" : take.result.grade}</>;
  return <Check size={28} strokeWidth={1.5} className="shrink-0" />;
}

function TransitionStatsGrid({ result }: { result: PerformanceResult }) {
  const shape = useShape();
  const stats = [
    { label: "Perfect", val: result.perfectCount, color: "var(--sf-perfect)" },
    { label: "Early", val: result.earlyCount, color: "var(--sf-early)" },
    { label: "Late", val: result.lateCount, color: "var(--sf-late)" },
    { label: "Missed", val: result.missCount, color: "var(--sf-miss)" },
    { label: "Wrong hand", val: result.wrongHandCount, color: "var(--sf-miss)" },
    { label: "Extra hits", val: result.extraHitCount, color: "var(--muted-foreground)" },
  ];

  return (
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
  );
}

function computeTransitionViewModel(
  session: DailySessionStageConfig,
  take: TakeSummary | null,
  lessonMeta: LessonMetaSummary | undefined,
  sessionBonusXp: number,
  sessionCompleted: boolean,
) {
  const hasNextStep = Boolean(session.nextStepLabel);
  const totalXp = (take?.xpGained ?? 0) + sessionBonusXp;
  const passedMastery =
    !lessonMeta ||
    !take ||
    (take.result.accuracy >= lessonMeta.minAccuracy && take.result.bpm >= lessonMeta.targetBpm);

  return {
    hasNextStep,
    totalXp,
    passedMastery,
    primaryAction: resolvePrimaryTransitionAction(session, sessionCompleted),
    headline: resolveTransitionHeadline(session, take, sessionCompleted),
    retryLabel: resolveRetryLabel(session.warmUp, lessonMeta, passedMastery),
    badgeTone: session.warmUp || sessionCompleted || passedMastery,
    missedBars: take?.result.missedBars ?? [],
    showEndSession: hasNextStep || !session.dailyChallengeDone,
  };
}

export function SessionTransitionCard({
  session,
  timedCompletion,
  take,
  lessonMeta,
  sessionBonusXp,
  sessionCompleted,
  hidePads = false,
  calibrationBanner,
  onPracticeMissedBars,
  onTryAgain,
  onDismiss,
}: {
  session: DailySessionStageConfig;
  timedCompletion: TimedSessionCompletion | null;
  take: TakeSummary | null;
  lessonMeta?: LessonMetaSummary;
  sessionBonusXp: number;
  sessionCompleted: boolean;
  hidePads?: boolean;
  calibrationBanner?: React.ReactNode;
  onPracticeMissedBars: (bars: number[]) => void;
  onTryAgain: () => void;
  onDismiss: () => void;
}) {
  const shape = useShape();
  const vm = computeTransitionViewModel(
    session,
    take,
    lessonMeta,
    sessionBonusXp,
    sessionCompleted,
  );

  return (
    <div
      className={cn(
        "sf-animate-pop mx-auto flex w-full max-w-3xl flex-col gap-5 border border-border bg-surface-3 p-5 md:p-6",
        shape.container,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
        <SessionStepPills steps={session.stepsOverview} markCurrentDone />
        <span className={cn(typeClass("caption"), "inline-flex items-center gap-1.5 text-muted-foreground")}>
          <Kbd>Enter</Kbd> {vm.hasNextStep ? "Next step" : "Continue"}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div
            className={cn(
              "flex size-16 shrink-0 items-center justify-center tabular-nums",
              typeClass("display"),
              shape.container,
            )}
            style={{
              backgroundColor: vm.badgeTone ? "var(--sf-perfect-soft)" : "var(--sf-late-soft)",
              color: vm.badgeTone ? "var(--sf-perfect)" : "var(--sf-late)",
              fontVariationSettings: fontWeights.bold,
            }}
          >
            <TransitionGradeGlyph isWarmUp={session.warmUp} take={take} />
          </div>

          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                className={cn(typeClass("title"), "text-balance tabular-nums text-foreground")}
                style={{ fontVariationSettings: fontWeights.semibold }}
              >
                {vm.headline}
              </h2>
              {vm.totalXp > 0 ? (
                <span
                  className={cn(typeClass("caption"), "tabular-nums")}
                  style={{
                    color: "var(--fluid-accent)",
                    fontVariationSettings: fontWeights.semibold,
                  }}
                >
                  +{vm.totalXp} XP
                </span>
              ) : null}
              <TransitionStatusBadge
                take={take}
                sessionCompleted={sessionCompleted}
                lessonMeta={lessonMeta}
                passedMastery={vm.passedMastery}
              />
            </div>

            <TransitionSubtitle
              session={session}
              timedCompletion={timedCompletion}
              take={take}
              lessonMeta={lessonMeta}
              passedMastery={vm.passedMastery}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {vm.missedBars.length > 0 ? (
            <Button
              variant="secondary"
              size="compact"
              onClick={() => onPracticeMissedBars(vm.missedBars)}
            >
              Practice bars {vm.missedBars.join(", ")}
            </Button>
          ) : null}

          <Button
            variant="secondary"
            size="compact"
            leadingIcon={RotateCcw}
            onClick={onTryAgain}
          >
            {vm.retryLabel}
          </Button>

          <Button
            variant="primary"
            size="compact"
            trailingIcon={vm.primaryAction.icon}
            onClick={vm.primaryAction.onClick}
          >
            {vm.primaryAction.label}
          </Button>
        </div>
      </div>

      {take ? <TransitionStatsGrid result={take.result} /> : null}

      {calibrationBanner}

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button variant="ghost" size="compact" onClick={onDismiss}>
          {hidePads ? "Back to stage" : "Show pads"}
        </Button>
        {vm.showEndSession ? (
          <Button variant="ghost" size="compact" onClick={session.onFinishSession}>
            {sessionCompleted ? "Back to Today" : "End session"}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
