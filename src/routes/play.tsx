import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Headphones, Lock, RefreshCw } from "lucide-react";
import { useState } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import { PracticeStage, type PracticeStageNextAction } from "@/components/PracticeStage";
import { Button } from "@/components/ui/button";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { fontWeights } from "@/lib/font-weight";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/type-scale";
import { cn } from "@/lib/utils";
import {
  ALL_CURRICULUM_LESSONS,
  evaluateUnlocks,
  PLACEMENT_TEST_STAGES,
  type UnlockState,
} from "@/domain/curriculum";
import {
  buildDailySession,
  getCompletedStepIdSet,
  resolveDailySessionPreset,
  type DailySessionPreset,
} from "@/domain/dailySession";
import {
  buildDailyChallengeScore,
  buildParrotScore,
  buildPolyrhythmScore,
  generateSightReadingScore,
  SIGHT_READING_LEVELS,
  type PolyrhythmRatio,
  type PolyrhythmStage,
  type RhythmLevel,
} from "@/domain/generators";
import { buildRudimentScore, PAS_40_RUDIMENTS } from "@/domain/rudiments";
import {
  getRoutineById,
  getRoutineStep,
  PRACTICE_ROUTINES,
  ROUTINE_SCALE_OPTIONS,
  scaleStepDurationSeconds,
  type RoutineScale,
} from "@/domain/routines";
import type { Hand, ScoreMode, TimeSignature } from "@/domain/score";
import {
  recordDailySessionStepCompletion,
  recordSpecialDrillCompletion,
  useStickFlowStore,
  useTodayYmd,
  type CustomStoredScore,
} from "@/storage/progressStore";

type PlayKind =
  | "session"
  | "lesson"
  | "rudiment"
  | "routine"
  | "sight"
  | "daily"
  | "poly"
  | "parrot"
  | "custom"
  | "placement";

export interface PlaySearchParams {
  kind: PlayKind;
  id?: string;
  step?: number;
  minutes?: DailySessionPreset;
  scale?: RoutineScale;
  seed?: number;
  level?: RhythmLevel;
  mode?: ScoreMode;
  bars?: number;
  ts?: string;
  rests?: boolean;
  ratio?: PolyrhythmRatio;
  stage?: PolyrhythmStage;
  lead?: Hand;
  bpm?: number;
  returnTo?: string;
}

const VALID_KINDS = new Set<PlayKind>([
  "session",
  "lesson",
  "rudiment",
  "routine",
  "sight",
  "daily",
  "poly",
  "parrot",
  "custom",
  "placement",
]);

const VALID_SESSION_MINUTES = new Set<DailySessionPreset>([5, 10, 15]);

const VALID_SCALES = new Set<RoutineScale>(ROUTINE_SCALE_OPTIONS.map((opt) => opt.scale));

const VALID_RATIOS = new Set<PolyrhythmRatio>(["3:2", "4:3", "5:4", "5:3", "7:4"]);

const TS_MAP: Record<string, TimeSignature> = {
  "4/4": { beats: 4, beatValue: 4 },
  "3/4": { beats: 3, beatValue: 4 },
  "6/8": { beats: 6, beatValue: 8 },
  "5/4": { beats: 5, beatValue: 4 },
  "7/8": { beats: 7, beatValue: 8 },
};

const DEFAULT_RETURNS: Record<PlayKind, string> = {
  session: "/",
  lesson: "/curriculum",
  placement: "/curriculum",
  rudiment: "/rudiments",
  routine: "/routines",
  sight: "/drills",
  poly: "/drills",
  parrot: "/drills",
  daily: "/daily",
  custom: "/library",
};

