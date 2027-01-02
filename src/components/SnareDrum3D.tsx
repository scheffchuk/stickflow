import { useEffect, useRef, useState } from "react";
import type { PadFlashState } from "@/components/KitMonitor";
import type { Snare3DRendererHandle } from "@/components/snare3d/snareRenderer";
import { useResolvedTheme } from "@/components/theme-provider";
import { InstrumentPad } from "@/components/ui/instrument-pad";
import type { DrumPiece, Hand } from "@/domain/score";
import { computeTouchStrike } from "@/domain/touchDynamics";
import { useShape } from "@/lib/shape-context";
import { cn } from "@/lib/utils";

interface SnareDrum3DProps {
  activeFlashes: readonly PadFlashState[];
  onTriggerPad: (piece: DrumPiece, hand?: Hand, velocity?: number) => void;
  compactOnMobile?: boolean;
}

export function SnareDrum3D({
  activeFlashes,
  onTriggerPad,
  compactOnMobile = false,
}: SnareDrum3DProps) {
  const shape = useShape();
  const resolvedTheme = useResolvedTheme();
  const isDark = resolvedTheme === "dark";

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<Snare3DRendererHandle | null>(null);
  const seenFlashIdsRef = useRef<Set<number>>(new Set());
  const nextMicHandRef = useRef<Hand>("R");

  const [renderMode, setRenderMode] = useState<"loading" | "webgpu" | "unavailable">("loading");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let handle: Snare3DRendererHandle | null = null;
    const motionQuery =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    const handleMotionChange = (e: MediaQueryListEvent) => {
      handle?.setReducedMotion(e.matches);
    };
    motionQuery?.addEventListener("change", handleMotionChange);

    void import("./snare3d/snareRenderer")
      .then(({ createSnare3DRenderer }) => {
        if (cancelled) return;
        handle = createSnare3DRenderer({
          canvas,
          isDark: document.documentElement.classList.contains("dark"),
          reducedMotion: motionQuery?.matches ?? false,
          onReady: () => {
            if (!cancelled) setRenderMode("webgpu");
          },
          onUnavailable: () => {
            if (!cancelled) setRenderMode("unavailable");
          },
        });
        rendererRef.current = handle;
      })
      .catch(() => {
        if (!cancelled) setRenderMode("unavailable");
      });

    return () => {
      cancelled = true;
      motionQuery?.removeEventListener("change", handleMotionChange);
      handle?.dispose();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    rendererRef.current?.setTheme(isDark);
  }, [isDark]);

  useEffect(() => {
    const seen = seenFlashIdsRef.current;
    for (const flash of activeFlashes) {
      if (flash.piece !== "snare" || seen.has(flash.id)) continue;
      seen.add(flash.id);
      const hand: Hand =
        flash.hand === "L" || flash.hand === "R"
          ? flash.hand
          : (() => {
              const chosen = nextMicHandRef.current;
              nextMicHandRef.current = chosen === "R" ? "L" : "R";
              return chosen;
            })();
      rendererRef.current?.triggerHit(hand, flash.intensity ?? 1.0);
    }
    if (seen.size > 64) {
      const activeIds = new Set(activeFlashes.map((f) => f.id));
      for (const id of seen) {
        if (!activeIds.has(id)) seen.delete(id);
      }
    }
  }, [activeFlashes]);

  if (renderMode === "unavailable") {
    return null;
  }

  const triggerSurfaceHit = (
    e: React.PointerEvent<HTMLButtonElement>,
    hand: Hand,
  ) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
    const ny = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
    const strike = computeTouchStrike({ nx, ny, pressure: e.pressure });
    onTriggerPad("snare", hand, strike.velocity);
  };

  return (
    <div
      className={cn(
        "relative w-full shrink-0",
        compactOnMobile ? "max-w-[260px] sm:max-w-[460px]" : "max-w-[460px]",
      )}
      style={{ aspectRatio: "920 / 490" }}
      data-snare-renderer={renderMode}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={cn(
          "block h-full w-full pointer-events-none transition-opacity duration-150",
          renderMode === "webgpu" ? "opacity-100" : "opacity-0",
        )}
      />

      <InstrumentPad
        aria-label="Hit snare left hand"
        onPointerDown={(e) => triggerSurfaceHit(e, "L")}
        onClick={(e) => {
          if (e.detail === 0) onTriggerPad("snare", "L", 104);
        }}
        className={cn(
          "absolute left-[18%] top-[24%] h-[62%] w-[32%] cursor-pointer touch-none bg-transparent",
          shape.container,
        )}
      />
      <InstrumentPad
        aria-label="Hit snare right hand"
        onPointerDown={(e) => triggerSurfaceHit(e, "R")}
        onClick={(e) => {
          if (e.detail === 0) onTriggerPad("snare", "R", 104);
        }}
        className={cn(
          "absolute right-[18%] top-[24%] h-[62%] w-[32%] cursor-pointer touch-none bg-transparent",
          shape.container,
        )}
      />
    </div>
  );
}
