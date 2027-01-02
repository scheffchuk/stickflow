import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  Award,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  Drum,
  Play,
  Timer,
} from "lucide-react";
import { useState } from "react";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardFooter,
  CardGroup,
  CardHeader,
  CardMedia,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProgressBar } from "@/components/ui/progress";
import { Tooltip } from "@/components/ui/tooltip";
import { evaluateUnlocks } from "@/domain/curriculum";
import {
  buildDailyPracticePlan,
  evaluateBadges,
  getDrummerRank,
  type DailyPlanItem,
} from "@/domain/gamification";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import { useStickFlowStore, useTodayYmd } from "@/storage/progressStore";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function getPlanLink(item: DailyPlanItem) {
  switch (item.route) {
    case "/curriculum":
      return {
        to: "/play" as const,
        search: { kind: "lesson" as const, id: item.targetId, returnTo: "/" },
      };
    case "/rudiments":
      return {
        to: "/play" as const,
        search: { kind: "rudiment" as const, id: item.targetId, returnTo: "/" },
      };
    case "/drills":
      return {
        to: "/drills" as const,
        search: { tab: "dropout" as const },
      };
    case "/daily":
      return {
        to: "/play" as const,
        search: { kind: "daily" as const, returnTo: "/" },
      };
  }
}

function planIcon(route: DailyPlanItem["route"]) {
  switch (route) {
    case "/curriculum":
      return BookOpen;
    case "/rudiments":
      return Drum;
    case "/drills":
      return Timer;
    case "/daily":
      return CalendarDays;
  }
}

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
              <p className={cn(typeClass("caption"), "text-muted-foreground")}>
                {badge.description}
              </p>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function HomePage() {
  const store = useStickFlowStore();
  const navigate = useNavigate();
  const [badgesOpen, setBadgesOpen] = useState(false);

  const today = useTodayYmd();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);
  const { rank, progressPct, xpToNext } = getDrummerRank(store.progress.xp);
  const plan = buildDailyPracticePlan(store.progress, unlocks, today);
  const badges = evaluateBadges(store.progress, unlocks);
  const earnedBadgesCount = badges.filter((b) => b.earned).length;
  const nextPlanItem = plan.find((p) => !p.done) ?? plan[0]!;
  const continueLink = getPlanLink(nextPlanItem);
  const goalMinutes = store.progress.streak.dailyGoalMinutes;
  const todayMinutes = Math.round(store.progress.streak.todayMinutes);
  const goalPct = Math.min(100, Math.round((todayMinutes / goalMinutes) * 100));

  const quickDestinations: readonly {
    to: "/routines" | "/curriculum" | "/drills" | "/rudiments" | "/library";
    search?: { tab: "dropout" };
    title: string;
  }[] = [
    { to: "/routines", title: "Routines" },
    { to: "/curriculum", title: "Curriculum" },
    { to: "/drills", title: "Sight-reading" },
    { to: "/rudiments", title: "Rudiments" },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Practice"
        actions={
          <Button
            variant="primary"
            leadingIcon={Play}
            render={<Link to={continueLink.to} search={continueLink.search as never} />}
            nativeButton={false}
          >
            Continue practice
          </Button>
        }
      />

      <section className="grid grid-cols-1 items-start gap-8 lg:grid-cols-3">
        <div className="flex flex-col gap-3 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <h2
              className={cn(typeClass("title"), "text-foreground")}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              Today&apos;s plan
            </h2>
            <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
              {plan.filter((i) => i.done).length} of {plan.length} completed
            </span>
          </div>

          <CardGroup orientation="inline" border="outlined">
            {plan.map((item) => {
              const Icon = item.done ? Check : planIcon(item.route);
              const dest = getPlanLink(item);
              return (
                <Card
                  key={item.id}
                  label={item.title}
                  onClick={() => void navigate({ to: dest.to, search: dest.search as never })}
                >
                  <CardMedia icon={Icon} accent={item.done} />
                  <CardHeader>
                    <CardTitle>{item.title}</CardTitle>
                  </CardHeader>
                  <CardFooter className="gap-3">
                    <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
                      {item.minutes} min
                    </span>
                    <ChevronRight
                      size={16}
                      strokeWidth={1.5}
                      className="shrink-0 text-muted-foreground"
                    />
                  </CardFooter>
                </Card>
              );
            })}
          </CardGroup>
        </div>

        <div className="flex flex-col gap-5">
          <h2
            className={cn(typeClass("title"), "text-foreground")}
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
                <span className={cn(typeClass("body"), "text-foreground")}>{rank.title}</span>
                <Tooltip content={`${xpToNext} XP to next rank`} side="top">
                  <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
                    {store.progress.xp} XP
                  </span>
                </Tooltip>
              </div>
              <ProgressBar value={progressPct} max={100} label="Drummer rank progress" />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className={cn(typeClass("body"), "text-muted-foreground")}>Streak</span>
              <div className="flex items-center gap-2">
                <span className={cn(typeClass("body"), "tabular-nums text-foreground")}>
                  {store.progress.streak.currentStreak} days
                </span>
                {store.progress.streak.streakFreezes > 0 ? (
                  <Tooltip
                    content="A streak freeze protects your streak if you miss one day."
                    side="top"
                  >
                    <Badge color="cyan" variant="solid" size="compact">
                      <span className="tabular-nums">
                        {store.progress.streak.streakFreezes} freeze
                        {store.progress.streak.streakFreezes > 1 ? "s" : ""}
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
                onClick={() => setBadgesOpen(true)}
              >
                Milestones ({earnedBadgesCount}/{badges.length})
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2
          className={cn(typeClass("title"), "text-foreground")}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          More practice
        </h2>
        <CardGroup
          orientation="inline"
          columns={4}
          separated
          border="outlined"
          className="!grid-cols-1 sm:!grid-cols-2 lg:!grid-cols-4"
        >
          {quickDestinations.map((tile) => (
            <Card
              key={tile.title}
              label={tile.title}
              onClick={() => void navigate({ to: tile.to, search: tile.search as never })}
            >
              <CardHeader>
                <CardTitle>{tile.title}</CardTitle>
              </CardHeader>
              <CardFooter>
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

      <MilestoneBadgesDialog
        open={badgesOpen}
        onOpenChange={setBadgesOpen}
        badges={badges}
      />
    </PageContainer>
  );
}