function parseIntInRange(raw: unknown, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export const Route = createFileRoute("/play")({
  validateSearch: (search: Record<string, unknown>): PlaySearchParams => {
    const rawKind = typeof search.kind === "string" ? (search.kind as PlayKind) : "lesson";
    const kind: PlayKind = VALID_KINDS.has(rawKind) ? rawKind : "lesson";
    const id = typeof search.id === "string" && search.id.trim() ? search.id.trim() : undefined;
    const step =
      search.step !== undefined ? parseIntInRange(search.step, 0, 20, 0) : undefined;
    const rawMinutes = Number(search.minutes);
    const minutes: DailySessionPreset | undefined = VALID_SESSION_MINUTES.has(
      rawMinutes as DailySessionPreset,
    )
      ? (rawMinutes as DailySessionPreset)
      : undefined;
    const scale =
      typeof search.scale === "string" && VALID_SCALES.has(search.scale as RoutineScale)
        ? (search.scale as RoutineScale)
        : undefined;
    const rawSeed = Number(search.seed);
    const seed = Number.isFinite(rawSeed) ? Math.trunc(rawSeed) >>> 0 : undefined;
    const level =
      search.level !== undefined
        ? (parseIntInRange(search.level, 1, 8, 1) as RhythmLevel)
        : undefined;
    const mode: ScoreMode | undefined =
      search.mode === "kit" ? "kit" : search.mode === "snare" ? "snare" : undefined;
    const bars =
      search.bars !== undefined ? parseIntInRange(search.bars, 1, 16, 4) : undefined;
    const ts = typeof search.ts === "string" && TS_MAP[search.ts] ? search.ts : undefined;
    const rests =
      search.rests === false || search.rests === "false" || search.rests === "0"
        ? false
        : search.rests !== undefined
          ? true
          : undefined;
    const ratio =
      typeof search.ratio === "string" && VALID_RATIOS.has(search.ratio as PolyrhythmRatio)
        ? (search.ratio as PolyrhythmRatio)
        : undefined;
    const stage =
      search.stage !== undefined
        ? (parseIntInRange(search.stage, 1, 7, 1) as PolyrhythmStage)
        : undefined;
    const lead: Hand | undefined = search.lead === "L" ? "L" : search.lead === "R" ? "R" : undefined;
    const bpm =
      search.bpm !== undefined ? parseIntInRange(search.bpm, 40, 240, 92) : undefined;
    const returnTo =
      typeof search.returnTo === "string" && /^\/(?![/\\])/.test(search.returnTo)
        ? search.returnTo
        : undefined;

    return { kind, id, step, minutes, scale, seed, level, mode, bars, ts, rests, ratio, stage, lead, bpm, returnTo };
  },
  component: PlayPage,
});

function LockedGateView({
  title,
  requirement,
  backTo,
  prereqLessonId,
  prereqButtonLabel,
  placementStage,
}: {
  title: string;
  requirement: string;
  backTo: string;
  prereqLessonId?: string;
  prereqButtonLabel?: string;
  placementStage?: 1 | 2 | 3;
}) {
  const shape = useShape();
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center p-6">
      <div
        className={cn(
          "flex w-full max-w-md flex-col items-center gap-4 border border-border bg-surface-3 p-6 text-center",
          shape.container,
        )}
      >
        <Lock
          size={22}
          strokeWidth={1.5}
          className="shrink-0"
          style={{ color: "var(--fluid-accent)" }}
        />
        <div className="flex flex-col gap-1.5">
          <h1
            className={cn(typeClass("title"), "text-foreground")}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            {title}
          </h1>
          <p className={cn(typeClass("body"), "text-muted-foreground")}>{requirement}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          {prereqLessonId ? (
            <Button
              variant="primary"
              render={
                <Link
                  to="/play"
                  search={{
                    kind: "lesson",
                    id: prereqLessonId,
                    returnTo: "/curriculum",
                  }}
                />
              }
              nativeButton={false}
            >
              {prereqButtonLabel ?? "Start next lesson"}
            </Button>
          ) : (
            <Button
              variant="primary"
              render={<Link to="/curriculum" />}
              nativeButton={false}
            >
              Open curriculum
            </Button>
          )}
          {placementStage ? (
            <Button
              variant="secondary"
              render={
                <Link
                  to="/play"
                  search={{ kind: "placement", id: String(placementStage), returnTo: backTo }}
                />
              }
              nativeButton={false}
            >
              Placement test
            </Button>
          ) : null}
          <Button
            variant="ghost"
            leadingIcon={ArrowLeft}
            render={<Link to={backTo} />}
            nativeButton={false}
          >
            Go back
          </Button>
        </div>
      </div>
    </div>
  );
}

