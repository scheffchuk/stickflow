import type * as React from "react";

export type SectionBannerTone =
  | "home"
  | "curriculum"
  | "rudiments"
  | "drills"
  | "daily"
  | "library"
  | "settings";

const BANNER_VARS: Record<SectionBannerTone, { bg: string; text: string; sub: string }> = {
  home: {
    bg: "var(--sf-banner-home)",
    text: "var(--sf-banner-home-ink)",
    sub: "rgba(28, 25, 23, 0.78)",
  },
  curriculum: {
    bg: "var(--sf-banner-curriculum)",
    text: "#ffffff",
    sub: "rgba(255, 255, 255, 0.82)",
  },
  rudiments: {
    bg: "var(--sf-banner-rudiments)",
    text: "#ffffff",
    sub: "rgba(255, 255, 255, 0.82)",
  },
  drills: {
    bg: "var(--sf-banner-drills)",
    text: "#ffffff",
    sub: "rgba(255, 255, 255, 0.82)",
  },
  daily: {
    bg: "var(--sf-banner-daily)",
    text: "#ffffff",
    sub: "rgba(255, 255, 255, 0.82)",
  },
  library: {
    bg: "var(--sf-banner-library)",
    text: "#ffffff",
    sub: "rgba(255, 255, 255, 0.82)",
  },
  settings: {
    bg: "var(--sf-banner-settings)",
    text: "#ffffff",
    sub: "rgba(255, 255, 255, 0.8)",
  },
};

function BannerGraphic({ tone }: { tone: SectionBannerTone }) {
  switch (tone) {
    case "home":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 360 180"
          className="pointer-events-none absolute right-0 top-0 h-full w-auto opacity-95"
        >
          <g fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="9" strokeLinecap="round">
            <line x1="250" y1="22" x2="250" y2="42" />
            <line x1="205" y1="32" x2="215" y2="50" />
            <line x1="295" y1="32" x2="285" y2="50" />
            <line x1="170" y1="62" x2="188" y2="73" />
            <line x1="330" y1="62" x2="312" y2="73" />
            <line x1="158" y1="106" x2="178" y2="106" />
            <line x1="342" y1="106" x2="322" y2="106" />
          </g>
          <circle cx="250" cy="126" r="56" fill="rgba(255,252,235,0.75)" />
        </svg>
      );
    case "rudiments":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 280 150"
          className="pointer-events-none absolute right-6 top-1/2 -translate-y-1/2 h-28 w-auto opacity-30"
        >
          <text
            x="10"
            y="64"
            fill="#ffffff"
            fontFamily="Nunito, sans-serif"
            fontWeight="900"
            fontSize="54"
            letterSpacing="8"
          >
            RLRR
          </text>
          <text
            x="10"
            y="128"
            fill="#ffffff"
            fontFamily="Nunito, sans-serif"
            fontWeight="900"
            fontSize="54"
            letterSpacing="8"
          >
            LRLL
          </text>
        </svg>
      );
    case "curriculum":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 280 150"
          className="pointer-events-none absolute right-6 top-1/2 -translate-y-1/2 h-28 w-auto opacity-25"
        >
          <circle cx="52" cy="108" r="22" fill="#ffffff" />
          <circle cx="136" cy="76" r="26" fill="#ffffff" />
          <circle cx="226" cy="44" r="30" fill="#ffffff" />
          <path
            d="M72 100 L112 84 M160 66 L198 52"
            stroke="#ffffff"
            strokeWidth="8"
            strokeLinecap="round"
          />
        </svg>
      );
    case "drills":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 260 150"
          className="pointer-events-none absolute right-6 top-1/2 -translate-y-1/2 h-28 w-auto opacity-25"
        >
          <rect x="64" y="20" width="94" height="16" rx="4" fill="#ffffff" />
          <rect x="64" y="20" width="14" height="86" rx="4" fill="#ffffff" />
          <rect x="144" y="20" width="14" height="86" rx="4" fill="#ffffff" />
          <ellipse cx="52" cy="108" rx="22" ry="16" fill="#ffffff" />
          <ellipse cx="132" cy="108" rx="22" ry="16" fill="#ffffff" />
          <rect x="206" y="28" width="14" height="78" rx="4" fill="#ffffff" />
          <ellipse cx="194" cy="108" rx="22" ry="16" fill="#ffffff" />
        </svg>
      );
    case "daily":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 180 150"
          className="pointer-events-none absolute right-8 top-1/2 -translate-y-1/2 h-28 w-auto opacity-25"
        >
          <rect x="20" y="24" width="140" height="112" rx="20" fill="#ffffff" />
          <rect x="52" y="10" width="16" height="28" rx="8" fill="#ffffff" />
          <rect x="112" y="10" width="16" height="28" rx="8" fill="#ffffff" />
          <path
            d="M58 84 L82 106 L124 60"
            fill="none"
            stroke="#0f766e"
            strokeWidth="14"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "library":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 240 130"
          className="pointer-events-none absolute right-6 top-1/2 -translate-y-1/2 h-24 w-auto opacity-25"
        >
          {[0, 1, 2, 3].map((col) =>
            [0, 1, 2].map((row) => (
              <rect
                key={`${col}-${row}`}
                x={20 + col * 52}
                y={16 + row * 34}
                width="38"
                height="24"
                rx="6"
                fill="#ffffff"
                opacity={(col + row) % 2 === 0 ? 1 : 0.4}
              />
            )),
          )}
        </svg>
      );
    case "settings":
      return (
        <svg
          aria-hidden="true"
          viewBox="0 0 200 130"
          className="pointer-events-none absolute right-6 top-1/2 -translate-y-1/2 h-24 w-auto opacity-20"
        >
          <line x1="20" y1="35" x2="180" y2="35" stroke="#ffffff" strokeWidth="8" strokeLinecap="round" />
          <circle cx="72" cy="35" r="14" fill="#ffffff" />
          <line x1="20" y1="70" x2="180" y2="70" stroke="#ffffff" strokeWidth="8" strokeLinecap="round" />
          <circle cx="134" cy="70" r="14" fill="#ffffff" />
          <line x1="20" y1="105" x2="180" y2="105" stroke="#ffffff" strokeWidth="8" strokeLinecap="round" />
          <circle cx="96" cy="105" r="14" fill="#ffffff" />
        </svg>
      );
  }
}

