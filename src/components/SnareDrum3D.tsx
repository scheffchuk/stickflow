import { useEffect, useRef, useState } from "react";
import type { PadFlashState } from "@/components/KitMonitor";
import { SNARE_CAMERA } from "@/components/snare3d/snareGeometry";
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
}

function SnareFallbackSvg({
  leftLit,
  rightLit,
}: {
  leftLit: boolean;
  rightLit: boolean;
}) {
  return (
    <svg
      viewBox="0 0 1000 480"
      aria-hidden="true"
      className="pointer-events-none block h-full w-full"
    >
      <ellipse
        cx="500"
        cy="272"
        rx="208"
        ry="124"
        fill="var(--surface-4, var(--muted))"
        stroke="var(--border)"
        strokeWidth="4"
      />
      <ellipse
        cx="500"
        cy="228"
        rx="204"
        ry="114"
        fill="var(--surface-3)"
        stroke="var(--border)"
        strokeWidth="5"
      />
      <path
        d="M500 120 A194 106 0 0 0 500 336 Z"
        fill={leftLit ? "var(--sf-early-soft)" : "transparent"}
      />
      <path
        d="M500 120 A194 106 0 0 1 500 336 Z"
        fill={rightLit ? "var(--sf-perfect-soft)" : "transparent"}
      />
      <line
        x1="500"
        y1="126"
        x2="500"
        y2="330"
        stroke="var(--border)"
        strokeWidth="1.5"
        strokeDasharray="6 6"
        opacity="0.7"
      />
      <text
        x="420"
        y="240"
        textAnchor="middle"
        fontFamily="Allo, sans-serif"
        fontWeight="600"
        fontSize="36"
        fill="var(--sf-early)"
        opacity={leftLit ? 1 : 0.72}
      >
        L
      </text>
      <text
        x="580"
        y="240"
        textAnchor="middle"
        fontFamily="Allo, sans-serif"
        fontWeight="600"
        fontSize="36"
        fill="var(--fluid-accent)"
        opacity={rightLit ? 1 : 0.72}
      >
        R
      </text>
    </svg>
  );
}

export function SnareDrum3D({
  activeFlashes,
  onTriggerPad,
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

  const leftLit = activeFlashes.some((f) => f.piece === "snare" && f.hand === "L");
  const rightLit = activeFlashes.some((f) => f.piece === "snare" && f.hand === "R");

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
      className="relative w-full max-w-[540px] shrink-0"
      style={{ aspectRatio: String(SNARE_CAMERA.aspectRatio) }}
      data-snare-renderer={renderMode}
    >
      {renderMode === "unavailable" ? (
        <SnareFallbackSvg leftLit={leftLit} rightLit={rightLit} />
      ) : (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={cn(
            "block h-full w-full pointer-events-none transition-opacity duration-150 motion-reduce:transition-none",
            renderMode === "webgpu" ? "opacity-100" : "opacity-0",
          )}
        />
      )}

      <InstrumentPad
        aria-label="Hit snare left hand"
        onPointerDown={(e) => triggerSurfaceHit(e, "L")}
        onClick={(e) => {
          if (e.detail === 0) onTriggerPad("snare", "L", 104);
        }}
        className={cn(
          "absolute left-[14%] top-[10%] h-[74%] w-[36%] cursor-pointer touch-none bg-transparent",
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
          "absolute right-[14%] top-[10%] h-[74%] w-[36%] cursor-pointer touch-none bg-transparent",
          shape.container,
        )}
      />
    </div>
  );
}