function getLessonLockGate(lessonId: string | undefined, unlocks: UnlockState) {
  const recommended = unlocks.nextRecommendedLesson;
  const lesson = ALL_CURRICULUM_LESSONS.find((l) => l.id === lessonId) ?? recommended;
  const idx = ALL_CURRICULUM_LESSONS.findIndex((l) => l.id === lesson.id);
  if (unlocks.unlockedLessonIds.has(lesson.id)) {
    return { lesson, idx, lockProps: null };
  }
  const prev = idx > 0 ? ALL_CURRICULUM_LESSONS[idx - 1] : recommended;
  const targetLesson =
    prev && unlocks.unlockedLessonIds.has(prev.id) ? prev : recommended;
  const placementStage: 1 | 2 | 3 | undefined =
    lesson.unitNumber <= 2
      ? 1
      : lesson.unitNumber <= 4
        ? 2
        : lesson.unitNumber <= 6 || (lesson.unitNumber === 7 && lesson.lessonNumber === 1)
          ? 3
          : undefined;
  const prereqLabel = prev
    ? `Lesson ${prev.unitNumber}.${prev.lessonNumber} (${prev.title})`
    : "the previous lesson";
  const requirement = placementStage
    ? `Master ${prereqLabel} with ≥85% accuracy at target BPM—or pass Placement Test Stage ${placementStage}—to unlock this lesson.`
    : `Master ${prereqLabel} with ≥85% accuracy at target BPM to unlock this lesson.`;
  return {
    lesson,
    idx,
    lockProps: {
      title: `${lesson.title} is locked`,
      requirement,
      prereqLessonId: targetLesson.id,
      prereqButtonLabel:
        targetLesson.id === prev?.id
          ? `Play Lesson ${targetLesson.unitNumber}.${targetLesson.lessonNumber}`
          : `Continue: Lesson ${targetLesson.unitNumber}.${targetLesson.lessonNumber}`,
      placementStage,
    },
  };
}

function LessonPlayView({
  lessonId,
  backTo,
  unlocks,
}: {
  lessonId?: string;
  backTo: string;
  unlocks: UnlockState;
}) {
  const navigate = useNavigate();
  const { lesson, idx, lockProps } = getLessonLockGate(lessonId, unlocks);
  if (lockProps) {
    return <LockedGateView {...lockProps} backTo={backTo} />;
  }

  const nextLesson = idx >= 0 ? ALL_CURRICULUM_LESSONS[idx + 1] : undefined;
  const nextAction: PracticeStageNextAction | null =
    nextLesson && unlocks.unlockedLessonIds.has(nextLesson.id)
      ? {
          label: `Next: ${nextLesson.unitNumber}.${nextLesson.lessonNumber}`,
          onClick: () =>
            void navigate({
              to: "/play",
              search: { kind: "lesson", id: nextLesson.id, returnTo: backTo },
            }),
        }
      : null;

  return (
    <PracticeStage
      score={lesson.score}
      backTo={backTo}
      lessonMeta={{
        lessonId: lesson.id,
        targetBpm: lesson.targetBpm,
        minAccuracy: lesson.minAccuracy,
      }}
      coaching={lesson.coaching}
      nextAction={nextAction}
    />
  );
}

function PlacementPlayView({
  stageId,
  backTo,
}: {
  stageId?: string;
  backTo: string;
}) {
  const navigate = useNavigate();
  const [passed, setPassed] = useState(false);
  const stageNum = parseIntInRange(stageId, 1, 3, 1);
  const stage =
    PLACEMENT_TEST_STAGES.find((s) => s.stage === stageNum) ?? PLACEMENT_TEST_STAGES[0]!;

  return (
    <PracticeStage
      score={stage.score}
      backTo={backTo}
      placementMeta={{
        stage: stage.stage,
        targetBpm: stage.targetBpm,
        minAccuracy: stage.minAccuracy,
      }}
      nextAction={
        passed
          ? {
              label: "Continue to Curriculum",
              onClick: () => void navigate({ to: "/curriculum" }),
            }
          : null
      }
      onTakeComplete={(res) => {
        if (res.accuracy >= stage.minAccuracy && res.bpm >= stage.targetBpm) {
          setPassed(true);
        }
      }}
    />
  );
}

