import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Check, ChevronRight, Lock, Play, ShieldCheck } from "lucide-react";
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
import { Tooltip } from "@/components/ui/tooltip";
import {
  ALL_CURRICULUM_LESSONS,
  CURRICULUM_UNITS,
  evaluateUnlocks,
  PLACEMENT_TEST_STAGES,
  type CurriculumUnit,
  type LessonProgressRecord,
  type UnlockState,
} from "@/domain/curriculum";
import { fontWeights } from "@/lib/font-weight";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import { useStickFlowStore } from "@/storage/progressStore";

interface CurriculumSearchParams {
  all?: boolean;
}

export const Route = createFileRoute("/curriculum")({
  validateSearch: (search: Record<string, unknown>): CurriculumSearchParams => ({
    all: search.all === true || search.all === "true" || search.all === "1" ? true : undefined,
  }),
  component: CurriculumPage,
});

function UnitSection({
  unit,
  unlocks,
  lessonProgress,
}: {
  unit: CurriculumUnit;
  unlocks: UnlockState;
  lessonProgress: Record<string, LessonProgressRecord>;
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
        <Tooltip content={unit.unlocksSummary} side="top">
          <span className={cn(typeClass("caption"), "text-muted-foreground")}>
            {unit.lessons.filter((l) => unlocks.masteredLessonIds.has(l.id)).length} of{" "}
            {unit.lessons.length} mastered
          </span>
        </Tooltip>
      </div>

      <CardGroup
        columns={3}
        separated
        border="outlined"
        className="!grid-cols-1 md:!grid-cols-3"
      >
        {unit.lessons.map((lesson) => {
          const unlocked = unlocks.unlockedLessonIds.has(lesson.id);
          const mastered = unlocks.masteredLessonIds.has(lesson.id);
          const isRecommended = unlocks.nextRecommendedLesson.id === lesson.id;
          const record = lessonProgress[lesson.id];

          if (unlocked) {
            return (
              <Card
                key={lesson.id}
                selected={isRecommended}
                label={`Start lesson ${lesson.unitNumber}.${lesson.lessonNumber} ${lesson.title}`}
                onClick={() =>
                  void navigate({
                    to: "/play",
                    search: { kind: "lesson", id: lesson.id, returnTo: "/curriculum" },
                  })
                }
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

          const lessonIndex = ALL_CURRICULUM_LESSONS.findIndex((l) => l.id === lesson.id);
          const prevLesson = lessonIndex > 0 ? ALL_CURRICULUM_LESSONS[lessonIndex - 1] : undefined;
          const reqLabel = prevLesson
            ? `Lesson ${prevLesson.unitNumber}.${prevLesson.lessonNumber}`
            : "Lesson 1.1";

          return (
            <Card
              key={lesson.id}
              label={`${lesson.title} requires ${reqLabel}`}
              onClick={() =>
                void navigate({
                  to: "/play",
                  search: { kind: "lesson", id: lesson.id, returnTo: "/curriculum" },
                })
              }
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
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);
  const [placementOpen, setPlacementOpen] = useState(false);

  const totalLessons = ALL_CURRICULUM_LESSONS.length;
  const masteredCount = unlocks.masteredLessonIds.size;
  const pct = Math.round((masteredCount / Math.max(1, totalLessons)) * 100);

  const highestUnlockedUnitIndex = CURRICULUM_UNITS.reduce(
    (maxIdx, unit, idx) =>
      unit.lessons.some((l) => unlocks.unlockedLessonIds.has(l.id)) ? idx : maxIdx,
    0,
  );
  const defaultVisibleCount = Math.min(CURRICULUM_UNITS.length, highestUnlockedUnitIndex + 2);
  const showAllUnits = Boolean(search.all) || defaultVisibleCount >= CURRICULUM_UNITS.length;
  const visibleUnits = showAllUnits
    ? CURRICULUM_UNITS
    : CURRICULUM_UNITS.slice(0, defaultVisibleCount);
  const hiddenCount = CURRICULUM_UNITS.length - visibleUnits.length;

  return (
    <PageContainer>
      <PageHeader
        title="Curriculum"
        actions={
          <>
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
            unlocks={unlocks}
            lessonProgress={store.progress.lessonProgress}
          />
        ))}
      </div>

      {hiddenCount > 0 ? (
        <div>
          <Button
            variant="secondary"
            onClick={() => void navigate({ to: "/curriculum", search: { all: true } })}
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
              returnTo: "/curriculum",
            },
          });
        }}
      />
    </PageContainer>
  );
}
