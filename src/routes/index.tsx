import { Link, createFileRoute } from "@tanstack/react-router";
import {
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Drum,
  Flame,
  Shield,
  Sliders,
  Sparkles,
  Trophy,
} from "lucide-react";
import { StudioButton, StudioProgress } from "@/components/ui/primitives";
import { evaluateUnlocks } from "@/domain/curriculum";
import {
  buildDailyPracticePlan,
  evaluateBadges,
  getDrummerRank,
} from "@/domain/gamification";
import { todayYmd, useStickFlowStore } from "@/storage/progressStore";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  const store = useStickFlowStore();
  const today = todayYmd();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);
  const { rank, progressPct, xpToNext } = getDrummerRank(store.progress.xp);
  const plan = buildDailyPracticePlan(store.progress, unlocks, today);
  const badges = evaluateBadges(store.progress, unlocks);
  const earnedBadges = badges.filter((b) => b.earned);
  const goalPct = Math.min(
    100,
    Math.round((store.progress.streak.todayMinutes / store.progress.streak.dailyGoalMinutes) * 100),
  );

  return (
    <div className="space-y-6">
      <section className="sf-card p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sf-accent)]/15 border border-[var(--sf-accent)]/40 px-3 py-1 text-xs font-semibold text-[var(--sf-accent)]">
            <Sparkles className="h-3.5 w-3.5" />
            Real Scrolling Notation · Instant Timing Feedback
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[var(--sf-text)]">
            Welcome back, {store.preferences.displayName}
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            Build rock-solid internal time, all 40 PAS rudiments, and full 4-limb drum kit fluency
            through short, scored daily practice.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <Link to="/curriculum" className="no-underline">
            <StudioButton variant="primary" size="lg">
              <BookOpen className="h-4 w-4" />
              Continue Curriculum
            </StudioButton>
          </Link>
          <Link to="/daily" className="no-underline">
            <StudioButton variant="secondary" size="lg">
              <CalendarDays className="h-4 w-4" />
              Daily Challenge
            </StudioButton>
          </Link>
        </div>
      </section>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="sf-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--sf-muted)]">
            <span>Drummer Rank</span>
            <Trophy className="h-4 w-4 text-[var(--sf-accent)]" />
          </div>
          <div className="text-xl font-black text-[var(--sf-text)]">{rank.title}</div>
          <StudioProgress value={progressPct} max={100} label="Rank XP progress" />
          <div className="text-[11px] font-mono text-[var(--sf-muted)]">
            {store.progress.xp} XP · {xpToNext} XP to next rank
          </div>
        </div>

        <div className="sf-card p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-[var(--sf-muted)]">
            <span>Daily Practice Goal</span>
            <Flame className="h-4 w-4 text-amber-400" />
          </div>
          <div className="text-xl font-black text-[var(--sf-text)]">
            {store.progress.streak.currentStreak} Day Streak
          </div>
          <StudioProgress value={goalPct} max={100} label="Daily goal minutes" />
          <div className="flex items-center justify-between text-[11px] text-[var(--sf-muted)]">
            <span>
              {Math.round(store.progress.streak.todayMinutes)} / {store.progress.streak.dailyGoalMinutes} min today
            </span>
            <span className="inline-flex items-center gap-1 text-sky-400">
              <Shield className="h-3 w-3" /> {store.progress.streak.streakFreezes} freezes
            </span>
          </div>
        </div>

        <div className="sf-card p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--sf-muted)]">
            <span>Curriculum Mastery</span>
            <BookOpen className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="text-xl font-black text-[var(--sf-text)]">
            {unlocks.masteredLessonIds.size} / 18 Lessons
          </div>
          <p className="text-xs text-[var(--sf-muted)]">
            Next up: <span className="text-[var(--sf-text)] font-medium">{unlocks.nextRecommendedLesson.title}</span>
          </p>
        </div>

        <div className="sf-card p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--sf-muted)]">
            <span>Badges &amp; Takes</span>
            <Award className="h-4 w-4 text-purple-400" />
          </div>
          <div className="text-xl font-black text-[var(--sf-text)]">
            {earnedBadges.length} / {badges.length} Badges
          </div>
          <p className="text-xs text-[var(--sf-muted)] font-mono">
            {store.progress.totalTakes} takes · {store.progress.sGradeTakes} S-grades
          </p>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="sf-card p-5 lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-[var(--sf-text)]">
                Today&apos;s 10-Minute Practice Plan
              </h2>
              <p className="text-xs text-[var(--sf-muted)]">
                Balanced across kit curriculum, rudiment speed, internal clock, and daily sight-reading.
              </p>
            </div>
            <span className="text-xs font-mono text-[var(--sf-muted)]">
              {plan.filter((i) => i.done).length}/{plan.length} done
            </span>
          </div>

          <div className="space-y-2.5">
            {plan.map((item) => (
              <Link
                key={item.id}
                to={item.route}
                className="sf-card-elevated flex items-center justify-between gap-3 p-3.5 hover:border-[var(--sf-accent)]/60 transition no-underline"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <CheckCircle2
                    className={`h-5 w-5 shrink-0 ${
                      item.done ? "text-emerald-400" : "text-[var(--sf-muted)]/50"
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--sf-text)] truncate">
                      {item.title}
                    </div>
                    <div className="text-xs text-[var(--sf-muted)] truncate">{item.subtitle}</div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-mono text-[var(--sf-muted)]">{item.minutes}m</span>
                  <ChevronRight className="h-4 w-4 text-[var(--sf-muted)]" />
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="sf-card p-5 space-y-3">
          <h2 className="text-lg font-bold text-[var(--sf-text)]">Quick Practice Modes</h2>
          <div className="grid grid-cols-1 gap-2.5">
            {[
              {
                to: "/rudiments" as const,
                title: "40 PAS Drum Rudiments",
                desc: "Rolls, paradiddles, flams & drags with BPM medals",
                icon: Drum,
              },
              {
                to: "/drills" as const,
                title: "Sight-Reading, Dropout, Parrot & Polyrhythms",
                desc: "8-level generator, silent-bar drift plot & ear echoes",
                icon: Sliders,
              },
              {
                to: "/library" as const,
                title: "Groove Grid Editor & MIDI / MusicXML Import",
                desc: "Write custom kit beats or import real transcriptions",
                icon: BookOpen,
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <Link
                  key={card.to}
                  to={card.to}
                  className="sf-card-elevated p-3.5 flex items-start gap-3 hover:border-[var(--sf-accent)]/60 transition no-underline"
                >
                  <div className="h-8 w-8 rounded-lg bg-[var(--sf-accent)]/15 text-[var(--sf-accent)] flex items-center justify-center shrink-0">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[var(--sf-text)]">{card.title}</div>
                    <div className="text-xs text-[var(--sf-muted)] mt-0.5">{card.desc}</div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <section className="sf-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[var(--sf-text)]">Milestone Badges</h2>
            <p className="text-xs text-[var(--sf-muted)]">
              25 real drumming achievements across timing, rudiments, kit curriculum, and consistency.
            </p>
          </div>
          <span className="text-xs font-mono text-[var(--sf-accent)] font-semibold">
            {earnedBadges.length} / {badges.length} unlocked
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {badges.map((badge) => (
            <div
              key={badge.id}
              className={`rounded-xl border p-3 space-y-1 transition ${
                badge.earned
                  ? "bg-[var(--sf-accent)]/10 border-[var(--sf-accent)]/50"
                  : "bg-[var(--sf-surface-2)]/60 border-[var(--sf-border)] opacity-60"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-[var(--sf-text)] truncate">
                  {badge.title}
                </span>
                <Award
                  className={`h-3.5 w-3.5 shrink-0 ${
                    badge.earned ? "text-[var(--sf-accent)]" : "text-[var(--sf-muted)]"
                  }`}
                />
              </div>
              <p className="text-[11px] text-[var(--sf-muted)] leading-snug">{badge.description}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