function RudimentPlayView({
  rudimentId,
  backTo,
  unlocks,
}: {
  rudimentId?: string;
  backTo: string;
  unlocks: UnlockState;
}) {
  const navigate = useNavigate();
  const rud = PAS_40_RUDIMENTS.find((r) => r.id === rudimentId) ?? PAS_40_RUDIMENTS[0]!;
  if (rud.tier > unlocks.maxRudimentTier) {
    const reqUnit = rud.tier === 2 ? 2 : 3;
    const placementStage: 1 | 2 = rud.tier === 2 ? 1 : 2;
    return (
      <LockedGateView
        title={`#${rud.number} ${rud.name} is locked`}
        requirement={`Tier ${rud.tier} rudiments unlock after mastering Unit ${reqUnit} (or passing Placement Test Stage ${placementStage}).`}
        backTo={backTo}
        prereqLessonId={unlocks.nextRecommendedLesson.id}
        prereqButtonLabel={`Continue: Lesson ${unlocks.nextRecommendedLesson.unitNumber}.${unlocks.nextRecommendedLesson.lessonNumber}`}
        placementStage={placementStage}
      />
    );
  }

  const idx = PAS_40_RUDIMENTS.findIndex((r) => r.id === rud.id);
  const nextRud = PAS_40_RUDIMENTS.slice(idx + 1).find((r) => r.tier <= unlocks.maxRudimentTier);
  const nextAction: PracticeStageNextAction | null = nextRud
    ? {
        label: `Next: #${nextRud.number} ${nextRud.name}`,
        onClick: () =>
          void navigate({
            to: "/play",
            search: { kind: "rudiment", id: nextRud.id, returnTo: backTo },
          }),
      }
    : null;

  return (
    <PracticeStage
      score={buildRudimentScore(rud)}
      backTo={backTo}
      rudimentId={rud.id}
      nextAction={nextAction}
    />
  );
}

function getSightLockGate(level: RhythmLevel, unlocks: UnlockState) {
  if (level <= unlocks.maxSightReadingLevel) return null;
  const meta = SIGHT_READING_LEVELS.find((l) => l.level === level);
  const reqUnit = meta?.requiredUnit ?? 2;
  const placementStage: 1 | 2 | 3 = reqUnit <= 2 ? 1 : reqUnit <= 4 ? 2 : 3;
  return {
    title: `Sight-Reading Level ${level} is locked`,
    requirement: `Master Unit ${reqUnit} in the Curriculum—or pass Placement Test Stage ${placementStage}—to unlock Level ${level}.`,
    prereqLessonId: unlocks.nextRecommendedLesson.id,
    prereqButtonLabel: `Continue: Lesson ${unlocks.nextRecommendedLesson.unitNumber}.${unlocks.nextRecommendedLesson.lessonNumber}`,
    placementStage,
  };
}

function buildSightScoreFromSearch(search: PlaySearchParams, level: RhythmLevel, seed: number) {
  const bars = (search.bars === 8 || search.bars === 16 ? search.bars : 4) as 4 | 8 | 16;
  return generateSightReadingScore({
    seed,
    level,
    mode: search.mode ?? "snare",
    bars,
    bpm: search.bpm ?? 92,
    timeSignature: TS_MAP[search.ts ?? "4/4"] ?? { beats: 4, beatValue: 4 as const },
    includeRests: search.rests ?? true,
  });
}

function SightPlayView({
  search,
  backTo,
  unlocks,
}: {
  search: PlaySearchParams;
  backTo: string;
  unlocks: UnlockState;
}) {
  const navigate = useNavigate();
  const level = search.level ?? 1;
  const lockProps = getSightLockGate(level, unlocks);
  if (lockProps) {
    return <LockedGateView {...lockProps} backTo={backTo} />;
  }

  const seed = search.seed ?? 1042;
  const score = buildSightScoreFromSearch(search, level, seed);

  const newPassage = () => {
    void navigate({ to: "/play", search: { ...search, kind: "sight", seed: seed + 37 } });
  };

  return (
    <PracticeStage
      score={score}
      backTo={backTo}
      topBarExtra={
        <Button size="compact" variant="secondary" leadingIcon={RefreshCw} onClick={newPassage}>
          <span className="hidden sm:inline">New passage</span>
        </Button>
      }
      nextAction={{ label: "New passage", onClick: newPassage }}
    />
  );
}

