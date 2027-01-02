import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { BookOpen, Check, ChevronRight, Clock, Play, RotateCcw } from "lucide-react";
import { useState } from "react";
import { NotationPreview } from "@/components/NotationStage";
import { PageContainer, PageHeader } from "@/components/PageHeader";
import { useResolvedTheme } from "@/components/theme-provider";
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
import { Tabs, TabsItem } from "@/components/ui/tabs";
import {
  getRoutineById,
  getRoutineTotalMinutes,
  PRACTICE_ROUTINES,
  ROUTINE_SCALE_OPTIONS,
  scaleStepDurationSeconds,
  type MetronomeSubdivision,
  type RoutineScale,
  type RoutineStep,
} from "@/domain/routines";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import { resetRoutineProgress, useStickFlowStore } from "@/storage/progressStore";

interface RoutinesSearchParams {
  routine?: string;
  scale?: RoutineScale;
}

const VALID_SCALES = new Set<RoutineScale>(ROUTINE_SCALE_OPTIONS.map((opt) => opt.scale));

export const Route = createFileRoute("/routines")({
  validateSearch: (search: Record<string, unknown>): RoutinesSearchParams => {
    const routine =
      typeof search.routine === "string" && getRoutineById(search.routine)
        ? search.routine
        : undefined;
    const scale =
      typeof search.scale === "string" && VALID_SCALES.has(search.scale as RoutineScale)
        ? (search.scale as RoutineScale)
        : undefined;
    return { routine, scale };
  },
  component: RoutinesPage,
});

function formatDurationBadge(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs === 0 ? `${mins} min` : `${mins}m ${secs}s`;
}

function formatSubdivisionLabel(sub: MetronomeSubdivision): string {
  switch (sub) {
    case 1:
      return "1/4 click";
    case 2:
      return "1/8 click";
    case 3:
      return "Triplet click";
    case 4:
      return "1/16 click";
  }
}

