import { createFileRoute, Link } from "@tanstack/react-router";
import { Lock, Medal, Play, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { SectionBanner } from "@/components/SectionArt";
import { StudioButton, StudioSegmented } from "@/components/ui/primitives";
import { evaluateUnlocks } from "@/domain/curriculum";
import { computeBpmMedal, type MedalTier } from "@/domain/gamification";
import { PAS_40_RUDIMENTS, type RudimentFamily } from "@/domain/rudiments";
import { useStickFlowStore } from "@/storage/progressStore";

export const Route = createFileRoute("/rudiments")({
  component: RudimentsPage,
});

const FAMILY_META: readonly { id: RudimentFamily; title: string; subtitle: string }[] = [
  { id: "rolls", title: "Rolls", subtitle: "Single, multiple-bounce, and double-stroke rolls (1–15)" },
  { id: "paradiddles", title: "Paradiddles", subtitle: "Alternating single & double diddle patterns (16–19)" },
  { id: "flams", title: "Flams", subtitle: "Grace-note strokes and flam rudiments (20–30)" },
  { id: "drags", title: "Drags", subtitle: "Double-grace drags, ruffs, and ratamacues (31–40)" },
];

function medalTokenStyle(medal: MedalTier): React.CSSProperties {
  switch (medal) {
    case "bronze":
      return { color: "var(--sf-medal-bronze)", backgroundColor: "var(--sf-medal-bronze-bg)" };
    case "silver":
      return { color: "var(--sf-medal-silver)", backgroundColor: "var(--sf-medal-silver-bg)" };
    case "gold":
      return { color: "var(--sf-medal-gold)", backgroundColor: "var(--sf-medal-gold-bg)" };
    case "platinum":
      return { color: "var(--sf-medal-platinum)", backgroundColor: "var(--sf-medal-platinum-bg)" };
    case "none":
      return { color: "var(--sf-muted)", backgroundColor: "var(--sf-surface-2)" };
  }
}

function RudimentsPage() {
  const store = useStickFlowStore();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);
  const [familyFilter, setFamilyFilter] = useState<"all" | RudimentFamily>("all");
  const [query, setQuery] = useState("");

  const filteredByFamily = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FAMILY_META.filter((fam) => familyFilter === "all" || fam.id === familyFilter)
      .map((fam) => ({
        ...fam,
        items: PAS_40_RUDIMENTS.filter((r) => {
          if (r.family !== fam.id) return false;
          if (!q) return true;
          return (
            r.name.toLowerCase().includes(q) ||
            r.stickingSummary.toLowerCase().includes(q) ||
            String(r.number) === q
          );
        }),
      }))
      .filter((group) => group.items.length > 0);
  }, [familyFilter, query]);

  return (
    <div className="space-y-6">
      <SectionBanner
        tone="rudiments"
        title="40 PAS Rudiments"
        subtitle="Build clean sticking, rebound control, and Bronze–Platinum BPM medals across Keys, MIDI, and Mic."
        actions={
          unlocks.maxRudimentTier < 3 ? (
            <Link to="/curriculum" className="no-underline">
              <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-bold transition">
                Tier {unlocks.maxRudimentTier}/3 unlocked · Unlock more in Curriculum →
              </span>
            </Link>
          ) : (
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/15 text-white text-sm font-bold">
              All 40 Rudiments Unlocked
            </span>
          )
        }
      />

      <div className="max-w-6xl mx-auto px-4 md:px-10 space-y-6">
        {/* Clean Search + Family Filter Bar (Glisso Drills style) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="h-4 w-4 text-[var(--sf-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Search rudiments"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search rudiments or sticking..."
              className="w-full rounded-xl bg-[var(--sf-surface)] border border-[var(--sf-border)] pl-10 pr-3.5 py-2.5 text-sm font-semibold text-[var(--sf-text)] shadow-xs"
            />
          </div>

          <StudioSegmented
            ariaLabel="Filter rudiment family"
            value={familyFilter}
            onValueChange={setFamilyFilter}
            options={[
              { value: "all", label: "All (40)" },
              { value: "rolls", label: "Rolls" },
              { value: "paradiddles", label: "Paradiddles" },
              { value: "flams", label: "Flams" },
              { value: "drags", label: "Drags" },
            ]}
          />
        </div>

        {/* Grouped Scannable 2-Column Family Lists (matching Glisso Drills) */}
        {filteredByFamily.map((group) => (
          <section key={group.id} className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
              <h2 className="text-xl font-extrabold text-[var(--sf-text)]">{group.title}</h2>
              <span className="text-xs font-semibold text-[var(--sf-muted)]">{group.subtitle}</span>
            </div>

            <div className="sf-card p-3 md:p-4 grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1">
              {group.items.map((r) => {
                const unlocked = r.tier <= unlocks.maxRudimentTier;
                const reqUnit = r.tier === 2 ? 2 : 3;
                const lanes = store.progress.rudimentProgress[r.id];
                const best = Object.values(lanes ?? {}).reduce(
                  (acc, l) => (l && l.bestBpm > acc.bestBpm ? l : acc),
                  { bestBpm: 0, bestAccuracy: 0, attempts: 0 },
                );
                const medal = computeBpmMedal(best.bestBpm, r.targetBpm, best.bestAccuracy);

                return (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 py-2.5 px-2.5 rounded-xl hover:bg-[var(--sf-surface-2)]/70 transition"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-bold text-[var(--sf-muted)] w-7 shrink-0">
                          #{r.number}
                        </span>
                        <span
                          className={`text-sm font-extrabold truncate ${
                            unlocked ? "text-[var(--sf-text)]" : "text-[var(--sf-muted)]"
                          }`}
                        >
                          {r.name}
                        </span>
                      </div>
                      <div className="pl-9 text-xs font-mono text-[var(--sf-muted)] truncate mt-0.5">
                        {r.stickingSummary}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {unlocked ? (
                        <>
                          <span
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold font-mono"
                            style={medalTokenStyle(medal)}
                          >
                            {medal !== "none" ? <Medal className="h-3.5 w-3.5" /> : null}
                            {best.bestBpm > 0 ? `${best.bestBpm} BPM` : `${r.targetBpm} BPM`}
                          </span>
                          <Link
                            to="/play"
                            search={{ kind: "rudiment", id: r.id, returnTo: "/rudiments" }}
                            className="no-underline"
                          >
                            <StudioButton size="sm" variant="secondary">
                              <Play className="h-3.5 w-3.5 fill-current" />
                              Play
                            </StudioButton>
                          </Link>
                        </>
                      ) : (
                        <Link
                          to="/curriculum"
                          className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold bg-[var(--sf-surface-2)] text-[var(--sf-muted)] hover:text-[var(--sf-text)] no-underline transition"
                          title={`Master Unit ${reqUnit} or pass Placement Test to unlock`}
                        >
                          <Lock className="h-3.5 w-3.5" />
                          <span>Unit {reqUnit} →</span>
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
