import { useEffect, useSyncExternalStore } from "react";
import {
  applyThemeToDocument,
  hydrateLocalStore,
  resolveEffectiveTheme,
  updatePreferences,
  useStickFlowStore,
  type ThemePreference,
} from "@/storage/progressStore";

function subscribeSystemDark(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

function getSystemDarkSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function getSystemDarkServerSnapshot(): boolean {
  return false;
}

export function useResolvedTheme(): "light" | "dark" {
  const pref = useStickFlowStore().preferences.theme;
  const systemDark = useSyncExternalStore(
    subscribeSystemDark,
    getSystemDarkSnapshot,
    getSystemDarkServerSnapshot,
  );
  if (pref === "system") return systemDark ? "dark" : "light";
  return pref;
}

export function setThemePreference(next: ThemePreference): void {
  updatePreferences({ theme: next });
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const pref = useStickFlowStore().preferences.theme;

  useEffect(() => {
    hydrateLocalStore();
  }, []);

  useEffect(() => {
    applyThemeToDocument(pref);
    if (pref !== "system" || typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyThemeToDocument("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() !== "d") return;
      if (window.location.pathname.startsWith("/play")) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
      ) {
        return;
      }
      const current = resolveEffectiveTheme(pref);
      updatePreferences({ theme: current === "dark" ? "light" : "dark" });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pref]);

  return children;
}
