import { DRUM_PIECES, type DrumPiece, type Hand, type ScoreMode } from "@/domain/score";

export interface PadFlashState {
  id: number;
  piece: DrumPiece;
  hand?: Hand;
}

interface KitMonitorProps {
  mode: ScoreMode;
  activeFlashes: readonly PadFlashState[];
  onTriggerPad: (piece: DrumPiece, hand?: Hand) => void;
  enforceSticking?: boolean;
}

const KIT_GRID: readonly { piece: DrumPiece; colSpan?: string; row?: number }[] = [
  { piece: "crash" },
  { piece: "hihat-open" },
  { piece: "tom-high" },
  { piece: "tom-mid" },
  { piece: "ride" },
  { piece: "hihat-closed" },
  { piece: "snare" },
  { piece: "snare-ghost" },
  { piece: "tom-floor" },
  { piece: "ride-bell" },
  { piece: "hihat-pedal", colSpan: "col-span-2" },
  { piece: "kick", colSpan: "col-span-3" },
];

export function KitMonitor({
  mode,
  activeFlashes,
  onTriggerPad,
  enforceSticking = false,
}: KitMonitorProps) {
  const isFlashing = (piece: DrumPiece, hand?: Hand) =>
    activeFlashes.some((f) => f.piece === piece && (!hand || f.hand === hand));

  if (mode === "snare") {
    const leftActive = isFlashing("snare", "L");
    const rightActive = isFlashing("snare", "R");
    return (
      <div className="sf-card p-3 space-y-2">
        <div className="flex items-center justify-between text-xs text-[var(--sf-muted)]">
          <span className="font-semibold text-[var(--sf-text)]">
            Snare / Practice Pad Monitor
          </span>
          <span>
            {enforceSticking
              ? "Split keys: Left half (A/S/D/F) = L · Right half (J/K/L/;) = R"
              : "Tap any key, MIDI pad, mic, or click L / R pads"}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTriggerPad("snare", "L");
            }}
            className="relative h-24 rounded-xl border-2 transition flex flex-col items-center justify-center cursor-pointer select-none"
            style={{
              borderColor: leftActive ? "#38bdf8" : "var(--sf-border)",
              backgroundColor: leftActive ? "#38bdf822" : "var(--sf-surface-2)",
              transform: leftActive ? "scale(0.98)" : "scale(1)",
            }}
          >
            <span className="text-2xl font-black text-[#38bdf8]">L</span>
            <span className="text-[11px] text-[var(--sf-muted)]">Left Hand (D / F)</span>
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTriggerPad("snare", "R");
            }}
            className="relative h-24 rounded-xl border-2 transition flex flex-col items-center justify-center cursor-pointer select-none"
            style={{
              borderColor: rightActive ? "#f5b700" : "var(--sf-border)",
              backgroundColor: rightActive ? "#f5b70022" : "var(--sf-surface-2)",
              transform: rightActive ? "scale(0.98)" : "scale(1)",
            }}
          >
            <span className="text-2xl font-black text-[#f5b700]">R</span>
            <span className="text-[11px] text-[var(--sf-muted)]">Right Hand (J / K)</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="sf-card p-3 space-y-2">
      <div className="flex items-center justify-between text-xs text-[var(--sf-muted)]">
        <span className="font-semibold text-[var(--sf-text)]">Live 8-Piece Drum Kit Monitor</span>
        <span className="hidden sm:inline">
          Keys: Space=Kick · F=Snare · J=Hat · E=Open Hat · G/H/K=Toms · Y=Crash · U=Ride · C=Pedal
        </span>
      </div>
      <div className="grid grid-cols-5 gap-2">
        {KIT_GRID.map((item) => {
          const meta = DRUM_PIECES[item.piece];
          const lit = isFlashing(item.piece);
          return (
            <button
              key={item.piece}
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onTriggerPad(item.piece);
              }}
              className={`relative rounded-xl border px-2 py-2.5 text-left transition cursor-pointer select-none ${item.colSpan ?? ""}`}
              style={{
                borderColor: lit ? meta.color : "var(--sf-border)",
                backgroundColor: lit ? `${meta.color}28` : "var(--sf-surface-2)",
                boxShadow: lit ? `0 0 14px ${meta.color}55` : "none",
              }}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className="text-[11px] font-bold uppercase tracking-wide"
                  style={{ color: meta.color }}
                >
                  {meta.shortLabel}
                </span>
                <kbd className="rounded px-1.5 py-0.5 text-[10px] font-mono bg-[var(--sf-bg)] text-[var(--sf-muted)] border border-[var(--sf-border)]">
                  {meta.defaultKeyLabel}
                </kbd>
              </div>
              <div className="text-[11px] text-[var(--sf-text)] truncate mt-1 font-medium">
                {meta.label}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
