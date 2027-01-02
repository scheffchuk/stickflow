import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  BookOpen,
  Check,
  ChevronRight,
  ExternalLink,
  Lock,
  Play,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProgressBar } from "@/components/ui/progress";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import {
  ALL_CURRICULUM_LESSONS,
  CURRICULUM_UNITS,
  evaluateUnlocks,
  PLACEMENT_TEST_STAGES,
  type CurriculumLesson,
  type CurriculumUnit,
  type LessonProgressRecord,
  type UnlockState,
} from "@/domain/curriculum";
import {
  ALL_DIMITRI_LESSONS,
  DIMITRI_CHANNEL_PRINCIPLES,
  DIMITRI_CURRICULUM_UNITS,
  evaluateDimitriUnlocks,
  getYouTubeUrl,
  type CurriculumTrackId,
  type DimitriUnit,
} from "@/domain/dimitriCurriculum";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import { useStickFlowStore } from "@/storage/progressStore";

interface CurriculumSearchParams {
  track?: CurriculumTrackId;
  all?: boolean;
}

export const Route = createFileRoute("/curriculum")({
  validateSearch: (search: Record<string, unknown>): CurriculumSearchParams => ({
    track: search.track === "dimitri" ? "dimitri" : undefined,
    all: search.all === true || search.all === "true" || search.all === "1" ? true : undefined,
  }),
  component: CurriculumPage,
});