function RoutineStepInspector({
  routineId,
  step,
  stepIndex,
  scale,
  theme,
}: {
  routineId: string;
  step: RoutineStep;
  stepIndex: number;
  scale: RoutineScale;
  theme: "dark" | "light";
}) {
  const shape = useShape();
  const durationSec = scaleStepDurationSeconds(step.defaultMinutes, scale);

  return (
    <div
      className={cn(
        "flex flex-col gap-5 border border-border bg-surface-3 p-5",
        shape.container,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn(typeClass("caption"), "tabular-nums text-muted-foreground")}>
              Step {step.order} · {step.exerciseSource}
            </span>
            <Badge color="accent" variant="ghost" size="compact">
              {formatSubdivisionLabel(step.recommendedSubdivision)}
            </Badge>
          </div>
          <h3
            className={cn(typeClass("title"), "text-balance text-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            {step.title}
          </h3>
          <p className={cn(typeClass("caption"), "text-pretty text-muted-foreground")}>
            {step.focusCue}
          </p>
        </div>

        <Button
          variant="secondary"
          size="compact"
          leadingIcon={Play}
          render={
            <Link
              to="/play"
              search={{
                kind: "routine",
                id: routineId,
                step: stepIndex,
                scale,
                returnTo: "/routines",
              }}
            />
          }
          nativeButton={false}
        >
          Practice step ({formatDurationBadge(durationSec)})
        </Button>
      </div>

      <NotationPreview score={step.score} maxBars={4} theme={theme} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="flex flex-col gap-1.5 md:col-span-2">
          <span
            className={cn(typeClass("caption"), "text-muted-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            How to practice
          </span>
          <ul className="flex flex-col gap-1.5 pl-4 list-disc">
            {step.checkpoints.map((cp) => (
              <li key={cp} className={cn(typeClass("caption"), "text-foreground")}>
                {cp}
              </li>
            ))}
          </ul>
        </div>

        <div className={cn("flex flex-col gap-1.5 bg-hover p-3.5", shape.bg)}>
          <span
            className={cn(typeClass("caption"), "text-muted-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            Steady-tempo rule
          </span>
          <p className={cn(typeClass("caption"), "text-pretty text-foreground")}>
            {step.steadyTempoRule}
          </p>
          <span className={cn(typeClass("caption"), "mt-auto pt-2 tabular-nums text-muted-foreground")}>
            Target {step.score.bpm} BPM · {step.score.timeSignature.beats}/
            {step.score.timeSignature.beatValue}
          </span>
        </div>
      </div>
    </div>
  );
}

function RoutinesPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const store = useStickFlowStore();
  const theme = useResolvedTheme();

  const selectedRoutine = getRoutineById(search.routine) ?? PRACTICE_ROUTINES[0]!;
  const scale: RoutineScale = search.scale ?? "standard";
  const [previewStepIdx, setPreviewStepIdx] = useState(0);

  const clampedPreviewIdx = Math.min(previewStepIdx, selectedRoutine.steps.length - 1);
  const previewStep = selectedRoutine.steps[clampedPreviewIdx] ?? selectedRoutine.steps[0]!;
  const routineProgress = store.progress.routineProgress ?? {};
  const activeProgress = routineProgress[selectedRoutine.id];
  const completedStepSet = new Set(activeProgress?.completedStepIds ?? []);
  const totalMinutes = getRoutineTotalMinutes(selectedRoutine, scale);

  const firstUnfinishedIdx = selectedRoutine.steps.findIndex(
    (s) => !completedStepSet.has(s.id),
  );
  const resumeStepIdx = firstUnfinishedIdx >= 0 ? firstUnfinishedIdx : 0;

  const selectRoutine = (id: string) => {
    setPreviewStepIdx(0);
    void navigate({
      to: "/routines",
      replace: true,
      search: { routine: id, scale },
    });
  };

  const selectScale = (nextScale: RoutineScale) => {
    void navigate({
      to: "/routines",
      replace: true,
      search: { routine: selectedRoutine.id, scale: nextScale },
    });
  };

  const startFromBeginning = () => {
    resetRoutineProgress(selectedRoutine.id);
    void navigate({
      to: "/play",
      search: {
        kind: "routine",
        id: selectedRoutine.id,
        step: 0,
        scale,
        returnTo: "/routines",
      },
    });
  };

  return (
    <PageContainer>
      <PageHeader
        title="Routines"
        titleExtra={
          <Button
            variant="ghost"
            size="compact"
            leadingIcon={BookOpen}
            render={<Link to="/curriculum" />}
            nativeButton={false}
          >
            Full curriculum (32)
          </Button>
        }
        actions={
          <>
            {resumeStepIdx > 0 ? (
              <Button
                variant="secondary"
                leadingIcon={RotateCcw}
                onClick={startFromBeginning}
              >
                Start from step 1
              </Button>
            ) : null}
            <Button
              variant="primary"
              leadingIcon={Play}
              render={
                <Link
                  to="/play"
                  search={{
                    kind: "routine",
                    id: selectedRoutine.id,
                    step: resumeStepIdx,
                    scale,
                    returnTo: "/routines",
                  }}
                />
              }
              nativeButton={false}
            >
              {resumeStepIdx > 0
                ? `Resume step ${resumeStepIdx + 1}`
                : `Start routine (${totalMinutes} min)`}
            </Button>
          </>
        }
      />

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className={cn(typeClass("body"), "text-pretty text-muted-foreground")}>
            Timed, looped practice blocks built around clean rebound, subdivision control, and hand symmetry.
          </p>
          <Tabs
            size="compact"
            selectedIndex={Math.max(
              0,
              ROUTINE_SCALE_OPTIONS.findIndex((opt) => opt.scale === scale),
            )}
            onSelect={(idx) =>
              selectScale(ROUTINE_SCALE_OPTIONS[idx]?.scale ?? "standard")
            }
            aria-label="Routine duration"
          >
            {ROUTINE_SCALE_OPTIONS.map((opt, idx) => (
              <TabsItem key={opt.scale} index={idx} label={opt.label} />
            ))}
          </Tabs>
        </div>

        <CardGroup
          columns={3}
          separated
          border="outlined"
          className="!grid-cols-1 md:!grid-cols-3"
        >
          {PRACTICE_ROUTINES.map((routine) => {
            const isSelected = routine.id === selectedRoutine.id;
            const rec = routineProgress[routine.id];
            const mins = getRoutineTotalMinutes(routine, scale);
            return (
              <Card
                key={routine.id}
                selected={isSelected}
                label={routine.title}
                onClick={() => selectRoutine(routine.id)}
                className="justify-between"
              >
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn(typeClass("caption"), "text-muted-foreground")}>
                      {routine.level}
                    </span>
                    {rec && rec.completions > 0 ? (
                      <Badge color="emerald" variant="ghost" size="compact">
                        <span className="tabular-nums">{rec.completions}× done</span>
                      </Badge>
                    ) : null}
                  </div>
                  <CardTitle>{routine.title}</CardTitle>
                  <CardDescription>{routine.focusArea}</CardDescription>
                </CardHeader>
                <CardFooter className="justify-between">
                  <span
                    className={cn(
                      typeClass("caption"),
                      "inline-flex items-center gap-1.5 tabular-nums text-muted-foreground",
                    )}
                  >
                    <Clock size={14} strokeWidth={1.5} />
                    {mins} min · {routine.steps.length} steps
                  </span>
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
      </section>

      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex flex-col gap-1">
            <h2
              className={cn(typeClass("title"), "text-balance text-foreground")}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              {selectedRoutine.title}
            </h2>
            <p className={cn(typeClass("caption"), "text-pretty text-muted-foreground")}>
              {selectedRoutine.subtitle}
            </p>
          </div>
          <span className={cn(typeClass("caption"), "text-muted-foreground")}>
            {selectedRoutine.sourceNote}
          </span>
        </div>

        <CardGroup orientation="inline" border="outlined">
          {selectedRoutine.steps.map((step, idx) => {
            const done = completedStepSet.has(step.id);
            const active = idx === clampedPreviewIdx;
            const sec = scaleStepDurationSeconds(step.defaultMinutes, scale);
            return (
              <Card
                key={step.id}
                selected={active}
                label={`Preview step ${step.order}: ${step.title}`}
                onClick={() => setPreviewStepIdx(idx)}
              >
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        typeClass("caption"),
                        "tabular-nums text-muted-foreground",
                      )}
                      style={{ fontVariationSettings: fontWeights.semibold }}
                    >
                      {step.order}.
                    </span>
                    <CardTitle>{step.title}</CardTitle>
                    {done ? (
                      <Check
                        size={15}
                        strokeWidth={2}
                        className="shrink-0"
                        style={{ color: "var(--fluid-accent)" }}
                      />
                    ) : null}
                  </div>
                  <CardDescription>{step.subtitle}</CardDescription>
                </CardHeader>
                <CardFooter className="gap-3">
                  <span
                    className={cn(
                      typeClass("caption"),
                      "tabular-nums text-muted-foreground",
                    )}
                  >
                    {step.score.bpm} BPM · {formatDurationBadge(sec)}
                  </span>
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

        <RoutineStepInspector
          routineId={selectedRoutine.id}
          step={previewStep}
          stepIndex={clampedPreviewIdx}
          scale={scale}
          theme={theme}
        />
      </section>
    </PageContainer>
  );
}
