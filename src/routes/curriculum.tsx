import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Award, CheckCircle2, Lock, Play, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { SectionBanner } from "@/components/SectionArt";
import { StudioButton, StudioDialog, StudioProgress } from "@/components/ui/primitives";
import {
  ALL_CURRICULUM_LESSONS,
  CURRICULUM_UNITS,
  evaluateUnlocks,
  PLACEMENT_TEST_STAGES,
} from "@/domain/curriculum";
import { useStickFlowStore } from "@/storage/progressStore";

export const Route = createFileRoute("/curriculum")({
  component: CurriculumPage,
});

function CurriculumPage() {
  const store = useStickFlowStore();
  const navigate = useNavigate();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);
  const [placementOpen, setPlacementOpen] = useState(false);

  const totalLessons = ALL_CURRICULUM_LESSONS.length;
  const masteredCount = unlocks.masteredLessonIds.size;
  const pct = Math.round((masteredCount / Math.max(1, totalLessons)) * 100);

  return (
    <div className="space-y-6">
      <SectionBanner
        tone="curriculum"
        title="Curriculum"
        subtitle="Master each lesson at ≥85% accuracy to unlock the next unit and advanced drill tiers."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/play"
              search={{
                kind: "lesson",
                id: unlocks.nextRecommendedLesson.id,
                returnTo: "/curriculum",
              }}
              className="no-underline"
            >
              <StudioButton variant="primary">
                <Play className="h-4 w-4 fill-current" />
                Play Next Lesson
              </StudioButton>
            </Link>
            <button
              type="button"
              onClick={() => setPlacementOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-bold transition cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" />
              Placement Test ({store.progress.placementLevel}/3)
            </button>
          </div>
        }
      />

      <div className="max-w-6xl mx-auto px-4 md:px-10 space-y-6">
        {/* Clean Progress Summary */}
        <div className="sf-card p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1 min-w-[220px]">
            <div className="flex items-center justify-between text-sm font-extrabold">
              <span className="text-[var(--sf-text)]">
                {masteredCount} of {totalLessons} lessons mastered
              </span>
              <span className="font-mono text-[var(--sf-muted)]">{pct}%</span>
            </div>
            <StudioProgress value={pct} max={100} label="Curriculum mastery progress" />
          </div>
          <div className="text-xs font-bold text-[var(--sf-muted)]">
            Up next:{" "}
            <span className="text-[var(--sf-text)]">{unlocks.nextRecommendedLesson.title}</span>
          </div>
        </div>

        {/* Vertical Unit Path */}
        <div className="space-y-5">
          {CURRICULUM_UNITS.map((unit) => {
            const unitComplete = unlocks.completedUnitNumbers.has(unit.unitNumber);
            const firstLessonInUnit = unit.lessons[0]!;
            const unitUnlocked = unlocks.unlockedLessonIds.has(firstLessonInUnit.id);

            return (
              <section key={unit.unitNumber} className="sf-card p-5 md:p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-lg px-2.5 py-0.5 text-xs font-extrabold"
                        style={{
                          backgroundColor: unitComplete
                            ? "var(--sf-perfect-soft)"
                            : unitUnlocked
                              ? "var(--sf-accent-soft)"
                              : "var(--sf-surface-2)",
                          color: unitComplete
                            ? "var(--sf-perfect)"
                            : unitUnlocked
                              ? "var(--sf-accent-text)"
                              : "var(--sf-muted)",
                        }}
                      >
                        Unit {unit.unitNumber}
                      </span>
                      <h2 className="text-lg font-extrabold text-[var(--sf-text)]">{unit.title}</h2>
                      {unitComplete ? (
                        <span
                          className="inline-flex items-center gap-1 text-xs font-extrabold"
                          style={{ color: "var(--sf-perfect)" }}
                        >
                          <Award className="h-3.5 w-3.5" /> Mastered
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm font-medium text-[var(--sf-muted)]">{unit.subtitle}</p>
                  </div>
                  <span className="text-xs font-bold text-[var(--sf-muted)]">
                    {unit.unlocksSummary}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  {unit.lessons.map((lesson) => {
                    const unlocked = unlocks.unlockedLessonIds.has(lesson.id);
                    const mastered = unlocks.masteredLessonIds.has(lesson.id);
                    const rec = store.progress.lessonProgress[lesson.id];
                    const lessonIndex = ALL_CURRICULUM_LESSONS.findIndex((l) => l.id === lesson.id);
                    const prevLesson =
                      lessonIndex > 0 ? ALL_CURRICULUM_LESSONS[lessonIndex - 1] : undefined;
                    const isRecommended = unlocks.nextRecommendedLesson.id === lesson.id;

                    if (unlocked) {
                      return (
                        <div
                          key={lesson.id}
                          className="rounded-2xl border p-4 flex flex-col justify-between gap-3 transition"
                          style={{
                            backgroundColor: isRecommended
                              ? "var(--sf-accent-soft)"
                              : "var(--sf-surface-2)",
                            borderColor: isRecommended
                              ? "var(--sf-accent)"
                              : "var(--sf-border-subtle)",
                          }}
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-mono font-bold text-[var(--sf-muted)]">
                                Lesson {unit.unitNumber}.{lesson.lessonNumber}
                              </span>
                              {mastered ? (
                                <CheckCircle2
                                  className="h-4.5 w-4.5"
                                  style={{ color: "var(--sf-perfect)" }}
                                />
                              ) : isRecommended ? (
                                <span
                                  className="rounded-full px-2 py-0.5 text-xs font-extrabold"
                                  style={{
                                    backgroundColor: "var(--sf-accent)",
                                    color: "var(--sf-accent-ink)",
                                  }}
                                >
                                  Up Next
                                </span>
                              ) : null}
                            </div>
                            <h3 className="text-base font-extrabold text-[var(--sf-text)]">
                              {lesson.title}
                            </h3>
                            <p className="text-xs font-medium text-[var(--sf-muted)] leading-relaxed">
                              {lesson.summary}
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--sf-border-subtle)]">
                            <div className="text-xs font-mono text-[var(--sf-muted)]">
                              {lesson.targetBpm} BPM ·{" "}
                              {rec ? (
                                <strong
                                  style={{
                                    color: mastered ? "var(--sf-perfect)" : "var(--sf-text)",
                                  }}
                                >
                                  Best {rec.bestAccuracy}%
                                </strong>
                              ) : (
                                `≥${lesson.minAccuracy}%`
                              )}
                            </div>
                            <Link
                              to="/play"
                              search={{
                                kind: "lesson",
                                id: lesson.id,
                                returnTo: "/curriculum",
                              }}
                              className="no-underline"
                            >
                              <StudioButton
                                size="sm"
                                variant={isRecommended ? "primary" : "secondary"}
                              >
                                <Play className="h-3.5 w-3.5 fill-current" />
                                Play
                              </StudioButton>
                            </Link>
                          </div>
                        </div>
                      );
                    }

                    const launchTarget =
                      prevLesson && unlocks.unlockedLessonIds.has(prevLesson.id)
                        ? prevLesson
                        : unlocks.nextRecommendedLesson;

                    return (
                      <div
                        key={lesson.id}
                        className="rounded-2xl border border-[var(--sf-border-subtle)] bg-[var(--sf-surface-2)]/55 p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-mono font-bold text-[var(--sf-muted)]">
                              Lesson {unit.unitNumber}.{lesson.lessonNumber}
                            </span>
                            <Lock className="h-4 w-4 text-[var(--sf-muted)]" />
                          </div>
                          <h3 className="text-base font-extrabold text-[var(--sf-text)]/80">
                            {lesson.title}
                          </h3>
                          <p className="text-xs font-medium text-[var(--sf-muted)] leading-relaxed">
                            {lesson.summary}
                          </p>
                        </div>

                        <div className="pt-2.5 border-t border-[var(--sf-border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--sf-muted)]">
                            Requires{" "}
                            {prevLesson
                              ? `Lesson ${prevLesson.unitNumber}.${prevLesson.lessonNumber} (≥85%)`
                              : "previous lesson"}
                          </span>
                          <div className="flex items-center gap-2">
                            <Link
                              to="/play"
                              search={{
                                kind: "lesson",
                                id: launchTarget.id,
                                returnTo: "/curriculum",
                              }}
                              className="font-extrabold text-[var(--sf-accent-text)] hover:underline"
                            >
                              {launchTarget.id === prevLesson?.id
                                ? `Play ${launchTarget.unitNumber}.${launchTarget.lessonNumber} →`
                                : `Continue ${launchTarget.unitNumber}.${launchTarget.lessonNumber} →`}
                            </Link>
                            <button
                              type="button"
                              onClick={() => setPlacementOpen(true)}
                              className="font-bold text-[var(--sf-muted)] hover:text-[var(--sf-text)] underline cursor-pointer"
                            >
                              Test out
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      <StudioDialog
        open={placementOpen}
        onOpenChange={setPlacementOpen}
        title="Placement Test"
        description="Already comfortable on drums? Pass a short scored passage (≥85% accuracy at target BPM) to unlock ahead."
      >
        <div className="space-y-3">
          {PLACEMENT_TEST_STAGES.map((stage) => {
            const passed = store.progress.placementLevel >= stage.stage;
            return (
              <div
                key={stage.stage}
                className="sf-card-subtle p-4 flex items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="text-sm font-extrabold text-[var(--sf-text)]">{stage.title}</div>
                  <p className="text-xs font-medium text-[var(--sf-muted)]">{stage.description}</p>
                </div>
                <StudioButton
                  size="sm"
                  variant={passed ? "secondary" : "primary"}
                  onClick={() => {
                    setPlacementOpen(false);
                    void navigate({
                      to: "/play",
                      search: {
                        kind: "placement",
                        id: String(stage.stage),
                        returnTo: "/curriculum",
                      },
                    });
                  }}
                >
                  {passed ? "Passed ✓" : "Play Test"}
                </StudioButton>
              </div>
            );
          })}
        </div>
      </StudioDialog>
    </div>
  );
}
