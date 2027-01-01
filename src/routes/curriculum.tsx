import { createFileRoute } from "@tanstack/react-router";
import { Award, CheckCircle2, Lock, PlayCircle, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { PracticeStage } from "@/components/PracticeStage";
import { StudioButton, StudioDialog } from "@/components/ui/primitives";
import {
  ALL_CURRICULUM_LESSONS,
  CURRICULUM_UNITS,
  evaluateUnlocks,
  PLACEMENT_TEST_STAGES,
  type CurriculumLesson,
  type PlacementStage,
} from "@/domain/curriculum";
import { useStickFlowStore } from "@/storage/progressStore";

export const Route = createFileRoute("/curriculum")({
  component: CurriculumPage,
});

function CurriculumPage() {
  const store = useStickFlowStore();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);
  const [selectedLessonId, setSelectedLessonId] = useState<string>(
    unlocks.nextRecommendedLesson.id,
  );
  const [placementOpen, setPlacementOpen] = useState(false);
  const [activePlacement, setActivePlacement] = useState<PlacementStage | null>(null);

  const selectedLesson: CurriculumLesson =
    ALL_CURRICULUM_LESSONS.find(
      (l) => l.id === selectedLessonId && unlocks.unlockedLessonIds.has(l.id),
    ) ?? unlocks.nextRecommendedLesson;

  const activeScore = activePlacement ? activePlacement.score : selectedLesson.score;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-[var(--sf-text)]">
            Guided Drum Curriculum
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            Sequential mastery path—score <strong className="text-[var(--sf-text)]">≥85%</strong> at
            target BPM to unlock the next lesson and advanced drill tiers.
          </p>
        </div>

        <StudioButton variant="secondary" onClick={() => setPlacementOpen(true)}>
          <ShieldCheck className="h-4 w-4 text-[var(--sf-accent)]" />
          Played Placement Test (Level {store.progress.placementLevel}/3)
        </StudioButton>
      </div>

      {activePlacement ? (
        <div className="sf-card p-4 border-[var(--sf-accent)]/60 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wide text-[var(--sf-accent)]">
              Placement Test Active
            </div>
            <div className="text-sm font-bold text-[var(--sf-text)]">{activePlacement.title}</div>
            <div className="text-xs text-[var(--sf-muted)]">
              Score ≥{activePlacement.minAccuracy}% at {activePlacement.targetBpm}+ BPM to unlock
              through Unit {activePlacement.unlocksUpToUnit}.
            </div>
          </div>
          <StudioButton variant="ghost" size="sm" onClick={() => setActivePlacement(null)}>
            Exit Placement Test
          </StudioButton>
        </div>
      ) : null}

      <PracticeStage
        score={activeScore}
        lessonMeta={
          activePlacement
            ? undefined
            : {
                lessonId: selectedLesson.id,
                targetBpm: selectedLesson.targetBpm,
                minAccuracy: selectedLesson.minAccuracy,
              }
        }
        placementMeta={
          activePlacement
            ? {
                stage: activePlacement.stage,
                targetBpm: activePlacement.targetBpm,
                minAccuracy: activePlacement.minAccuracy,
              }
            : undefined
        }
        onTakeComplete={(res) => {
          if (
            activePlacement &&
            res.accuracy >= activePlacement.minAccuracy &&
            res.bpm >= activePlacement.targetBpm
          ) {
            setActivePlacement(null);
          }
        }}
      />

      <div className="space-y-4">
        {CURRICULUM_UNITS.map((unit) => {
          const unitComplete = unlocks.completedUnitNumbers.has(unit.unitNumber);
          return (
            <section key={unit.unitNumber} className="sf-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-[var(--sf-accent)]/15 px-2 py-0.5 text-xs font-bold text-[var(--sf-accent)]">
                      Unit {unit.unitNumber}
                    </span>
                    <h2 className="text-base font-bold text-[var(--sf-text)]">{unit.title}</h2>
                    {unitComplete ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                        <Award className="h-3.5 w-3.5" /> Mastered
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-[var(--sf-muted)] mt-1">{unit.subtitle}</p>
                </div>
                <span className="text-[11px] text-[var(--sf-muted)]">{unit.unlocksSummary}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {unit.lessons.map((lesson) => {
                  const unlocked = unlocks.unlockedLessonIds.has(lesson.id);
                  const mastered = unlocks.masteredLessonIds.has(lesson.id);
                  const rec = store.progress.lessonProgress[lesson.id];
                  const isCurrent = !activePlacement && selectedLesson.id === lesson.id;

                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => {
                        setActivePlacement(null);
                        setSelectedLessonId(lesson.id);
                      }}
                      className={`text-left rounded-xl border p-3.5 space-y-2 transition ${
                        !unlocked
                          ? "bg-[var(--sf-surface-2)]/40 border-[var(--sf-border)] opacity-55 cursor-not-allowed"
                          : isCurrent
                            ? "bg-[var(--sf-accent)]/12 border-[var(--sf-accent)] cursor-pointer"
                            : "bg-[var(--sf-surface-2)] border-[var(--sf-border)] hover:border-[var(--sf-accent)]/50 cursor-pointer"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono text-[var(--sf-muted)]">
                          Lesson {unit.unitNumber}.{lesson.lessonNumber}
                        </span>
                        {!unlocked ? (
                          <Lock className="h-4 w-4 text-[var(--sf-muted)]" />
                        ) : mastered ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <PlayCircle className="h-4 w-4 text-[var(--sf-accent)]" />
                        )}
                      </div>
                      <div className="text-sm font-bold text-[var(--sf-text)]">{lesson.title}</div>
                      <p className="text-xs text-[var(--sf-muted)] leading-snug">{lesson.summary}</p>
                      <div className="flex items-center justify-between text-[11px] font-mono pt-1 border-t border-[var(--sf-border)]/70">
                        <span className="text-[var(--sf-muted)]">{lesson.targetBpm} BPM · ≥{lesson.minAccuracy}%</span>
                        <span className={mastered ? "text-emerald-400" : "text-[var(--sf-muted)]"}>
                          {unlocked
                            ? rec
                              ? `Best ${rec.bestAccuracy}%`
                              : "Ready"
                            : "Master prev."}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <StudioDialog
        open={placementOpen}
        onOpenChange={setPlacementOpen}
        title="Played Placement Test"
        description="Already play drums? Pass a live scored check (≥85% accuracy at target BPM) to prove fundamentals and unlock ahead."
      >
        <div className="space-y-2.5">
          {PLACEMENT_TEST_STAGES.map((stage) => {
            const passed = store.progress.placementLevel >= stage.stage;
            return (
              <div
                key={stage.stage}
                className="sf-card-elevated p-3.5 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-bold text-[var(--sf-text)]">{stage.title}</div>
                  <p className="text-xs text-[var(--sf-muted)] mt-0.5">{stage.description}</p>
                </div>
                <StudioButton
                  size="sm"
                  variant={passed ? "secondary" : "primary"}
                  onClick={() => {
                    setActivePlacement(stage);
                    setPlacementOpen(false);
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
