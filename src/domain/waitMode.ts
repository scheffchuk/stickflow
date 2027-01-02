import {
  beatsPerMeasure,
  DRUM_PIECES,
  normalizePieceForComparison,
  type DrumNote,
  type DrumPiece,
  type DrumScore,
  type Hand,
  type InputLane,
} from "./score";

export interface WaitSlice {
  index: number;
  beat: number;
  bar: number;
  notes: readonly DrumNote[];
}

type WaitHitOutcomeKind =
  | "slice-progress"
  | "slice-complete"
  | "score-complete"
  | "wrong-piece"
  | "wrong-hand";

export interface WaitHitOutcome {
  kind: WaitHitOutcomeKind;
  matchedNoteId?: string;
  completedNoteIds: readonly string[];
  wrappedLoop: boolean;
}

export interface WaitModeState {
  slices: readonly WaitSlice[];
  currentIndex: number;
  satisfiedNoteIds: readonly string[];
  completedSlices: number;
  totalMistakes: number;
  completed: boolean;
}

const SLICE_BEAT_EPSILON = 0.002;

function buildWaitSlices(score: DrumScore): WaitSlice[] {
  if (score.notes.length === 0) return [];
  const barBeats = beatsPerMeasure(score.timeSignature);
  const sorted = [...score.notes].sort((a, b) => a.beat - b.beat);
  const slices: WaitSlice[] = [];

  for (const note of sorted) {
    const prev = slices[slices.length - 1];
    if (prev && Math.abs(note.beat - prev.beat) <= SLICE_BEAT_EPSILON) {
      slices[slices.length - 1] = {
        ...prev,
        notes: [...prev.notes, note],
      };
    } else {
      slices.push({
        index: slices.length,
        beat: note.beat,
        bar: Math.floor(note.beat / barBeats) + 1,
        notes: [note],
      });
    }
  }

  return slices;
}

export function createWaitModeState(score: DrumScore): WaitModeState {
  const slices = buildWaitSlices(score);
  return {
    slices,
    currentIndex: 0,
    satisfiedNoteIds: [],
    completedSlices: 0,
    totalMistakes: 0,
    completed: slices.length === 0,
  };
}

export function getCurrentWaitSlice(state: WaitModeState): WaitSlice | null {
  if (state.completed) return null;
  return state.slices[state.currentIndex] ?? null;
}

export function applyWaitModeHit(
  state: WaitModeState,
  hit: { piece: DrumPiece; hand?: Hand; inputLane: InputLane },
  options: {
    mode: DrumScore["mode"];
    enforceSticking?: boolean;
    loop?: boolean;
  },
): { next: WaitModeState; outcome: WaitHitOutcome } {
  const slice = getCurrentWaitSlice(state);
  if (!slice) {
    return {
      next: state,
      outcome: { kind: "score-complete", completedNoteIds: [], wrappedLoop: false },
    };
  }

  const satisfiedSet = new Set(state.satisfiedNoteIds);
  const remaining = slice.notes.filter((n) => !satisfiedSet.has(n.id));
  const checkSticking = hit.inputLane !== "mic" && Boolean(options.enforceSticking);

  const pieceMatches = (note: DrumNote): boolean =>
    hit.inputLane === "mic" ||
    options.mode === "snare" ||
    normalizePieceForComparison(hit.piece) === normalizePieceForComparison(note.piece);

  const handMatches = (note: DrumNote): boolean =>
    !checkSticking || !note.hand || hit.hand === note.hand;

  const exactMatch = remaining.find((note) => pieceMatches(note) && handMatches(note));
  if (!exactMatch) {
    const pieceOnlyMatch = remaining.find((note) => pieceMatches(note));
    const kind: WaitHitOutcomeKind = pieceOnlyMatch ? "wrong-hand" : "wrong-piece";
    return {
      next: {
        ...state,
        totalMistakes: state.totalMistakes + 1,
      },
      outcome: {
        kind,
        matchedNoteId: pieceOnlyMatch?.id ?? remaining[0]?.id,
        completedNoteIds: [],
        wrappedLoop: false,
      },
    };
  }

  const nextSatisfied = [...state.satisfiedNoteIds, exactMatch.id];
  const nextSatisfiedSet = new Set(nextSatisfied);
  const allSatisfied = slice.notes.every((n) => nextSatisfiedSet.has(n.id));

  if (!allSatisfied) {
    return {
      next: {
        ...state,
        satisfiedNoteIds: nextSatisfied,
      },
      outcome: {
        kind: "slice-progress",
        matchedNoteId: exactMatch.id,
        completedNoteIds: [exactMatch.id],
        wrappedLoop: false,
      },
    };
  }

  const nextCompletedSlices = state.completedSlices + 1;
  const isLastSlice = state.currentIndex >= state.slices.length - 1;

  if (isLastSlice && !options.loop) {
    return {
      next: {
        ...state,
        satisfiedNoteIds: [],
        completedSlices: nextCompletedSlices,
        completed: true,
      },
      outcome: {
        kind: "score-complete",
        matchedNoteId: exactMatch.id,
        completedNoteIds: slice.notes.map((n) => n.id),
        wrappedLoop: false,
      },
    };
  }

  return {
    next: {
      ...state,
      currentIndex: isLastSlice ? 0 : state.currentIndex + 1,
      satisfiedNoteIds: [],
      completedSlices: nextCompletedSlices,
      completed: false,
    },
    outcome: {
      kind: "slice-complete",
      matchedNoteId: exactMatch.id,
      completedNoteIds: slice.notes.map((n) => n.id),
      wrappedLoop: isLastSlice,
    },
  };
}

export function formatWaitSlicePrompt(
  state: WaitModeState,
  options: { mode: DrumScore["mode"]; enforceSticking?: boolean; inputLane: InputLane },
): string {
  const slice = getCurrentWaitSlice(state);
  if (!slice) return "Done";
  const satisfiedSet = new Set(state.satisfiedNoteIds);
  const remaining = slice.notes.filter((n) => !satisfiedSet.has(n.id));
  const targetNotes = remaining.length > 0 ? remaining : slice.notes;
  const checkSticking = options.inputLane !== "mic" && Boolean(options.enforceSticking);

  const labels = targetNotes.map((note) => {
    if (options.mode === "snare") {
      if (checkSticking && note.hand) {
        return note.accent ? `${note.hand} accent` : note.ghost ? `${note.hand} ghost` : note.hand;
      }
      return note.accent ? "Accent" : note.ghost ? "Ghost" : "Snare";
    }
    const pieceLabel = DRUM_PIECES[note.piece].shortLabel;
    return checkSticking && note.hand ? `${pieceLabel} (${note.hand})` : pieceLabel;
  });

  const uniqueLabels = [...new Set(labels)];
  return `Step ${state.currentIndex + 1}/${state.slices.length} · ${uniqueLabels.join(" + ")}`;
}