function UnitGuideDialog({
  unit,
  onClose,
}: {
  unit: DimitriUnit | null;
  onClose: () => void;
}) {
  const shape = useShape();
  return (
    <Dialog open={unit !== null} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent size="lg" className="max-h-[85dvh] overflow-y-auto">
        {unit ? (
          <>
            <DialogHeader>
              <DialogTitle>
                Unit {unit.unitNumber}: {unit.title}
              </DialogTitle>
            </DialogHeader>
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <span
                  className={cn(typeClass("caption"), "text-muted-foreground")}
                  style={{ fontVariationSettings: fontWeights.semibold }}
                >
                  Core principles
                </span>
                <ul className="flex flex-col gap-1.5 pl-4 list-disc">
                  {unit.corePrinciples.map((p) => (
                    <li key={p} className={cn(typeClass("body"), "text-foreground")}>
                      {p}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-col gap-2.5 border-t border-border/60 pt-4">
                <span
                  className={cn(typeClass("caption"), "text-muted-foreground")}
                  style={{ fontVariationSettings: fontWeights.semibold }}
                >
                  Common mistakes and fixes
                </span>
                <div className="flex flex-col gap-2">
                  {unit.commonMistakes.map((m) => (
                    <div key={m.mistake} className={cn("bg-hover p-3", shape.bg)}>
                      <p
                        className={cn(typeClass("caption"), "text-foreground")}
                        style={{ fontVariationSettings: fontWeights.semibold }}
                      >
                        {m.mistake}
                      </p>
                      <p className={cn(typeClass("caption"), "mt-1 text-muted-foreground")}>
                        {m.fix}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2 border-t border-border/60 pt-4">
                <span
                  className={cn(typeClass("caption"), "text-muted-foreground")}
                  style={{ fontVariationSettings: fontWeights.semibold }}
                >
                  Source lessons
                </span>
                <CardGroup orientation="inline" border="outlined">
                  {unit.sourceVideos.map((vid) => (
                    <Card
                      key={vid.videoId}
                      label={`Watch ${vid.title} on YouTube`}
                      onClick={() =>
                        window.open(getYouTubeUrl(vid), "_blank", "noopener,noreferrer")
                      }
                    >
                      <CardHeader>
                        <CardTitle>{vid.title}</CardTitle>
                      </CardHeader>
                      <CardFooter>
                        <ExternalLink size={14} strokeWidth={1.5} className="shrink-0 text-muted-foreground" />
                      </CardFooter>
                    </Card>
                  ))}
                </CardGroup>
              </div>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ChannelPrinciplesDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const shape = useShape();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{DIMITRI_CHANNEL_PRINCIPLES.title}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-5">
          <p className={cn(typeClass("body"), "text-muted-foreground")}>
            {DIMITRI_CHANNEL_PRINCIPLES.subtitle}
          </p>
          <div className="flex flex-col gap-2">
            <span
              className={cn(typeClass("caption"), "text-muted-foreground")}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              Core practice principles
            </span>
            <ul className="flex flex-col gap-2 pl-4 list-disc">
              {DIMITRI_CHANNEL_PRINCIPLES.principles.map((p) => (
                <li key={p} className={cn(typeClass("body"), "text-foreground")}>
                  {p}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-2 border-t border-border/60 pt-4">
            <span
              className={cn(typeClass("caption"), "text-muted-foreground")}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              Self-taught mistake diagnostics
            </span>
            <div className="flex flex-col gap-2">
              {DIMITRI_CHANNEL_PRINCIPLES.diagnostics.map((d) => (
                <div key={d.mistake} className={cn("bg-hover p-3", shape.bg)}>
                  <p
                    className={cn(typeClass("caption"), "text-foreground")}
                    style={{ fontVariationSettings: fontWeights.semibold }}
                  >
                    {d.mistake}
                  </p>
                  <p className={cn(typeClass("caption"), "mt-1 text-muted-foreground")}>
                    {d.fix}
                  </p>
                </div>
              ))}
            </div>
          </div>
          <div className="flex justify-end border-t border-border/60 pt-3">
            <Button
              variant="secondary"
              size="compact"
              render={<Link to="/routines" />}
              nativeButton={false}
            >
              Open timed routines
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function UnitSection({
  unit,
  track,
  allLessons,
  unlocks,
  lessonProgress,
  onOpenUnitGuide,
}: {
  unit: CurriculumUnit;
  track: CurriculumTrackId;
  allLessons: readonly CurriculumLesson[];
  unlocks: UnlockState;
  lessonProgress: Record<string, LessonProgressRecord>;
  onOpenUnitGuide?: () => void;
}) {
  const navigate = useNavigate();
  const unitComplete = unlocks.completedUnitNumbers.has(unit.unitNumber);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2
            className={cn(typeClass("title"), "text-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            Unit {unit.unitNumber}: {unit.title}
          </h2>
          {unitComplete ? (
            <Badge color="emerald" variant="solid" size="compact">
              Mastered
            </Badge>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {onOpenUnitGuide ? (
            <Button variant="ghost" size="compact" leadingIcon={BookOpen} onClick={onOpenUnitGuide}>
              Unit guide
            </Button>
          ) : null}
          <Tooltip content={unit.unlocksSummary} side="top">
            <span className={cn(typeClass("caption"), "text-muted-foreground")}>
              {unit.lessons.filter((l) => unlocks.masteredLessonIds.has(l.id)).length} of{" "}
              {unit.lessons.length} mastered
            </span>
          </Tooltip>
        </div>
      </div>

      <CardGroup
        columns={track === "dimitri" ? 2 : 3}
        separated
        border="outlined"
        className={
          track === "dimitri"
            ? "!grid-cols-1 md:!grid-cols-2"
            : "!grid-cols-1 md:!grid-cols-3"
        }
      >
        {unit.lessons.map((lesson) => {
          const unlocked = unlocks.unlockedLessonIds.has(lesson.id);
          const mastered = unlocks.masteredLessonIds.has(lesson.id);
          const isRecommended = unlocks.nextRecommendedLesson.id === lesson.id;
          const record = lessonProgress[lesson.id];

          const launchLesson = () =>
            void navigate({
              to: "/play",
              search: {
                kind: "lesson",
                id: lesson.id,
                track: track === "dimitri" ? "dimitri" : undefined,
                returnTo: "/curriculum",
              },
            });

          if (unlocked) {
            return (
              <Card
                key={lesson.id}
                selected={isRecommended}
                label={`Start lesson ${lesson.unitNumber}.${lesson.lessonNumber} ${lesson.title}`}
                onClick={launchLesson}
                className="justify-between"
              >
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
                      Lesson {lesson.unitNumber}.{lesson.lessonNumber}
                    </span>
                    {mastered ? (
                      <Check
                        size={16}
                        strokeWidth={2}
                        style={{ color: "var(--fluid-accent)" }}
                      />
                    ) : isRecommended ? (
                      <Badge color="accent" variant="solid" size="compact">
                        Next
                      </Badge>
                    ) : null}
                  </div>
                  <CardTitle>{lesson.title}</CardTitle>
                  {track === "dimitri" ? (
                    <CardDescription>{lesson.summary}</CardDescription>
                  ) : null}
                </CardHeader>

                <CardFooter className="justify-between">
                  <div className={cn(typeClass("caption"), "flex items-center gap-3 tabular-nums text-muted-foreground")}>
                    <span>{lesson.targetBpm} BPM</span>
                    <span>
                      {record ? `Best ${record.bestAccuracy}%` : `Pass ${lesson.minAccuracy}%`}
                    </span>
                  </div>
                  <ChevronRight
                    size={16}
                    strokeWidth={1.5}
                    className="shrink-0 text-muted-foreground"
                  />
                </CardFooter>
              </Card>
            );
          }

          const lessonIndex = allLessons.findIndex((l) => l.id === lesson.id);
          const prevLesson = lessonIndex > 0 ? allLessons[lessonIndex - 1] : undefined;
          const reqLabel = prevLesson
            ? `Lesson ${prevLesson.unitNumber}.${prevLesson.lessonNumber}`
            : "Lesson 1.1";

          return (
            <Card
              key={lesson.id}
              label={`${lesson.title} requires ${reqLabel}`}
              onClick={launchLesson}
              className="justify-between"
            >
              <CardHeader>
                <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
                  Lesson {lesson.unitNumber}.{lesson.lessonNumber}
                </span>
                <CardTitle>
                  <span className="text-muted-foreground">{lesson.title}</span>
                </CardTitle>
              </CardHeader>

              <CardFooter className="justify-between">
                <span
                  className={cn(
                    typeClass("caption"),
                    "inline-flex items-center gap-1.5 tabular-nums text-muted-foreground",
                  )}
                >
                  <Lock size={14} strokeWidth={1.5} className="shrink-0" />
                  Requires {reqLabel}
                </span>
              </CardFooter>
            </Card>
          );
        })}
      </CardGroup>
    </section>
  );
}

function PlacementTestDialog({
  open,
  onOpenChange,
  placementLevel,
  onSelectStage,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placementLevel: number;
  onSelectStage: (stage: number) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg" className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Placement test</DialogTitle>
        </DialogHeader>
        <CardGroup orientation="inline" border="outlined">
          {PLACEMENT_TEST_STAGES.map((stage) => {
            const passed = placementLevel >= stage.stage;
            return (
              <Card
                key={stage.stage}
                label={stage.title}
                onClick={() => onSelectStage(stage.stage)}
              >
                <CardHeader>
                  <CardTitle>{stage.title}</CardTitle>
                  <CardDescription>{stage.description}</CardDescription>
                </CardHeader>
                <CardFooter>
                  {passed ? (
                    <Badge color="emerald" variant="solid" size="compact">
                      Passed
                    </Badge>
                  ) : null}
                  <ChevronRight
                    size={16}
                    strokeWidth={1.5}
                    className="shrink-0 text-muted-foreground"
                  />
                </CardFooter>
              </Card>
            );
          })}
        </CardGroup>
      </DialogContent>
    </Dialog>
  );
}

function CurriculumPage() {
  const search = Route.useSearch();
  const store = useStickFlowStore();
  const navigate = useNavigate();
  const activeTrack: CurriculumTrackId = search.track === "dimitri" ? "dimitri" : "core";

  const [placementOpen, setPlacementOpen] = useState(false);
  const [principlesOpen, setPrinciplesOpen] = useState(false);
  const [guideUnit, setGuideUnit] = useState<DimitriUnit | null>(null);

  const isDimitri = activeTrack === "dimitri";
  const allLessons: readonly CurriculumLesson[] = isDimitri
    ? ALL_DIMITRI_LESSONS
    : ALL_CURRICULUM_LESSONS;
  const units: readonly CurriculumUnit[] = isDimitri
    ? DIMITRI_CURRICULUM_UNITS
    : CURRICULUM_UNITS;
  const unlocks = isDimitri
    ? evaluateDimitriUnlocks(store.progress.lessonProgress, store.progress.placementLevel)
    : evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);

  const totalLessons = allLessons.length;
  const masteredCount = allLessons.filter((l) => unlocks.masteredLessonIds.has(l.id)).length;
  const pct = Math.round((masteredCount / Math.max(1, totalLessons)) * 100);

  const highestUnlockedUnitIndex = units.reduce(
    (maxIdx, unit, idx) =>
      unit.lessons.some((l) => unlocks.unlockedLessonIds.has(l.id)) ? idx : maxIdx,
    0,
  );
  const defaultVisibleCount = Math.min(units.length, highestUnlockedUnitIndex + 2);
  const showAllUnits = Boolean(search.all) || defaultVisibleCount >= units.length;
  const visibleUnits = showAllUnits ? units : units.slice(0, defaultVisibleCount);
  const hiddenCount = units.length - visibleUnits.length;

  const switchTrack = (nextTrack: CurriculumTrackId) => {
    void navigate({
      to: "/curriculum",
      replace: true,
      search: nextTrack === "dimitri" ? { track: "dimitri" } : {},
    });
  };

  return (
    <PageContainer>
      <PageHeader
        title="Curriculum"
        actions={
          <>
            {isDimitri ? (
              <Button
                variant="secondary"
                leadingIcon={BookOpen}
                onClick={() => setPrinciplesOpen(true)}
              >
                Practice system
              </Button>
            ) : null}
            <Tooltip
              content="Pass a scored passage at 85% accuracy to unlock later units."
              side="bottom"
            >
              <Button
                variant="secondary"
                leadingIcon={ShieldCheck}
                onClick={() => setPlacementOpen(true)}
              >
                Placement test
              </Button>
            </Tooltip>
            <Button
              variant="primary"
              leadingIcon={Play}
              render={
                <Link
                  to="/play"
                  search={{
                    kind: "lesson",
                    id: unlocks.nextRecommendedLesson.id,
                    track: isDimitri ? "dimitri" : undefined,
                    returnTo: "/curriculum",
                  }}
                />
              }
              nativeButton={false}
            >
              Start next lesson
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          size="compact"
          selectedIndex={isDimitri ? 1 : 0}
          onSelect={(idx) => switchTrack(idx === 1 ? "dimitri" : "core")}
          aria-label="Curriculum track"
        >
          <TabsItem index={0} label="StickFlow Core (18)" />
          <TabsItem index={1} label="Dimitri Fantini Method (32)" />
        </Tabs>

        {isDimitri ? (
          <span className={cn(typeClass("caption"), "text-muted-foreground")}>
            Synthesized from 96 lessons on @DimitriFantini
          </span>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className={cn(typeClass("body"), "tabular-nums text-foreground")}>
            {masteredCount} of {totalLessons} lessons mastered
          </span>
          <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
            {pct}%
          </span>
        </div>
        <ProgressBar value={pct} max={100} label="Curriculum mastery progress" />
      </div>

      <div className="flex flex-col gap-8">
        {visibleUnits.map((unit) => (
          <UnitSection
            key={unit.unitNumber}
            unit={unit}
            track={activeTrack}
            allLessons={allLessons}
            unlocks={unlocks}
            lessonProgress={store.progress.lessonProgress}
            onOpenUnitGuide={
              isDimitri ? () => setGuideUnit(unit as DimitriUnit) : undefined
            }
          />
        ))}
      </div>

      {hiddenCount > 0 ? (
        <div>
          <Button
            variant="secondary"
            onClick={() =>
              void navigate({
                to: "/curriculum",
                search: isDimitri ? { track: "dimitri", all: true } : { all: true },
              })
            }
          >
            Show more units ({hiddenCount})
          </Button>
        </div>
      ) : null}

      <PlacementTestDialog
        open={placementOpen}
        onOpenChange={setPlacementOpen}
        placementLevel={store.progress.placementLevel}
        onSelectStage={(stage) => {
          setPlacementOpen(false);
          void navigate({
            to: "/play",
            search: {
              kind: "placement",
              id: String(stage),
              track: isDimitri ? "dimitri" : undefined,
              returnTo: "/curriculum",
            },
          });
        }}
      />

      <ChannelPrinciplesDialog open={principlesOpen} onOpenChange={setPrinciplesOpen} />
      <UnitGuideDialog unit={guideUnit} onClose={() => setGuideUnit(null)} />
    </PageContainer>
  );
}