function DailyPlayView({ search, backTo }: { search: PlaySearchParams; backTo: string }) {
  const today = useTodayYmd();
  const isShared = search.seed !== undefined;
  const score = isShared
    ? {
        ...generateSightReadingScore({
          seed: search.seed!,
          level: search.level ?? 2,
          mode: search.mode ?? "snare",
          bars: 8,
          bpm: search.bpm ?? 96,
          timeSignature: { beats: 4, beatValue: 4 },
          includeRests: true,
        }),
        title: `Friend challenge (Level ${search.level ?? 2})`,
      }
    : buildDailyChallengeScore(today);

  return (
    <PracticeStage
      score={score}
      backTo={backTo}
      dailyDateKey={isShared ? undefined : today}
    />
  );
}

function PolyrhythmPlayView({
  search,
  backTo,
  unlocks,
}: {
  search: PlaySearchParams;
  backTo: string;
  unlocks: UnlockState;
}) {
  const navigate = useNavigate();
  if (!unlocks.polyrhythmUnlocked) {
    return (
      <LockedGateView
        title="Polyrhythm Trainer is locked"
        requirement="Master Unit 3 (Weak-Hand Symmetry & Unison Control)—or pass Placement Test Stage 2—to unlock the 7-stage Polyrhythm Trainer."
        backTo={backTo}
        prereqLessonId={unlocks.nextRecommendedLesson.id}
        prereqButtonLabel={`Continue: Lesson ${unlocks.nextRecommendedLesson.unitNumber}.${unlocks.nextRecommendedLesson.lessonNumber}`}
        placementStage={2}
      />
    );
  }

  const stage = search.stage ?? 1;
  const score = buildPolyrhythmScore({
    ratio: search.ratio ?? "3:2",
    stage,
    mode: search.mode ?? "snare",
    lead: search.lead ?? "R",
    bpm: search.bpm ?? 86,
  });

  const nextAction: PracticeStageNextAction | null =
    stage < 7
      ? {
          label: `Stage ${stage + 1}`,
          onClick: () =>
            void navigate({
              to: "/play",
              search: { ...search, kind: "poly", stage: (stage + 1) as PolyrhythmStage },
            }),
        }
      : null;

  return (
    <PracticeStage
      score={score}
      backTo={backTo}
      nextAction={nextAction}
      onTakeComplete={(res) => {
        if (res.accuracy >= 85) recordSpecialDrillCompletion("polyrhythm");
      }}
    />
  );
}

function getParrotLockGate(level: RhythmLevel, mode: ScoreMode, unlocks: UnlockState) {
  const nextLabel = `Continue: Lesson ${unlocks.nextRecommendedLesson.unitNumber}.${unlocks.nextRecommendedLesson.lessonNumber}`;
  if (level > unlocks.maxSightReadingLevel) {
    return {
      title: `Rhythm Parrot Level ${level} is locked`,
      requirement:
        "Progress further in the Curriculum or pass the Placement Test to unlock higher Rhythm Parrot levels.",
      prereqLessonId: unlocks.nextRecommendedLesson.id,
      prereqButtonLabel: nextLabel,
      placementStage: 1 as const,
    };
  }
  if (mode === "kit" && !unlocks.parrotKitUnlocked) {
    return {
      title: "Kit Groove Echo is locked",
      requirement:
        "Master Unit 2 (Single-Stroke Flow & Tension-Free Speed)—or pass Placement Test Stage 1—to unlock Kit Groove Echo.",
      prereqLessonId: unlocks.nextRecommendedLesson.id,
      prereqButtonLabel: nextLabel,
      placementStage: 1 as const,
    };
  }
  return null;
}

function getParrotIdlePrompt(listening: boolean, phase: "listen" | "echo" | "revealed"): string {
  if (listening) return "Listening to phrase...";
  if (phase === "listen") return "Listen to the phrase, then play it back.";
  return "Press Play to echo the phrase.";
}

