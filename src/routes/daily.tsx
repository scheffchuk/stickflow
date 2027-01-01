import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, CheckCircle2, Copy, Play, Share2, Trophy } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { NotationPreview } from "@/components/NotationStage";
import { SectionBanner } from "@/components/SectionArt";
import { StudioButton, StudioSwitch } from "@/components/ui/primitives";
import {
  buildDailyChallengeScore,
  generateSightReadingScore,
  getDailyChallengeSpec,
  type RhythmLevel,
} from "@/domain/generators";
import type { ScoreMode } from "@/domain/score";
import { isConvexConfigured } from "@/lib/auth";
import { fetchDailyLeaderboardFromConvex, syncGuestAndPullCloud } from "@/lib/convexSync";
import {
  updatePreferences,
  useStickFlowStore,
  useTodayYmd,
  type LocalDailyEntry,
} from "@/storage/progressStore";

interface DailySearchParams {
  seed?: number;
  level?: RhythmLevel;
  mode?: ScoreMode;
  bpm?: number;
}

function parseBoundedInt(raw: unknown, min: number, max: number, fallback: number): number {
  if (typeof raw === "string" && raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export const Route = createFileRoute("/daily")({
  validateSearch: (search: Record<string, unknown>): DailySearchParams => {
    const rawSeed = search.seed;
    if (
      rawSeed === undefined ||
      rawSeed === null ||
      (typeof rawSeed === "string" && rawSeed.trim() === "")
    ) {
      return {};
    }
    const seed = Number(rawSeed);
    if (!Number.isFinite(seed)) return {};
    const level = parseBoundedInt(search.level, 1, 8, 2) as RhythmLevel;
    const mode: ScoreMode = search.mode === "kit" ? "kit" : "snare";
    const bpm = parseBoundedInt(search.bpm, 40, 220, 96);
    return { seed: Math.trunc(seed) >>> 0, level, mode, bpm };
  },
  component: DailyChallengePage,
});

function DailyChallengePage() {
  const store = useStickFlowStore();
  const navigate = useNavigate();
  const today = useTodayYmd();
  const [copied, setCopied] = useState(false);
  const [cloudBoard, setCloudBoard] = useState<LocalDailyEntry[]>([]);
  const search = Route.useSearch();

  const isShared = search.seed !== undefined;
  const dailySpec = useMemo(() => getDailyChallengeSpec(today), [today]);
  const completedToday = store.progress.completedDailyDates.includes(today);

  useEffect(() => {
    if (!isConvexConfigured()) return;
    let cancelled = false;
    void fetchDailyLeaderboardFromConvex(today)
      .then((rows) => {
        if (!cancelled) setCloudBoard(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [today]);

  const score = useMemo(() => {
    if (search.seed !== undefined) {
      const level = search.level ?? (2 as RhythmLevel);
      const mode = search.mode ?? ("snare" as ScoreMode);
      const bpm = search.bpm ?? 96;
      return {
        ...generateSightReadingScore({
          seed: search.seed,
          level,
          mode,
          bars: 8,
          bpm,
          timeSignature: { beats: 4, beatValue: 4 },
          includeRests: true,
        }),
        title: `Friend Challenge · Level ${level}`,
      };
    }
    return buildDailyChallengeScore(today);
  }, [search.bpm, search.level, search.mode, search.seed, today]);

  const todaysBoard = useMemo(() => {
    const merged = new Map<string, LocalDailyEntry>();
    for (const row of cloudBoard) {
      merged.set(`${row.displayName}|${row.inputLane}`, row);
    }
    for (const row of store.dailyLeaderboardLocal) {
      if (row.dateKey !== today) continue;
      const key = `${row.displayName}|${row.inputLane}`;
      const existing = merged.get(key);
      if (!existing || row.accuracy > existing.accuracy) {
        merged.set(key, row);
      }
    }
    return [...merged.values()].sort((a, b) => b.accuracy - a.accuracy || b.bpm - a.bpm);
  }, [cloudBoard, store.dailyLeaderboardLocal, today]);

  const copyShareLink = async () => {
    if (typeof window === "undefined") return;
    const url = isShared
      ? window.location.href
      : `${window.location.origin}/daily?seed=${dailySpec.seed}&level=${dailySpec.level}&mode=${dailySpec.mode}&bpm=${dailySpec.bpm}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const launchPlay = () => {
    void navigate({
      to: "/play",
      search: isShared
        ? {
            kind: "daily",
            seed: search.seed,
            level: search.level,
            mode: search.mode,
            bpm: search.bpm,
            returnTo: "/daily",
          }
        : {
            kind: "daily",
            returnTo: "/daily",
          },
    });
  };

  return (
    <div className="space-y-6">
      <SectionBanner
        tone="daily"
        title={isShared ? "Friend Challenge" : "Daily Challenge"}
        subtitle={`${today} · Same 8-bar rhythmic passage for every drummer today.`}
      />

      <div className="max-w-5xl mx-auto px-4 md:px-10 space-y-6">
        {/* Glisso-style Featured Daily Challenge Card with Spacious 2-Bar Live Notation Preview */}
        <section className="sf-card overflow-hidden">
          <div className="px-5 py-5" style={{ backgroundColor: "var(--sf-card-crimson)" }}>
            <NotationPreview score={score} maxBars={2} inkColorOverride="#ffe4e6" />
          </div>

          <div className="p-5 md:p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-extrabold text-[var(--sf-text)]">{score.title}</h2>
                {!isShared && completedToday ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-extrabold"
                    style={{
                      backgroundColor: "var(--sf-perfect-soft)",
                      color: "var(--sf-perfect)",
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Played today
                  </span>
                ) : null}
              </div>
              <p className="text-sm font-semibold text-[var(--sf-muted)]">
                {score.mode === "kit" ? "Full Drum Kit" : "Snare / Practice Pad"} · {score.bars} bars
                · {score.bpm} BPM
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <StudioButton variant="primary" size="lg" onClick={launchPlay}>
                <Play className="h-4 w-4 fill-current" />
                Play Challenge
              </StudioButton>
              <StudioButton variant="secondary" size="md" onClick={() => void copyShareLink()}>
                {copied ? (
                  <Check className="h-4 w-4" style={{ color: "var(--sf-perfect)" }} />
                ) : (
                  <Share2 className="h-4 w-4" />
                )}
                {copied ? "Copied!" : "Challenge a Friend"}
                {!copied ? <Copy className="h-3.5 w-3.5 opacity-60" /> : null}
              </StudioButton>
            </div>
          </div>
        </section>

        {/* Clean Opt-In Daily Leaderboard */}
        <section className="sf-card p-5 md:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-[var(--sf-text)] flex items-center gap-2">
                <Trophy className="h-5 w-5" style={{ color: "var(--sf-accent-text)" }} />
                Daily Leaderboard
              </h2>
              <p className="text-xs font-semibold text-[var(--sf-muted)] mt-0.5">
                Opt-in only — displays your alias, score, and input lane.
              </p>
            </div>
            <StudioSwitch
              label="Post my score"
              checked={store.preferences.leaderboardOptIn}
              onCheckedChange={(v) => {
                updatePreferences({ leaderboardOptIn: v });
                void syncGuestAndPullCloud().catch(() => undefined);
              }}
            />
          </div>

          {todaysBoard.length === 0 ? (
            <div className="sf-card-subtle py-8 px-4 text-center text-sm font-semibold text-[var(--sf-muted)]">
              Turn on &ldquo;Post my score&rdquo; above and complete today&apos;s challenge to appear
              on the leaderboard.
            </div>
          ) : (
            <div className="divide-y divide-[var(--sf-border-subtle)]">
              {todaysBoard.map((entry, idx) => (
                <div
                  key={`${entry.dateKey}-${entry.displayName}-${entry.inputLane}`}
                  className="flex items-center justify-between py-3 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-7 font-mono text-xs font-extrabold text-[var(--sf-muted)]">
                      #{idx + 1}
                    </span>
                    <span className="font-extrabold text-[var(--sf-text)]">
                      {entry.displayName}
                    </span>
                    <span className="text-xs font-mono font-bold uppercase px-2 py-0.5 rounded-md bg-[var(--sf-surface-2)] text-[var(--sf-muted)]">
                      {entry.inputLane}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-xs">
                    <span className="text-[var(--sf-muted)] font-bold">{entry.bpm} BPM</span>
                    <span className="font-extrabold" style={{ color: "var(--sf-perfect)" }}>
                      {entry.accuracy}%
                    </span>
                    <span
                      className="rounded-md px-2 py-0.5 font-extrabold"
                      style={{
                        backgroundColor: "var(--sf-accent-soft)",
                        color: "var(--sf-accent-text)",
                      }}
                    >
                      {entry.grade === "TRY_AGAIN" ? "—" : entry.grade}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
