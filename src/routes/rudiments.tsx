import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, Lock, Medal, Play, Search } from "lucide-react";
import { useMemo } from "react";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardFooter,
  CardGroup,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { evaluateUnlocks } from "@/domain/curriculum";
import { computeBpmMedal, type MedalTier } from "@/domain/gamification";
import { PAS_40_RUDIMENTS, type RudimentFamily } from "@/domain/rudiments";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import { useStickFlowStore } from "@/storage/progressStore";

type FamilyFilter = "all" | RudimentFamily;

interface RudimentsSearchParams {
  family?: FamilyFilter;
  q?: string;
  all?: boolean;
}

const VALID_FAMILIES = new Set<FamilyFilter>(["all", "rolls", "paradiddles", "flams", "drags"]);

export const Route = createFileRoute("/rudiments")({
  validateSearch: (search: Record<string, unknown>): RudimentsSearchParams => {
    const rawFam = typeof search.family === "string" ? (search.family as FamilyFilter) : undefined;
    const family = rawFam && VALID_FAMILIES.has(rawFam) && rawFam !== "all" ? rawFam : undefined;
    const q = typeof search.q === "string" && search.q.length > 0 ? search.q : undefined;
    const all = search.all === true || search.all === "true" || search.all === "1" ? true : undefined;
    return { family, q, all };
  },
  component: RudimentsPage,
});

const FAMILY_TABS: readonly { id: FamilyFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "rolls", label: "Rolls" },
  { id: "paradiddles", label: "Paradiddles" },
  { id: "flams", label: "Flams" },
  { id: "drags", label: "Drags" },
];

const FAMILY_META: readonly { id: RudimentFamily; title: string }[] = [
  { id: "rolls", title: "Rolls" },
  { id: "paradiddles", title: "Paradiddles" },
  { id: "flams", title: "Flams" },
  { id: "drags", title: "Drags" },
];

const INITIAL_CAP = 12;

function medalBadgeColor(medal: MedalTier) {
  switch (medal) {
    case "bronze":
      return "orange" as const;
    case "silver":
      return "gray" as const;
    case "gold":
      return "amber" as const;
    case "platinum":
      return "cyan" as const;
    case "none":
      return "gray" as const;
  }
}

