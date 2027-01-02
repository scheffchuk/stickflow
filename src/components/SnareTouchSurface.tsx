import { useCallback, useEffect, useRef, useState } from "react";
import type { PadFlashState } from "@/components/KitMonitor";
import { InstrumentPad } from "@/components/ui/instrument-pad";
import type { DrumPiece, Hand } from "@/domain/score";
import { computeTouchStrike, type TouchDynamicZone } from "@/domain/touchDynamics";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";

interface SnareTouchSurfaceProps {
  activeFlashes: readonly PadFlashState[];
  onTriggerPad: (piece: DrumPiece, hand?: Hand, velocity?: number) => void;
}

interface TouchRipple {
  id: number;
  xPct: number;
  yPct: number;
  intensity: number;
}

interface ActivePointer {
  xPct: number;
  yPct: number;
  intensity: number;
}

function getLatestHandFlash(
  activeFlashes: readonly PadFlashState[],
  hand: Hand,
): PadFlashState | undefined {
  for (let i = activeFlashes.length - 1; i >= 0; i -= 1) {
    const flash = activeFlashes[i];
    if (flash && flash.piece === "snare" && flash.hand === hand) return flash;
  }
  return undefined;
}

function formatZoneLabel(zone: TouchDynamicZone): string {
  switch (zone) {
    case "accent":
      return "Accent";
    case "soft":
      return "Soft";
    case "normal":
      return "Medium";
  }
}

function readNormalizedPoint(e: React.PointerEvent<HTMLButtonElement>): {
  nx: number;
  ny: number;
} {
  const rect = e.currentTarget.getBoundingClientRect();
  return {
    nx: rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5,
    ny: rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5,
  };
}

function resolveZoneVisuals(
  hand: Hand,
  primaryTouch: ActivePointer | undefined,
  flash: PadFlashState | undefined,
  lastZone: TouchDynamicZone | null,
) {
  const isLeft = hand === "L";
  const isLit = Boolean(primaryTouch) || Boolean(flash);
  const glowX = primaryTouch?.xPct ?? 50;
  const glowY = primaryTouch?.yPct ?? 50;
  const glowStrength = primaryTouch?.intensity ?? flash?.intensity ?? 0.9;
  const accentVar = isLeft ? "var(--sf-early)" : "var(--fluid-accent)";
  const softVar = isLeft ? "var(--sf-early-soft)" : "var(--sf-perfect-soft)";
  const subLabel = isLit && lastZone ? formatZoneLabel(lastZone) : isLeft ? "Left" : "Right";

  return {
    ariaLabel: isLeft ? "Left hand snare touch area" : "Right hand snare touch area",
    isLit,
    glowOpacity: isLit ? Math.min(1, 0.55 + glowStrength * 0.45) : 0,
    glowBackground: `radial-gradient(circle 132px at ${glowX}% ${glowY}%, ${softVar} 0%, transparent 78%)`,
    ringScale: isLit ? "scale(1.08)" : "scale(1)",
    accentVar,
    softVar,
    subLabel,
  };
}

function useZoneRipples() {
  const [ripples, setRipples] = useState<TouchRipple[]>([]);
  const rippleIdRef = useRef(0);
  const timersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers.clear();
    };
  }, []);

  const spawnRipple = useCallback((xPct: number, yPct: number, intensity: number) => {
    const id = ++rippleIdRef.current;
    setRipples((prev) => [...prev.slice(-5), { id, xPct, yPct, intensity }]);
    const timeoutId = window.setTimeout(() => {
      timersRef.current.delete(timeoutId);
      setRipples((prev) => prev.filter((item) => item.id !== id));
    }, 320);
    timersRef.current.add(timeoutId);
  }, []);

  return { ripples, spawnRipple };
}

function useActiveTouchPointers() {
  const [activePointers, setActivePointers] = useState<Record<number, ActivePointer>>({});

  const addPointer = useCallback((pointerId: number, pointer: ActivePointer) => {
    setActivePointers((prev) => ({ ...prev, [pointerId]: pointer }));
  }, []);

  const movePointer = useCallback((pointerId: number, nx: number, ny: number) => {
    setActivePointers((prev) => {
      const existing = prev[pointerId];
      if (!existing) return prev;
      const clampedX = Math.max(0, Math.min(1, nx));
      const clampedY = Math.max(0, Math.min(1, ny));
      return {
        ...prev,
        [pointerId]: {
          ...existing,
          xPct: Math.round(clampedX * 1000) / 10,
          yPct: Math.round(clampedY * 1000) / 10,
        },
      };
    });
  }, []);

  const releasePointer = useCallback((pointerId: number) => {
    setActivePointers((prev) => {
      if (!(pointerId in prev)) return prev;
      const next = { ...prev };
      delete next[pointerId];
      return next;
    });
  }, []);

  const entries = Object.values(activePointers);
  const primaryTouch = entries[entries.length - 1];

  return { primaryTouch, addPointer, movePointer, releasePointer };
}

