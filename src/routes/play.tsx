import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Headphones, Lock, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { getDrumAudioEngine } from "@/audio/drumEngine";
import { PracticeStage, type PracticeStageNextAction } from "@/components/PracticeStage";
import { StudioButton, StudioSegmented } from "@/components/ui/primitives";
import {
  ALL_CURRICULUM_LESSONS,
  evaluateUnlocks,
  PLACEMENT_TEST_STAGES,
} from "@/domain/curriculum";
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
import type { Hand, ScoreMode, TimeSignature } from "@/domain/score";
import {
  recordSpecialDrillCompletion,
  useStickFlowStore,
  useTodayYmd,
} from "@/storage/progressStore";

type PlayKind =
  | "lesson"
  | "rudiment"
  | "sight"
  | "daily"
  | "poly"
  | "parrot"
  | "custom"
  | "placement";

export interface PlaySearchParams {
  kind: PlayKind;
  id?: string;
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
  "lesson",
  "rudiment",
  "sight",
  "daily",
  "poly",
  "parrot",
  "custom",
  "placement",
]);

const VALID_RATIOS = new Set<PolyrhythmRatio>(["3:2", "4:3", "5:4", "5:3", "7:4"]);

const TS_MAP: Record<string, TimeSignature> = {
  "4/4": { beats: 4, beatValue: 4 },
  "3/4": { beats: 3, beatValue: 4 },
  "6/8": { beats: 6, beatValue: 8 },
  "5/4": { beats: 5, beatValue: 4 },
  "7/8": { beats: 7, beatValue: 8 },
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

    return { kind, id, seed, level, mode, bars, ts, rests, ratio, stage, lead, bpm, returnTo };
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
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center p-6">
      <div className="sf-card max-w-md w-full p-7 text-center space-y-4">
        <div
          className="h-14 w-14 rounded-2xl mx-auto flex items-center justify-center"
          style={{ backgroundColor: "var(--sf-accent-soft)", color: "var(--sf-accent-text)" }}
        >
          <Lock className="h-7 w-7" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-extrabold text-[var(--sf-text)]">{title}</h1>
          <p className="text-sm text-[var(--sf-muted)]">{requirement}</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          {prereqLessonId ? (
            <Link
              to="/play"
              search={{ kind: "lesson", id: prereqLessonId, returnTo: "/curriculum" }}
              className="no-underline"
            >
              <StudioButton variant="primary">
                {prereqButtonLabel ?? "Play Next Unlocked Lesson"}
              </StudioButton>
            </Link>
          ) : (
            <Link to="/curriculum" className="no-underline">
              <StudioButton variant="primary">Open Curriculum</StudioButton>
            </Link>
          )}
          {placementStage ? (
            <Link
              to="/play"
              search={{ kind: "placement", id: String(placementStage), returnTo: backTo }}
              className="no-underline"
            >
              <StudioButton variant="secondary">Take Placement Test</StudioButton>
            </Link>
          ) : null}
          <Link to={backTo} className="no-underline">
            <StudioButton variant="ghost">
              <ArrowLeft className="h-4 w-4" /> Go Back
            </StudioButton>
          </Link>
        </div>
      </div>
    </div>
  );
}

function PlayPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const store = useStickFlowStore();
  const unlocks = evaluateUnlocks(store.progress.lessonProgress, store.progress.placementLevel);
  const today = useTodayYmd();

  const [parrotReveal, setParrotReveal] = useState<"stop" | "bar" | "scroll">("bar");
  const [parrotPhase, setParrotPhase] = useState<"listen" | "echo" | "revealed">("listen");
  const [parrotListening, setParrotListening] = useState(false);
  const [parrotBpm, setParrotBpm] = useState(search.bpm ?? 88);
  const [placementPassed, setPlacementPassed] = useState(false);

  const defaultReturn = useMemo(() => {
    if (search.returnTo) return search.returnTo;
    switch (search.kind) {
      case "lesson":
      case "placement":
        return "/curriculum";
      case "rudiment":
        return "/rudiments";
      case "sight":
      case "poly":
      case "parrot":
        return "/drills";
      case "daily":
        return "/daily";
      case "custom":
        return "/library";
    }
  }, [search.kind, search.returnTo]);

  // 1. Curriculum Lesson
  if (search.kind === "lesson") {
    const lesson =
      ALL_CURRICULUM_LESSONS.find((l) => l.id === search.id) ?? unlocks.nextRecommendedLesson;
    const isUnlocked = unlocks.unlockedLessonIds.has(lesson.id);
    if (!isUnlocked) {
      const idx = ALL_CURRICULUM_LESSONS.findIndex((l) => l.id === lesson.id);
      const prev = idx > 0 ? ALL_CURRICULUM_LESSONS[idx - 1] : unlocks.nextRecommendedLesson;
      const targetLesson =
        prev && unlocks.unlockedLessonIds.has(prev.id) ? prev : unlocks.nextRecommendedLesson;
      const placementStage: 1 | 2 | 3 =
        lesson.unitNumber <= 2 ? 1 : lesson.unitNumber <= 4 ? 2 : 3;
      return (
        <LockedGateView
          title={`${lesson.title} is locked`}
          requirement={`Master ${prev ? `Lesson ${prev.unitNumber}.${prev.lessonNumber} (${prev.title})` : "the previous lesson"} with ≥85% accuracy at target BPM—or pass Placement Test Stage ${placementStage}—to unlock this lesson.`}
          backTo={defaultReturn}
          prereqLessonId={targetLesson.id}
          prereqButtonLabel={
            targetLesson.id === prev?.id
              ? `Play Lesson ${targetLesson.unitNumber}.${targetLesson.lessonNumber}`
              : `Continue: Lesson ${targetLesson.unitNumber}.${targetLesson.lessonNumber}`
          }
          placementStage={placementStage}
        />
      );
    }

    const idx = ALL_CURRICULUM_LESSONS.findIndex((l) => l.id === lesson.id);
    const nextLesson = idx >= 0 ? ALL_CURRICULUM_LESSONS[idx + 1] : undefined;
    const nextUnlocked = nextLesson && unlocks.unlockedLessonIds.has(nextLesson.id);
    const nextAction: PracticeStageNextAction | null = nextUnlocked
      ? {
          label: `Next: ${nextLesson.unitNumber}.${nextLesson.lessonNumber}`,
          onClick: () =>
            void navigate({
              to: "/play",
              search: { kind: "lesson", id: nextLesson.id, returnTo: defaultReturn },
            }),
        }
      : null;

    return (
      <PracticeStage
        score={lesson.score}
        backTo={defaultReturn}
        lessonMeta={{
          lessonId: lesson.id,
          targetBpm: lesson.targetBpm,
          minAccuracy: lesson.minAccuracy,
        }}
        nextAction={nextAction}
      />
    );
  }

  // 2. Placement Test
  if (search.kind === "placement") {
    const stageNum = parseIntInRange(search.id, 1, 3, 1);
    const stage =
      PLACEMENT_TEST_STAGES.find((s) => s.stage === stageNum) ?? PLACEMENT_TEST_STAGES[0]!;
    return (
      <PracticeStage
        score={stage.score}
        backTo={defaultReturn}
        placementMeta={{
          stage: stage.stage,
          targetBpm: stage.targetBpm,
          minAccuracy: stage.minAccuracy,
        }}
        nextAction={
          placementPassed
            ? {
                label: "Continue to Curriculum",
                onClick: () => void navigate({ to: "/curriculum" }),
              }
            : null
        }
        onTakeComplete={(res) => {
          if (res.accuracy >= stage.minAccuracy && res.bpm >= stage.targetBpm) {
            setPlacementPassed(true);
          }
        }}
      />
    );
  }

  // 3. 40 PAS Rudiments
  if (search.kind === "rudiment") {
    const rud =
      PAS_40_RUDIMENTS.find((r) => r.id === search.id) ?? PAS_40_RUDIMENTS[0]!;
    if (rud.tier > unlocks.maxRudimentTier) {
      const reqUnit = rud.tier === 2 ? 2 : 3;
      const placementStage: 1 | 2 = rud.tier === 2 ? 1 : 2;
      return (
        <LockedGateView
          title={`#${rud.number} ${rud.name} is locked`}
          requirement={`Tier ${rud.tier} rudiments unlock after mastering Unit ${reqUnit} (or passing Placement Test Stage ${placementStage}).`}
          backTo={defaultReturn}
          prereqLessonId={unlocks.nextRecommendedLesson.id}
          prereqButtonLabel={`Continue: Lesson ${unlocks.nextRecommendedLesson.unitNumber}.${unlocks.nextRecommendedLesson.lessonNumber}`}
          placementStage={placementStage}
        />
      );
    }

    const score = buildRudimentScore(rud);
    const idx = PAS_40_RUDIMENTS.findIndex((r) => r.id === rud.id);
    const nextRud = PAS_40_RUDIMENTS.slice(idx + 1).find(
      (r) => r.tier <= unlocks.maxRudimentTier,
    );
    const nextAction: PracticeStageNextAction | null = nextRud
      ? {
          label: `Next: #${nextRud.number} ${nextRud.name}`,
          onClick: () =>
            void navigate({
              to: "/play",
              search: { kind: "rudiment", id: nextRud.id, returnTo: defaultReturn },
            }),
        }
      : null;

    return (
      <PracticeStage
        score={score}
        backTo={defaultReturn}
        rudimentId={rud.id}
        nextAction={nextAction}
      />
    );
  }

  // 4. Sight-Reading Generator
  if (search.kind === "sight") {
    const level = search.level ?? 1;
    if (level > unlocks.maxSightReadingLevel) {
      const meta = SIGHT_READING_LEVELS.find((l) => l.level === level);
      const reqUnit = meta?.requiredUnit ?? 2;
      const placementStage: 1 | 2 | 3 = reqUnit <= 2 ? 1 : reqUnit <= 4 ? 2 : 3;
      return (
        <LockedGateView
          title={`Sight-Reading Level ${level} is locked`}
          requirement={`Master Unit ${reqUnit} in the Curriculum—or pass Placement Test Stage ${placementStage}—to unlock Level ${level}.`}
          backTo={defaultReturn}
          prereqLessonId={unlocks.nextRecommendedLesson.id}
          prereqButtonLabel={`Continue: Lesson ${unlocks.nextRecommendedLesson.unitNumber}.${unlocks.nextRecommendedLesson.lessonNumber}`}
          placementStage={placementStage}
        />
      );
    }
    const seed = search.seed ?? 1042;
    const mode = search.mode ?? "snare";
    const bars = (search.bars === 8 || search.bars === 16 ? search.bars : 4) as 4 | 8 | 16;
    const ts = TS_MAP[search.ts ?? "4/4"] ?? { beats: 4, beatValue: 4 as const };
    const rests = search.rests ?? true;
    const bpm = search.bpm ?? 92;

    const score = generateSightReadingScore({
      seed,
      level,
      mode,
      bars,
      bpm,
      timeSignature: ts,
      includeRests: rests,
    });

    const newPassage = () => {
      void navigate({
        to: "/play",
        search: { ...search, kind: "sight", seed: seed + 37 },
      });
    };

    return (
      <PracticeStage
        score={score}
        backTo={defaultReturn}
        topBarExtra={
          <StudioButton size="sm" variant="secondary" onClick={newPassage}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">New Passage</span>
          </StudioButton>
        }
        nextAction={{ label: "New Passage", onClick: newPassage }}
      />
    );
  }

  // 5. Daily Challenge (or Friend Link)
  if (search.kind === "daily") {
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
          title: `Friend Challenge · Level ${search.level ?? 2}`,
        }
      : buildDailyChallengeScore(today);

    return (
      <PracticeStage
        score={score}
        backTo={defaultReturn}
        dailyDateKey={isShared ? undefined : today}
      />
    );
  }

  // 6. Polyrhythm Trainer
  if (search.kind === "poly") {
    if (!unlocks.polyrhythmUnlocked) {
      return (
        <LockedGateView
          title="Polyrhythm Trainer is locked"
          requirement="Master Unit 3 (Essential Rudiments & Sticking)—or pass Placement Test Stage 2—to unlock the 7-stage Polyrhythm Trainer."
          backTo={defaultReturn}
          prereqLessonId={unlocks.nextRecommendedLesson.id}
          prereqButtonLabel={`Continue: Lesson ${unlocks.nextRecommendedLesson.unitNumber}.${unlocks.nextRecommendedLesson.lessonNumber}`}
          placementStage={2}
        />
      );
    }
    const ratio = search.ratio ?? "3:2";
    const stage = search.stage ?? 1;
    const mode = search.mode ?? "snare";
    const lead = search.lead ?? "R";
    const score = buildPolyrhythmScore({ ratio, stage, mode, lead, bpm: search.bpm ?? 86 });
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
        backTo={defaultReturn}
        nextAction={nextAction}
        onTakeComplete={(res) => {
          if (res.accuracy >= 85) recordSpecialDrillCompletion("polyrhythm");
        }}
      />
    );
  }

  // 7. Rhythm Parrot (Call & Response)
  if (search.kind === "parrot") {
    const level = search.level ?? 1;
    const mode = search.mode ?? "snare";
    if (level > unlocks.maxSightReadingLevel) {
      return (
        <LockedGateView
          title={`Rhythm Parrot Level ${level} is locked`}
          requirement="Progress further in the Curriculum or pass the Placement Test to unlock higher Rhythm Parrot levels."
          backTo={defaultReturn}
          prereqLessonId={unlocks.nextRecommendedLesson.id}
          prereqButtonLabel={`Continue: Lesson ${unlocks.nextRecommendedLesson.unitNumber}.${unlocks.nextRecommendedLesson.lessonNumber}`}
          placementStage={1}
        />
      );
    }
    if (mode === "kit" && !unlocks.parrotKitUnlocked) {
      return (
        <LockedGateView
          title="Kit Groove Echo is locked"
          requirement="Master Unit 2 (Core Rock & Pop Grooves)—or pass Placement Test Stage 1—to unlock Kit Groove Echo."
          backTo={defaultReturn}
          prereqLessonId={unlocks.nextRecommendedLesson.id}
          prereqButtonLabel={`Continue: Lesson ${unlocks.nextRecommendedLesson.unitNumber}.${unlocks.nextRecommendedLesson.lessonNumber}`}
          placementStage={1}
        />
      );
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

    return (
      <PracticeStage
        score={score}
        backTo={defaultReturn}
        hideNotation={hideNotation}
        overrideGuideNotes={false}
        disabledPlay={parrotListening || parrotPhase === "listen"}
        primaryActionOverride={
          parrotPhase === "listen"
            ? {
                label: parrotListening ? "Listening..." : "Listen to Phrase",
                onClick: listenPhrase,
                disabled: parrotListening,
              }
            : null
        }
        onBpmChange={setParrotBpm}
        idlePromptOverride={
          parrotListening
            ? "Listening to phrase..."
            : parrotPhase === "listen"
              ? "Step 1: Listen to the phrase first, then echo it back by ear."
              : "Step 2: Press Play to echo the phrase back without guide drums."
        }
        topBarExtra={
          <div className="flex flex-wrap items-center gap-2">
            <StudioButton size="sm" variant="primary" disabled={parrotListening} onClick={listenPhrase}>
              <Headphones className="h-3.5 w-3.5" />
              {parrotListening ? "Listening..." : "1. Listen"}
            </StudioButton>
            <StudioSegmented
              ariaLabel="Notation reveal"
              value={parrotReveal}
              onValueChange={setParrotReveal}
              options={[
                { value: "stop", label: "Hidden" },
                { value: "bar", label: "Reveal" },
                { value: "scroll", label: "Peek" },
              ]}
            />
            <StudioButton size="sm" variant="secondary" aria-label="New phrase" onClick={nextPhrase}>
              <RefreshCw className="h-3.5 w-3.5" />
            </StudioButton>
          </div>
        }
        nextAction={{ label: "New Phrase", onClick: nextPhrase }}
        onTakeComplete={(res) => {
          setParrotPhase("revealed");
          if (res.accuracy >= 85) recordSpecialDrillCompletion("parrot");
        }}
      />
    );
  }

  // 8. Custom / Imported Score from Library
  const customItem =
    store.customScores.find((c) => c.score.id === search.id) ?? store.customScores[0];
  if (!customItem) {
    return (
      <LockedGateView
        title="No custom groove loaded"
        requirement="Build a pattern in Groove Studio or import a .mid / MusicXML file to practice it here."
        backTo="/library"
      />
    );
  }

  return <PracticeStage score={customItem.score} backTo={defaultReturn} />;
}
