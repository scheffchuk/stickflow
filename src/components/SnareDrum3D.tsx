import { useEffect, useRef, useState } from "react";
import type { PadFlashState } from "@/components/KitMonitor";
import type { Snare3DRendererHandle } from "@/components/snare3d/snareRenderer";
import { useResolvedTheme } from "@/components/theme-provider";
import { InstrumentPad } from "@/components/ui/instrument-pad";
import type { DrumPiece, Hand } from "@/domain/score";
import { useShape } from "@/lib/shape-context";
import { cn } from "@/lib/utils";

interface SnareDrum3DProps {
  activeFlashes: readonly PadFlashState[];
  onTriggerPad: (piece: DrumPiece, hand?: Hand) => void;
}

function hasSnareHandFlash(
  activeFlashes: readonly PadFlashState[],
  hand: Hand,
): boolean {
  return activeFlashes.some((f) => f.piece === "snare" && f.hand === hand);
}

function SnareFallbackVisual({
  leftActive,
  rightActive,
}: {
  leftActive: boolean;
  rightActive: boolean;
}) {
  const anyActive = leftActive || rightActive;
  return (
    <svg
      viewBox="0 0 440 234"
      aria-hidden="true"
      className="h-full w-full overflow-visible pointer-events-none"
    >
      <defs>
        <linearGradient id="sf-shell-fallback" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#141820" />
          <stop offset="32%" stopColor="#262c38" />
          <stop offset="52%" stopColor="#181c24" />
          <stop offset="82%" stopColor="#2d3442" />
          <stop offset="100%" stopColor="#11151c" />
        </linearGradient>
        <linearGradient id="sf-chrome-fallback" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#94a3b8" />
          <stop offset="30%" stopColor="#f1f5f9" />
          <stop offset="55%" stopColor="#64748b" />
          <stop offset="80%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
      </defs>
      <g
        style={{
          transformOrigin: "220px 144px",
          transform: anyActive ? "scale(0.985)" : "scale(1)",
          transition: "transform 75ms ease-out",
        }}
      >
        <ellipse cx="220" cy="208" rx="142" ry="15" fill="rgba(15, 23, 42, 0.16)" />
        <path
          d="M84 106 L84 182 C84 200 144 212 220 212 C296 212 356 200 356 182 L356 106 Z"
          fill="url(#sf-shell-fallback)"
          stroke="#11151c"
          strokeWidth="2"
        />
        <path
          d="M84 146 C126 160 314 160 356 146"
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="5"
        />
        <path
          d="M80 178 C80 198 142 212 220 212 C298 212 360 198 360 178"
          fill="none"
          stroke="url(#sf-chrome-fallback)"
          strokeWidth="9"
          strokeLinecap="round"
        />
        <ellipse cx="220" cy="106" rx="140" ry="30" fill="url(#sf-chrome-fallback)" stroke="#64748b" strokeWidth="2" />
        <ellipse cx="220" cy="106" rx="129" ry="24" fill="#f1efe9" stroke="#cbd5e1" strokeWidth="1.5" />
        <line x1="220" y1="83" x2="220" y2="129" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="3 3" />
        {leftActive ? (
          <ellipse cx="164" cy="106" rx="48" ry="16" fill="#38bdf8" opacity="0.35" />
        ) : null}
        {rightActive ? (
          <ellipse cx="276" cy="106" rx="48" ry="16" fill="var(--fluid-accent)" opacity="0.35" />
        ) : null}
        <text
          x="164"
          y="112"
          textAnchor="middle"
          fontFamily="Allo, sans-serif"
          fontWeight="700"
          fontSize="16"
          fill={leftActive ? "#0284c7" : "#475569"}
        >
          L
        </text>
        <text
          x="276"
          y="112"
          textAnchor="middle"
          fontFamily="Allo, sans-serif"
          fontWeight="700"
          fontSize="16"
          fill={rightActive ? "var(--fluid-accent)" : "#475569"}
        >
          R
        </text>
      </g>
    </svg>
  );
}

export function SnareDrum3D({ activeFlashes, onTriggerPad }: SnareDrum3DProps) {
  const shape = useShape();
  const resolvedTheme = useResolvedTheme();
  const isDark = resolvedTheme === "dark";

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<Snare3DRendererHandle | null>(null);
  const seenFlashIdsRef = useRef<Set<number>>(new Set());

  const [renderMode, setRenderMode] = useState<"loading" | "webgpu" | "fallback">("loading");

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
          onFallback: () => {
            if (!cancelled) setRenderMode("fallback");
          },
        });
        rendererRef.current = handle;
      })
      .catch(() => {
        if (!cancelled) setRenderMode("fallback");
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
      const hand: Hand = flash.hand === "L" ? "L" : "R";
      rendererRef.current?.triggerHit(hand, 1.0);
    }
    if (seen.size > 64) {
      const activeIds = new Set(activeFlashes.map((f) => f.id));
      for (const id of seen) {
        if (!activeIds.has(id)) seen.delete(id);
      }
    }
  }, [activeFlashes]);

  const leftActive = hasSnareHandFlash(activeFlashes, "L");
  const rightActive = hasSnareHandFlash(activeFlashes, "R");

  return (
    <div
      className="relative w-full max-w-[460px]"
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

      {renderMode === "fallback" ? (
        <div className="absolute inset-0 pointer-events-none">
          <SnareFallbackVisual leftActive={leftActive} rightActive={rightActive} />
        </div>
      ) : null}

      <InstrumentPad
        aria-label="Hit snare left hand"
        onPointerDown={(e) => {
          e.preventDefault();
          onTriggerPad("snare", "L");
        }}
        onClick={(e) => {
          if (e.detail === 0) onTriggerPad("snare", "L");
        }}
        className={cn(
          "absolute left-[18%] top-[24%] h-[62%] w-[32%] cursor-pointer bg-transparent",
          shape.container,
        )}
      />
      <InstrumentPad
        aria-label="Hit snare right hand"
        onPointerDown={(e) => {
          e.preventDefault();
          onTriggerPad("snare", "R");
        }}
        onClick={(e) => {
          if (e.detail === 0) onTriggerPad("snare", "R");
        }}
        className={cn(
          "absolute right-[18%] top-[24%] h-[62%] w-[32%] cursor-pointer bg-transparent",
          shape.container,
        )}
      />
    </div>
  );
}
