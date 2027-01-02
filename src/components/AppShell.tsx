import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  BookOpen,
  CalendarDays,
  Drum,
  Home,
  LayoutGrid,
  ListChecks,
  LogIn,
  LogOut,
  Sliders,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AuthDialog } from "@/components/AuthDialog";
import { SidebarInsetTopbar } from "@/components/sidebar-app/inset-topbar";
import { SidebarUserFooter } from "@/components/sidebar-app/user-footer";
import { setThemePreference, useResolvedTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { MenuItem } from "@/components/ui/menu-item";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipGroup } from "@/components/ui/tooltip";
import { authClient, isConvexConfigured } from "@/lib/auth";
import { syncGuestAndPullCloud } from "@/lib/convexSync";
import { fontWeights } from "@/lib/font-weight";
import { useIcons } from "@/lib/icon-context";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import { hydrateLocalStore, useStickFlowStore } from "@/storage/progressStore";

interface NavItemDef {
  to: "/" | "/routines" | "/daily" | "/curriculum" | "/rudiments" | "/drills" | "/library";
  label: string;
  mobileLabel?: string;
  icon: typeof Home;
  group: "practice" | "library";
}

interface SignedInUser {
  name?: string | null;
  email?: string | null;
}

const NAV_ITEMS: readonly NavItemDef[] = [
  { to: "/", label: "Today", icon: Home, group: "practice" },
  { to: "/daily", label: "Daily Challenge", mobileLabel: "Daily", icon: CalendarDays, group: "practice" },
  { to: "/curriculum", label: "Curriculum", icon: BookOpen, group: "library" },
  { to: "/rudiments", label: "Rudiments", icon: Drum, group: "library" },
  { to: "/drills", label: "Drills", icon: Sliders, group: "library" },
  { to: "/routines", label: "Routines", icon: ListChecks, group: "library" },
  { to: "/library", label: "Groove Studio", icon: LayoutGrid, group: "library" },
];

const PRACTICE_ITEMS = NAV_ITEMS.filter((i) => i.group === "practice");
const LIBRARY_ITEMS = NAV_ITEMS.filter((i) => i.group === "library");
const MOBILE_TABS = [
  NAV_ITEMS[0]!,
  NAV_ITEMS[2]!,
  NAV_ITEMS[3]!,
  NAV_ITEMS[4]!,
  NAV_ITEMS[1]!,
] as const;

function isNavActive(to: NavItemDef["to"], pathname: string): boolean {
  return to === "/" ? pathname === "/" : pathname.startsWith(to);
}

function getRouteLabel(pathname: string): string {
  if (pathname === "/") return "Today";
  if (pathname.startsWith("/routines")) return "Routines";
  if (pathname.startsWith("/daily")) return "Daily Challenge";
  if (pathname.startsWith("/curriculum")) return "Curriculum";
  if (pathname.startsWith("/rudiments")) return "Rudiments";
  if (pathname.startsWith("/drills")) return "Drills";
  if (pathname.startsWith("/library")) return "Groove Studio";
  if (pathname.startsWith("/settings")) return "Settings";
  return "StickFlow";
}