function TouchZoneRipples({
  ripples,
  accentVar,
  softVar,
}: {
  ripples: readonly TouchRipple[];
  accentVar: string;
  softVar: string;
}) {
  return (
    <>
      {ripples.map((ripple) => {
        const sizePx = Math.round(76 + ripple.intensity * 64);
        return (
          <span
            key={ripple.id}
            aria-hidden="true"
            className="sf-touch-ripple pointer-events-none absolute rounded-full border-2"
            style={{
              left: `${ripple.xPct}%`,
              top: `${ripple.yPct}%`,
              width: `${sizePx}px`,
              height: `${sizePx}px`,
              borderColor: accentVar,
              backgroundColor: softVar,
            }}
          />
        );
      })}
    </>
  );
}

function SnareTouchZone({
  hand,
  flash,
  onTriggerPad,
  dividerClassName,
}: {
  hand: Hand;
  flash: PadFlashState | undefined;
  onTriggerPad: (piece: DrumPiece, hand?: Hand, velocity?: number) => void;
  dividerClassName?: string;
}) {
  const { ripples, spawnRipple } = useZoneRipples();
  const { primaryTouch, addPointer, movePointer, releasePointer } = useActiveTouchPointers();
  const [lastZone, setLastZone] = useState<TouchDynamicZone | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    const { nx, ny } = readNormalizedPoint(e);
    const strike = computeTouchStrike({ nx, ny, pressure: e.pressure });
    onTriggerPad("snare", hand, strike.velocity);
    setLastZone(strike.zone);
    spawnRipple(strike.xPct, strike.yPct, strike.intensity);
    addPointer(e.pointerId, {
      xPct: strike.xPct,
      yPct: strike.yPct,
      intensity: strike.intensity,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const { nx, ny } = readNormalizedPoint(e);
    movePointer(e.pointerId, nx, ny);
  };

  const handleKeyboardClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.detail !== 0) return;
    onTriggerPad("snare", hand, 104);
    setLastZone("accent");
    spawnRipple(50, 50, 1.04);
  };

  const visuals = resolveZoneVisuals(hand, primaryTouch, flash, lastZone);

  return (
    <InstrumentPad
      aria-label={visuals.ariaLabel}
      data-touch-hand={hand}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => releasePointer(e.pointerId)}
      onPointerCancel={(e) => releasePointer(e.pointerId)}
      onLostPointerCapture={(e) => releasePointer(e.pointerId)}
      onClick={handleKeyboardClick}
      className={cn(
        "relative flex min-h-[136px] flex-1 cursor-pointer select-none touch-none items-center justify-center overflow-hidden bg-transparent p-3 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[color:var(--focus-ring)]",
        dividerClassName,
      )}
      style={{ WebkitTapHighlightColor: "transparent" }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-100"
        style={{ opacity: visuals.glowOpacity, background: visuals.glowBackground }}
      />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 rounded-full border border-border/50"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute size-16 rounded-full border border-border/70 transition-transform duration-80"
        style={{
          borderColor: visuals.isLit ? visuals.accentVar : undefined,
          transform: visuals.ringScale,
        }}
      />

      <TouchZoneRipples
        ripples={ripples}
        accentVar={visuals.accentVar}
        softVar={visuals.softVar}
      />

      <div className="pointer-events-none relative z-10 flex flex-col items-center gap-0.5">
        <span
          className={cn(typeClass("display"), "leading-none transition-transform duration-80")}
          style={{
            color: visuals.accentVar,
            fontVariationSettings: fontWeights.semibold,
            transform: visuals.ringScale,
          }}
        >
          {hand}
        </span>
        <span className={cn(typeClass("micro"), "text-muted-foreground")}>
          {visuals.subLabel}
        </span>
      </div>
    </InstrumentPad>
  );
}

export function SnareTouchSurface({
  activeFlashes,
  onTriggerPad,
}: SnareTouchSurfaceProps) {
  const shape = useShape();
  const leftFlash = getLatestHandFlash(activeFlashes, "L");
  const rightFlash = getLatestHandFlash(activeFlashes, "R");

  return (
    <div
      className={cn(
        "relative flex min-h-[136px] w-full flex-1 select-none touch-none overflow-hidden border border-border bg-surface-2",
        shape.container,
      )}
    >
      <SnareTouchZone
        hand="L"
        flash={leftFlash}
        onTriggerPad={onTriggerPad}
        dividerClassName="border-r border-border/70"
      />
      <SnareTouchZone
        hand="R"
        flash={rightFlash}
        onTriggerPad={onTriggerPad}
      />
    </div>
  );
}