function RudimentsPage() {
  const search = Route.useSearch();
  const store = useStickFlowStore();
  const navigate = useNavigate();
  const shape = useShape();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);

  const familyFilter: FamilyFilter = search.family ?? "all";
  const query = search.q ?? "";
  const showAll = Boolean(search.all) || query.trim().length > 0 || familyFilter !== "all";
  const familyIndex = Math.max(
    0,
    FAMILY_TABS.findIndex((t) => t.id === familyFilter),
  );

  const updateSearch = (patch: Partial<RudimentsSearchParams>) => {
    const next = { ...search, ...patch };
    void navigate({
      to: "/rudiments",
      replace: true,
      search: {
        family: next.family === "all" ? undefined : next.family,
        q: next.q ? next.q : undefined,
        all: next.all ? true : undefined,
      },
    });
  };

  const { groups, totalMatching, shownCount } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matching = PAS_40_RUDIMENTS.filter((r) => {
      if (familyFilter !== "all" && r.family !== familyFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.stickingSummary.toLowerCase().includes(q) ||
        String(r.number) === q
      );
    });
    const sliced = showAll ? matching : matching.slice(0, INITIAL_CAP);
    const grouped = FAMILY_META.map((fam) => ({
      ...fam,
      items: sliced.filter((r) => r.family === fam.id),
    })).filter((g) => g.items.length > 0);
    return { groups: grouped, totalMatching: matching.length, shownCount: sliced.length };
  }, [familyFilter, query, showAll]);

  const firstUnlocked = PAS_40_RUDIMENTS.find((r) => r.tier <= unlocks.maxRudimentTier) ?? PAS_40_RUDIMENTS[0]!;
  const remainingCount = totalMatching - shownCount;

  return (
    <PageContainer>
      <PageHeader
        title="Rudiments"
        actions={
          <>
            {unlocks.maxRudimentTier < 3 ? (
              <Tooltip
                content="Master Unit 2 and Unit 3 in Curriculum to unlock all 40 rudiments."
                side="bottom"
              >
                <Button
                  variant="secondary"
                  render={<Link to="/curriculum" />}
                  nativeButton={false}
                >
                  Unlock more in Curriculum
                </Button>
              </Tooltip>
            ) : null}
            <Button
              variant="primary"
              leadingIcon={Play}
              render={
                <Link
                  to="/play"
                  search={{ kind: "rudiment", id: firstUnlocked.id, returnTo: "/rudiments" }}
                />
              }
              nativeButton={false}
            >
              Start rudiment
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search
            size={15}
            strokeWidth={1.5}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search rudiments"
            value={query}
            onChange={(e) => updateSearch({ q: e.target.value })}
            placeholder="Search rudiments"
            className="pl-9"
          />
        </div>

        <Tabs
          selectedIndex={familyIndex}
          onSelect={(idx) =>
            updateSearch({ family: FAMILY_TABS[idx]?.id ?? "all", all: undefined })
          }
          aria-label="Filter rudiment family"
        >
          {FAMILY_TABS.map((tab, idx) => (
            <TabsItem key={tab.id} index={idx} label={tab.label} />
          ))}
        </Tabs>
      </div>

      {groups.length === 0 ? (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-4 border border-border bg-surface-3 px-4 py-4",
            shape.container,
          )}
        >
          <p className={cn(typeClass("body"), "text-pretty text-muted-foreground")}>
            No rudiments match &ldquo;{query}&rdquo;.
          </p>
          <Button variant="secondary" size="compact" onClick={() => updateSearch({ q: "" })}>
            Clear search
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((group) => (
            <section key={group.id} className="flex flex-col gap-2.5">
              <h2
                className={cn(typeClass("title"), "text-balance text-foreground")}
                style={{ fontVariationSettings: fontWeights.semibold }}
              >
                {group.title}
              </h2>

              <CardGroup
                orientation="inline"
                columns={2}
                border="outlined"
                className="!grid-cols-1 lg:!grid-cols-2"
              >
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
                    <Card
                      key={r.id}
                      label={
                        unlocked
                          ? `Play ${r.name}`
                          : `${r.name} requires Unit ${reqUnit}`
                      }
                      onClick={() =>
                        unlocked
                          ? void navigate({
                              to: "/play",
                              search: { kind: "rudiment", id: r.id, returnTo: "/rudiments" },
                            })
                          : void navigate({ to: "/curriculum" })
                      }
                    >
                      <CardHeader>
                        <CardTitle>
                          <span className="mr-2 tabular-nums text-muted-foreground">
                            {r.number}
                          </span>
                          <span className={!unlocked ? "text-muted-foreground" : undefined}>
                            {r.name}
                          </span>
                        </CardTitle>
                        <CardDescription className="truncate">
                          <span className="font-mono">
                            {r.stickingSummary.replace(/\s*\|\s*/g, "   ")}
                          </span>
                        </CardDescription>
                      </CardHeader>

                      <CardFooter className="gap-2.5">
                        {unlocked ? (
                          <>
                            {medal !== "none" ? (
                              <Badge color={medalBadgeColor(medal)} variant="solid" size="compact">
                                <span className="inline-flex items-center gap-1 capitalize">
                                  <Medal size={12} strokeWidth={2} className="shrink-0" />
                                  {medal}
                                </span>
                              </Badge>
                            ) : null}
                            <span
                              className={cn(
                                typeClass("caption"),
                                "tabular-nums text-muted-foreground",
                              )}
                            >
                              {best.bestBpm > 0 ? `${best.bestBpm} BPM` : `${r.targetBpm} BPM`}
                            </span>
                            <ChevronRight
                              size={16}
                              strokeWidth={1.5}
                              className="shrink-0 text-muted-foreground"
                            />
                          </>
                        ) : (
                          <span
                            className={cn(
                              typeClass("caption"),
                              "inline-flex items-center gap-1.5 text-muted-foreground",
                            )}
                          >
                            <Lock size={14} strokeWidth={1.5} className="shrink-0" />
                            Unit {reqUnit}
                          </span>
                        )}
                      </CardFooter>
                    </Card>
                  );
                })}
              </CardGroup>
            </section>
          ))}

          {remainingCount > 0 ? (
            <div>
              <Button variant="secondary" onClick={() => updateSearch({ all: true })}>
                <span className="tabular-nums">Show more ({remainingCount})</span>
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </PageContainer>
  );
}
