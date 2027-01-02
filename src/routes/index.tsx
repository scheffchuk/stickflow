import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Award,
  CalendarDays,
  Check,
  Clock,
  Play,
  RotateCcw,
} from "lucide-react";
import { useState } from "react";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProgressBar } from "@/components/ui/progress";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { evaluateUnlocks } from "@/domain/curriculum";
import {
  buildDailySession,
  DAILY_SESSION_PRESETS,
  getCompletedStepIdSet,
  isDailySessionComplete,
  resolveDailySessionPreset,
  type DailySessionPlan,
  type DailySessionPreset,
} from "@/domain/dailySession";
import { evaluateBadges, getDrummerRank } from "@/domain/gamification";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import {
  setTodaySessionPreset,
  useStickFlowStore,
  useTodayYmd,
} from "@/storage/progressStore";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function MilestoneBadgesDialog({
  open,
  onOpenChange,
  badges,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  badges: ReturnType<typeof evaluateBadges>;
}) {
  const shape = useShape();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Milestones</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {badges.map((badge) => (
            <div
              key={badge.id}
              className={cn(
                "flex flex-col gap-1 p-3",
                shape.container,
                badge.earned ? "bg-active" : "bg-hover opacity-65",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={cn(typeClass("subtitle"), "text-foreground")}
                  style={{ fontVariationSettings: fontWeights.semibold }}
                >
                  {badge.title}
                </span>
                {badge.earned ? (
                  <Check
                    size={15}
                    strokeWidth={2}
                    className="shrink-0"
                    style={{ color: "var(--fluid-accent)" }}
                  />
                ) : null}
              </div>
              <p className={cn(typeClass("caption"), "text-pretty text-muted-foreground")}>
                {badge.description}
              </p>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SessionRoadmap({
  plan,
  completedIds,
  savedSteps,
  nextStepIdx,
  dailyChallengeDone,
}: {
  plan: DailySessionPlan;
  completedIds: Set<string>;
  savedSteps?: Record<string, { title: string; subtitle: string }>;
  nextStepIdx: number;
  dailyChallengeDone: boolean;
}) {
  const shape = useShape();

  return (
    <div className="flex flex-col gap-2 border-t border-border/60 pt-4">
      <div className="flex items-center justify-between gap-2 pb-1">
        <span
          className={cn(typeClass("caption"), "text-muted-foreground")}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          Session flow
        </span>
        <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
          {plan.steps.filter((s) => completedIds.has(s.id)).length} of {plan.steps.length} done
        </span>
      </div>

      <ol className="flex flex-col gap-1.5">
        {plan.steps.map((step, idx) => {
          const done = completedIds.has(step.id);
          const current = !done && idx === nextStepIdx;
          const displayTitle = done ? (savedSteps?.[step.id]?.title ?? step.title) : step.title;
          const displaySubtitle = done
            ? (savedSteps?.[step.id]?.subtitle ?? step.subtitle)
            : step.subtitle;

          return (
            <li
              key={step.id}
              className={cn(
                "flex items-center justify-between gap-3 px-3 py-2.5",
                shape.bg,
                current ? "bg-active" : "bg-hover/60",
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full tabular-nums",
                    typeClass("caption"),
                  )}
                  style={{
                    backgroundColor: done
                      ? "var(--sf-perfect-soft)"
                      : current
                        ? "color-mix(in oklab, var(--fluid-accent) 16%, transparent)"
                        : "var(--surface-4, var(--muted))",
                    color:
                      done || current ? "var(--fluid-accent)" : "var(--muted-foreground)",
                    fontVariationSettings: fontWeights.semibold,
                  }}
                >
                  {done ? <Check size={13} strokeWidth={2} className="shrink-0" /> : idx + 1}
                </span>

                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex min-w-0 items-baseline gap-1.5">
                    <span
                      className={cn(
                        typeClass("subtitle"),
                        "min-w-0 truncate",
                        done ? "text-muted-foreground" : "text-foreground",
                      )}
                      style={{ fontVariationSettings: fontWeights.semibold }}
                    >
                      {displayTitle}
                    </span>
                    <span className="shrink-0 text-muted-foreground" aria-hidden="true">
                      ·
                    </span>
                    <span className={cn(typeClass("caption"), "shrink-0 text-muted-foreground")}>
                      {step.roleLabel}
                    </span>
                  </div>
                  <span className={cn(typeClass("caption"), "max-w-full truncate text-muted-foreground")}>
                    {displaySubtitle}
                  </span>
                </div>
              </div>

              <span
                className={cn(
                  typeClass("caption"),
                  "inline-flex shrink-0 items-center gap-1 tabular-nums text-muted-foreground",
                )}
              >
                <Clock size={13} strokeWidth={2} className="shrink-0" />
                {step.minutes} min
              </span>
            </li>
          );
        })}
      </ol>

      <div className="flex items-center justify-between gap-2 px-3 pt-1">
        <span className={cn(typeClass("caption"), "inline-flex items-center gap-1.5 text-muted-foreground")}>
          <CalendarDays size={13} strokeWidth={2} className="shrink-0" />
          Optional finisher · Daily Challenge
        </span>
        {dailyChallengeDone ? (
          <Badge color="emerald" variant="ghost" size="compact">
            <span className="inline-flex items-center gap-1">
              <Check size={12} strokeWidth={2} className="shrink-0" />
              Done
            </span>
          </Badge>
        ) : (
          <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
            2 min bonus
          </span>
        )}
      </div>
    </div>
  );
}

function SessionHeroCompleted({
  todayMinutes,
  currentStreak,
  sessionXp,
  dailyChallengeDone,
  nextLessonId,
  presetMinutes,
  onExtendToDeep,
}: {
  todayMinutes: number;
  currentStreak: number;
  sessionXp: number;
  dailyChallengeDone: boolean;
  nextLessonId: string;
  presetMinutes: DailySessionPreset;
  onExtendToDeep: () => void;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2
          className={cn(typeClass("display", "compact"), "text-balance text-foreground")}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          Today&apos;s practice complete
        </h2>
        <p className={cn(typeClass("body"), "text-pretty tabular-nums text-muted-foreground")}>
          {todayMinutes} min logged · {currentStreak}-day streak
          {sessionXp > 0 ? ` · +${sessionXp} XP from today's session` : ""}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {!dailyChallengeDone ? (
          <Button
            variant="primary"
            leadingIcon={CalendarDays}
            render={<Link to="/play" search={{ kind: "daily", returnTo: "/" }} />}
            nativeButton={false}
          >
            Play Daily Challenge
          </Button>
        ) : (
          <Button
            variant="primary"
            leadingIcon={Play}
            render={
              <Link
                to="/play"
                search={{
                  kind: "lesson",
                  id: nextLessonId,
                  returnTo: "/",
                }}
              />
            }
            nativeButton={false}
          >
            Continue curriculum
          </Button>
        )}

        {presetMinutes < 15 ? (
          <Button variant="secondary" onClick={onExtendToDeep}>
            Extend to 15 min
          </Button>
        ) : null}

        <Button
          variant="ghost"
          leadingIcon={RotateCcw}
          render={
            <Link
              to="/play"
              search={{
                kind: "session",
                step: 0,
                minutes: presetMinutes,
                returnTo: "/",
              }}
            />
          }
          nativeButton={false}
        >
          Replay warm-up
        </Button>
      </div>
    </div>
  );
}

function SessionHeroActive({
  plan,
  doneCount,
  activeStepIdx,
  presetMinutes,
}: {
  plan: DailySessionPlan;
  doneCount: number;
  activeStepIdx: number;
  presetMinutes: DailySessionPreset;
}) {
  const nextStep = plan.steps[activeStepIdx]!;
  const isFresh = doneCount === 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2
          className={cn(typeClass("display", "compact"), "text-balance text-foreground")}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          {isFresh
            ? `Start with a ${nextStep.minutes}-minute warm-up`
            : `Up next: ${nextStep.title}`}
        </h2>
        <p className={cn(typeClass("body"), "text-pretty text-muted-foreground")}>
          {isFresh
            ? `${plan.totalMinutes} min guided flow · Loosen your hands first, then roll straight into today's practice.`
            : `Step ${activeStepIdx + 1} of ${plan.steps.length} · ${nextStep.subtitle}`}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          leadingIcon={Play}
          render={
            <Link
              to="/play"
              search={{
                kind: "session",
                step: activeStepIdx,
                minutes: presetMinutes,
                returnTo: "/",
              }}
            />
          }
          nativeButton={false}
        >
          {isFresh
            ? `Start warm-up (${nextStep.minutes} min)`
            : `Resume: ${nextStep.roleLabel}`}
        </Button>
      </div>
    </div>
  );
}

function ProgressSidebar({
  todayMinutes,
  goalMinutes,
  xp,
  rankTitle,
  rankProgressPct,
  xpToNext,
  currentStreak,
  streakFreezes,
  earnedBadgesCount,
  totalBadgesCount,
  onOpenBadges,
}: {
  todayMinutes: number;
  goalMinutes: number;
  xp: number;
  rankTitle: string;
  rankProgressPct: number;
  xpToNext: number;
  currentStreak: number;
  streakFreezes: number;
  earnedBadgesCount: number;
  totalBadgesCount: number;
  onOpenBadges: () => void;
}) {
  const goalPct = Math.min(100, Math.round((todayMinutes / goalMinutes) * 100));

  return (
    <div className="flex flex-col gap-5">
      <h2
        className={cn(typeClass("title"), "text-balance text-foreground")}
        style={{ fontVariationSettings: fontWeights.semibold }}
      >
        Progress
      </h2>

      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className={cn(typeClass("body"), "text-foreground")}>Daily goal</span>
            <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
              {todayMinutes} / {goalMinutes} min
            </span>
          </div>
          <ProgressBar value={goalPct} max={100} label="Daily goal minutes" />
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <span className={cn(typeClass("body"), "text-foreground")}>{rankTitle}</span>
            <Tooltip content={`${xpToNext} XP to next rank`} side="top">
              <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
                {xp} XP
              </span>
            </Tooltip>
          </div>
          <ProgressBar value={rankProgressPct} max={100} label="Drummer rank progress" />
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className={cn(typeClass("body"), "text-muted-foreground")}>Streak</span>
          <div className="flex items-center gap-2">
            <span className={cn(typeClass("body"), "tabular-nums text-foreground")}>
              {currentStreak} days
            </span>
            {streakFreezes > 0 ? (
              <Tooltip
                content="A streak freeze protects your streak if you miss one day."
                side="top"
              >
                <Badge color="cyan" variant="solid" size="compact">
                  <span className="tabular-nums">
                    {streakFreezes} freeze{streakFreezes > 1 ? "s" : ""}
                  </span>
                </Badge>
              </Tooltip>
            ) : null}
          </div>
        </div>

        <div>
          <Button
            variant="secondary"
            size="compact"
            leadingIcon={Award}
            onClick={onOpenBadges}
          >
            <span className="tabular-nums">
              Milestones ({earnedBadgesCount}/{totalBadgesCount})
            </span>
          </Button>
        </div>
      </div>
    </div>
  );
}

function HomePage() {
  const store = useStickFlowStore();
  const shape = useShape();
  const [badgesOpen, setBadgesOpen] = useState(false);

  const today = useTodayYmd();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);
  const { rank, progressPct, xpToNext } = getDrummerRank(store.progress.xp);
  const badges = evaluateBadges(store.progress, unlocks);
  const earnedBadgesCount = badges.filter((b) => b.earned).length;

  const sessionRecord = store.progress.dailySession;
  const presetMinutes = resolveDailySessionPreset(
    sessionRecord,
    today,
    store.progress.streak.dailyGoalMinutes,
  );
  const plan = buildDailySession(store.progress, unlocks, today, presetMinutes);
  const completedIds = getCompletedStepIdSet(sessionRecord, today);
  const sessionComplete = isDailySessionComplete(plan, sessionRecord);
  const nextStepIdx = plan.steps.findIndex((s) => !completedIds.has(s.id));
  const activeStepIdx = nextStepIdx >= 0 ? nextStepIdx : 0;
  const doneCount = plan.steps.filter((s) => completedIds.has(s.id)).length;
  const dailyChallengeDone = store.progress.completedDailyDates.includes(today);
  const savedSteps =
    sessionRecord?.dateKey === today ? sessionRecord.completedSteps : undefined;
  const sessionXp = sessionRecord?.dateKey === today ? sessionRecord.sessionXpEarned : 0;
  const isTodayStreakActive =
    store.progress.streak.todayDate === today ||
    store.progress.streak.lastPracticeDate === today;
  const todayMinutes = isTodayStreakActive ? Math.round(store.progress.streak.todayMinutes) : 0;

  const handleSelectPreset = (nextPreset: DailySessionPreset) => {
    const nextPlan = buildDailySession(store.progress, unlocks, today, nextPreset);
    setTodaySessionPreset(
      nextPreset,
      nextPlan.steps.map((s) => s.id),
      today,
    );
  };

  return (
    <PageContainer>
      <PageHeader title="Today" />

      <section className="grid grid-cols-1 items-start gap-8 lg:grid-cols-3">
        <div
          className={cn(
            "flex min-w-0 flex-col gap-5 sm:border sm:border-border sm:bg-surface-3 sm:p-5 md:p-6 lg:col-span-2",
            shape.container,
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {sessionComplete ? (
                <Badge color="emerald" variant="solid" size="compact">
                  <span className="inline-flex items-center gap-1">
                    <Check size={12} strokeWidth={2} className="shrink-0" />
                    Session complete
                  </span>
                </Badge>
              ) : (
                <Badge color="accent" variant="ghost" size="compact">
                  Today&apos;s session
                </Badge>
              )}
              <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
                {plan.nextUnlockSummary}
              </span>
            </div>

            <Tabs
              size="compact"
              selectedIndex={Math.max(
                0,
                DAILY_SESSION_PRESETS.findIndex((p) => p.minutes === presetMinutes),
              )}
              onSelect={(idx) =>
                handleSelectPreset(DAILY_SESSION_PRESETS[idx]?.minutes ?? 10)
              }
              aria-label="Today's session duration"
            >
              {DAILY_SESSION_PRESETS.map((opt, idx) => (
                <TabsItem key={opt.minutes} index={idx} label={opt.label} />
              ))}
            </Tabs>
          </div>

          {sessionComplete ? (
            <SessionHeroCompleted
              todayMinutes={todayMinutes}
              currentStreak={store.progress.streak.currentStreak}
              sessionXp={sessionXp}
              dailyChallengeDone={dailyChallengeDone}
              nextLessonId={unlocks.nextRecommendedLesson.id}
              presetMinutes={presetMinutes}
              onExtendToDeep={() => handleSelectPreset(15)}
            />
          ) : (
            <SessionHeroActive
              plan={plan}
              doneCount={doneCount}
              activeStepIdx={activeStepIdx}
              presetMinutes={presetMinutes}
            />
          )}

          <SessionRoadmap
            plan={plan}
            completedIds={completedIds}
            savedSteps={savedSteps}
            nextStepIdx={sessionComplete ? -1 : activeStepIdx}
            dailyChallengeDone={dailyChallengeDone}
          />
        </div>

        <ProgressSidebar
          todayMinutes={todayMinutes}
          goalMinutes={store.progress.streak.dailyGoalMinutes}
          xp={store.progress.xp}
          rankTitle={rank.title}
          rankProgressPct={progressPct}
          xpToNext={xpToNext}
          currentStreak={store.progress.streak.currentStreak}
          streakFreezes={store.progress.streak.streakFreezes}
          earnedBadgesCount={earnedBadgesCount}
          totalBadgesCount={badges.length}
          onOpenBadges={() => setBadgesOpen(true)}
        />
      </section>

      <MilestoneBadgesDialog
        open={badgesOpen}
        onOpenChange={setBadgesOpen}
        badges={badges}
      />
    </PageContainer>
  );
}