export function SectionBanner({
  tone,
  title,
  subtitle,
  meta,
  actions,
  overlap = false,
}: {
  tone: SectionBannerTone;
  title: string;
  subtitle?: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  overlap?: boolean;
}) {
  const palette = BANNER_VARS[tone];
  return (
    <header
      className={`relative overflow-hidden ${overlap ? "pb-16 md:pb-20" : "pb-7"} pt-7 md:pt-8 px-5 md:px-10`}
      style={{ backgroundColor: palette.bg, color: palette.text }}
    >
      {tone === "home" ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-14 flex flex-col justify-between py-2 opacity-20"
        >
          {[0, 1, 2, 3, 4].map((line) => (
            <div key={line} className="h-[3px] w-full bg-black" />
          ))}
        </div>
      ) : null}
      {actions ? null : <BannerGraphic tone={tone} />}
      <div className="relative z-10 max-w-6xl mx-auto flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight leading-tight">
            {title}
          </h1>
          {subtitle ? (
            <p className="text-sm md:text-base font-semibold" style={{ color: palette.sub }}>
              {subtitle}
            </p>
          ) : null}
          {meta ? <div className="pt-1">{meta}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
      </div>
    </header>
  );
}

export function DrillArtwork({
  kind,
}: {
  kind: "sightreading" | "dropout" | "parrot" | "polyrhythm" | "rudiments" | "curriculum" | "editor";
}) {
  switch (kind) {
    case "sightreading":
      return (
        <svg viewBox="0 0 240 130" aria-hidden="true" className="w-full h-full">
          <line x1="16" y1="92" x2="224" y2="92" stroke="rgba(255,255,255,0.35)" strokeWidth="4" />
          <rect x="86" y="24" width="66" height="12" rx="4" fill="#ffe4e6" />
          <rect x="86" y="24" width="10" height="68" rx="3" fill="#ffe4e6" />
          <rect x="142" y="24" width="10" height="68" rx="3" fill="#ffe4e6" />
          <ellipse cx="76" cy="92" rx="16" ry="12" fill="#ffe4e6" />
          <ellipse cx="132" cy="92" rx="16" ry="12" fill="#ffe4e6" />
          <rect x="190" y="34" width="10" height="58" rx="3" fill="#fecdd3" />
          <ellipse cx="180" cy="92" rx="16" ry="12" fill="#fecdd3" />
        </svg>
      );
    case "dropout":
      return (
        <svg viewBox="0 0 240 150" aria-hidden="true" className="w-full h-full">
          <path d="M84 132 L106 24 L134 24 L156 132 Z" fill="rgba(255,255,255,0.16)" />
          <rect x="78" y="114" width="84" height="22" rx="8" fill="rgba(15,23,42,0.45)" />
          <line x1="120" y1="112" x2="88" y2="38" stroke="rgba(15,23,42,0.5)" strokeWidth="7" strokeLinecap="round" />
          <line x1="120" y1="112" x2="154" y2="34" stroke="#cbd5e1" strokeWidth="7" strokeLinecap="round" />
          <rect x="135" y="48" width="22" height="18" rx="4" transform="rotate(24 146 57)" fill="#e2e8f0" />
          <circle cx="120" cy="112" r="9" fill="#f8fafc" />
        </svg>
      );
    case "polyrhythm":
      return (
        <svg viewBox="0 0 240 150" aria-hidden="true" className="w-full h-full">
          <circle cx="120" cy="75" r="54" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="8" />
          <polygon points="120,21 168,102 72,102" fill="rgba(153,246,228,0.48)" stroke="#99f6e4" strokeWidth="3" />
          <polygon points="120,21 174,75 120,129 66,75" fill="rgba(45,212,191,0.24)" stroke="rgba(255,255,255,0.35)" strokeWidth="2.5" />
          <circle cx="120" cy="21" r="7" fill="#ffffff" />
          <circle cx="168" cy="102" r="7" fill="#ffffff" />
          <circle cx="72" cy="102" r="7" fill="#ffffff" />
          <circle cx="174" cy="75" r="5.5" fill="#99f6e4" />
          <circle cx="120" cy="129" r="5.5" fill="#99f6e4" />
          <circle cx="66" cy="75" r="5.5" fill="#99f6e4" />
        </svg>
      );
    case "parrot":
      return (
        <svg viewBox="0 0 240 150" aria-hidden="true" className="w-full h-full">
          <path d="M88 135 C86 78 96 42 132 42 C156 42 170 58 170 84 L170 135 Z" fill="#86efac" />
          <path d="M164 68 C186 72 190 96 168 104 Z" fill="#fef08a" />
          <circle cx="136" cy="74" r="16" fill="#ffffff" />
          <circle cx="139" cy="74" r="8" fill="#14532d" />
          <circle cx="142" cy="71" r="3" fill="#ffffff" />
          <path d="M92 94 C112 96 122 114 114 135 L90 135 Z" fill="#4ade80" />
        </svg>
      );
    case "rudiments":
      return (
        <svg viewBox="0 0 180 140" aria-hidden="true" className="w-full h-full">
          <text x="18" y="64" fill="#fed7aa" fontFamily="Nunito, sans-serif" fontWeight="900" fontSize="42" letterSpacing="4">
            RLRR
          </text>
          <text x="18" y="114" fill="#fdba74" fontFamily="Nunito, sans-serif" fontWeight="900" fontSize="42" letterSpacing="4">
            LRLL
          </text>
        </svg>
      );
    case "curriculum":
      return (
        <svg viewBox="0 0 180 140" aria-hidden="true" className="w-full h-full">
          <circle cx="44" cy="96" r="16" fill="#c7d2fe" />
          <circle cx="92" cy="68" r="19" fill="#e0e7ff" />
          <circle cx="140" cy="40" r="22" fill="#ffffff" />
          <path d="M58 88 L74 78 M108 58 L120 51" stroke="#a5b4fc" strokeWidth="6" strokeLinecap="round" />
        </svg>
      );
    case "editor":
      return (
        <svg viewBox="0 0 180 140" aria-hidden="true" className="w-full h-full">
          {[0, 1, 2, 3].map((c) =>
            [0, 1, 2].map((r) => (
              <rect
                key={`${c}-${r}`}
                x={20 + c * 36}
                y={24 + r * 32}
                width="28"
                height="22"
                rx="6"
                fill="#ffedd5"
                opacity={(c + r) % 2 === 0 ? 0.95 : 0.35}
              />
            )),
          )}
        </svg>
      );
  }
}
