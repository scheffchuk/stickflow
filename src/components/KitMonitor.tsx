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
}

const MOBILE_KIT_PADS: readonly { piece: DrumPiece; label: string }[] = [
  { piece: "crash", label: "Crash" },
  { piece: "tom-high", label: "Hi Tom" },
  { piece: "tom-mid", label: "Mid Tom" },
  { piece: "ride", label: "Ride" },
  { piece: "ride-bell", label: "Ride Bell" },
  { piece: "hihat-open", label: "Open HH" },
  { piece: "hihat-closed", label: "Hi-Hat" },
  { piece: "snare", label: "Snare" },
  { piece: "tom-floor", label: "Floor" },
  { piece: "snare-ghost", label: "Ghost" },
  { piece: "snare-rimshot", label: "Rimshot" },
  { piece: "hihat-pedal", label: "HH Pedal" },
  { piece: "kick", label: "Kick Drum" },
];

export function KitMonitor({ mode, activeFlashes, onTriggerPad }: KitMonitorProps) {
  const isFlashing = (piece: DrumPiece, hand?: Hand) =>
    activeFlashes.some((f) => f.piece === piece && (!hand || f.hand === hand));

  if (mode === "snare") {
    const leftActive = isFlashing("snare", "L");
    const rightActive = isFlashing("snare", "R");
    const anyActive = leftActive || rightActive;

    return (
      <div className="w-full max-w-xl mx-auto flex flex-col items-center gap-2.5 select-none">
        <div className="relative w-full max-w-[440px]">
          <svg
            viewBox="0 0 440 210"
            aria-hidden="true"
            className="w-full h-auto overflow-visible pointer-events-none"
          >
            {/* Left Drumstick */}
            <g
              style={{
                transformOrigin: "82px 58px",
                transform: leftActive ? "rotate(12deg) translateY(8px)" : "rotate(0deg)",
                transition: "transform 75ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              <line
                x1="46"
                y1="44"
                x2="184"
                y2="94"
                stroke="#d6a05a"
                strokeWidth="10"
                strokeLinecap="round"
              />
              <line
                x1="50"
                y1="43"
                x2="180"
                y2="91"
                stroke="#e8bc7d"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <circle cx="187" cy="95" r="6.5" fill="#f3d4a3" stroke="#b57c3a" strokeWidth="1.5" />
            </g>

            {/* Right Drumstick */}
            <g
              style={{
                transformOrigin: "358px 58px",
                transform: rightActive ? "rotate(-12deg) translateY(8px)" : "rotate(0deg)",
                transition: "transform 75ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              <line
                x1="394"
                y1="44"
                x2="256"
                y2="94"
                stroke="#d6a05a"
                strokeWidth="10"
                strokeLinecap="round"
              />
              <line
                x1="390"
                y1="43"
                x2="260"
                y2="91"
                stroke="#e8bc7d"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <circle cx="253" cy="95" r="6.5" fill="#f3d4a3" stroke="#b57c3a" strokeWidth="1.5" />
            </g>

            {/* Snare Drum Shell */}
            <g
              style={{
                transformOrigin: "220px 140px",
                transform: anyActive ? "scale(0.985)" : "scale(1)",
                transition: "transform 75ms ease-out",
              }}
            >
              <ellipse cx="220" cy="194" rx="136" ry="14" fill="rgba(15, 23, 42, 0.16)" />
              <path
                d="M90 108 L90 176 C90 192 148 202 220 202 C292 202 350 192 350 176 L350 108 Z"
                fill="#2b3448"
                stroke="#1e2536"
                strokeWidth="2"
              />
              {[118, 166, 220, 274, 322].map((lx) => (
                <g key={lx}>
                  <rect x={lx - 4} y="122" width="8" height="62" rx="3" fill="#475569" opacity="0.55" />
                  <rect x={lx - 5} y="136" width="10" height="22" rx="3" fill="#94a3b8" />
                </g>
              ))}

              <path
                d="M86 172 C86 190 146 202 220 202 C294 202 354 190 354 172"
                fill="none"
                stroke="#94a3b8"
                strokeWidth="8"
                strokeLinecap="round"
              />

              <ellipse cx="220" cy="108" rx="134" ry="26" fill="#94a3b8" stroke="#64748b" strokeWidth="2.5" />
              <ellipse cx="220" cy="108" rx="124" ry="21" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.5" />

              <line
                x1="220"
                y1="88"
                x2="220"
                y2="128"
                stroke="#cbd5e1"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />

              {leftActive ? (
                <g>
                  <ellipse cx="164" cy="108" rx="48" ry="15" fill="#38bdf8" opacity="0.32" />
                  <circle
                    cx="168"
                    cy="106"
                    r="18"
                    fill="none"
                    stroke="#0284c7"
                    strokeWidth="3"
                    className="sf-hit-ripple"
                    style={{ transformOrigin: "168px 106px" }}
                  />
                </g>
              ) : null}
              {rightActive ? (
                <g>
                  <ellipse cx="276" cy="108" rx="48" ry="15" fill="#f7c100" opacity="0.38" />
                  <circle
                    cx="272"
                    cy="106"
                    r="18"
                    fill="none"
                    stroke="#d97706"
                    strokeWidth="3"
                    className="sf-hit-ripple"
                    style={{ transformOrigin: "272px 106px" }}
                  />
                </g>
              ) : null}

              <text
                x="164"
                y="113"
                textAnchor="middle"
                fontFamily="Nunito, sans-serif"
                fontWeight="900"
                fontSize="16"
                fill={leftActive ? "#0284c7" : "#475569"}
              >
                L
              </text>
              <text
                x="276"
                y="113"
                textAnchor="middle"
                fontFamily="Nunito, sans-serif"
                fontWeight="900"
                fontSize="16"
                fill={rightActive ? "#b45309" : "#475569"}
              >
                R
              </text>
            </g>
          </svg>

          {/* Single-fire pointerdown + keyboard-only click (detail === 0) prevents double-hit bug */}
          <button
            type="button"
            aria-label="Hit snare left hand"
            onPointerDown={(e) => {
              e.preventDefault();
              onTriggerPad("snare", "L");
            }}
            onClick={(e) => {
              if (e.detail === 0) onTriggerPad("snare", "L");
            }}
            className="absolute left-[18%] top-[34%] w-[32%] h-[58%] rounded-l-3xl bg-transparent cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--sf-early)]"
          />
          <button
            type="button"
            aria-label="Hit snare right hand"
            onPointerDown={(e) => {
              e.preventDefault();
              onTriggerPad("snare", "R");
            }}
            onClick={(e) => {
              if (e.detail === 0) onTriggerPad("snare", "R");
            }}
            className="absolute right-[18%] top-[34%] w-[32%] h-[58%] rounded-r-3xl bg-transparent cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--sf-accent)]"
          />
        </div>

        {/* Mobile/touch generous split tap pads (>= 56px height) */}
        <div className="grid grid-cols-2 gap-3 w-full max-w-md sm:hidden">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTriggerPad("snare", "L");
            }}
            onClick={(e) => {
              if (e.detail === 0) onTriggerPad("snare", "L");
            }}
            className="h-16 rounded-2xl border-2 font-extrabold text-lg transition cursor-pointer select-none"
            style={{
              borderColor: leftActive ? "var(--sf-early)" : "var(--sf-border)",
              backgroundColor: leftActive ? "var(--sf-early-soft)" : "var(--sf-surface)",
              color: "var(--sf-early)",
            }}
          >
            Left (L)
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTriggerPad("snare", "R");
            }}
            onClick={(e) => {
              if (e.detail === 0) onTriggerPad("snare", "R");
            }}
            className="h-16 rounded-2xl border-2 font-extrabold text-lg transition cursor-pointer select-none"
            style={{
              borderColor: rightActive ? "var(--sf-accent)" : "var(--sf-border)",
              backgroundColor: rightActive ? "var(--sf-accent-soft)" : "var(--sf-surface)",
              color: "var(--sf-accent-text)",
            }}
          >
            Right (R)
          </button>
        </div>
      </div>
    );
  }

  // Non-overlapping top-down geometry on 600x285 canvas with >= 12px legible typography
  const pads: readonly {
    piece: DrumPiece;
    cx: number;
    cy: number;
    r: number;
    isCymbal?: boolean;
    label: string;
  }[] = [
    { piece: "crash", cx: 112, cy: 56, r: 46, isCymbal: true, label: "Crash" },
    { piece: "tom-high", cx: 244, cy: 66, r: 40, label: "Hi Tom" },
    { piece: "tom-mid", cx: 348, cy: 66, r: 42, label: "Mid Tom" },
    { piece: "ride", cx: 486, cy: 66, r: 52, isCymbal: true, label: "Ride" },
    { piece: "ride-bell", cx: 486, cy: 66, r: 21, isCymbal: true, label: "Bell" },
    { piece: "hihat-closed", cx: 68, cy: 152, r: 42, isCymbal: true, label: "Hi-Hat" },
    { piece: "hihat-open", cx: 148, cy: 122, r: 25, isCymbal: true, label: "Open" },
    { piece: "snare", cx: 238, cy: 162, r: 46, label: "Snare" },
    { piece: "snare-ghost", cx: 154, cy: 184, r: 24, label: "Ghost" },
    { piece: "snare-rimshot", cx: 316, cy: 184, r: 24, label: "Rim" },
    { piece: "tom-floor", cx: 432, cy: 166, r: 48, label: "Floor" },
  ];

  const kickActive = isFlashing("kick");
  const pedalActive = isFlashing("hihat-pedal");

  return (
    <div className="w-full max-w-2xl mx-auto flex flex-col items-center select-none">
      {/* Desktop/tablet spatial top-down SVG Drum Kit */}
      <div
        className="hidden sm:block relative w-full max-w-[580px]"
        style={{ aspectRatio: "600 / 286" }}
      >
        <svg
          viewBox="0 0 600 286"
          aria-hidden="true"
          className="w-full h-full overflow-visible pointer-events-none"
        >
          {/* Studio drum rug */}
          <ellipse
            cx="300"
            cy="154"
            rx="278"
            ry="118"
            fill="var(--sf-surface-2)"
            stroke="var(--sf-border-subtle)"
            strokeWidth="1.5"
          />

          {/* Bass drum beater rod visually linking kick pedal up under the toms */}
          <line
            x1="312"
            y1="228"
            x2="312"
            y2="132"
            stroke={kickActive ? "#f43f5e" : "var(--sf-border)"}
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.7"
          />
          <circle
            cx="312"
            cy="128"
            r="7"
            fill={kickActive ? "#f43f5e" : "var(--sf-border)"}
            opacity="0.8"
          />

          {pads.map((pad) => {
            const meta = DRUM_PIECES[pad.piece];
            const lit = isFlashing(pad.piece);
            const isSmall = pad.r <= 25;
            return (
              <g
                key={pad.piece}
                style={{
                  transformOrigin: `${pad.cx}px ${pad.cy}px`,
                  transform: lit ? "scale(0.94)" : "scale(1)",
                  transition: "transform 70ms ease-out",
                }}
              >
                {lit ? (
                  <circle
                    cx={pad.cx}
                    cy={pad.cy}
                    r={pad.r + 4}
                    fill="none"
                    stroke={meta.color}
                    strokeWidth="3.5"
                    className="sf-hit-ripple"
                    style={{ transformOrigin: `${pad.cx}px ${pad.cy}px` }}
                  />
                ) : null}

                <circle
                  cx={pad.cx}
                  cy={pad.cy}
                  r={pad.r}
                  fill={
                    lit
                      ? `${meta.color}38`
                      : pad.isCymbal
                        ? "color-mix(in srgb, #f59e0b 14%, var(--sf-surface))"
                        : "var(--sf-surface)"
                  }
                  stroke={lit ? meta.color : "var(--sf-border)"}
                  strokeWidth={lit ? 3.5 : 2.5}
                />

                {pad.isCymbal && !isSmall ? (
                  <circle
                    cx={pad.cx}
                    cy={pad.cy}
                    r={pad.r * 0.62}
                    fill="none"
                    stroke="var(--sf-border)"
                    strokeWidth="1"
                    opacity="0.55"
                  />
                ) : null}

                <text
                  x={pad.cx}
                  y={
                    pad.piece === "ride"
                      ? pad.cy - 28
                      : isSmall
                        ? pad.cy - 1
                        : pad.cy - 3
                  }
                  textAnchor="middle"
                  fontFamily="Nunito, sans-serif"
                  fontWeight="800"
                  fontSize="12"
                  fill={lit ? meta.color : "var(--sf-text)"}
                >
                  {pad.label}
                </text>

                <text
                  x={pad.cx}
                  y={
                    pad.piece === "ride"
                      ? pad.cy + 38
                      : isSmall
                        ? pad.cy + 13
                        : pad.cy + 15
                  }
                  textAnchor="middle"
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight="700"
                  fontSize="11"
                  fill="var(--sf-muted)"
                >
                  {meta.defaultKeyLabel}
                </text>
              </g>
            );
          })}

          {/* Foot Pedals spaced cleanly below pads with zero overlap */}
          <g>
            <rect
              x="76"
              y="228"
              width="86"
              height="44"
              rx="12"
              fill={pedalActive ? "#0ea5e933" : "var(--sf-surface)"}
              stroke={pedalActive ? "#0ea5e9" : "var(--sf-border)"}
              strokeWidth={pedalActive ? 3 : 2}
            />
            <text
              x="119"
              y="247"
              textAnchor="middle"
              fontFamily="Nunito, sans-serif"
              fontWeight="800"
              fontSize="12"
              fill={pedalActive ? "#0ea5e9" : "var(--sf-text)"}
            >
              HH Pedal
            </text>
            <text
              x="119"
              y="263"
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
              fontSize="11"
              fill="var(--sf-muted)"
            >
              C
            </text>
          </g>

          <g>
            <rect
              x="252"
              y="228"
              width="120"
              height="44"
              rx="12"
              fill={kickActive ? "#f43f5e33" : "var(--sf-surface)"}
              stroke={kickActive ? "#f43f5e" : "var(--sf-border)"}
              strokeWidth={kickActive ? 3 : 2}
            />
            <text
              x="312"
              y="247"
              textAnchor="middle"
              fontFamily="Nunito, sans-serif"
              fontWeight="800"
              fontSize="12"
              fill={kickActive ? "#f43f5e" : "var(--sf-text)"}
            >
              Kick Drum
            </text>
            <text
              x="312"
              y="263"
              textAnchor="middle"
              fontFamily="JetBrains Mono, monospace"
              fontWeight="700"
              fontSize="11"
              fill="var(--sf-muted)"
            >
              Space
            </text>
          </g>
        </svg>

        {pads.map((pad) => {
          const meta = DRUM_PIECES[pad.piece];
          return (
            <button
              key={pad.piece}
              type="button"
              aria-label={`${meta.label} (${meta.defaultKeyLabel})`}
              onPointerDown={(e) => {
                e.preventDefault();
                onTriggerPad(pad.piece);
              }}
              onClick={(e) => {
                if (e.detail === 0) onTriggerPad(pad.piece);
              }}
              style={{
                left: `${((pad.cx - pad.r) / 600) * 100}%`,
                top: `${((pad.cy - pad.r) / 286) * 100}%`,
                width: `${((pad.r * 2) / 600) * 100}%`,
                height: `${((pad.r * 2) / 286) * 100}%`,
              }}
              className="absolute rounded-full bg-transparent cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--sf-accent)]"
            />
          );
        })}

        <button
          type="button"
          aria-label="Hi-Hat Pedal (C)"
          onPointerDown={(e) => {
            e.preventDefault();
            onTriggerPad("hihat-pedal");
          }}
          onClick={(e) => {
            if (e.detail === 0) onTriggerPad("hihat-pedal");
          }}
          style={{ left: "12.6%", top: "79.7%", width: "14.4%", height: "15.5%" }}
          className="absolute rounded-xl bg-transparent cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--sf-early)]"
        />

        <button
          type="button"
          aria-label="Kick Drum (Space)"
          onPointerDown={(e) => {
            e.preventDefault();
            onTriggerPad("kick");
          }}
          onClick={(e) => {
            if (e.detail === 0) onTriggerPad("kick");
          }}
          style={{ left: "42%", top: "79.7%", width: "20%", height: "15.5%" }}
          className="absolute rounded-xl bg-transparent cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--sf-accent)]"
        />
      </div>

      {/* Mobile touch-friendly kit pads (>= 48px height, covers all 13 kit pieces) */}
      <div className="grid grid-cols-3 gap-2 w-full sm:hidden">
        {MOBILE_KIT_PADS.map((item) => {
          const meta = DRUM_PIECES[item.piece];
          const lit = isFlashing(item.piece);
          const isWide = item.piece === "kick";
          return (
            <button
              key={item.piece}
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onTriggerPad(item.piece);
              }}
              onClick={(e) => {
                if (e.detail === 0) onTriggerPad(item.piece);
              }}
              className={`min-h-[48px] rounded-xl border-2 px-2 py-2 text-xs font-extrabold transition cursor-pointer select-none ${
                isWide ? "col-span-3 text-sm" : ""
              }`}
              style={{
                borderColor: lit ? meta.color : "var(--sf-border)",
                backgroundColor: lit ? `${meta.color}28` : "var(--sf-surface)",
                color: lit ? meta.color : "var(--sf-text)",
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