function ParrotTopBarControls({
  parrotListening,
  parrotReveal,
  onListen,
  onChangeReveal,
  onNextPhrase,
}: {
  parrotListening: boolean;
  parrotReveal: "stop" | "bar" | "scroll";
  onListen: () => void;
  onChangeReveal: (next: "stop" | "bar" | "scroll") => void;
  onNextPhrase: () => void;
}) {
  const revealIndex = parrotReveal === "stop" ? 0 : parrotReveal === "bar" ? 1 : 2;
  const revealValues = ["stop", "bar", "scroll"] as const;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="compact"
        variant="secondary"
        leadingIcon={Headphones}
        disabled={parrotListening}
        onClick={onListen}
      >
        {parrotListening ? "Listening..." : "Listen"}
      </Button>
      <Tabs
        size="compact"
        selectedIndex={revealIndex}
        onSelect={(idx) => onChangeReveal(revealValues[idx] ?? "bar")}
        aria-label="Notation reveal"
      >
        <TabsItem index={0} label="Hidden" />
        <TabsItem index={1} label="Reveal" />
        <TabsItem index={2} label="Peek" />
      </Tabs>
      <Tooltip content="New phrase" side="bottom">
        <Button
          size="icon-compact"
          variant="secondary"
          aria-label="New phrase"
          onClick={onNextPhrase}
        >
          <RefreshCw />
        </Button>
      </Tooltip>
    </div>
  );
}

function ParrotPlayView({
  search,
  backTo,
  unlocks,
}: {
  search: PlaySearchParams;
  backTo: string;
  unlocks: UnlockState;
}) {
  const navigate = useNavigate();
  const [parrotReveal, setParrotReveal] = useState<"stop" | "bar" | "scroll">("bar");
  const [parrotPhase, setParrotPhase] = useState<"listen" | "echo" | "revealed">("listen");
  const [parrotListening, setParrotListening] = useState(false);
  const [parrotBpm, setParrotBpm] = useState(search.bpm ?? 88);

  const level = search.level ?? 1;
  const mode = search.mode ?? "snare";
  const lockProps = getParrotLockGate(level, mode, unlocks);
  if (lockProps) {
    return <LockedGateView {...lockProps} backTo={backTo} />;
  }

  const seed = search.seed ?? 777;
  const bars = (search.bars === 2 ? 2 : 1) as 1 | 2;
  const score = buildParrotScore({ seed, level, mode, bpm: parrotBpm, bars });

  const listenPhrase = () => {
    const engine = getDrumAudioEngine();
    engine.ensureContext();
    setParrotListening(true);
    setParrotPhase("listen");
    engine.startTransport({
      score,
      bpm: parrotBpm,
      countInBars: 1,
      playMetronome: true,
      playGuideNotes: true,
      loop: false,
      onComplete: () => {
        setParrotListening(false);
        setParrotPhase("echo");
      },
    });
  };

  const nextPhrase = () => {
    getDrumAudioEngine().stop();
    setParrotListening(false);
    setParrotPhase("listen");
    void navigate({
      to: "/play",
      search: { ...search, kind: "parrot", seed: seed + 19, bpm: parrotBpm },
    });
  };

  const hideNotation =
    parrotReveal === "stop" || (parrotReveal === "bar" && parrotPhase !== "revealed");

  const primaryAction =
    parrotPhase === "listen"
      ? {
          label: parrotListening ? "Listening..." : "Listen",
          onClick: listenPhrase,
          disabled: parrotListening,
        }
      : null;

  return (
    <PracticeStage
      score={score}
      backTo={backTo}
      hideNotation={hideNotation}
      overrideGuideNotes={false}
      disabledPlay={parrotListening || parrotPhase === "listen"}
      primaryActionOverride={primaryAction}
      onBpmChange={setParrotBpm}
      idlePromptOverride={getParrotIdlePrompt(parrotListening, parrotPhase)}
      topBarExtra={
        <ParrotTopBarControls
          parrotListening={parrotListening}
          parrotReveal={parrotReveal}
          onListen={listenPhrase}
          onChangeReveal={setParrotReveal}
          onNextPhrase={nextPhrase}
        />
      }
      nextAction={{ label: "New phrase", onClick: nextPhrase }}
      onTakeComplete={(res) => {
        setParrotPhase("revealed");
        if (res.accuracy >= 85) recordSpecialDrillCompletion("parrot");
      }}
    />
  );
}

