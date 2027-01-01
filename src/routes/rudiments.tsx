import { Link, createFileRoute } from "@tanstack/react-router";
import { Lock, Medal, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { PracticeStage } from "@/components/PracticeStage";
import { StudioSegmented } from "@/components/ui/primitives";
import { evaluateUnlocks } from "@/domain/curriculum";
import { computeBpmMedal, type MedalTier } from "@/domain/gamification";
import {
  buildRudimentScore,
  PAS_40_RUDIMENTS,
  type RudimentDefinition,
  type RudimentFamily,
} from "@/domain/rudiments";
import { useStickFlowStore } from "@/storage/progressStore";

export const Route = createFileRoute("/rudiments")({
  component: RudimentsPage,
});

const MEDAL_STYLES: Record<MedalTier, string> = {
  none: "text-[var(--sf-muted)] border-[var(--sf-border)] bg-[var(--sf-surface-2)]",
  bronze: "text-amber-600 border-amber-700/50 bg-amber-700/15",
  silver: "text-slate-300 border-slate-400/50 bg-slate-400/15",
  gold: "text-amber-400 border-amber-400/60 bg-amber-400/15",
  platinum: "text-cyan-300 border-cyan-400/60 bg-cyan-400/15",
};

function RudimentsPage() {
  const store = useStickFlowStore();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);
  const [family, setFamily] = useState<"all" | RudimentFamily>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>(PAS_40_RUDIMENTS[0]!.id);

  const selectedRudiment: RudimentDefinition = useMemo(
    () => PAS_40_RUDIMENTS.find((r) => r.id === selectedId) ?? PAS_40_RUDIMENTS[0]!,
    [selectedId],
  );

  const score = useMemo(() => buildRudimentScore(selectedRudiment), [selectedRudiment]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PAS_40_RUDIMENTS.filter((r) => {
      if (family !== "all" && r.family !== family) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.stickingSummary.toLowerCase().includes(q) ||
        String(r.number) === q
      );
    });
  }, [family, query]);

  const selectedLanes = store.progress.rudimentProgress[selectedRudiment.id] ?? {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[var(--sf-text)]">
            The 40 PAS Drum Rudiments
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            15 Rolls · 4 Paradiddles · 11 Flams · 10 Drags — tracked separately across Keys, MIDI,
            and Mic with Bronze/Silver/Gold/Platinum BPM medals.
          </p>
        </div>
        <div className="text-xs text-[var(--sf-muted)]">
          Unlocked Tier: <strong className="text-[var(--sf-accent)]">Tier {unlocks.maxRudimentTier} / 3</strong>{" "}
          {unlocks.maxRudimentTier < 3 ? (
            <Link to="/curriculum" className="text-[var(--sf-accent)] underline ml-1">
              Unlock more via Curriculum
            </Link>
          ) : null}
        </div>
      </div>

      <div className="sf-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-bold text-[var(--sf-text)]">
            #{selectedRudiment.number} {selectedRudiment.name}
          </div>
          <p className="text-xs text-[var(--sf-muted)]">{selectedRudiment.description}</p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-mono">
          {(["keys", "midi", "mic"] as const).map((lane) => {
            const st = selectedLanes[lane];
            const medal = computeBpmMedal(
              st?.bestBpm ?? 0,
              selectedRudiment.targetBpm,
              st?.bestAccuracy ?? 0,
            );
            return (
              <span
                key={lane}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 ${MEDAL_STYLES[medal]}`}
              >
                <Medal className="h-3.5 w-3.5" />
                {lane.toUpperCase()}: {st?.bestBpm ? `${st.bestBpm} BPM` : "—"}
              </span>
            );
          })}
        </div>
      </div>

      <PracticeStage score={score} rudimentId={selectedRudiment.id} />

      <div className="sf-card p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StudioSegmented
            ariaLabel="Filter rudiment family"
            value={family}
            onValueChange={setFamily}
            options={[
              { value: "all", label: "All (40)" },
              { value: "rolls", label: "Rolls (15)" },
              { value: "paradiddles", label: "Paradiddles (4)" },
              { value: "flams", label: "Flams (11)" },
              { value: "drags", label: "Drags (10)" },
            ]}
          />

          <div className="relative w-full sm:w-64">
            <Search className="h-4 w-4 text-[var(--sf-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search rudiments"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search rudiment or #..."
              className="w-full rounded-lg bg-[var(--sf-surface-2)] border border-[var(--sf-border)] pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {filtered.map((r) => {
            const unlocked = r.tier <= unlocks.maxRudimentTier;
            const lanes = store.progress.rudimentProgress[r.id];
            const best = Object.values(lanes ?? {}).reduce(
              (acc, l) => (l && l.bestBpm > acc.bestBpm ? l : acc),
              { bestBpm: 0, bestAccuracy: 0, attempts: 0 },
            );
            const medal = computeBpmMedal(best.bestBpm, r.targetBpm, best.bestAccuracy);
            const active = selectedRudiment.id === r.id;

            return (
              <button
                key={r.id}
                type="button"
                disabled={!unlocked}
                onClick={() => setSelectedId(r.id)}
                className={`text-left rounded-xl border p-3 space-y-1.5 transition ${
                  !unlocked
                    ? "bg-[var(--sf-surface-2)]/40 border-[var(--sf-border)] opacity-55 cursor-not-allowed"
                    : active
                      ? "bg-[var(--sf-accent)]/12 border-[var(--sf-accent)] cursor-pointer"
                      : "bg-[var(--sf-surface-2)] border-[var(--sf-border)] hover:border-[var(--sf-accent)]/50 cursor-pointer"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-mono text-[var(--sf-muted)]">
                    #{r.number} · T{r.tier}
                  </span>
                  {!unlocked ? (
                    <Lock className="h-3.5 w-3.5 text-[var(--sf-muted)]" />
                  ) : (
                    <span
                      className={`rounded-full border px-1.5 py-0.5 text-[10px] font-bold uppercase ${MEDAL_STYLES[medal]}`}
                    >
                      {medal === "none" ? `${r.targetBpm} BPM` : medal}
                    </span>
                  )}
                </div>
                <div className="text-sm font-bold text-[var(--sf-text)] truncate">{r.name}</div>
                <div className="text-[11px] font-mono text-[var(--sf-muted)] truncate">
                  {r.stickingSummary}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
