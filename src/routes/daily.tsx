import { createFileRoute } from "@tanstack/react-router";
import { CalendarDays, Check, Copy, Share2, Trophy } from "lucide-react";
import { useMemo, useState } from "react";
import { PracticeStage } from "@/components/PracticeStage";
import { StudioButton, StudioSwitch } from "@/components/ui/primitives";
import {
  buildDailyChallengeScore,
  generateSightReadingScore,
  type RhythmLevel,
} from "@/domain/generators";
import type { ScoreMode } from "@/domain/score";
import {
  todayYmd,
  updatePreferences,
  useStickFlowStore,
} from "@/storage/progressStore";

interface DailySearchParams {
  seed?: number;
  level?: RhythmLevel;
  mode?: ScoreMode;
  bpm?: number;
}

export const Route = createFileRoute("/daily")({
  validateSearch: (search: Record<string, unknown>): DailySearchParams => {
    const seed = Number(search.seed);
    if (!Number.isFinite(seed) || search.seed === undefined) return {};
    const level = Math.max(1, Math.min(8, Number(search.level ?? 2))) as RhythmLevel;
    const mode: ScoreMode = search.mode === "kit" ? "kit" : "snare";
    const bpm = Math.max(40, Math.min(220, Number(search.bpm ?? 96)));
    return { seed, level, mode, bpm };
  },
  component: DailyChallengePage,
});

function DailyChallengePage() {
  const store = useStickFlowStore();
  const today = todayYmd();
  const [copied, setCopied] = useState(false);
  const search = Route.useSearch();

  const isShared = search.seed !== undefined;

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
        }),
        title: `Friend Challenge · Level ${level} (${mode === "kit" ? "Kit" : "Snare"})`,
      };
    }
    return buildDailyChallengeScore(today);
  }, [search.bpm, search.level, search.mode, search.seed, today]);

  const todaysBoard = useMemo(
    () =>
      store.dailyLeaderboardLocal
        .filter((e) => e.dateKey === today)
        .sort((a, b) => b.accuracy - a.accuracy || b.bpm - a.bpm),
    [store.dailyLeaderboardLocal, today],
  );

  const copyShareLink = async () => {
    if (typeof window === "undefined") return;
    const url = isShared
      ? window.location.href
      : `${window.location.origin}/daily?seed=${today.replaceAll("-", "")}&level=3&mode=${score.mode}&bpm=${score.bpm}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in non-secure context
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sf-accent)]">
            <CalendarDays className="h-3.5 w-3.5" />
            {isShared ? "Shared Link Challenge" : `Daily Challenge · ${today}`}
          </div>
          <h1 className="text-2xl font-black tracking-tight text-[var(--sf-text)] mt-0.5">
            {score.title}
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            One deterministic 8-bar reading challenge per day—same pattern for every drummer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <StudioSwitch
            label="Opt-in Leaderboard"
            checked={store.preferences.leaderboardOptIn}
            onCheckedChange={(v) => updatePreferences({ leaderboardOptIn: v })}
          />
          <StudioButton variant="secondary" size="sm" onClick={() => void copyShareLink()}>
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
            {copied ? "Link Copied!" : "Challenge a Friend"}
            {!copied ? <Copy className="h-3 w-3 opacity-60" /> : null}
          </StudioButton>
        </div>
      </div>

      <PracticeStage score={score} dailyDateKey={isShared ? undefined : today} />

      <section className="sf-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[var(--sf-text)] flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[var(--sf-accent)]" />
            Daily Leaderboard ({today})
          </h2>
          <span className="text-xs text-[var(--sf-muted)]">
            Opt-in only · Syncs globally when connected to Convex
          </span>
        </div>

        {todaysBoard.length === 0 ? (
          <p className="text-xs text-[var(--sf-muted)] py-4 text-center">
            Complete today&apos;s 8-bar challenge above to post your score on the board.
          </p>
        ) : (
          <div className="divide-y divide-[var(--sf-border)]">
            {todaysBoard.map((entry, idx) => (
              <div
                key={`${entry.dateKey}-${entry.displayName}-${entry.inputLane}`}
                className="flex items-center justify-between py-2.5 text-sm"
              >
                <div className="flex items-center gap-3">
                  <span className="w-6 font-mono text-xs text-[var(--sf-muted)]">#{idx + 1}</span>
                  <span className="font-semibold text-[var(--sf-text)]">{entry.displayName}</span>
                  <span className="text-[11px] font-mono uppercase text-[var(--sf-muted)]">
                    {entry.inputLane}
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                  <span className="text-[var(--sf-muted)]">{entry.bpm} BPM</span>
                  <span className="font-bold text-emerald-400">{entry.accuracy}%</span>
                  <span className="rounded bg-[var(--sf-accent)]/15 px-1.5 py-0.5 font-bold text-[var(--sf-accent)]">
                    {entry.grade === "TRY_AGAIN" ? "—" : entry.grade}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
