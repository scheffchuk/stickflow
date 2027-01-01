import { Link, useRouterState } from "@tanstack/react-router";
import {
  BookOpen,
  CalendarDays,
  Cloud,
  Drum,
  Flame,
  Home,
  Library,
  Moon,
  Settings,
  Sliders,
  Sun,
  Trophy,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AuthDialog } from "@/components/AuthDialog";
import { StudioButton, StudioProgress } from "@/components/ui/primitives";
import { getDrummerRank } from "@/domain/gamification";
import { isConvexConfigured } from "@/lib/auth";
import { syncGuestAndPullCloud } from "@/lib/convexSync";
import {
  hydrateLocalStore,
  updatePreferences,
  useStickFlowStore,
} from "@/storage/progressStore";

const NAV_ITEMS = [
  { to: "/", label: "Home", shortLabel: "Home", icon: Home },
  { to: "/curriculum", label: "Curriculum", shortLabel: "Learn", icon: BookOpen },
  { to: "/rudiments", label: "40 Rudiments", shortLabel: "Rudiments", icon: Drum },
  { to: "/drills", label: "Drills", shortLabel: "Drills", icon: Sliders },
  { to: "/daily", label: "Daily", shortLabel: "Daily", icon: CalendarDays },
  { to: "/library", label: "Editor & Import", shortLabel: "Editor", icon: Library },
  { to: "/settings", label: "Settings", shortLabel: "Settings", icon: Settings },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const store = useStickFlowStore();
  const [authOpen, setAuthOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    hydrateLocalStore();
    if (isConvexConfigured()) {
      void syncGuestAndPullCloud().catch(() => undefined);
    }
  }, []);

  const { rank, progressPct } = getDrummerRank(store.progress.xp);
  const theme = store.preferences.theme;

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[var(--sf-bg)] text-[var(--sf-text)]">
      <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col border-r border-[var(--sf-border)] bg-[var(--sf-surface)] p-4 gap-5">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 no-underline text-[var(--sf-text)]">
            <div className="h-9 w-9 rounded-xl bg-[var(--sf-accent)] text-[var(--sf-accent-ink)] flex items-center justify-center font-black shadow">
              <Drum className="h-5 w-5" />
            </div>
            <div>
              <div className="font-black tracking-tight text-base leading-none">StickFlow</div>
              <div className="text-[11px] text-[var(--sf-muted)] mt-0.5">Drum Mastery Lab</div>
            </div>
          </Link>
        </div>

        <div className="sf-card-elevated p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--sf-text)] flex items-center gap-1">
              <Trophy className="h-3.5 w-3.5 text-[var(--sf-accent)]" />
              {rank.title}
            </span>
            <span className="font-mono text-[11px] text-[var(--sf-muted)]">
              {store.progress.xp} XP
            </span>
          </div>
          <StudioProgress value={progressPct} max={100} label="Drummer rank progress" />
          <div className="flex items-center justify-between text-[11px] text-[var(--sf-muted)]">
            <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
              <Flame className="h-3 w-3" /> {store.progress.streak.currentStreak}d streak
            </span>
            <span>
              {Math.round(store.progress.streak.todayMinutes)}/{store.progress.streak.dailyGoalMinutes}m
            </span>
          </div>
        </div>

        <nav className="flex flex-col gap-1 flex-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition no-underline ${
                  active
                    ? "bg-[var(--sf-accent)]/15 text-[var(--sf-accent)] border border-[var(--sf-accent)]/40"
                    : "text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)] border border-transparent"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="space-y-2 pt-3 border-t border-[var(--sf-border)]">
          <StudioButton
            variant="secondary"
            size="sm"
            className="w-full justify-between"
            onClick={() => updatePreferences({ theme: theme === "dark" ? "light" : "dark" })}
          >
            <span className="inline-flex items-center gap-2">
              {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {theme === "dark" ? "Light Sheet" : "Dark Studio"}
            </span>
          </StudioButton>
          <StudioButton
            variant="primary"
            size="sm"
            className="w-full"
            onClick={() => setAuthOpen(true)}
          >
            <Cloud className="h-3.5 w-3.5" />
            Google Cloud Sync
          </StudioButton>
        </div>
      </aside>

      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 border-b border-[var(--sf-border)] bg-[var(--sf-surface)]">
        <Link to="/" className="flex items-center gap-2 no-underline text-[var(--sf-text)]">
          <div className="h-7 w-7 rounded-lg bg-[var(--sf-accent)] text-[var(--sf-accent-ink)] flex items-center justify-center">
            <Drum className="h-4 w-4" />
          </div>
          <span className="font-black text-sm">StickFlow</span>
        </Link>
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-mono text-amber-400 inline-flex items-center gap-1 mr-1">
            <Flame className="h-3.5 w-3.5" /> {store.progress.streak.currentStreak}d
          </span>
          <Link
            to="/library"
            aria-label="Editor and Import"
            className="p-1.5 rounded-lg text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)]"
          >
            <Library className="h-4 w-4" />
          </Link>
          <Link
            to="/settings"
            aria-label="Settings"
            className="p-1.5 rounded-lg text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)]"
          >
            <Settings className="h-4 w-4" />
          </Link>
          <StudioButton
            size="sm"
            variant="ghost"
            aria-label="Toggle theme"
            onClick={() => updatePreferences({ theme: theme === "dark" ? "light" : "dark" })}
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </StudioButton>
          <StudioButton size="sm" variant="primary" onClick={() => setAuthOpen(true)}>
            Sync
          </StudioButton>
        </div>
      </header>

      <main className="flex-1 min-w-0 p-4 md:p-7 pb-24 md:pb-8 max-w-6xl w-full mx-auto">
        {children}
      </main>

      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-5 border-t border-[var(--sf-border)] bg-[var(--sf-surface)] px-1 py-1.5"
      >
        {NAV_ITEMS.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = item.to === "/" ? pathname === "/" : pathname.startsWith(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`flex flex-col items-center justify-center py-1 rounded-lg text-[10px] font-medium no-underline ${
                active ? "text-[var(--sf-accent)]" : "text-[var(--sf-muted)]"
              }`}
            >
              <Icon className="h-4 w-4 mb-0.5" />
              {item.shortLabel}
            </Link>
          );
        })}
      </nav>

      <AuthDialog open={authOpen} onOpenChange={setAuthOpen} />
    </div>
  );
}
