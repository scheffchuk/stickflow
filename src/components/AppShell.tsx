import { Link, useRouterState } from "@tanstack/react-router";
import {
  BookOpen,
  CalendarDays,
  Drum,
  Flame,
  Home,
  LayoutGrid,
  LogIn,
  LogOut,
  Moon,
  Settings,
  Sliders,
  Sun,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AuthDialog } from "@/components/AuthDialog";
import { getDrummerRank } from "@/domain/gamification";
import { authClient, isConvexConfigured } from "@/lib/auth";
import { syncGuestAndPullCloud } from "@/lib/convexSync";
import {
  hydrateLocalStore,
  updatePreferences,
  useStickFlowStore,
} from "@/storage/progressStore";

interface NavItemDef {
  to: "/" | "/daily" | "/curriculum" | "/rudiments" | "/drills" | "/library";
  label: string;
  shortLabel: string;
  icon: typeof Home;
  iconColor: string;
  group: 1 | 2;
}

interface SignedInUser {
  name?: string | null;
  email?: string | null;
}

const NAV_ITEMS: readonly NavItemDef[] = [
  { to: "/", label: "Home", shortLabel: "Home", icon: Home, iconColor: "#eab308", group: 1 },
  { to: "/daily", label: "Daily", shortLabel: "Daily", icon: CalendarDays, iconColor: "#0d9488", group: 1 },
  { to: "/curriculum", label: "Curriculum", shortLabel: "Learn", icon: BookOpen, iconColor: "#4f46e5", group: 2 },
  { to: "/rudiments", label: "Rudiments", shortLabel: "Rudiments", icon: Drum, iconColor: "#16a34a", group: 2 },
  { to: "/drills", label: "Drills", shortLabel: "Drills", icon: Sliders, iconColor: "#7c3aed", group: 2 },
  { to: "/library", label: "Groove Studio", shortLabel: "Studio", icon: LayoutGrid, iconColor: "#ea580c", group: 2 },
];

const GROUP_1_ITEMS = NAV_ITEMS.filter((i) => i.group === 1);
const GROUP_2_ITEMS = NAV_ITEMS.filter((i) => i.group === 2);
const MOBILE_TABS = NAV_ITEMS.slice(0, 5);

function isNavActive(to: NavItemDef["to"], pathname: string): boolean {
  return to === "/" ? pathname === "/" : pathname.startsWith(to);
}