function RoutinePlayView({
  search,
  backTo,
}: {
  search: PlaySearchParams;
  backTo: string;
}) {
  const navigate = useNavigate();
  const routine = getRoutineById(search.id) ?? PRACTICE_ROUTINES[0]!;
  const stepIndex = Math.max(0, Math.min(routine.steps.length - 1, search.step ?? 0));
  const scale: RoutineScale = search.scale ?? "standard";
  const step = getRoutineStep(routine, stepIndex);
  const targetDurationSec = scaleStepDurationSeconds(step.defaultMinutes, scale);
  const hasNext = stepIndex < routine.steps.length - 1;

  const goToStep = (nextIdx: number) => {
    void navigate({
      to: "/play",
      search: {
        kind: "routine",
        id: routine.id,
        step: nextIdx,
        scale,
        returnTo: backTo,
      },
    });
  };

  const nextAction: PracticeStageNextAction = hasNext
    ? {
        label: `Next: ${routine.steps[stepIndex + 1]!.title}`,
        onClick: () => goToStep(stepIndex + 1),
      }
    : {
        label: "Finish routine",
        onClick: () => void navigate({ to: "/routines", search: { routine: routine.id, scale } }),
      };

  const score =
    search.bpm !== undefined ? { ...step.score, bpm: search.bpm } : step.score;

  return (
    <PracticeStage
      score={score}
      backTo={backTo}
      backLabel={`Back to ${routine.title}`}
      onBack={
        backTo === "/routines"
          ? () => void navigate({ to: "/routines", search: { routine: routine.id, scale } })
          : undefined
      }
      routineBlock={{
        routineId: routine.id,
        routineTitle: routine.title,
        stepId: step.id,
        stepIndex,
        totalSteps: routine.steps.length,
        targetDurationSec,
        focusCue: step.focusCue,
        checkpoints: step.checkpoints,
        steadyTempoRule: step.steadyTempoRule,
        recommendedSubdivision: step.recommendedSubdivision,
        recommendCountSyllables: step.recommendCountSyllables,
      }}
      topBarExtra={
        hasNext ? (
          <Button
            size="compact"
            variant="secondary"
            onClick={() => goToStep(stepIndex + 1)}
          >
            Skip step
          </Button>
        ) : null
      }
      nextAction={nextAction}
    />
  );
}

function CustomPlayView({
  customId,
  backTo,
  customScores,
}: {
  customId?: string;
  backTo: string;
  customScores: readonly CustomStoredScore[];
}) {
  const customItem = customScores.find((c) => c.score.id === customId) ?? customScores[0];
  if (!customItem) {
    return (
      <LockedGateView
        title="No groove selected"
        requirement="Create or import a groove in Groove Studio to practice it here."
        backTo="/library"
      />
    );
  }
  return <PracticeStage score={customItem.score} backTo={backTo} />;
}

