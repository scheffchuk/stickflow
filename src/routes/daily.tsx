import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, Copy, Play } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { NotationPreview } from "@/components/NotationStage";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { useResolvedTheme } from "@/components/theme-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tooltip } from "@/components/ui/tooltip";
import {
  buildDailyChallengeScore,
  generateSightReadingScore,
  getDailyChallengeSpec,
  type RhythmLevel,
} from "@/domain/generators";
import type { InputLane, ScoreMode } from "@/domain/score";
import { isConvexConfigured } from "@/lib/auth";
import { fetchDailyLeaderboardFromConvex, syncGuestAndPullCloud } from "@/lib/convexSync";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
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

function formatInputLane(lane: InputLane): string {
  if (lane === "midi") return "MIDI";
  if (lane === "mic") return "Mic";
  return "Keyboard";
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
  const resolvedTheme = useResolvedTheme();
  const navigate = useNavigate();
  const shape = useShape();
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
        title: `Friend challenge (Level ${level})`,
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
    <PageContainer>
      <PageHeader
        title={isShared ? "Friend challenge" : "Daily challenge"}
        actions={
          <>
            <Tooltip content="Copy a link so a friend can play this exact passage" side="bottom">
              <Button
                variant="secondary"
                leadingIcon={copied ? Check : Copy}
                onClick={() => void copyShareLink()}
              >
                {copied ? "Link copied" : "Copy link"}
              </Button>
            </Tooltip>
            <Button variant="primary" leadingIcon={Play} onClick={launchPlay}>
              Play challenge
            </Button>
          </>
        }
      />

      <section className={cn("overflow-hidden border border-border bg-surface-3", shape.container)}>
        <div className="px-5 py-5">
          <NotationPreview score={score} maxBars={2} theme={resolvedTheme} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border/60 px-5 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <span className={cn(typeClass("body"), "text-foreground")}>
              {score.mode === "kit" ? "Drum kit" : "Snare"}
            </span>
            <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
              {score.bars} bars
            </span>
            <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
              {score.bpm} BPM
            </span>
            <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
              {score.timeSignature.beats}/{score.timeSignature.beatValue}
            </span>
            {!isShared ? (
              <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
                {today}
              </span>
            ) : null}
          </div>

          {!isShared && completedToday ? (
            <Badge color="emerald" variant="solid" size="compact">
              <span className="inline-flex items-center gap-1">
                <Check size={12} strokeWidth={2} className="shrink-0" />
                Completed
              </span>
            </Badge>
          ) : null}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            className={cn(typeClass("title"), "text-balance text-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            Leaderboard
          </h2>
          <Tooltip
            content="Opt-in only. Shares your display name, score, tempo, and input type."
            side="left"
          >
            <div>
              <Switch
                label="Post my score"
                checked={store.preferences.leaderboardOptIn}
                onToggle={() => {
                  updatePreferences({ leaderboardOptIn: !store.preferences.leaderboardOptIn });
                  void syncGuestAndPullCloud().catch(() => undefined);
                }}
              />
            </div>
          </Tooltip>
        </div>

        {todaysBoard.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-14">Rank</TableHead>
                <TableHead>Drummer</TableHead>
                <TableHead>Input</TableHead>
                <TableHead>
                  <span className="block text-right">Tempo</span>
                </TableHead>
                <TableHead>
                  <span className="block text-right">Accuracy</span>
                </TableHead>
                <TableHead>
                  <span className="block text-right">Grade</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {todaysBoard.map((entry, idx) => (
                <TableRow
                  key={`${entry.dateKey}-${entry.displayName}-${entry.inputLane}`}
                  index={idx}
                >
                  <TableCell>
                    <span className="tabular-nums text-muted-foreground">{idx + 1}</span>
                  </TableCell>
                  <TableCell>
                    <span className="text-foreground">{entry.displayName}</span>
                  </TableCell>
                  <TableCell>
                    <span className="text-muted-foreground">{formatInputLane(entry.inputLane)}</span>
                  </TableCell>
                  <TableCell>
                    <span className="block text-right tabular-nums">{entry.bpm} BPM</span>
                  </TableCell>
                  <TableCell>
                    <span
                      className="block text-right tabular-nums"
                      style={{ color: "var(--fluid-accent)" }}
                    >
                      {entry.accuracy}%
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="block text-right tabular-nums text-foreground">
                      {entry.grade === "TRY_AGAIN" ? "—" : entry.grade}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : store.preferences.leaderboardOptIn ? (
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 border border-border bg-surface-3 px-4 py-4",
              shape.container,
            )}
          >
            <p className={cn(typeClass("body"), "text-pretty text-muted-foreground")}>
              No scores posted yet today.
            </p>
            <Button variant="secondary" size="compact" onClick={launchPlay}>
              Play challenge
            </Button>
          </div>
        ) : (
          <div
            className={cn(
              "flex flex-wrap items-center justify-between gap-3 border border-border bg-surface-3 px-4 py-4",
              shape.container,
            )}
          >
            <p className={cn(typeClass("body"), "text-pretty text-muted-foreground")}>
              Leaderboard sharing is off. Opt in to compare today&apos;s score with other drummers.
            </p>
            <Button
              variant="secondary"
              size="compact"
              onClick={() => {
                updatePreferences({ leaderboardOptIn: true });
                void syncGuestAndPullCloud().catch(() => undefined);
              }}
            >
              Opt in to leaderboard
            </Button>
          </div>
        )}
      </section>
    </PageContainer>
  );
}
