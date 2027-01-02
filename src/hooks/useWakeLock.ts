import { useEffect } from "react";

export interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: "release", listener: () => void) => void;
  removeEventListener?: (type: "release", listener: () => void) => void;
}

export interface WakeLockLike {
  request: (type: "screen") => Promise<WakeLockSentinelLike>;
}

export interface ScreenWakeLockController {
  acquire: () => Promise<boolean>;
  release: () => Promise<void>;
  isHeld: () => boolean;
}

export function createScreenWakeLockController(
  wakeLockProvider: () => WakeLockLike | undefined,
): ScreenWakeLockController {
  let sentinel: WakeLockSentinelLike | null = null;
  let wanted = false;
  let generation = 0;

  const detachSentinel = (target: WakeLockSentinelLike | null) => {
    if (!target) return;
    if (sentinel === target) {
      sentinel = null;
    }
  };

  const acquire = async (): Promise<boolean> => {
    wanted = true;
    if (sentinel && !sentinel.released) return true;
    const api = wakeLockProvider();
    if (!api?.request) return false;
    const reqGen = ++generation;
    try {
      const next = await api.request("screen");
      if (!wanted || reqGen !== generation) {
        await next.release().catch(() => undefined);
        return false;
      }
      sentinel = next;
      next.addEventListener?.("release", () => {
        detachSentinel(next);
      });
      return true;
    } catch {
      return false;
    }
  };

  const release = async (): Promise<void> => {
    wanted = false;
    generation += 1;
    const current = sentinel;
    sentinel = null;
    if (!current) return;
    await current.release().catch(() => undefined);
  };

  return {
    acquire,
    release,
    isHeld: () => Boolean(sentinel && !sentinel.released),
  };
}

function getBrowserWakeLock(): WakeLockLike | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { wakeLock?: WakeLockLike }).wakeLock;
}

export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;

    const controller = createScreenWakeLockController(getBrowserWakeLock);
    void controller.acquire();

    const handleVisibilityChange = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void controller.acquire();
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityChange);
    }

    return () => {
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
      }
      void controller.release();
    };
  }, [active]);
}