function SidebarNavGroup({ items, pathname }: { items: readonly NavItemDef[]; pathname: string }) {
  return (
    <>
      {items.map((item) => {
        const Icon = item.icon;
        const active = isNavActive(item.to, pathname);
        return (
          <Link
            key={item.to}
            to={item.to}
            className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-[15px] font-bold transition no-underline ${
              active
                ? "bg-[var(--sf-surface-2)] text-[var(--sf-text)]"
                : "text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)]/65"
            }`}
          >
            <Icon className="h-5 w-5 shrink-0" style={{ color: item.iconColor }} />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </>
  );
}

function DesktopSidebar({
  pathname,
  theme,
  signedInUser,
  displayName,
  initial,
  rankTitle,
  currentStreak,
  onOpenAuth,
  onSignOut,
  onToggleTheme,
}: {
  pathname: string;
  theme: "light" | "dark";
  signedInUser: SignedInUser | null;
  displayName: string;
  initial: string;
  rankTitle: string;
  currentStreak: number;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onToggleTheme: () => void;
}) {
  return (
    <aside className="hidden md:flex md:w-[200px] md:shrink-0 md:flex-col sticky top-0 h-dvh bg-[var(--sf-rail)] border-r border-[var(--sf-border-subtle)] px-3 py-5 justify-between">
      <div className="space-y-5">
        <Link to="/" className="flex items-center gap-2 px-2.5 no-underline select-none">
          <svg viewBox="0 0 32 32" aria-hidden="true" className="h-7 w-7 shrink-0">
            <circle cx="16" cy="18" r="10" fill="var(--sf-accent)" />
            <ellipse cx="16" cy="15" rx="9" ry="4.5" fill="var(--sf-surface)" opacity="0.9" />
            <line x1="6" y1="6" x2="18" y2="15" stroke="var(--sf-text)" strokeWidth="2.6" strokeLinecap="round" />
            <line x1="26" y1="6" x2="14" y2="15" stroke="var(--sf-text)" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
          <span className="sf-wordmark text-[24px] leading-none">stickflow</span>
        </Link>

        <nav className="flex flex-col gap-0.5" aria-label="Primary navigation">
          <SidebarNavGroup items={GROUP_1_ITEMS} pathname={pathname} />
          <div className="my-2.5 mx-4 h-px bg-[var(--sf-border-subtle)]" />
          <SidebarNavGroup items={GROUP_2_ITEMS} pathname={pathname} />
        </nav>
      </div>

      <div className="space-y-2.5">
        <button
          type="button"
          onClick={signedInUser ? onSignOut : onOpenAuth}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-bold text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)] transition cursor-pointer"
        >
          {signedInUser ? (
            <LogOut className="h-4.5 w-4.5 shrink-0" />
          ) : (
            <LogIn className="h-4.5 w-4.5 shrink-0" />
          )}
          <span>{signedInUser ? "Sign Out" : "Sign In"}</span>
        </button>

        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            aria-label={theme === "dark" ? "Switch to Light Sheet-Music theme" : "Switch to Dark Studio theme"}
            title={theme === "dark" ? "Light Sheet-Music" : "Dark Studio"}
            onClick={onToggleTheme}
            className="h-9 w-9 rounded-full flex items-center justify-center text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)] transition cursor-pointer"
          >
            {theme === "dark" ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
          </button>
          <Link
            to="/settings"
            aria-label="Settings"
            title="Settings"
            className={`h-9 w-9 rounded-full flex items-center justify-center transition ${
              pathname.startsWith("/settings")
                ? "bg-[var(--sf-surface-2)] text-[var(--sf-text)]"
                : "text-[var(--sf-muted)] hover:text-[var(--sf-text)] hover:bg-[var(--sf-surface-2)]"
            }`}
          >
            <Settings className="h-4.5 w-4.5" />
          </Link>
        </div>

        <div className="mx-2 h-px bg-[var(--sf-border-subtle)]" />

        <button
          type="button"
          onClick={onOpenAuth}
          className="w-full flex items-center justify-between gap-2 px-2 py-2 rounded-xl hover:bg-[var(--sf-surface-2)] transition cursor-pointer text-left"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-full bg-[var(--sf-text)] text-[var(--sf-surface)] flex items-center justify-center text-xs font-extrabold shrink-0">
              {initial}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-[var(--sf-text)] truncate leading-tight">
                {displayName}
              </div>
              <div className="text-xs text-[var(--sf-muted)] truncate leading-tight">
                {signedInUser ? "Cloud synced" : rankTitle}
              </div>
            </div>
          </div>
          <span
            className="inline-flex items-center gap-0.5 text-xs font-extrabold shrink-0"
            style={{ color: "var(--sf-streak)" }}
          >
            <Flame className="h-3.5 w-3.5" />
            {currentStreak}
          </span>
        </button>
      </div>
    </aside>
  );
}

function MobileHeader({
  pathname,
  theme,
  signedInUser,
  initial,
  currentStreak,
  onOpenAuth,
  onToggleTheme,
}: {
  pathname: string;
  theme: "light" | "dark";
  signedInUser: SignedInUser | null;
  initial: string;
  currentStreak: number;
  onOpenAuth: () => void;
  onToggleTheme: () => void;
}) {
  return (
    <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-2.5 border-b border-[var(--sf-border-subtle)] bg-[var(--sf-rail)]">
      <Link to="/" className="flex items-center gap-2 no-underline">
        <span className="sf-wordmark text-xl leading-none">stickflow</span>
      </Link>
      <div className="flex items-center gap-1.5">
        <span
          className="inline-flex items-center gap-1 text-xs font-extrabold px-2 py-1 rounded-full bg-[var(--sf-surface-2)]"
          style={{ color: "var(--sf-streak)" }}
        >
          <Flame className="h-3.5 w-3.5" />
          {currentStreak}
        </span>
        <Link
          to="/library"
          aria-label="Groove Studio"
          title="Groove Studio"
          className={`h-8 w-8 rounded-full flex items-center justify-center transition ${
            pathname.startsWith("/library")
              ? "bg-[var(--sf-surface-2)] text-[var(--sf-text)]"
              : "text-[var(--sf-muted)] hover:bg-[var(--sf-surface-2)]"
          }`}
        >
          <LayoutGrid className="h-4 w-4" />
        </Link>
        <button
          type="button"
          aria-label="Toggle theme"
          onClick={onToggleTheme}
          className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--sf-muted)] hover:bg-[var(--sf-surface-2)] cursor-pointer"
        >
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
        <Link
          to="/settings"
          aria-label="Settings"
          className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--sf-muted)] hover:bg-[var(--sf-surface-2)]"
        >
          <Settings className="h-4 w-4" />
        </Link>
        <button
          type="button"
          aria-label={signedInUser ? "Account" : "Sign In"}
          onClick={onOpenAuth}
          className="h-8 w-8 rounded-full bg-[var(--sf-text)] text-[var(--sf-surface)] flex items-center justify-center text-xs font-extrabold cursor-pointer"
        >
          {initial}
        </button>
      </div>
    </header>
  );
}

function MobileTabBar({ pathname }: { pathname: string }) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-5 border-t border-[var(--sf-border-subtle)] bg-[var(--sf-rail)] px-1 py-1.5"
    >
      {MOBILE_TABS.map((item) => {
        const Icon = item.icon;
        const active = isNavActive(item.to, pathname);
        return (
          <Link
            key={item.to}
            to={item.to}
            className={`flex flex-col items-center justify-center py-1 rounded-xl text-xs font-bold no-underline transition ${
              active ? "text-[var(--sf-text)] bg-[var(--sf-surface-2)]" : "text-[var(--sf-muted)]"
            }`}
          >
            <Icon
              className="h-4.5 w-4.5 mb-0.5"
              style={{ color: active ? item.iconColor : undefined }}
            />
            <span>{item.shortLabel}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const store = useStickFlowStore();
  const [authOpen, setAuthOpen] = useState(false);
  const [signedInUser, setSignedInUser] = useState<SignedInUser | null>(null);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const refreshSession = () => {
    if (!isConvexConfigured()) return;
    void authClient
      .getSession()
      .then((res) => {
        const user = (res as { data?: { user?: SignedInUser } } | null)?.data?.user;
        setSignedInUser(user ?? null);
      })
      .catch(() => setSignedInUser(null));
  };

  useEffect(() => {
    hydrateLocalStore();
    if (isConvexConfigured()) {
      refreshSession();
      void syncGuestAndPullCloud().catch(() => undefined);
    }
  }, []);

  const handleSignOut = () => {
    void authClient.signOut().finally(() => setSignedInUser(null));
  };

  const { rank } = getDrummerRank(store.progress.xp);
  const theme = store.preferences.theme;
  const isPlayRoute = pathname.startsWith("/play");
  const displayName = signedInUser?.name || store.preferences.displayName;
  const initial = (displayName.trim()[0] ?? "G").toUpperCase();
  const toggleTheme = () => updatePreferences({ theme: theme === "dark" ? "light" : "dark" });

  return (
    <div className="min-h-dvh flex flex-col md:flex-row bg-[var(--sf-bg)] text-[var(--sf-text)]">
      <DesktopSidebar
        pathname={pathname}
        theme={theme}
        signedInUser={signedInUser}
        displayName={displayName}
        initial={initial}
        rankTitle={rank.title}
        currentStreak={store.progress.streak.currentStreak}
        onOpenAuth={() => setAuthOpen(true)}
        onSignOut={handleSignOut}
        onToggleTheme={toggleTheme}
      />

      {!isPlayRoute ? (
        <MobileHeader
          pathname={pathname}
          theme={theme}
          signedInUser={signedInUser}
          initial={initial}
          currentStreak={store.progress.streak.currentStreak}
          onOpenAuth={() => setAuthOpen(true)}
          onToggleTheme={toggleTheme}
        />
      ) : null}

      <main className={`flex-1 min-w-0 ${isPlayRoute ? "" : "pb-20 md:pb-10"}`}>
        {children}
      </main>

      {!isPlayRoute ? <MobileTabBar pathname={pathname} /> : null}

      <AuthDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        signedInUser={signedInUser}
        onAuthChange={refreshSession}
      />
    </div>
  );
}
