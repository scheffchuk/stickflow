import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Drum,
  Flame,
  LogIn,
  Play,
  Shield,
  Timer,
  Trophy,
} from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { AuthDialog } from "@/components/AuthDialog";
import { DrillArtwork, SectionBanner } from "@/components/SectionArt";
import { StudioButton, StudioDialog, StudioProgress } from "@/components/ui/primitives";
import { ALL_CURRICULUM_LESSONS, evaluateUnlocks } from "@/domain/curriculum";
import {
  buildDailyPracticePlan,
  evaluateBadges,
  getDrummerRank,
  type DailyPlanItem,
} from "@/domain/gamification";
import { useStickFlowStore, useTodayYmd } from "@/storage/progressStore";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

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
      return { Icon: BookOpen, color: "#4f46e5" };
    case "/rudiments":
      return { Icon: Drum, color: "#16a34a" };
    case "/drills":
      return { Icon: Timer, color: "#7c3aed" };
    case "/daily":
      return { Icon: CalendarDays, color: "#0d9488" };
  }
}

const noopSubscribe = () => () => {};

function HomePage() {
  const store = useStickFlowStore();
  const [authOpen, setAuthOpen] = useState(false);
  const [badgesOpen, setBadgesOpen] = useState(false);
  const greeting = useSyncExternalStore(noopSubscribe, getGreeting, () => "Welcome back");

  const today = useTodayYmd();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);
  const { rank, progressPct, xpToNext } = getDrummerRank(store.progress.xp);
  const plan = buildDailyPracticePlan(store.progress, unlocks, today);
  const badges = evaluateBadges(store.progress, unlocks);
  const earnedBadges = badges.filter((b) => b.earned);
  const nextPlanItem = plan.find((p) => !p.done) ?? plan[0]!;
  const continueLink = getPlanLink(nextPlanItem);
  const goalPct = Math.min(
    100,
    Math.round((store.progress.streak.todayMinutes / store.progress.streak.dailyGoalMinutes) * 100),
  );

  return (
    <div className="space-y-8">
      <SectionBanner
        tone="home"
        overlap
        title={greeting}
        meta={
          <div className="flex flex-wrap items-center gap-3 text-sm font-bold">
            <span className="inline-flex items-center gap-1.5">
              <Flame className="h-4 w-4" />
              {store.progress.streak.currentStreak}-day streak
            </span>
            <span className="opacity-60">·</span>
            <span>
              {Math.round(store.progress.streak.todayMinutes)} /{" "}
              {store.progress.streak.dailyGoalMinutes} min today
            </span>
            {store.progress.streak.streakFreezes > 0 ? (
              <>
                <span className="opacity-60">·</span>
                <span className="inline-flex items-center gap-1">
                  <Shield className="h-3.5 w-3.5" />
                  {store.progress.streak.streakFreezes} freeze
                  {store.progress.streak.streakFreezes > 1 ? "s" : ""}
                </span>
              </>
            ) : null}
          </div>
        }
      />

      <div className="max-w-6xl mx-auto px-4 md:px-10 -mt-12 relative z-10 space-y-8">
        {/* Primary Floating Row: 10-Minute Practice Plan + Compact Profile/Sync Card */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          <div className="sf-card p-5 md:p-6 lg:col-span-2 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-extrabold text-[var(--sf-text)]">
                  Practice for {store.progress.streak.dailyGoalMinutes} minutes
                </h2>
                <p className="text-xs font-semibold text-[var(--sf-muted)] mt-0.5">
                  {plan.filter((i) => i.done).length} of {plan.length} completed today
                </p>
              </div>
              <Link
                to={continueLink.to}
                search={continueLink.search as never}
                className="no-underline"
              >
                <StudioButton variant="primary" size="md">
                  <Play className="h-4 w-4 fill-current" />
                  Continue
                </StudioButton>
              </Link>
            </div>

            <div className="divide-y divide-[var(--sf-border-subtle)]">
              {plan.map((item) => {
                const { Icon, color } = planIcon(item.route);
                const dest = getPlanLink(item);
                return (
                  <Link
                    key={item.id}
                    to={dest.to}
                    search={dest.search as never}
                    className="flex items-center justify-between gap-3 py-3.5 first:pt-1 last:pb-1 hover:bg-[var(--sf-surface-2)]/70 -mx-2.5 px-2.5 rounded-xl transition no-underline"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className="h-10 w-10 rounded-xl flex items-center justify-center shrink-0"
                        style={{ backgroundColor: `${color}18`, color }}
                      >
                        {item.done ? (
                          <CheckCircle2 className="h-5 w-5" style={{ color: "var(--sf-perfect)" }} />
                        ) : (
                          <Icon className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-extrabold text-[var(--sf-text)] truncate">
                          {item.title}
                        </div>
                        <div className="text-xs font-semibold text-[var(--sf-muted)] truncate">
                          {item.subtitle} · {item.minutes} min
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4.5 w-4.5 text-[var(--sf-muted)] shrink-0" />
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Right Column: Compact Drummer Progress + Calm Sign-In */}
          <div className="space-y-4">
            <div className="sf-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className="h-10 w-10 rounded-xl flex items-center justify-center"
                    style={{
                      backgroundColor: "var(--sf-accent-soft)",
                      color: "var(--sf-accent-text)",
                    }}
                  >
                    <Trophy className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-[var(--sf-text)]">{rank.title}</div>
                    <div className="text-xs font-mono text-[var(--sf-muted)]">
                      {store.progress.xp} XP · {xpToNext} to next
                    </div>
                  </div>
                </div>
              </div>

              <StudioProgress value={progressPct} max={100} label="Drummer rank progress" />

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <div className="sf-card-subtle p-3">
                  <div className="text-xs font-bold text-[var(--sf-muted)]">Curriculum</div>
                  <div className="text-base font-extrabold text-[var(--sf-text)] mt-0.5">
                    {unlocks.masteredLessonIds.size} / {ALL_CURRICULUM_LESSONS.length}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setBadgesOpen(true)}
                  className="sf-card-subtle p-3 text-left hover:bg-[var(--sf-surface-hover)] transition cursor-pointer"
                >
                  <div className="text-xs font-bold text-[var(--sf-muted)] flex items-center justify-between">
                    <span>Badges</span>
                    <Award className="h-3.5 w-3.5" style={{ color: "var(--sf-accent-text)" }} />
                  </div>
                  <div className="text-base font-extrabold text-[var(--sf-text)] mt-0.5">
                    {earnedBadges.length} / {badges.length}
                  </div>
                </button>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs font-bold text-[var(--sf-muted)]">
                  <span>Daily goal</span>
                  <span>{goalPct}%</span>
                </div>
                <StudioProgress value={goalPct} max={100} label="Daily goal minutes" />
              </div>
            </div>

            <div className="sf-card p-5 space-y-3">
              <p className="text-sm font-bold text-[var(--sf-text)] leading-snug">
                Sign in to keep your streaks, medals, and grooves on every device.
              </p>
              <StudioButton
                variant="secondary"
                className="w-full"
                onClick={() => setAuthOpen(true)}
              >
                <LogIn className="h-4 w-4" />
                Sign In
              </StudioButton>
            </div>
          </div>
        </section>

        {/* Glisso-style Illustrated "Keep playing" Tiles */}
        <section className="space-y-3.5">
          <h2 className="text-xl font-extrabold text-[var(--sf-text)]">Keep playing</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {[
              {
                to: "/curriculum" as const,
                title: "Curriculum",
                subtitle: `${unlocks.nextRecommendedLesson.title}`,
                bg: "var(--sf-banner-curriculum)",
                art: "curriculum" as const,
              },
              {
                to: "/drills" as const,
                title: "Sight-Reading",
                subtitle: "8 levels · Snare & Kit",
                bg: "var(--sf-card-crimson)",
                art: "sightreading" as const,
              },
              {
                to: "/rudiments" as const,
                title: "40 Rudiments",
                subtitle: "PAS sticking & medals",
                bg: "var(--sf-card-amber)",
                art: "rudiments" as const,
              },
              {
                to: "/drills" as const,
                search: { tab: "dropout" as const },
                title: "Dropout",
                subtitle: "Internal clock trainer",
                bg: "var(--sf-card-slate)",
                art: "dropout" as const,
              },
              {
                to: "/library" as const,
                title: "Groove Studio",
                subtitle: "Beat grid & MIDI import",
                bg: "var(--sf-banner-library)",
                art: "editor" as const,
              },
            ].map((tile) => (
              <Link
                key={tile.title}
                to={tile.to}
                search={("search" in tile ? tile.search : undefined) as never}
                className="group block no-underline space-y-2"
              >
                <div
                  className="aspect-[4/3] rounded-2xl p-3 overflow-hidden shadow-sm group-hover:-translate-y-0.5 transition duration-150"
                  style={{ backgroundColor: tile.bg }}
                >
                  <DrillArtwork kind={tile.art} />
                </div>
                <div className="px-0.5">
                  <div className="text-sm font-extrabold text-[var(--sf-text)] group-hover:underline truncate">
                    {tile.title}
                  </div>
                  <div className="text-xs font-semibold text-[var(--sf-muted)] truncate">
                    {tile.subtitle}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </div>

      {/* Milestone Badges Dialog (cleanly out of Home's main scroll) */}
      <StudioDialog
        open={badgesOpen}
        onOpenChange={setBadgesOpen}
        title={`Milestone Badges (${earnedBadges.length} / ${badges.length})`}
        description="Earn achievements across timing precision, PAS rudiments, curriculum mastery, and daily consistency."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {badges.map((badge) => (
            <div
              key={badge.id}
              className="rounded-xl border p-3 space-y-1"
              style={{
                backgroundColor: badge.earned ? "var(--sf-accent-soft)" : "var(--sf-surface-2)",
                borderColor: badge.earned ? "var(--sf-accent)" : "var(--sf-border-subtle)",
                opacity: badge.earned ? 1 : 0.72,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-[var(--sf-text)]">{badge.title}</span>
                <Award
                  className="h-4 w-4 shrink-0"
                  style={{ color: badge.earned ? "var(--sf-accent-text)" : "var(--sf-muted)" }}
                />
              </div>
              <p className="text-xs font-medium text-[var(--sf-muted)] leading-snug">
                {badge.description}
              </p>
            </div>
          ))}
        </div>
      </StudioDialog>

      <AuthDialog open={authOpen} onOpenChange={setAuthOpen} />
    </div>
  );
}