function SessionPlayView({
  search,
  backTo,
  unlocks,
}: {
  search: PlaySearchParams;
  backTo: string;
  unlocks: UnlockState;
}) {
  const navigate = useNavigate();
  const store = useStickFlowStore();
  const today = useTodayYmd();

  const presetMinutes =
    search.minutes ??
    resolveDailySessionPreset(
      store.progress.dailySession,
      today,
      store.progress.streak.dailyGoalMinutes,
    );
  const plan = buildDailySession(store.progress, unlocks, today, presetMinutes);
  const completedIds = getCompletedStepIdSet(store.progress.dailySession, today);
  const firstUnfinishedIdx = plan.steps.findIndex((s) => !completedIds.has(s.id));
  const defaultIdx = firstUnfinishedIdx >= 0 ? firstUnfinishedIdx : 0;
  const stepIndex = Math.max(
    0,
    Math.min(plan.steps.length - 1, search.step ?? defaultIdx),
  );
  const step = plan.steps[stepIndex]!;
  const hasNext = stepIndex < plan.steps.length - 1;
  const nextStep = hasNext ? plan.steps[stepIndex + 1] : undefined;
  const dailyChallengeDone = store.progress.completedDailyDates.includes(today);
  const savedSteps =
    store.progress.dailySession?.dateKey === today
      ? store.progress.dailySession.completedSteps
      : undefined;

  const goToStep = (nextIdx: number) => {
    void navigate({
      to: "/play",
      search: {
        kind: "session",
        step: nextIdx,
        minutes: presetMinutes,
        returnTo: backTo,
      },
    });
  };

  const stepsOverview = plan.steps.map((item, idx) => ({
    id: item.id,
    roleLabel: item.roleLabel,
    title: savedSteps?.[item.id]?.title ?? item.title,
    done: completedIds.has(item.id),
    current: idx === stepIndex,
  }));

  const isTimedOnlyStep = Boolean(step.targetDurationSec);

  return (
    <PracticeStage
      score={step.score}
      backTo={backTo}
      backLabel="Back to Today"
      lessonMeta={step.lessonMeta}
      rudimentId={step.rudimentId}
      coaching={step.coaching}
      dailySession={{
        stepId: step.id,
        stepIndex,
        totalSteps: plan.steps.length,
        roleLabel: step.roleLabel,
        warmUp: Boolean(step.warmUp),
        stepsOverview,
        dailyChallengeDone,
        targetDurationSec: step.targetDurationSec,
        focusCue: step.focusCue,
        checkpoints: step.checkpoints,
        steadyTempoRule: step.steadyTempoRule,
        recommendedSubdivision: step.recommendedSubdivision,
        recommendCountSyllables: step.recommendCountSyllables,
        nextStepLabel: nextStep ? `${nextStep.roleLabel}: ${nextStep.title}` : undefined,
        onAdvanceNext: () => {
          if (hasNext) goToStep(stepIndex + 1);
          else void navigate({ to: "/" });
        },
        onStartDailyChallenge: () =>
          void navigate({
            to: "/play",
            search: { kind: "daily", returnTo: "/" },
          }),
        onFinishSession: () => void navigate({ to: "/" }),
        onRecordStepComplete: (elapsedSec, creditedTakeXp) =>
          recordDailySessionStepCompletion({
            dateKey: today,
            presetMinutes,
            stepId: step.id,
            stepTitle: step.title,
            stepSubtitle: step.subtitle,
            stepMinutes: step.minutes,
            requiredStepIds: plan.steps.map((s) => s.id),
            durationMinutes: Math.max(0.5, elapsedSec / 60),
            bonusXp: isTimedOnlyStep ? 25 : 0,
            creditedTakeXp,
            addMinutesToStreak: Boolean(step.warmUp || (isTimedOnlyStep && !creditedTakeXp)),
          }),
      }}
      topBarExtra={
        hasNext ? (
          <Button
            size="compact"
            variant="ghost"
            onClick={() => goToStep(stepIndex + 1)}
          >
            Skip step
          </Button>
        ) : null
      }
      onTakeComplete={(res) => {
        if (step.polyrhythmDrill && res.accuracy >= 85) {
          recordSpecialDrillCompletion("polyrhythm");
        }
      }}
    />
  );
}

function PlayPage() {
  const search = Route.useSearch();
  const store = useStickFlowStore();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);
  const backTo = search.returnTo ?? DEFAULT_RETURNS[search.kind];

  switch (search.kind) {
    case "session":
      return <SessionPlayView search={search} backTo={backTo} unlocks={unlocks} />;
    case "lesson":
      return <LessonPlayView lessonId={search.id} backTo={backTo} unlocks={unlocks} />;
    case "placement":
      return <PlacementPlayView stageId={search.id} backTo={backTo} />;
    case "rudiment":
      return <RudimentPlayView rudimentId={search.id} backTo={backTo} unlocks={unlocks} />;
    case "routine":
      return <RoutinePlayView search={search} backTo={backTo} />;
    case "sight":
      return <SightPlayView search={search} backTo={backTo} unlocks={unlocks} />;
    case "daily":
      return <DailyPlayView search={search} backTo={backTo} />;
    case "poly":
      return <PolyrhythmPlayView search={search} backTo={backTo} unlocks={unlocks} />;
    case "parrot":
      return <ParrotPlayView search={search} backTo={backTo} unlocks={unlocks} />;
    case "custom":
      return (
        <CustomPlayView
          customId={search.id}
          backTo={backTo}
          customScores={store.customScores}
        />
      );
  }
}