function BrandMark() {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true" className="size-6 shrink-0">
      <rect
        x="2"
        y="2"
        width="24"
        height="24"
        rx="7"
        fill="color-mix(in oklab, var(--fluid-accent) 16%, transparent)"
      />
      <circle cx="14" cy="16.5" r="6.5" fill="var(--fluid-accent)" />
      <ellipse cx="14" cy="14.5" rx="5.5" ry="2.6" fill="var(--background)" opacity="0.92" />
      <line
        x1="6.5"
        y1="7"
        x2="15.5"
        y2="14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <line
        x1="21.5"
        y1="7"
        x2="12.5"
        y2="14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function StickFlowSidebar({
  pathname,
  signedInUser,
  displayName,
  initial,
  onOpenAuth,
  onSignOut,
}: {
  pathname: string;
  signedInUser: SignedInUser | null;
  displayName: string;
  initial: string;
  onOpenAuth: () => void;
  onSignOut: () => void;
}) {
  const navigate = useNavigate();
  const icons = useIcons();
  const shape = useShape();
  const SettingsIcon = icons.settings;
  const UserIcon = icons.user;

  return (
    <Sidebar variant="inset" side="left">
      <SidebarHeader>
        <Link
          to="/"
          className={cn(
            "flex items-center gap-2.5 px-2.5 py-2 text-foreground no-underline transition-colors duration-80 hover:bg-hover",
            shape.bg,
          )}
        >
          <BrandMark />
          <span
            className={cn(typeClass("title"), "leading-none text-foreground")}
            style={{ fontVariationSettings: fontWeights.bold }}
          >
            StickFlow
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Practice</SidebarGroupLabel>
          <SidebarMenu aria-label="Practice navigation">
            {PRACTICE_ITEMS.map((item) => {
              const active = isNavActive(item.to, pathname);
              return (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    icon={item.icon}
                    isActive={active}
                    render={
                      <Link to={item.to} aria-current={active ? "page" : undefined} />
                    }
                  >
                    {item.label}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Library</SidebarGroupLabel>
          <SidebarMenu aria-label="Library navigation">
            {LIBRARY_ITEMS.map((item) => {
              const active = isNavActive(item.to, pathname);
              return (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    icon={item.icon}
                    isActive={active}
                    render={
                      <Link to={item.to} aria-current={active ? "page" : undefined} />
                    }
                  >
                    {item.label}
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <div className="flex items-center gap-1 pr-1.5">
          <SidebarUserFooter
            name={displayName}
            avatar={
              <span className="flex size-5 items-center justify-center rounded-full bg-foreground text-[10px] text-background">
                {initial}
              </span>
            }
            className="min-w-0 flex-1"
            menu={
              <>
                <MenuItem
                  index={0}
                  icon={signedInUser ? UserIcon : LogIn}
                  label={signedInUser ? "Account" : "Sign in"}
                  onSelect={onOpenAuth}
                />
                <MenuItem
                  index={1}
                  icon={SettingsIcon}
                  label="Settings"
                  onSelect={() => void navigate({ to: "/settings" })}
                />
                {signedInUser ? (
                  <MenuItem
                    index={2}
                    icon={LogOut}
                    label="Sign out"
                    onSelect={onSignOut}
                  />
                ) : null}
              </>
            }
          />

          <Tooltip content="Settings" side="top">
            <Button
              variant="ghost"
              size="icon-compact"
              aria-label="Settings"
              active={pathname.startsWith("/settings")}
              render={
                <Link
                  to="/settings"
                  aria-current={pathname.startsWith("/settings") ? "page" : undefined}
                />
              }
              nativeButton={false}
            >
              <SettingsIcon />
            </Button>
          </Tooltip>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}

function MobileTabBar({ pathname }: { pathname: string }) {
  const shape = useShape();
  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-[var(--z-sticky,30)] grid grid-cols-5 border-t border-border bg-surface-2/95 px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
    >
      {MOBILE_TABS.map((item) => {
        const Icon = item.icon;
        const active = isNavActive(item.to, pathname);
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-col items-center justify-center gap-0.5 py-1 no-underline transition-colors duration-80",
              typeClass("micro"),
              shape.bg,
              active
                ? "bg-active text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon size={16} strokeWidth={1.5} />
            <span className="truncate">{item.mobileLabel ?? item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const store = useStickFlowStore();
  const resolvedTheme = useResolvedTheme();
  const icons = useIcons();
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

  const isPlayRoute = pathname.startsWith("/play");
  const displayName = signedInUser?.name || store.preferences.displayName;
  const initial = (displayName.trim()[0] ?? "G").toUpperCase();
  const toggleTheme = () =>
    setThemePreference(resolvedTheme === "dark" ? "light" : "dark");

  if (isPlayRoute) {
    return (
      <div className="min-h-dvh bg-surface-1 text-foreground">
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    );
  }

  const ThemeIcon = resolvedTheme === "dark" ? icons.sun : icons.moon;
  const SettingsIcon = icons.settings;

  return (
    <SidebarProvider defaultOpen width="15rem" peek="hover">
      <StickFlowSidebar
        pathname={pathname}
        signedInUser={signedInUser}
        displayName={displayName}
        initial={initial}
        onOpenAuth={() => setAuthOpen(true)}
        onSignOut={handleSignOut}
      />

      <SidebarInset className="min-h-dvh">
        <SidebarInsetTopbar className="border-b border-border/60 px-4">
          <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
            <span className={cn(typeClass("subtitle"), "truncate text-muted-foreground")}>
              {getRouteLabel(pathname)}
            </span>

            <div className="flex items-center gap-1.5">
              <TooltipGroup>
                <Tooltip
                  content={resolvedTheme === "dark" ? "Light theme" : "Dark theme"}
                  shortcut="D"
                  side="bottom"
                >
                  <Button
                    variant="ghost"
                    size="icon-compact"
                    aria-label={
                      resolvedTheme === "dark"
                        ? "Switch to light theme"
                        : "Switch to dark theme"
                    }
                    onClick={toggleTheme}
                  >
                    <ThemeIcon />
                  </Button>
                </Tooltip>
                <Tooltip content="Settings" side="bottom">
                  <Button
                    variant="ghost"
                    size="icon-compact"
                    aria-label="Settings"
                    active={pathname.startsWith("/settings")}
                    render={<Link to="/settings" />}
                    nativeButton={false}
                    className="md:hidden"
                  >
                    <SettingsIcon />
                  </Button>
                </Tooltip>
              </TooltipGroup>

              <Button
                variant="tertiary"
                size="compact"
                onClick={() => setAuthOpen(true)}
                className="md:hidden"
              >
                {signedInUser ? initial : "Sign in"}
              </Button>
            </div>
          </div>
        </SidebarInsetTopbar>

        <main className="min-w-0 flex-1 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-10">{children}</main>
      </SidebarInset>

      <MobileTabBar pathname={pathname} />

      <AuthDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        signedInUser={signedInUser}
        onAuthChange={refreshSession}
      />
    </SidebarProvider>
  );
}
