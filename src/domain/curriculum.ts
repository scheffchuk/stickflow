import type { MetronomeSubdivision } from "./routines";
import {
  beatsPerMeasure,
  getCountSyllable,
  type DrumNote,
  type DrumPiece,
  type DrumScore,
  type Hand,
  type TimeSignature,
} from "./score";

export interface VideoCitation {
  videoId: string;
  title: string;
  startSec?: number;
}

interface MistakeFix {
  mistake: string;
  fix: string;
}

export interface LessonCoaching {
  focusCue: string;
  checkpoints: readonly string[];
  mistakeToAvoid: string;
  steadyTempoRule: string;
  recommendedSubdivision: MetronomeSubdivision;
  recommendCountSyllables?: boolean;
  sourceVideo: VideoCitation;
}

export interface CurriculumLesson {
  id: string;
  unitNumber: number;
  lessonNumber: number;
  title: string;
  summary: string;
  focus: string;
  targetBpm: number;
  minAccuracy: number;
  score: DrumScore;
  coaching: LessonCoaching;
}

export interface CurriculumUnit {
  unitNumber: number;
  title: string;
  subtitle: string;
  unlocksSummary: string;
  corePrinciples: readonly string[];
  commonMistakes: readonly MistakeFix[];
  sourceVideos: readonly VideoCitation[];
  lessons: readonly CurriculumLesson[];
}

export interface LessonProgressRecord {
  bestAccuracy: number;
  bestBpm: number;
  mastered: boolean;
  attempts: number;
}

export interface PlacementStage {
  stage: 1 | 2 | 3;
  title: string;
  description: string;
  unlocksUpToUnit: number;
  targetBpm: number;
  minAccuracy: number;
  score: DrumScore;
}

export interface UnlockState {
  unlockedLessonIds: Set<string>;
  masteredLessonIds: Set<string>;
  completedUnitNumbers: Set<number>;
  maxCompletedUnit: number;
  maxSightReadingLevel: number;
  maxRudimentTier: 1 | 2 | 3;
  polyrhythmUnlocked: boolean;
  parrotKitUnlocked: boolean;
  maxDropoutBars: number;
  nextRecommendedLesson: CurriculumLesson;
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function getYouTubeUrl(cite: VideoCitation): string {
  const base = YOUTUBE_ID_RE.test(cite.videoId)
    ? `https://youtu.be/${cite.videoId}`
    : "https://www.youtube.com/@DimitriFantini";
  if (cite.startSec && cite.startSec > 0) {
    return `${base}?t=${Math.floor(cite.startSec)}`;
  }
  return base;
}

interface HitSpec {
  beat: number;
  piece: DrumPiece;
  hand?: Hand;
  accent?: boolean;
  ghost?: boolean;
  duration?: number;
  tuplet?: { actual: number; normal: number; groupId: string };
}

function makeScore(options: {
  id: string;
  title: string;
  subtitle: string;
  mode: "snare" | "kit";
  timeSignature?: TimeSignature;
  bars: number;
  bpm: number;
  enforceSticking?: boolean;
  notes: HitSpec[];
  tags?: string[];
}): DrumScore {
  const ts = options.timeSignature ?? { beats: 4, beatValue: 4 };
  const barLen = beatsPerMeasure(ts);
  const built: DrumNote[] = options.notes.map((n, idx) => ({
    id: `${options.id}-${idx}`,
    beat: Number(n.beat.toFixed(4)),
    duration: n.duration ?? 0.25,
    piece: n.piece,
    hand: n.hand,
    accent: n.accent,
    ghost: n.ghost,
    tuplet: n.tuplet,
    syllable: getCountSyllable(n.beat % barLen),
  }));
  built.sort((a, b) => a.beat - b.beat);
  return {
    id: options.id,
    title: options.title,
    subtitle: options.subtitle,
    mode: options.mode,
    timeSignature: ts,
    bars: options.bars,
    bpm: options.bpm,
    enforceSticking: options.enforceSticking ?? options.mode === "snare",
    notes: built,
    tags: ["dimitri", ...(options.tags ?? [])],
  };
}

function repeatBars(bars: number, barBeats: number, barFn: (bar: number, offset: number) => HitSpec[]): HitSpec[] {
  const out: HitSpec[] = [];
  for (let b = 0; b < bars; b++) {
    out.push(...barFn(b, b * barBeats));
  }
  return out;
}

function snareGridLine(
  barOffset: number,
  count: number,
  step: number,
  handFn: (i: number) => Hand,
  opts?: {
    accentFn?: (i: number) => boolean;
    ghostFn?: (i: number) => boolean;
    tuplet?: { actual: number; normal: number; idPrefix: string; perBeat: number };
  },
): HitSpec[] {
  const out: HitSpec[] = [];
  for (let i = 0; i < count; i++) {
    const tuplet = opts?.tuplet
      ? {
          actual: opts.tuplet.actual,
          normal: opts.tuplet.normal,
          groupId: `${opts.tuplet.idPrefix}-${Math.floor(i / opts.tuplet.perBeat)}`,
        }
      : undefined;
    out.push({
      beat: barOffset + i * step,
      duration: step,
      piece: "snare",
      hand: handFn(i),
      accent: opts?.accentFn?.(i),
      ghost: opts?.ghostFn?.(i),
      tuplet,
    });
  }
  return out;
}

function rockBar(offset: number): HitSpec[] {
  const out: HitSpec[] = [];
  for (let i = 0; i < 8; i++) {
    out.push({ beat: offset + i * 0.5, duration: 0.5, piece: "hihat-closed", hand: "R" });
  }
  out.push(
    { beat: offset, duration: 0.5, piece: "kick" },
    { beat: offset + 1, duration: 0.5, piece: "snare", hand: "L", accent: true },
    { beat: offset + 2, duration: 0.5, piece: "kick" },
    { beat: offset + 3, duration: 0.5, piece: "snare", hand: "L", accent: true },
  );
  return out;
}

function sambaFeet(offset: number, beatsInBar: number): HitSpec[] {
  const out: HitSpec[] = [];
  for (let b = 0; b < beatsInBar; b++) {
    const base = offset + b;
    out.push(
      { beat: base, duration: 0.25, piece: "kick" },
      { beat: base + 0.5, duration: 0.25, piece: "hihat-pedal" },
      { beat: base + 0.75, duration: 0.25, piece: "kick" },
    );
  }
  return out;
}

function tripletGroupId(prefix: string, bar: number, beat: number): string {
  return `${prefix}-b${bar}-t${beat}`;
}

export const CURRICULUM_PRACTICE_SYSTEM = {
  title: "Dimitri Fantini Practice System",
  subtitle: "Distilled from 96 drum lessons across grip, hand speed, rhythm grids, foot technique, and groove studies.",
  principles: [
    "Practice makes permanent: never grind mistakes at performance tempo. Drop to Tai Chi speed (<= 50 BPM) until every stroke is clean and relaxed enough to talk while playing.",
    "Three-slice planning: split practice into focused blocks for one Technique, one Pattern, and one Coordination concept each week—revisit earlier topics on Week 4 for neural consolidation.",
    "Relinquish force for speed: keep an open thumb-index gap, keep back fingers resting lightly on the stick, and let rebound carry your wrist back up instead of squeezing.",
    "Clock timing over heartbeat timing: keep every subdivision equal in weight, count '1 e & a' out loud as a fifth limb, and expose drift with Gap Clicks and offbeat clicks.",
    "Depth over breadth: escape the pattern trap by pairing one ostinato with the 16th-note Rhythmic Checklist, accent shifts, displacement, and dynamics.",
  ],
  diagnostics: [
    {
      mistake: "Pinching the fulcrum or closing the thumb-index gap while playing fast.",
      fix: "Pause every 30–60 seconds for a Pre-Flight Check: visible thumb-index gap, back fingers touching the stick, shoulders dropped, elbows hanging near 90°.",
    },
    {
      mistake: "Lifting the stick before every stroke instead of dropping from target height.",
      fix: "Start at fixed height (Full / Half / Tap), throw down with wrist only, stop low for control strokes, and let rebound bring full strokes back up.",
    },
    {
      mistake: "Ramping tempo slow → fast → slow during a single rep.",
      fix: "Lock one steady BPM until conversational ease is reached; stop the click, bump +5 BPM discretely, and drop back immediately when tension creeps in.",
    },
    {
      mistake: "Skipping weak-hand or offbeat ('e' / 'a') unisons that flam.",
      fix: "Isolate the single stumbling cell (e.g., kick + weak-hand on 'e' or 'a') in a slow 5-minute loop before reconnecting the full bar.",
    },
  ],
} as const;

export const CURRICULUM_UNITS: readonly CurriculumUnit[] = [
  {
    unitNumber: 1,
    title: "Grip, Posture & Rebound Mechanics",
    subtitle: "Build a tension-free grip, clean 4-stroke stick control, and natural basketball-dribble rebound.",
    unlocksSummary: "Unlocks Unit 2 (Single-Stroke Flow & Tension-Free Speed)",
    corePrinciples: [
      "Sit tall, shake your arms limp like Jell-O, bend elbows near 90°, and form the grip with minimal shift from that relaxed state.",
      "Keep an open thumb-index gap (~1/3 up the stick) and keep middle, ring, and pinky pads lightly resting against the stick.",
      "Start at target height, throw down with the wrist only, and go limp at impact so rebound carries your hand right back up.",
      "Audit the Pre-Flight Checklist between slow strokes—never engrain tight mechanics at fast tempos.",
    ],
    commonMistakes: [
      {
        mistake: "Closing the thumb-index gap or pinching the front fulcrum.",
        fix: "Open the gap, keep the full thumb pad opposite the side of the index DIP joint, and hold loosely enough to absorb rebound.",
      },
      {
        mistake: "Letting back fingers fly off the stick or hammering from the elbow.",
        fix: "Keep back-finger pads lightly on the stick before, during, and after impact; isolate the wrist hinge with dropped shoulders.",
      },
    ],
    sourceVideos: [
      { videoId: "uwdWpPvNzsQ", title: "Are You Holding Your Drumsticks Wrong?", startSec: 230 },
      { videoId: "AITAiDHNjTI", title: "How a pro drummer ACTUALLY holds their sticks", startSec: 560 },
      { videoId: "4vKHpDFV2qM", title: "Please Stop Gripping Your Drumsticks Like This", startSec: 210 },
      { videoId: "LdgsNZCBPE4", title: "Play Along With THIS Everyday to Build Insane Hand Speed", startSec: 38 },
    ],
    lessons: [
      {
        id: "df-u1-l1",
        unitNumber: 1,
        lessonNumber: 1,
        title: "Whole-Note Pre-Flight Grip Check",
        summary: "Play one relaxed stroke per bar and use beats 2–4 to inspect rebound, gap, and back fingers.",
        focus: "Snare (whole-note rebound)",
        targetBpm: 60,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u1-l1",
          title: "Whole-Note Pre-Flight Grip Check",
          subtitle: "Fantini Method 1.1 · Check gap & back fingers",
          mode: "snare",
          bars: 4,
          bpm: 60,
          notes: [
            { beat: 0, duration: 4, piece: "snare", hand: "R" },
            { beat: 4, duration: 4, piece: "snare", hand: "L" },
            { beat: 8, duration: 4, piece: "snare", hand: "R" },
            { beat: 12, duration: 4, piece: "snare", hand: "L" },
          ],
        }),
        coaching: {
          focusCue: "Throw down from 45° with wrist only, go limp at impact, then inspect your grip on beats 2–4.",
          checkpoints: [
            "Keep a visible gap between thumb and index finger before and after every stroke.",
            "Keep middle, ring, and pinky pads resting lightly against the stick throughout the rebound.",
            "Let the drumhead bounce the stick back to starting height without lifting from the elbow.",
          ],
          mistakeToAvoid: "Pinching the fulcrum tight or catching the stick flat against the head instead of letting it rebound.",
          steadyTempoRule: "Hold 60 BPM until every single stroke floats back up effortlessly on both hands.",
          recommendedSubdivision: 1,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "AITAiDHNjTI", title: "How a pro drummer ACTUALLY holds their sticks", startSec: 560 },
        },
      },
      {
        id: "df-u1-l2",
        unitNumber: 1,
        lessonNumber: 2,
        title: "Four-Stroke Control Sequence",
        summary: "Cycle Full, Down, Tap, and Up strokes on each hand separately to master dynamic heights.",
        focus: "Snare (Full · Down · Tap · Up)",
        targetBpm: 50,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u1-l2",
          title: "Four-Stroke Control Sequence",
          subtitle: "Fantini Method 1.2 · Full, Down, Tap, Up",
          mode: "snare",
          bars: 2,
          bpm: 50,
          notes: [
            { beat: 0, duration: 1, piece: "snare", hand: "R", accent: true },
            { beat: 1, duration: 1, piece: "snare", hand: "R", accent: true },
            { beat: 2, duration: 1, piece: "snare", hand: "R", ghost: true },
            { beat: 3, duration: 1, piece: "snare", hand: "R", ghost: true },
            { beat: 4, duration: 1, piece: "snare", hand: "L", accent: true },
            { beat: 5, duration: 1, piece: "snare", hand: "L", accent: true },
            { beat: 6, duration: 1, piece: "snare", hand: "L", ghost: true },
            { beat: 7, duration: 1, piece: "snare", hand: "L", ghost: true },
          ],
        }),
        coaching: {
          focusCue: "Beat 1 Full (high-to-high), Beat 2 Down (high-to-low), Beat 3 Tap (low-to-low), Beat 4 Up (low-to-high).",
          checkpoints: [
            "Stop the stick 1 inch above the head on Beat 2 (Downstroke) without bouncing upward.",
            "Keep Beat 3 (Tap) whisper-low at 1 inch so accents on Beats 1–2 pop effortlessly.",
            "Lift the wrist smoothly like a puppet string on Beat 4 (Upstroke) to prep Beat 1.",
          ],
          mistakeToAvoid: "Raising the stick up before tapping or failing to stop low after accented downstrokes.",
          steadyTempoRule: "Stay at 50 BPM until your left-hand 4-stroke cycle looks identical to your right.",
          recommendedSubdivision: 1,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "F5ZnzUZ-QzA", title: "5 WORST Mistakes Self-Taught Drummers Make", startSec: 1511 },
        },
      },
      {
        id: "df-u1-l3",
        unitNumber: 1,
        lessonNumber: 3,
        title: "8-on-a-Hand Rebound Isolation",
        summary: "Match stick height and volume across 8 consecutive right strokes and 8 left strokes.",
        focus: "Snare (R×8 · L×8 quarter notes)",
        targetBpm: 76,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u1-l3",
          title: "8-on-a-Hand Rebound Isolation",
          subtitle: "Fantini Method 1.3 · Matched stick heights",
          mode: "snare",
          bars: 4,
          bpm: 76,
          notes: [
            ...snareGridLine(0, 8, 1, () => "R"),
            ...snareGridLine(8, 8, 1, () => "L"),
          ],
        }),
        coaching: {
          focusCue: "Dribble the stick like a basketball and match every bounce to the exact same peak height.",
          checkpoints: [
            "Imagine hovering your opposite stick 1 inch above the peak as a visual ceiling gauge.",
            "Keep the wrist loose and shoulders dropped across all 16 strokes.",
            "Listen for identical sound and spacing between right and left bars.",
          ],
          mistakeToAvoid: "Gripping harder on your weaker hand or dropping volume on strokes 5–8.",
          steadyTempoRule: "Lock 76 BPM with even dynamic balance before moving to 8th-to-16th transitions.",
          recommendedSubdivision: 2,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "uwdWpPvNzsQ", title: "Are You Holding Your Drumsticks Wrong?", startSec: 1277 },
        },
      },
      {
        id: "df-u1-l4",
        unitNumber: 1,
        lessonNumber: 4,
        title: "Inside-Out Paradiddle-Diddle Rebound",
        summary: "Flip >R L L R R >L and >L R R L L >R in triplet feel to test loose continuous rebound.",
        focus: "Snare (>R L L R R >L triplets)",
        targetBpm: 60,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u1-l4",
          title: "Inside-Out Paradiddle-Diddle",
          subtitle: "Fantini Method 1.4 · Triplet rebound flow",
          mode: "snare",
          bars: 4,
          bpm: 60,
          notes: repeatBars(4, 4, (bar, offset) => {
            const rLead: readonly Hand[] = ["R", "L", "L", "R", "R", "L"];
            const lLead: readonly Hand[] = ["L", "R", "R", "L", "L", "R"];
            const seq = bar % 2 === 0 ? rLead : lLead;
            return snareGridLine(offset, 12, 1 / 3, (i) => seq[i % 6]!, {
              accentFn: (i) => i % 6 === 0 || i % 6 === 5,
              tuplet: { actual: 3, normal: 2, idPrefix: `df14-b${bar}`, perBeat: 3 },
            });
          }),
        }),
        coaching: {
          focusCue: "Keep inner doubles (L L / R R) crisp and relaxed; flip lead hand every bar.",
          checkpoints: [
            "Maintain the open thumb-index gap so every double bounces naturally instead of muscling.",
            "Match accent volume on both >R and >L bookends of each 6-note phrase.",
            "Drop speed immediately if the second stroke of any double fades.",
          ],
          mistakeToAvoid: "Squeezing the front fulcrum during fast inner doubles or rushing the bar-line lead flip.",
          steadyTempoRule: "Stay at 50–60 BPM until four consecutive bars flow with zero forearm burn.",
          recommendedSubdivision: 3,
          sourceVideo: { videoId: "LdgsNZCBPE4", title: "Play Along With THIS Everyday to Build Insane Hand Speed", startSec: 38 },
        },
      },
    ],
  },
  {
    unitNumber: 2,
    title: "Single-Stroke Flow & Tension-Free Speed",
    subtitle: "Unlock relaxed hand speed with opposite-lead switches, burst cells, and the full subdivision tree.",
    unlocksSummary: "Unlocks Unit 3, Sight-Reading L3–4, Rudiments Tier 2, Parrot Kit & Dropout 8–16",
    corePrinciples: [
      "Speed is a byproduct of removing tension and unnecessary lift—never of forcing notes faster.",
      "Alternate lead hands (L-lead after R 8ths, R-lead after L 8ths) so single strokes have zero weak-side stutter.",
      "Climb the Subdivision Tree (1s → 8s per beat) at one steady slow tempo to expand fast-twitch control without losing accuracy.",
    ],
    commonMistakes: [
      {
        mistake: "Always starting single-stroke bursts on your dominant right hand.",
        fix: "Explicitly drill L-lead 16ths right after R-hand eighths so both hands initiate cleanly.",
      },
      {
        mistake: "Speeding up with arm tension and uneven heights between accents and taps.",
        fix: "Use the 16th-note subdivision click and lower stick heights smoothly as density doubles.",
      },
    ],
    sourceVideos: [
      { videoId: "spxd4isx46o", title: "The Secret to FAST Single Strokes", startSec: 258 },
      { videoId: "ZYrLx4iEdFs", title: "How to trick your brain into playing 10x FASTER", startSec: 64 },
      { videoId: "uG_ldQk_TyU", title: "Top 5 BEST Exercises for Beginner Drummers", startSec: 293 },
    ],
    lessons: [
      {
        id: "df-u2-l1",
        unitNumber: 2,
        lessonNumber: 1,
        title: "Alternate-Lead 8ths-to-16ths Drill",
        summary: "Shift seamlessly from R-hand 8ths into L-lead 16ths, then L-hand 8ths into R-lead 16ths.",
        focus: "Snare (R8 → L-lead 16ths → L8 → R-lead 16ths)",
        targetBpm: 68,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u2-l1",
          title: "Alternate-Lead 8ths-to-16ths",
          subtitle: "Fantini Method 2.1 · Opposite-lead singles",
          mode: "snare",
          bars: 4,
          bpm: 68,
          notes: [
            ...snareGridLine(0, 8, 0.5, () => "R"),
            ...snareGridLine(4, 16, 0.25, (i) => (i % 2 === 0 ? "L" : "R")),
            ...snareGridLine(8, 8, 0.5, () => "L"),
            ...snareGridLine(12, 16, 0.25, (i) => (i % 2 === 0 ? "R" : "L")),
          ],
        }),
        coaching: {
          focusCue: "Keep the 16th-note click running in your ear so transitions never rush or drag.",
          checkpoints: [
            "Keep stick height identical between the 8th-note bar and the 16th-note bar.",
            "Nail the left-hand entry on beat 1 of Bar 2 with zero hesitation.",
            "Relax both wrists during the single-hand 8th-note bars.",
          ],
          mistakeToAvoid: "Surging ahead into Bar 2 or playing the L-lead bar noticeably stiffer than R-lead.",
          steadyTempoRule: "Stay at one relaxed BPM for several days before bumping +5 BPM.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "uG_ldQk_TyU", title: "Top 5 BEST Exercises for Beginner Drummers", startSec: 293 },
        },
      },
      {
        id: "df-u2-l2",
        unitNumber: 2,
        lessonNumber: 2,
        title: "Single-Stroke Burst & Triplet Lead-Flip",
        summary: "Pair short 16th-note bursts with 8th-note breathers in both leads, then flow through triplets to 16ths.",
        focus: "Snare (16th bursts · Triplets · Continuous 16ths)",
        targetBpm: 75,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u2-l2",
          title: "Single-Stroke Burst & Lead-Flip",
          subtitle: "Fantini Method 2.2 · Relaxed burst control",
          mode: "snare",
          bars: 4,
          bpm: 75,
          notes: [
            ...snareGridLine(0, 4, 0.25, (i) => (i % 2 === 0 ? "R" : "L")),
            ...snareGridLine(1, 2, 0.5, (i) => (i % 2 === 0 ? "R" : "L")),
            ...snareGridLine(2, 4, 0.25, (i) => (i % 2 === 0 ? "R" : "L")),
            ...snareGridLine(3, 2, 0.5, (i) => (i % 2 === 0 ? "R" : "L")),
            ...snareGridLine(4, 4, 0.25, (i) => (i % 2 === 0 ? "L" : "R")),
            ...snareGridLine(5, 2, 0.5, (i) => (i % 2 === 0 ? "L" : "R")),
            ...snareGridLine(6, 4, 0.25, (i) => (i % 2 === 0 ? "L" : "R")),
            ...snareGridLine(7, 2, 0.5, (i) => (i % 2 === 0 ? "L" : "R")),
            ...snareGridLine(8, 12, 1 / 3, (i) => (i % 2 === 0 ? "R" : "L"), {
              tuplet: { actual: 3, normal: 2, idPrefix: "df22-t", perBeat: 3 },
            }),
            ...snareGridLine(12, 16, 0.25, (i) => (i % 2 === 0 ? "R" : "L")),
          ],
        }),
        coaching: {
          focusCue: "Treat each 8th-note pair as a tension release checkpoint before launching the next burst.",
          checkpoints: [
            "Play Bar 2 (L-lead bursts) at the exact same ease and tone as Bar 1 (R-lead).",
            "Switch seamlessly from triplet spacing (Bar 3) into straight 16ths (Bar 4).",
            "Keep fingers wrapped lightly with zero wrist lock.",
          ],
          mistakeToAvoid: "Holding breath or clamping forearms across the beat-1 burst entries.",
          steadyTempoRule: "Only raise BPM once Bar 4 finishes feeling looser than Bar 1.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "spxd4isx46o", title: "The Secret to FAST Single Strokes", startSec: 258 },
        },
      },
      {
        id: "df-u2-l3",
        unitNumber: 2,
        lessonNumber: 3,
        title: "Full Subdivision Tree (1s Through 8s)",
        summary: "Step evenly from quarter notes up through 8th, triplet, 16th, 5-, 6-, 7-tuplets, and 32nds at one slow pulse.",
        focus: "Snare (1 → 2 → 3 → 4 → 5 → 6 → 7 → 8)",
        targetBpm: 55,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u2-l3",
          title: "Subdivision Tree (1s Through 8s)",
          subtitle: "Fantini Method 2.3 · Clock-even gear shifts",
          mode: "snare",
          bars: 8,
          bpm: 55,
          notes: [
            ...snareGridLine(0, 4, 1, (i) => (i % 2 === 0 ? "R" : "L")),
            ...snareGridLine(4, 8, 0.5, (i) => (i % 2 === 0 ? "R" : "L")),
            ...snareGridLine(8, 12, 1 / 3, (i) => (i % 2 === 0 ? "R" : "L"), {
              tuplet: { actual: 3, normal: 2, idPrefix: "df23-3", perBeat: 3 },
            }),
            ...snareGridLine(12, 16, 0.25, (i) => (i % 2 === 0 ? "R" : "L")),
            ...snareGridLine(16, 20, 0.2, (i) => (i % 2 === 0 ? "R" : "L"), {
              tuplet: { actual: 5, normal: 4, idPrefix: "df23-5", perBeat: 5 },
            }),
            ...snareGridLine(20, 24, 1 / 6, (i) => (i % 2 === 0 ? "R" : "L"), {
              tuplet: { actual: 6, normal: 4, idPrefix: "df23-6", perBeat: 6 },
            }),
            ...snareGridLine(24, 28, 1 / 7, (i) => (i % 2 === 0 ? "R" : "L"), {
              tuplet: { actual: 7, normal: 4, idPrefix: "df23-7", perBeat: 7 },
            }),
            ...snareGridLine(28, 32, 0.125, (i) => (i % 2 === 0 ? "R" : "L")),
          ],
        }),
        coaching: {
          focusCue: "Keep the quarter-note pulse immovable while shrinking stick height each bar.",
          checkpoints: [
            "Make every subdivision evenly spaced like a ticking clock—never accent beat downbeats inside tuplets.",
            "Lower stick height progressively on 5s, 6s, 7s, and 8s to stay tension-free.",
            "Every bar has an even note count, so every bar starts cleanly on Right hand.",
          ],
          mistakeToAvoid: "Playing 5s like broken 16ths or rushing 7s so they collapse into 32nd notes.",
          steadyTempoRule: "Master 55 BPM cleanly before ever moving to 60 BPM.",
          recommendedSubdivision: 1,
          sourceVideo: { videoId: "ZYrLx4iEdFs", title: "How to trick your brain into playing 10x FASTER", startSec: 64 },
        },
      },
      {
        id: "df-u2-l4",
        unitNumber: 2,
        lessonNumber: 4,
        title: "Prepared-Accent Moeller Triplets (Kit)",
        summary: "Orchestrate alternating triplet accents across snare, toms, and crash+kick with whisper-quiet inner taps.",
        focus: "Drum kit (alternating triplet accents)",
        targetBpm: 80,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u2-l4",
          title: "Moeller Triplets Around the Kit",
          subtitle: "Fantini Method 2.4 · Dynamic kit orchestration",
          mode: "kit",
          bars: 4,
          bpm: 80,
          notes: [
            ...repeatBars(1, 4, (_b, o) =>
              [0, 1, 2, 3].flatMap((beat): HitSpec[] => {
                const gid = tripletGroupId("df24", 0, beat);
                const leadHand: Hand = beat % 2 === 0 ? "R" : "L";
                const altHand: Hand = leadHand === "R" ? "L" : "R";
                return [
                  { beat: o + beat, duration: 1 / 3, piece: "snare", hand: leadHand, accent: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
                  { beat: o + beat + 1 / 3, duration: 1 / 3, piece: "snare-ghost", hand: altHand, ghost: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
                  { beat: o + beat + 2 / 3, duration: 1 / 3, piece: "snare-ghost", hand: leadHand, ghost: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
                ];
              }),
            ),
            ...[0, 1, 2, 3].flatMap((beat): HitSpec[] => {
              const gid = tripletGroupId("df24", 1, beat);
              const pieces: readonly DrumPiece[] = ["tom-high", "tom-high", "tom-mid", "tom-floor"];
              const leadHand: Hand = beat % 2 === 0 ? "R" : "L";
              const altHand: Hand = leadHand === "R" ? "L" : "R";
              return [
                { beat: 4 + beat, duration: 1 / 3, piece: pieces[beat]!, hand: leadHand, accent: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
                { beat: 4 + beat + 1 / 3, duration: 1 / 3, piece: "snare-ghost", hand: altHand, ghost: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
                { beat: 4 + beat + 2 / 3, duration: 1 / 3, piece: "snare-ghost", hand: leadHand, ghost: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
              ];
            }),
            ...[0, 1, 2, 3].flatMap((beat): HitSpec[] => {
              const gid = tripletGroupId("df24", 2, beat);
              const isCrash = beat === 0 || beat === 2;
              const leadHand: Hand = beat % 2 === 0 ? "R" : "L";
              const altHand: Hand = leadHand === "R" ? "L" : "R";
              const accentPiece: DrumPiece = isCrash ? "crash" : beat === 1 ? "snare" : "tom-floor";
              return [
                ...(isCrash ? [{ beat: 8 + beat, duration: 1, piece: "kick" as const }] : []),
                { beat: 8 + beat, duration: 1 / 3, piece: accentPiece, hand: leadHand, accent: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
                { beat: 8 + beat + 1 / 3, duration: 1 / 3, piece: "snare-ghost", hand: altHand, ghost: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
                { beat: 8 + beat + 2 / 3, duration: 1 / 3, piece: "snare-ghost", hand: leadHand, ghost: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
              ];
            }),
            ...[0, 1, 2, 3].flatMap((beat): HitSpec[] => {
              const gid = tripletGroupId("df24", 3, beat);
              const ghostPieces: readonly DrumPiece[] = ["tom-high", "tom-high", "tom-mid", "tom-floor"];
              const leadHand: Hand = beat % 2 === 0 ? "R" : "L";
              const altHand: Hand = leadHand === "R" ? "L" : "R";
              return [
                { beat: 12 + beat, duration: 1 / 3, piece: "snare", hand: leadHand, accent: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
                { beat: 12 + beat + 1 / 3, duration: 1 / 3, piece: ghostPieces[beat]!, hand: altHand, ghost: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
                { beat: 12 + beat + 2 / 3, duration: 1 / 3, piece: ghostPieces[beat]!, hand: leadHand, ghost: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
              ];
            }),
          ],
        }),
        coaching: {
          focusCue: "Whisper the two inner taps close to the head so every downbeat accent speaks clearly.",
          checkpoints: [
            "Move straight to each target tom or crash during the quiet tap immediately preceding it.",
            "Land crash and kick strictly in unison on Bar 3 beats 1 and 3.",
            "Contrast loud accents against soft ghost taps across all four bars.",
          ],
          mistakeToAvoid: "Chasing tom movement with loud flailing inner taps instead of low relaxed strokes.",
          steadyTempoRule: "Loop Bar 2 and Bar 4 slowly until transitions between voices stay dead quiet.",
          recommendedSubdivision: 3,
          sourceVideo: { videoId: "ZYrLx4iEdFs", title: "How to trick your brain into playing 10x FASTER", startSec: 543 },
        },
      },
    ],
  },
  {
    unitNumber: 3,
    title: "Weak-Hand Symmetry & Unison Control",
    subtitle: "Use the 1:3 strong-to-weak gauge, three stick heights, and kick-to-left-hand alignment to erase hand bias.",
    unlocksSummary: "Unlocks Unit 4, Sight-Reading L5–6, Rudiments Tier 3, Polyrhythms & Dropout 32",
    corePrinciples: [
      "Strong-hand reference gauge (1:3 ratio): play 1 bar of the strong hand as your height/volume benchmark right before 3 bars of the weak hand.",
      "Train identical mechanics at Full (90°), Half (45°), and Tap (1–3\") heights with zero pre-windup lift.",
      "Lock left-hand ghost notes directly onto kick drum hits—especially the 'a' of beat 4 into beat 1.",
    ],
    commonMistakes: [
      {
        mistake: "Lifting the stick higher before every tap stroke instead of starting at target height.",
        fix: "Start and finish every tap at 1–3 inches; actively match acoustic volume instead of chasing stick pitch differences.",
      },
      {
        mistake: "Practicing weak-hand speed only on the pad without kick-to-snare unison checks.",
        fix: "Pair weak-hand 16th ghost notes with kick hits on '1' and 'a' to eliminate micro-flams in real grooves.",
      },
    ],
    sourceVideos: [
      { videoId: "KgDSWhx05mk", title: "This Simple Exercise Fixes Your Weak Hand FAST!", startSec: 41 },
      { videoId: "YGGN1WCrxOM", title: "The Left Hand Technique That Changed My Life", startSec: 370 },
      { videoId: "d5ZccWU4ho8", title: "Is This The Ultimate Left Hand Challenge?", startSec: 365 },
    ],
    lessons: [
      {
        id: "df-u3-l1",
        unitNumber: 3,
        lessonNumber: 1,
        title: "Three-Height Weak-Hand Gauge (1:3)",
        summary: "Use 1 reference bar of R before 3 bars of L across Full, Half, and Tap heights.",
        focus: "Snare (Full · Half · Tap heights)",
        targetBpm: 70,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u3-l1",
          title: "Three-Height Weak-Hand Gauge",
          subtitle: "Fantini Method 3.1 · 1 bar R gauge, 3 bars L",
          mode: "snare",
          bars: 12,
          bpm: 70,
          notes: repeatBars(12, 4, (bar, offset) => {
            const isGauge = bar % 4 === 0;
            const tier = Math.floor(bar / 4);
            return snareGridLine(offset, 8, 0.5, () => (isGauge ? "R" : "L"), {
              accentFn: () => tier === 0,
              ghostFn: () => tier === 2,
            });
          }),
        }),
        coaching: {
          focusCue: "Copy your right hand's exact height, velocity, and rebound across the next 3 left-hand bars.",
          checkpoints: [
            "Bars 1–4: Full height (~90°); Bars 5–8: Half height (~45°); Bars 9–12: Tap height (1–3\").",
            "Keep zero pre-stroke upward windup on every stroke.",
            "Stay loose through all 24 consecutive weak-hand eighth notes in each tier.",
          ],
          mistakeToAvoid: "Letting left-hand tap bars creep taller than 3 inches or tightening back fingers mid-tier.",
          steadyTempoRule: "Maintain 70 BPM across all 12 bars with matched sound before raising speed.",
          recommendedSubdivision: 2,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "KgDSWhx05mk", title: "This Simple Exercise Fixes Your Weak Hand FAST!", startSec: 41 },
        },
      },
      {
        id: "df-u3-l2",
        unitNumber: 3,
        lessonNumber: 2,
        title: "Stone Killer Weak-Hand Lead Singles",
        summary: "Train weak-hand-led 16ths directly against strong-hand 16ths in a 4-bar Stone Killer loop.",
        focus: "Snare (L-lead vs. R-lead 16ths)",
        targetBpm: 90,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u3-l2",
          title: "Stone Killer Weak-Hand Singles",
          subtitle: "Fantini Method 3.2 · Even non-accented height",
          mode: "snare",
          bars: 4,
          bpm: 90,
          notes: [
            ...snareGridLine(0, 8, 0.5, () => "R"),
            ...snareGridLine(4, 16, 0.25, (i) => (i % 2 === 0 ? "L" : "R")),
            ...snareGridLine(8, 8, 0.5, () => "L"),
            ...snareGridLine(12, 16, 0.25, (i) => (i % 2 === 0 ? "R" : "L")),
          ],
        }),
        coaching: {
          focusCue: "Keep uniform stick height across all 4 bars—no extra beat-1 accent when switching leads.",
          checkpoints: [
            "Match Bar 2 (L-lead 16ths) tone and timing exactly to Bar 4 (R-lead 16ths).",
            "Relax forearms during the single-hand 8th-note bars.",
            "Keep the back fingers riding every rebound stroke.",
          ],
          mistakeToAvoid: "Slamming the first note of Bar 2 or dragging beats 3–4 of the left-hand 8ths.",
          steadyTempoRule: "If Bar 2 feels stiff at 90 BPM, drop to 75 BPM and loop cleanly before bumping +5.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "KgDSWhx05mk", title: "This Simple Exercise Fixes Your Weak Hand FAST!", startSec: 366 },
        },
      },
      {
        id: "df-u3-l3",
        unitNumber: 3,
        lessonNumber: 3,
        title: "Miniaturized Moeller & Open-Close Hybrid",
        summary: "Train left-hand Down-Tap-Tap-Up waves for 2 bars, then transition into open-close doubles.",
        focus: "Snare (L Moeller wave → R R L L)",
        targetBpm: 75,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u3-l3",
          title: "Moeller & Open-Close Hybrid",
          subtitle: "Fantini Method 3.3 · Left-hand fluidity",
          mode: "snare",
          bars: 4,
          bpm: 75,
          notes: [
            ...repeatBars(2, 4, (_b, o) =>
              snareGridLine(o, 16, 0.25, () => "L", {
                accentFn: (i) => i % 4 === 0,
                ghostFn: (i) => i % 4 !== 0,
              }),
            ),
            ...repeatBars(2, 4, (_b, o) =>
              snareGridLine(o, 16, 0.25, (i) => (i % 4 < 2 ? "R" : "L")),
            ),
          ],
        }),
        coaching: {
          focusCue: "Bars 1–2: down (stop low), tap, tap, lift on 'a'. Bars 3–4: wrist-open, finger-close doubles.",
          checkpoints: [
            "Initiate the left-hand Moeller whip with the wrist—let the stick trail loosely behind.",
            "Keep the back of the hand quiet during Bars 3–4 while loose back fingers close each second bounce.",
            "Drop tempo immediately if the thumb clamps shut.",
          ],
          mistakeToAvoid: "Bringing elbow and hand down rigidly together or turning doubles into buzzes.",
          steadyTempoRule: "Stay at 75 BPM until the transition from Bar 2 to Bar 3 feels effortless.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "YGGN1WCrxOM", title: "The Left Hand Technique That Changed My Life", startSec: 370 },
        },
      },
      {
        id: "df-u3-l4",
        unitNumber: 3,
        lessonNumber: 4,
        title: "16th-Note '1 & a' Kick & Ghost Alignment",
        summary: "Lock left-hand ghost notes directly onto kick 'a' hits, then move '4a' onto the hi-hat in Bars 3–4.",
        focus: "Drum kit (kick + weak-hand unison)",
        targetBpm: 80,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u3-l4",
          title: "'1 & a' Kick & Ghost Alignment",
          subtitle: "Fantini Method 3.4 · Zero-flam weak hand",
          mode: "kit",
          bars: 4,
          bpm: 80,
          notes: repeatBars(4, 4, (bar, o) => {
            const out: HitSpec[] = [];
            for (let beat = 0; beat < 4; beat++) {
              const base = o + beat;
              const isMovedHat = bar >= 2 && beat === 3;
              out.push(
                { beat: base, duration: 0.25, piece: "hihat-closed", hand: "R" },
                { beat: base, duration: 0.25, piece: "kick" },
                { beat: base + 0.25, duration: 0.25, piece: "snare-ghost", hand: "L", ghost: true },
                { beat: base + 0.5, duration: 0.25, piece: "hihat-closed", hand: "R" },
                {
                  beat: base + 0.75,
                  duration: 0.25,
                  piece: isMovedHat ? "hihat-closed" : "snare-ghost",
                  hand: "L",
                  ghost: !isMovedHat,
                },
                { beat: base + 0.75, duration: 0.25, piece: "kick" },
              );
            }
            return out;
          }),
        }),
        coaching: {
          focusCue: "Hear one crisp unified hit—never a flam—where left hand and kick land together on every 'a'.",
          checkpoints: [
            "Keep R hi-hat light and L snare ghosts whisper-quiet in Bars 1–2.",
            "In Bars 3–4, shift your left hand cleanly onto the closed hi-hat on '4a' without moving the right hand early.",
            "Listen carefully for 'a' → '1' kick double smoothness.",
          ],
          mistakeToAvoid: "Flaming L + kick on the 'a' or spiking ghost-note volume when the kick hits.",
          steadyTempoRule: "Loop slowly at 65–80 BPM until every 'a' unison sounds like a single instrument.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "d5ZccWU4ho8", title: "Is This The Ultimate Left Hand Challenge?", startSec: 365 },
        },
      },
    ],
  },
  {
    unitNumber: 4,
    title: "Double Strokes, Open-Close & Moeller Motion",
    subtitle: "Build even, punchy double strokes, inverted tap-accent control, and 5-stroke kit workflows.",
    unlocksSummary: "Unlocks Unit 5 (The Rhythmic Checklist & Internal Time)",
    corePrinciples: [
      "Replace squeezed wrist-only doubles with open-close: wrist opens down on stroke 1, back fingers snap closed on stroke 2.",
      "Invert doubles (tap → accent) to strengthen the second stroke until R R L L matches R L R L in volume and spacing.",
      "Challenge doubles against a 3/4 polymetric foot ostinato and orchestrate 5-stroke rolls across rimshots, toms, and cymbals.",
    ],
    commonMistakes: [
      {
        mistake: "Playing weak 'high-school' bounced doubles where stroke 2 is quieter than stroke 1.",
        fix: "Practice inverted tap-accent doubles (R >R L >L) and keep the wrist down after stroke 1 so rebound opens the fingers.",
      },
      {
        mistake: "Adding tension while pushing double-stroke tempos past clean rebound.",
        fix: "Reset to slow singles-to-doubles parity checks and stop when the second note fades.",
      },
    ],
    sourceVideos: [
      { videoId: "glTIXx3WFfE", title: "Stop Playing Double Strokes Like This", startSec: 379 },
      { videoId: "0xkWrHAm5X4", title: "How To Improve Your Double Stroke Roll", startSec: 80 },
      { videoId: "E9p-072UUF4", title: "This 'Boring' Drum Exercise Will Save You 27 Years", startSec: 62 },
      { videoId: "ChhKaKXEQEA", title: "Double Stroke Roll Workout", startSec: 98 },
    ],
    lessons: [
      {
        id: "df-u4-l1",
        unitNumber: 4,
        lessonNumber: 1,
        title: "Open-Close Doubles & Parity Check",
        summary: "Isolate R and L open-close pairs, then compare single strokes directly against double strokes.",
        focus: "Snare (R×8 · L×8 · R L · R R L L)",
        targetBpm: 60,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u4-l1",
          title: "Open-Close Doubles Parity",
          subtitle: "Fantini Method 4.1 · Singles vs. doubles match",
          mode: "snare",
          bars: 4,
          bpm: 60,
          notes: [
            ...snareGridLine(0, 8, 0.5, () => "R"),
            ...snareGridLine(4, 8, 0.5, () => "L"),
            ...snareGridLine(8, 8, 0.5, (i) => (i % 2 === 0 ? "R" : "L")),
            ...snareGridLine(12, 8, 0.5, (i) => (i % 4 < 2 ? "R" : "L")),
          ],
        }),
        coaching: {
          focusCue: "Keep your ears closed to sticking: Bar 4 (doubles) should sound identical to Bar 3 (singles).",
          checkpoints: [
            "Drop the wrist and stay low on stroke 1; let rebound open your back fingers and close them for stroke 2.",
            "Keep the thumb-index gap relaxed during Bars 1–2 isolations.",
            "Compare tone and volume of every second bounce directly against Bar 3.",
          ],
          mistakeToAvoid: "Chasing double strokes with pure forearm pounding or letting stroke 2 fall quiet.",
          steadyTempoRule: "Stay at 50–60 BPM until Bar 3 and Bar 4 sound indistinguishable.",
          recommendedSubdivision: 2,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "glTIXx3WFfE", title: "Stop Playing Double Strokes Like This", startSec: 379 },
        },
      },
      {
        id: "df-u4-l2",
        unitNumber: 4,
        lessonNumber: 2,
        title: "Inverted Doubles & Whip-Tap-Lift",
        summary: "Train tap-to-accent doubles (r >R, l >L) with rests to isolate the finger-snap second stroke.",
        focus: "Snare (r >R · l >L inverted doubles)",
        targetBpm: 72,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u4-l2",
          title: "Inverted Doubles (Tap → Accent)",
          subtitle: "Fantini Method 4.2 · Strong second stroke",
          mode: "snare",
          bars: 4,
          bpm: 72,
          notes: [
            { beat: 0, duration: 0.5, piece: "snare", hand: "R" },
            { beat: 0.5, duration: 0.5, piece: "snare", hand: "R", accent: true },
            { beat: 2, duration: 0.5, piece: "snare", hand: "R" },
            { beat: 2.5, duration: 0.5, piece: "snare", hand: "R", accent: true },
            { beat: 4, duration: 0.5, piece: "snare", hand: "L" },
            { beat: 4.5, duration: 0.5, piece: "snare", hand: "L", accent: true },
            { beat: 6, duration: 0.5, piece: "snare", hand: "L" },
            { beat: 6.5, duration: 0.5, piece: "snare", hand: "L", accent: true },
            ...snareGridLine(8, 8, 0.5, (i) => (i % 4 < 2 ? "R" : "L"), {
              accentFn: (i) => i % 2 === 1,
            }),
            ...snareGridLine(12, 16, 0.25, (i) => (i % 4 < 2 ? "R" : "L"), {
              accentFn: (i) => i % 2 === 1,
            }),
          ],
        }),
        coaching: {
          focusCue: "Use the quarter-note rests in Bars 1–2 to fully relax after snapping the accented second stroke.",
          checkpoints: [
            "Play the first stroke softly while pulling/snapping the back fingers into the accented second stroke.",
            "Keep shoulders loose across the shift from 8ths (Bar 3) into 16ths (Bar 4).",
            "Balance left-hand snap power equal to your right hand.",
          ],
          mistakeToAvoid: "Playing the first note louder out of habit or holding tension across the rests.",
          steadyTempoRule: "Repeat Bars 1–2 until every accented second stroke snaps cleanly without squeezing.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "0xkWrHAm5X4", title: "How To Improve Your Double Stroke Roll", startSec: 80 },
        },
      },
      {
        id: "df-u4-l3",
        unitNumber: 4,
        lessonNumber: 3,
        title: "3/4 Polymetric >R L L & Foot Ostinato",
        summary: "Cycle 3-note >R L L open-close hands over a 3/4 beat while alternating kick and hi-hat pedal.",
        focus: "Drum kit (3/4 polymetric open-close)",
        targetBpm: 76,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u4-l3",
          title: "3/4 >R L L Open-Close Ostinato",
          subtitle: "Fantini Method 4.3 · Hand-foot independence",
          mode: "kit",
          timeSignature: { beats: 3, beatValue: 4 },
          bars: 4,
          bpm: 76,
          notes: repeatBars(4, 3, (bar, o) => {
            const hands: HitSpec[] = [];
            for (let i = 0; i < 12; i++) {
              const isR = i % 3 === 0;
              hands.push({
                beat: o + i * 0.25,
                duration: 0.25,
                piece: isR ? "snare" : "snare-ghost",
                hand: isR ? "R" : "L",
                accent: isR,
                ghost: !isR,
              });
            }
            const feet: HitSpec[] = [];
            for (let b = 0; b < 3; b++) {
              if (bar === 0) {
                feet.push({ beat: o + b, duration: 1, piece: "kick" });
              } else if (bar === 1) {
                feet.push(
                  { beat: o + b, duration: 1, piece: "kick" },
                  { beat: o + b, duration: 1, piece: "hihat-pedal" },
                );
              } else {
                const idx = (bar - 2) * 3 + b;
                feet.push({
                  beat: o + b,
                  duration: 1,
                  piece: idx % 2 === 0 ? "kick" : "hihat-pedal",
                });
              }
            }
            return [...hands, ...feet];
          }),
        }),
        coaching: {
          focusCue: "Anchor your hands on the >R L L open-close loop; let the feet walk evenly underneath.",
          checkpoints: [
            "Keep left-hand doubles whisper-low so every 3rd-sixteenth right accent creates a rolling wave.",
            "In Bars 3–4, lock the alternating kick and hi-hat pedal squarely onto the shifting hand partial.",
            "Relax your neck and shoulders across all four 3/4 bars.",
          ],
          mistakeToAvoid: "Letting the 3-note hand accent pull your quarter-note feet out of even time.",
          steadyTempoRule: "Loop Bar 1 alone first, then layer Bars 2, 3, and 4 at 76 BPM.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "E9p-072UUF4", title: "This 'Boring' Drum Exercise Will Save You 27 Years", startSec: 62 },
        },
      },
      {
        id: "df-u4-l4",
        unitNumber: 4,
        lessonNumber: 4,
        title: "5-Stroke Roll Kit & Rimshot Workout",
        summary: "Orchestrate paired 5-stroke rolls + 4 trailing singles across rimshots, toms, and crash+kick.",
        focus: "Drum kit (5-stroke roll consistency)",
        targetBpm: 96,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u4-l4",
          title: "5-Stroke Roll Kit Workout",
          subtitle: "Fantini Method 4.4 · Rimshots, toms & cymbals",
          mode: "kit",
          bars: 4,
          bpm: 96,
          notes: repeatBars(4, 4, (bar, o) => {
            const feet: HitSpec[] = [0, 1, 2, 3].map((b) => ({
              beat: o + b,
              duration: 1,
              piece: "hihat-pedal",
            }));
            const rRelease: DrumPiece =
              bar <= 1 ? "snare-rimshot" : bar === 2 ? "tom-mid" : "crash";
            const lRelease: DrumPiece =
              bar <= 1 ? "snare-rimshot" : bar === 2 ? "tom-floor" : "ride";
            const tailPiece: DrumPiece = bar === 2 ? "tom-high" : "snare";
            const extraKicks: HitSpec[] =
              bar === 3
                ? [
                    { beat: o + 1, duration: 0.5, piece: "kick" },
                    { beat: o + 2.5, duration: 0.5, piece: "kick" },
                  ]
                : [];
            return [
              ...feet,
              ...extraKicks,
              { beat: o + 0, duration: 0.25, piece: "snare", hand: "R" },
              { beat: o + 0.25, duration: 0.25, piece: "snare", hand: "R" },
              { beat: o + 0.5, duration: 0.25, piece: "snare", hand: "L" },
              { beat: o + 0.75, duration: 0.25, piece: "snare", hand: "L" },
              { beat: o + 1.0, duration: 0.5, piece: rRelease, hand: "R", accent: true },
              { beat: o + 1.5, duration: 0.25, piece: "snare", hand: "L" },
              { beat: o + 1.75, duration: 0.25, piece: "snare", hand: "L" },
              { beat: o + 2.0, duration: 0.25, piece: "snare", hand: "R" },
              { beat: o + 2.25, duration: 0.25, piece: "snare", hand: "R" },
              { beat: o + 2.5, duration: 0.5, piece: lRelease, hand: "L", accent: true },
              { beat: o + 3.0, duration: 0.25, piece: tailPiece, hand: "R" },
              { beat: o + 3.25, duration: 0.25, piece: tailPiece, hand: "L" },
              { beat: o + 3.5, duration: 0.25, piece: tailPiece, hand: "R" },
              { beat: o + 3.75, duration: 0.25, piece: tailPiece, hand: "L" },
            ];
          }),
        }),
        coaching: {
          focusCue: "Keep quarter-note hi-hat pedal locked while moving the accented 5th note around the kit.",
          checkpoints: [
            "Match every second bounce of R R and L L right before moving to rimshot, tom, or crash.",
            "Hit Crash+Kick (Bar 4 beat 2) and Ride+Kick (Bar 4 beat 3&) in dead-clean unison.",
            "Use beat 4 singles to glide smoothly back to center snare.",
          ],
          mistakeToAvoid: "Stopping the left-foot hi-hat chick on Bar 3 tom movement or flaming Bar 4 cymbal accents.",
          steadyTempoRule: "Lock 96 BPM cleanly with even doubles before pushing toward 110+ BPM.",
          recommendedSubdivision: 4,
          sourceVideo: { videoId: "ChhKaKXEQEA", title: "Double Stroke Roll Workout", startSec: 98 },
        },
      },
    ],
  },
  {
    unitNumber: 5,
    title: "The Rhythmic Checklist & Internal Time",
    subtitle: "Internalize every 16th-note and triplet partial against steady ostinatos and vocal counting.",
    unlocksSummary: "Unlocks Unit 6 & Sight-Reading Levels 7–8",
    corePrinciples: [
      "Check everything to play anything: systematically drill 1, e, &, and a (plus all 8 triplet combos) instead of relying on memory.",
      "Vocalize '1 e & a' out loud as a fifth limb wired directly to speech centers—keep your voice flat so you don't chase accents.",
      "Hold one limb ostinato completely steady while moving another limb through each checklist partial.",
    ],
    commonMistakes: [
      {
        mistake: "Cycling straight through all 4 grid bars before mastering the weak 'e' and 'a' bars individually.",
        fix: "Isolate any stumbling bar for 4–8 measures until unisons click cleanly before looping all 4 bars.",
      },
      {
        mistake: "Practicing grids silently or rushing the hi-hat pulse when snare or kick shifts offbeat.",
        fix: "Count every 16th aloud with a 16th-note metronome click and lock Bar 1 unisons with zero flamming.",
      },
    ],
    sourceVideos: [
      { videoId: "kIxq35fnTw4", title: "The Only Drum Warm-Up You'll Ever Need", startSec: 161 },
      { videoId: "PL8sowBRx3I", title: "The #1 Exercise to Fix Sloppy Timing", startSec: 153 },
      { videoId: "zQcYa9gPwXY", title: "Practice your drum grooves like this everyday", startSec: 63 },
      { videoId: "y1FFs_x-K1E", title: "This Simple Exercise Turns Beginners Into Pros!", startSec: 381 },
    ],
    lessons: [
      {
        id: "df-u5-l1",
        unitNumber: 5,
        lessonNumber: 1,
        title: "16th-Note Checklist Accent Grid",
        summary: "Shift a single accent one 16th note later each bar (1 → e → & → a) over alternating singles.",
        focus: "Snare (1 → e → & → a accent grid)",
        targetBpm: 75,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u5-l1",
          title: "16th-Note Checklist Accent Grid",
          subtitle: "Fantini Method 5.1 · Shift accent 1 → e → & → a",
          mode: "snare",
          bars: 4,
          bpm: 75,
          notes: repeatBars(4, 4, (bar, o) =>
            snareGridLine(o, 16, 0.25, (i) => (i % 2 === 0 ? "R" : "L"), {
              accentFn: (i) => i % 4 === bar,
              ghostFn: (i) => i % 4 !== bar,
            }),
          ),
        }),
        coaching: {
          focusCue: "Count '1 e & a' evenly aloud while keeping all non-accented taps under 1 inch.",
          checkpoints: [
            "Bar 1 accents 1 (R), Bar 2 accents e (L), Bar 3 accents & (R), Bar 4 accents a (L).",
            "Match left-hand accent volume in Bars 2 and 4 to right-hand accents in Bars 1 and 3.",
            "Keep the tap immediately before and after each accent completely flat.",
          ],
          mistakeToAvoid: "Letting the tap following an accent bounce up loud or rushing when moving to Bar 2 ('e').",
          steadyTempoRule: "Loop each bar individually before chaining all 4 continuously at 75 BPM.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "kIxq35fnTw4", title: "The Only Drum Warm-Up You'll Ever Need", startSec: 161 },
        },
      },
      {
        id: "df-u5-l2",
        unitNumber: 5,
        lessonNumber: 2,
        title: "Checklist vs. Quarter-Note Hi-Hat",
        summary: "Hold steady right-hand quarter notes on hi-hat while snare cycles through 1, e, &, and a.",
        focus: "Drum kit (R ostinato · L checklist)",
        targetBpm: 70,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u5-l2",
          title: "Checklist vs. Hi-Hat Ostinato",
          subtitle: "Fantini Method 5.2 · Steady pulse vs. shifting snare",
          mode: "kit",
          bars: 4,
          bpm: 70,
          notes: repeatBars(4, 4, (bar, o) => {
            const out: HitSpec[] = [];
            for (let b = 0; b < 4; b++) {
              out.push(
                { beat: o + b, duration: 1, piece: "hihat-closed", hand: "R" },
                { beat: o + b + bar * 0.25, duration: 0.25, piece: "snare", hand: "L" },
              );
            }
            return out;
          }),
        }),
        coaching: {
          focusCue: "Keep your right-hand hi-hat completely immune to where your left hand shifts.",
          checkpoints: [
            "Zero flamming on Bar 1 unisons between hi-hat and snare.",
            "Feel 'e' tuck cleanly right after the hat click and 'a' lead smoothly into the next hat click.",
            "Keep your counting voice flat—never shout the moving snare hit.",
          ],
          mistakeToAvoid: "Pulling your right-hand quarter notes early or late during Bars 2 ('e') and 4 ('a').",
          steadyTempoRule: "Hold 70 BPM cleanly across all 4 bars before flipping hands in Routines.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "PL8sowBRx3I", title: "The #1 Exercise to Fix Sloppy Timing", startSec: 153 },
        },
      },
      {
        id: "df-u5-l3",
        unitNumber: 5,
        lessonNumber: 3,
        title: "Triplet Rhythmic Checklist (8 Combos)",
        summary: "Cover all 8 triplet partial combinations in 8 consecutive bars using fixed partial sticking (1=R, &=L, a=R).",
        focus: "Snare (all 8 triplet permutations)",
        targetBpm: 70,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u5-l3",
          title: "Triplet Rhythmic Checklist",
          subtitle: "Fantini Method 5.3 · All 8 partial combos",
          mode: "snare",
          bars: 8,
          bpm: 70,
          notes: (() => {
            const masks: readonly (readonly boolean[])[] = [
              [true, true, true],
              [true, true, false],
              [true, false, true],
              [false, true, true],
              [true, false, false],
              [false, true, false],
              [false, false, true],
              [false, false, false],
            ];
            const hands: readonly Hand[] = ["R", "L", "R"];
            return repeatBars(8, 4, (bar, o) => {
              const mask = masks[bar]!;
              const out: HitSpec[] = [];
              for (let b = 0; b < 4; b++) {
                const gid = tripletGroupId("df53", bar, b);
                for (let s = 0; s < 3; s++) {
                  if (!mask[s]) continue;
                  out.push({
                    beat: o + b + s / 3,
                    duration: 1 / 3,
                    piece: "snare",
                    hand: hands[s],
                    tuplet: { actual: 3, normal: 2, groupId: gid },
                  });
                }
              }
              return out;
            });
          })(),
        }),
        coaching: {
          focusCue: "Count '1 & a, 2 & a' through every rest—Bar 3 (1 a) unlocks shuffle feel immediately.",
          checkpoints: [
            "Keep hand assignment fixed (1=R, &=L, a=R) so physical muscle memory maps straight to the triplet grid.",
            "Treat Bar 8 (full rest bar) as active silent counting, landing squarely on beat 1.",
            "Keep balanced tap height across all 7 active bars.",
          ],
          mistakeToAvoid: "Rushing through the rests on sparse bars (Bars 5–7) or collapsing Bar 3 into dotted 8ths.",
          steadyTempoRule: "Maintain 70 BPM with the triplet click until Bar 6 ('&' only) and Bar 7 ('a' only) lock cleanly.",
          recommendedSubdivision: 3,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "zQcYa9gPwXY", title: "Practice your drum grooves like this everyday", startSec: 63 },
        },
      },
      {
        id: "df-u5-l4",
        unitNumber: 5,
        lessonNumber: 4,
        title: "Four-Limb Ostinato + Kick Checklist",
        summary: "Layer shifting kick drum placements (1 → e → & → a) under steady ghosted 16ths and quarter-note hat pedal.",
        focus: "Drum kit (4-limb unison alignment)",
        targetBpm: 50,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u5-l4",
          title: "Ostinato + Kick Checklist",
          subtitle: "Fantini Method 5.4 · Four-limb unison lock",
          mode: "kit",
          bars: 4,
          bpm: 50,
          notes: repeatBars(4, 4, (bar, o) => {
            const out: HitSpec[] = [];
            for (let b = 0; b < 4; b++) {
              const base = o + b;
              out.push(
                { beat: base, duration: 1, piece: "hihat-pedal" },
                { beat: base + bar * 0.25, duration: 0.25, piece: "kick" },
                { beat: base, duration: 0.25, piece: "snare-ghost", hand: "R", ghost: true },
                { beat: base + 0.25, duration: 0.25, piece: "snare-ghost", hand: "L", ghost: true },
                { beat: base + 0.5, duration: 0.25, piece: "snare-ghost", hand: "R", ghost: true },
                { beat: base + 0.75, duration: 0.25, piece: "snare-ghost", hand: "L", ghost: true },
              );
            }
            return out;
          }),
        }),
        coaching: {
          focusCue: "Zoom in on the transient between kick and ghosted snare—make every unison one single sound.",
          checkpoints: [
            "Keep hands whisper-even with zero volume spikes when the kick fires.",
            "Hold the left-foot hi-hat pedal dead steady on beats 1, 2, 3, and 4 across all 4 bars.",
            "Isolate Bar 2 ('e' kick + L hand) and Bar 4 ('a' kick + L hand) if you hear any flam.",
          ],
          mistakeToAvoid: "Skimming over 'e' and 'a' bars or burying the kick into the head unevenly.",
          steadyTempoRule: "Stay at Tai Chi speed (45–50 BPM) until all 4 bars flow conversationally.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "y1FFs_x-K1E", title: "This Simple Exercise Turns Beginners Into Pros!", startSec: 381 },
        },
      },
    ],
  },
  {
    unitNumber: 6,
    title: "Kick Technique, Foot Speed & Independence",
    subtitle: "Master slide kick doubles, downbeat-reset displacement, left-foot hi-hat chicks, and 5/4 Samba ostinatos.",
    unlocksSummary: "Unlocks Unit 7 (Rudiments on the Kit & Linear Fill Vocabulary)",
    corePrinciples: [
      "Keep the ball of your foot on the pedal board at all times: slide forward from mid-board to top for fast double kicks.",
      "Land heel and ball together on the final hit so your leg gets brief recovery windows and the beater releases cleanly.",
      "Displace K K earlier (e.g., R L R K K L) so a hand finishes the phrase before a beat-1 crash + kick.",
    ],
    commonMistakes: [
      {
        mistake: "Lifting your foot off the pedal between strokes or forcing K K K across the bar line.",
        fix: "Keep continuous pedal contact and end linear fills on a hand stroke before beat 1.",
      },
      {
        mistake: "Hitting closed hi-hat with a stick right before a hi-hat pedal chick.",
        fix: "Always place a kick or snare stroke immediately before a hi-hat pedal chick so the hats close cleanly.",
      },
    ],
    sourceVideos: [
      { videoId: "e1E__V2FIQg", title: "This Simple Kick Technique Instantly Transforms Your SPEED", startSec: 516 },
      { videoId: "bZxRC8roB1Y", title: "Build Kick Drum SPEED with these 5 patterns", startSec: 62 },
      { videoId: "hqkivs4egmg", title: "Learning Impossible Hi Hat Licks", startSec: 41 },
      { videoId: "E0trobcCVs8", title: "The Drum Pattern That Changed My Life", startSec: 690 },
    ],
    lessons: [
      {
        id: "df-u6-l1",
        unitNumber: 6,
        lessonNumber: 1,
        title: "Slide Foundation: R L K K & L R K K",
        summary: "Train relaxed double-kick slide pairings under alternating R-lead and L-lead hand voicings.",
        focus: "Drum kit (R L K K · L R K K)",
        targetBpm: 80,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u6-l1",
          title: "Slide Foundation: R L K K & L R K K",
          subtitle: "Fantini Method 6.1 · Continuous pedal contact",
          mode: "kit",
          bars: 2,
          bpm: 80,
          notes: [
            ...([
              { beat: 0, lead: "snare" as const },
              { beat: 1, lead: "tom-high" as const },
              { beat: 2, lead: "tom-mid" as const },
              { beat: 3, lead: "tom-floor" as const },
            ].flatMap((g): HitSpec[] => [
              { beat: g.beat, duration: 0.25, piece: g.lead, hand: "R", accent: true },
              { beat: g.beat + 0.25, duration: 0.25, piece: "snare", hand: "L" },
              { beat: g.beat + 0.5, duration: 0.25, piece: "kick" },
              { beat: g.beat + 0.75, duration: 0.25, piece: "kick" },
            ])),
            ...([
              { beat: 4, lead: "tom-high" as const, h1: "R" as const, h2: "L" as const },
              { beat: 5, lead: "tom-high" as const, h1: "L" as const, h2: "R" as const },
              { beat: 6, lead: "tom-floor" as const, h1: "R" as const, h2: "L" as const },
              { beat: 7, lead: "tom-floor" as const, h1: "L" as const, h2: "R" as const },
            ].flatMap((g): HitSpec[] => [
              { beat: g.beat, duration: 0.25, piece: g.lead, hand: g.h1, accent: true },
              { beat: g.beat + 0.25, duration: 0.25, piece: "snare", hand: g.h2 },
              { beat: g.beat + 0.5, duration: 0.25, piece: "kick" },
              { beat: g.beat + 0.75, duration: 0.25, piece: "kick" },
            ])),
          ],
        }),
        coaching: {
          focusCue: "Stroke 1 mid-board, slide forward for stroke 2, and keep L R K K identical in spacing to R L K K.",
          checkpoints: [
            "Keep the ball of your foot in continuous contact with the pedal board.",
            "Release the heel briefly on beat transitions so the leg stays loose.",
            "Match spacing between both kick hits—never let K K rush into a flam.",
          ],
          mistakeToAvoid: "Hopping the foot off the pedal board between strokes or rushing the L R K K flip.",
          steadyTempoRule: "Hold 80 BPM for 4 clean loops before raising by +5 BPM.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "bZxRC8roB1Y", title: "Build Kick Drum SPEED with these 5 patterns", startSec: 62 },
        },
      },
      {
        id: "df-u6-l2",
        unitNumber: 6,
        lessonNumber: 2,
        title: "In-Groove Slide Doubles & 32nd Kick Ruff",
        summary: "Embed crisp 16th-note kick doubles in Bar 1, then compress them into 32nd-note slide pickups in Bar 2.",
        focus: "Drum kit (16th & 32nd kick doubles)",
        targetBpm: 82,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u6-l2",
          title: "In-Groove Slide Kick Doubles",
          subtitle: "Fantini Method 6.2 · 16th & 32nd slide pickups",
          mode: "kit",
          bars: 2,
          bpm: 82,
          notes: repeatBars(2, 4, (bar, o) => {
            const hh: HitSpec[] = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b) => ({
              beat: o + b,
              duration: 0.5,
              piece: "hihat-closed",
              hand: "R",
            }));
            const kicks: HitSpec[] =
              bar === 0
                ? [
                    { beat: o + 0, duration: 0.5, piece: "kick" },
                    { beat: o + 0.5, duration: 0.25, piece: "kick" },
                    { beat: o + 0.75, duration: 0.25, piece: "kick" },
                    { beat: o + 2, duration: 0.5, piece: "kick" },
                    { beat: o + 2.5, duration: 0.25, piece: "kick" },
                    { beat: o + 2.75, duration: 0.25, piece: "kick" },
                  ]
                : [
                    { beat: o + 0, duration: 0.5, piece: "kick" },
                    { beat: o + 0.75, duration: 0.125, piece: "kick" },
                    { beat: o + 0.875, duration: 0.125, piece: "kick" },
                    { beat: o + 2, duration: 0.5, piece: "kick" },
                    { beat: o + 2.75, duration: 0.125, piece: "kick" },
                    { beat: o + 2.875, duration: 0.125, piece: "kick" },
                  ];
            return [
              ...hh,
              ...kicks,
              { beat: o + 1, duration: 0.5, piece: "snare-rimshot", hand: "L", accent: true },
              { beat: o + 3, duration: 0.5, piece: "snare-rimshot", hand: "L", accent: true },
            ];
          }),
        }),
        coaching: {
          focusCue: "Keep the 8th-note hi-hat glassy and unwavering while the kick slides cleanly into each rimshot.",
          checkpoints: [
            "Play Bar 1 doubles evenly from mid-board forward.",
            "Keep Bar 2's 32nd-note kick pickup crisp and tucked right before beats 2 and 4.",
            "Do not let the right-hand hi-hat tense up when firing fast kicks.",
          ],
          mistakeToAvoid: "Dragging the rimshot backbeat behind the click after a fast kick double.",
          steadyTempoRule: "Master Bar 1 smoothly before bringing Bar 2 up to tempo.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "bZxRC8roB1Y", title: "Build Kick Drum SPEED with these 5 patterns", startSec: 125 },
        },
      },
      {
        id: "df-u6-l3",
        unitNumber: 6,
        lessonNumber: 3,
        title: "Four-Limb Sextuplet Hi-Hat Chick Loop",
        summary: "Combine triplet pocket with the two-half sextuplet lick H R R L L K + L> H R R L L.",
        focus: "Drum kit (sextuplet hi-hat pedal groove)",
        targetBpm: 65,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u6-l3",
          title: "Sextuplet Hi-Hat Chick Loop",
          subtitle: "Fantini Method 6.3 · H R R L L K + L> H R R L L",
          mode: "kit",
          bars: 2,
          bpm: 65,
          notes: (() => {
            const half1 = (beatStart: number, gid: string): HitSpec[] => [
              { beat: beatStart, duration: 1 / 6, piece: "hihat-pedal", tuplet: { actual: 6, normal: 4, groupId: gid } },
              { beat: beatStart + 1 / 6, duration: 1 / 6, piece: "hihat-closed", hand: "R", tuplet: { actual: 6, normal: 4, groupId: gid } },
              { beat: beatStart + 2 / 6, duration: 1 / 6, piece: "hihat-closed", hand: "R", tuplet: { actual: 6, normal: 4, groupId: gid } },
              { beat: beatStart + 3 / 6, duration: 1 / 6, piece: "snare-ghost", hand: "L", ghost: true, tuplet: { actual: 6, normal: 4, groupId: gid } },
              { beat: beatStart + 4 / 6, duration: 1 / 6, piece: "snare-ghost", hand: "L", ghost: true, tuplet: { actual: 6, normal: 4, groupId: gid } },
              { beat: beatStart + 5 / 6, duration: 1 / 6, piece: "kick", tuplet: { actual: 6, normal: 4, groupId: gid } },
            ];
            const half2 = (beatStart: number, gid: string): HitSpec[] => [
              { beat: beatStart, duration: 1 / 6, piece: "snare", hand: "L", accent: true, tuplet: { actual: 6, normal: 4, groupId: gid } },
              { beat: beatStart + 1 / 6, duration: 1 / 6, piece: "hihat-pedal", tuplet: { actual: 6, normal: 4, groupId: gid } },
              { beat: beatStart + 2 / 6, duration: 1 / 6, piece: "hihat-closed", hand: "R", tuplet: { actual: 6, normal: 4, groupId: gid } },
              { beat: beatStart + 3 / 6, duration: 1 / 6, piece: "hihat-closed", hand: "R", tuplet: { actual: 6, normal: 4, groupId: gid } },
              { beat: beatStart + 4 / 6, duration: 1 / 6, piece: "snare-ghost", hand: "L", ghost: true, tuplet: { actual: 6, normal: 4, groupId: gid } },
              { beat: beatStart + 5 / 6, duration: 1 / 6, piece: "snare-ghost", hand: "L", ghost: true, tuplet: { actual: 6, normal: 4, groupId: gid } },
            ];
            return [
              { beat: 0, duration: 1 / 3, piece: "ride", hand: "R", tuplet: { actual: 3, normal: 2, groupId: "df63-b0-t0" } },
              { beat: 0, duration: 1, piece: "kick" },
              { beat: 2 / 3, duration: 1 / 3, piece: "ride", hand: "R", tuplet: { actual: 3, normal: 2, groupId: "df63-b0-t0" } },
              { beat: 1, duration: 1 / 3, piece: "ride", hand: "R", tuplet: { actual: 3, normal: 2, groupId: "df63-b0-t1" } },
              { beat: 1, duration: 1 / 3, piece: "snare", hand: "L", accent: true, tuplet: { actual: 3, normal: 2, groupId: "df63-b0-t1" } },
              { beat: 1 + 2 / 3, duration: 1 / 3, piece: "ride", hand: "R", tuplet: { actual: 3, normal: 2, groupId: "df63-b0-t1" } },
              ...half1(2, "df63-b0-s2"),
              ...half2(3, "df63-b0-s3"),
              ...half1(4, "df63-b1-s0"),
              ...half2(5, "df63-b1-s1"),
              ...half1(6, "df63-b1-s2"),
              ...half2(7, "df63-b1-s3"),
            ];
          })(),
        }),
        coaching: {
          focusCue: "A kick or accented snare always precedes the hi-hat pedal chick—giving your left foot a clean close.",
          checkpoints: [
            "Learn Half 1 (H R R L L K) and Half 2 (L> H R R L L) separately before gluing them together.",
            "Keep your torso balanced as kick and left-foot pedal alternate quickly.",
            "Whisper the L L ghost doubles so the L> accent pops crisply.",
          ],
          mistakeToAvoid: "Striking closed hi-hat right before the pedal chick (causes messy open-hat wash).",
          steadyTempoRule: "Stay at 65 BPM or slower until the 2-beat lick loops seamlessly twice in Bar 2.",
          recommendedSubdivision: 3,
          sourceVideo: { videoId: "hqkivs4egmg", title: "Learning Impossible Hi Hat Licks", startSec: 41 },
        },
      },
      {
        id: "df-u6-l4",
        unitNumber: 6,
        lessonNumber: 4,
        title: "5-Note Accent Cycle Over Samba Feet (5/4)",
        summary: "Cycle every 5th 16th-note accent cleanly across a 5/4 bar over repeating Samba/Bossa feet.",
        focus: "Drum kit (5/4 Samba independence)",
        targetBpm: 55,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u6-l4",
          title: "5-Note Accents Over Samba Feet (5/4)",
          subtitle: "Fantini Method 6.4 · Resolves every 5/4 bar",
          mode: "kit",
          timeSignature: { beats: 5, beatValue: 4 },
          bars: 2,
          bpm: 55,
          notes: repeatBars(2, 5, (_bar, o) => [
            ...sambaFeet(o, 5),
            ...Array.from({ length: 20 }, (_, i): HitSpec => {
              const isAcc = i === 0 || i === 5 || i === 10 || i === 15;
              return {
                beat: o + i * 0.25,
                duration: 0.25,
                piece: isAcc ? "snare" : "snare-ghost",
                hand: i % 2 === 0 ? "R" : "L",
                accent: isAcc,
                ghost: !isAcc,
              };
            }),
          ]),
        }),
        coaching: {
          focusCue: "Watch the four accents walk 1 → 2e → 3& → 4a while Beat 5 resets unaccented into Bar 2.",
          checkpoints: [
            "Lock 'kick, rest, hi-hat pedal, kick' identically across all 5 beats before adding accents.",
            "Nail left-hand accents on 2e and 4a without pulling the kick off beat.",
            "Count steady 16ths aloud through Beat 5 so the resolution lands dead-center on Bar 2 beat 1.",
          ],
          mistakeToAvoid: "Losing the 'e' foot gap during Beat 2's left-hand accent or rushing Beat 5.",
          steadyTempoRule: "Stay at 55 BPM until both hands and feet lock with zero flaming.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "E0trobcCVs8", title: "The Drum Pattern That Changed My Life", startSec: 690 },
        },
      },
    ],
  },
  {
    unitNumber: 7,
    title: "Rudiments on the Kit & Linear Fill Vocabulary",
    subtitle: "Turn singles, paradiddle-diddles, six-stroke rolls, and displaced linear chops into musical fills.",
    unlocksSummary: "Unlocks Unit 8 (Pro Grooves, Iconic Shuffles & Legend Studies)",
    corePrinciples: [
      "Spatial side-mapping: place right-hand accents on right-side voices (floor tom/ride) and left accents on left voices (rack tom/hat) to avoid crossovers.",
      "Use control (down) strokes after accents so interior doubles whisper cleanly behind melodic accents.",
      "Displace linear chops (R L R K K L, R K K L) to end on a hand stroke before beat 1.",
    ],
    commonMistakes: [
      {
        mistake: "Playing every fill stroke at flat volume instead of contrasting accents against low ghosted doubles.",
        fix: "Stop low immediately after each tom/cymbal accent so interior snare doubles sit whisper-quiet.",
      },
      {
        mistake: "Ending linear fills on K K right before a beat-1 crash + kick.",
        fix: "Back the phrase up so a left-hand snare lands on '4a', giving your right foot a crisp reset.",
      },
    ],
    sourceVideos: [
      { videoId: "V-B0qvKjIMc", title: "The #1 rudiment beginners don't practice enough", startSec: 24 },
      { videoId: "TBJC7rOne8I", title: "Play Paradiddles like the Pros", startSec: 200 },
      { videoId: "xrICM0fNo3s", title: "The Secret Rudiment for Amazing Fills", startSec: 155 },
      { videoId: "e1E__V2FIQg", title: "This Simple Kick Technique Instantly Transforms Your SPEED", startSec: 516 },
    ],
    lessons: [
      {
        id: "df-u7-l1",
        unitNumber: 7,
        lessonNumber: 1,
        title: "Alternating-Lead Single-Stroke Switch",
        summary: "Combine L×4 eighths into R-lead 16ths, then R×4 eighths into L-lead 16ths for fluid fill launches.",
        focus: "Snare (2-beat switchover)",
        targetBpm: 75,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u7-l1",
          title: "Alternating-Lead Single Switch",
          subtitle: "Fantini Method 7.1 · Two-beat fill launchers",
          mode: "snare",
          bars: 2,
          bpm: 75,
          notes: [
            ...snareGridLine(0, 4, 0.5, () => "L"),
            ...snareGridLine(2, 8, 0.25, (i) => (i % 2 === 0 ? "R" : "L")),
            ...snareGridLine(4, 4, 0.5, () => "R"),
            ...snareGridLine(6, 8, 0.25, (i) => (i % 2 === 0 ? "L" : "R")),
          ],
        }),
        coaching: {
          focusCue: "Keep all strokes identical mezzo-forte height across both the 8th and 16th halves.",
          checkpoints: [
            "Transition smoothly into R-lead 16ths on Bar 1 beat 3 and L-lead 16ths on Bar 2 beat 3.",
            "Keep wrist hinges relaxed so there's zero hiccup switching between hands.",
          ],
          mistakeToAvoid: "Playing the 16th burst louder or rushing the first note after the 8ths.",
          steadyTempoRule: "Loop cleanly at 75 BPM until Bar 2 feels indistinguishable from Bar 1.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "V-B0qvKjIMc", title: "The #1 rudiment beginners don't practice enough", startSec: 24 },
        },
      },
      {
        id: "df-u7-l2",
        unitNumber: 7,
        lessonNumber: 2,
        title: "6+6+4 Paradiddle-Diddle Turnaround",
        summary: "Weave RLRRLL RLRRLL RLRR (Bar 1) into L-lead LRLLRR LRLLRR LRLL (Bar 2) with side-mapped tom accents.",
        focus: "Drum kit (6+6+4 paradiddle phrasing)",
        targetBpm: 85,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u7-l2",
          title: "6+6+4 Paradiddle-Diddle Turnaround",
          subtitle: "Fantini Method 7.2 · Side-mapped accents",
          mode: "kit",
          bars: 2,
          bpm: 85,
          notes: [
            ...Array.from({ length: 16 }, (_, i): HitSpec => {
              const rSeq: readonly Hand[] = ["R", "L", "R", "R", "L", "L", "R", "L", "R", "R", "L", "L", "R", "L", "R", "R"];
              const isAcc = i === 0 || i === 6 || i === 12;
              return {
                beat: i * 0.25,
                duration: 0.25,
                piece: isAcc ? "tom-floor" : "snare-ghost",
                hand: rSeq[i],
                accent: isAcc,
                ghost: !isAcc,
              };
            }),
            ...Array.from({ length: 16 }, (_, i): HitSpec => {
              const lSeq: readonly Hand[] = ["L", "R", "L", "L", "R", "R", "L", "R", "L", "L", "R", "R", "L", "R", "L", "L"];
              const isAcc = i === 0 || i === 6 || i === 12;
              return {
                beat: 4 + i * 0.25,
                duration: 0.25,
                piece: isAcc ? "tom-high" : "snare-ghost",
                hand: lSeq[i],
                accent: isAcc,
                ghost: !isAcc,
              };
            }),
          ],
        }),
        coaching: {
          focusCue: "Accent the 6+6+4 melody (1, 2&, 4) on floor tom (R) and high tom (L); ghost everything between.",
          checkpoints: [
            "Drop stick height right after each tom accent so snare doubles sit whisper-quiet.",
            "Feel the 6+6+4 cross-rhythm resolve right back onto beat 1 of the next bar.",
            "Match left-lead Bar 2 crispness to right-lead Bar 1.",
          ],
          mistakeToAvoid: "Raising ghost notes up to accent height or stumbling on the R→L turnaround at Bar 2 beat 1.",
          steadyTempoRule: "Stay at 85 BPM until the dynamic contrast makes the 6+6+4 melody sing.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "TBJC7rOne8I", title: "Play Paradiddles like the Pros", startSec: 200 },
        },
      },
      {
        id: "df-u7-l3",
        unitNumber: 7,
        lessonNumber: 3,
        title: "Six-Stroke Roll Sextuplet Fill",
        summary: "Hold 3 bars of solid rock groove, then drop a flowing sextuplet >R l l r r >L fill in Bar 4.",
        focus: "Drum kit (3-bar groove + sextuplet fill)",
        targetBpm: 80,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u7-l3",
          title: "Six-Stroke Roll Sextuplet Fill",
          subtitle: "Fantini Method 7.3 · Groove into >R l l r r >L",
          mode: "kit",
          bars: 4,
          bpm: 80,
          notes: [
            ...rockBar(0),
            ...rockBar(4),
            ...rockBar(8),
            ...[0, 1, 2, 3].flatMap((beat): HitSpec[] => {
              const gid = `df73-s${beat}`;
              const base = 12 + beat;
              return [
                { beat: base, duration: 1 / 6, piece: "tom-floor", hand: "R", accent: true, tuplet: { actual: 6, normal: 4, groupId: gid } },
                { beat: base + 1 / 6, duration: 1 / 6, piece: "snare-ghost", hand: "L", ghost: true, tuplet: { actual: 6, normal: 4, groupId: gid } },
                { beat: base + 2 / 6, duration: 1 / 6, piece: "snare-ghost", hand: "L", ghost: true, tuplet: { actual: 6, normal: 4, groupId: gid } },
                { beat: base + 3 / 6, duration: 1 / 6, piece: "snare-ghost", hand: "R", ghost: true, tuplet: { actual: 6, normal: 4, groupId: gid } },
                { beat: base + 4 / 6, duration: 1 / 6, piece: "snare-ghost", hand: "R", ghost: true, tuplet: { actual: 6, normal: 4, groupId: gid } },
                { beat: base + 5 / 6, duration: 1 / 6, piece: "tom-high", hand: "L", accent: true, tuplet: { actual: 6, normal: 4, groupId: gid } },
              ];
            }),
          ],
        }),
        coaching: {
          focusCue: "Keep the rock pocket completely relaxed so Bar 4's sextuplet fill explodes with wide dynamics.",
          checkpoints: [
            "Play the outer accents (>R floor tom, >L high tom) strong while ghosting the 4 inner snare notes.",
            "Keep double strokes open and even inside each sextuplet.",
            "Land cleanly back onto Bar 1 beat 1 kick + hi-hat with zero rush.",
          ],
          mistakeToAvoid: "Playing the inner snare doubles loud and flat so the six-stroke roll sounds like mud.",
          steadyTempoRule: "Loop Bar 4 alone slowly until the ghosted middle notes breathe under the tom accents.",
          recommendedSubdivision: 3,
          sourceVideo: { videoId: "xrICM0fNo3s", title: "The Secret Rudiment for Amazing Fills", startSec: 155 },
        },
      },
      {
        id: "df-u7-l4",
        unitNumber: 7,
        lessonNumber: 4,
        title: "Displaced Linear Chops (R L R K K L)",
        summary: "End every linear fill phrase on a left-hand snare so your right foot resets cleanly for beat 1.",
        focus: "Drum kit (R L R K K L & R K K L)",
        targetBpm: 80,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u7-l4",
          title: "Displaced Linear Chops",
          subtitle: "Fantini Method 7.4 · Hand-ending downbeat reset",
          mode: "kit",
          bars: 2,
          bpm: 80,
          notes: [
            { beat: 0, duration: 0.5, piece: "hihat-closed", hand: "R" },
            { beat: 0, duration: 0.5, piece: "kick" },
            { beat: 0.5, duration: 0.5, piece: "hihat-closed", hand: "R" },
            { beat: 1, duration: 0.5, piece: "hihat-closed", hand: "R" },
            { beat: 1, duration: 0.5, piece: "snare", hand: "L", accent: true },
            { beat: 1.5, duration: 0.5, piece: "hihat-closed", hand: "R" },
            { beat: 2, duration: 0.5, piece: "hihat-closed", hand: "R" },
            { beat: 2, duration: 0.5, piece: "kick" },
            { beat: 2.5, duration: 0.25, piece: "tom-high", hand: "R", accent: true },
            { beat: 2.75, duration: 0.25, piece: "snare", hand: "L" },
            { beat: 3, duration: 0.25, piece: "tom-floor", hand: "R", accent: true },
            { beat: 3.25, duration: 0.25, piece: "kick" },
            { beat: 3.5, duration: 0.25, piece: "kick" },
            { beat: 3.75, duration: 0.25, piece: "snare", hand: "L", accent: true },
            { beat: 4, duration: 0.5, piece: "crash", hand: "R", accent: true },
            { beat: 4, duration: 0.5, piece: "kick" },
            { beat: 4.5, duration: 0.5, piece: "hihat-closed", hand: "R" },
            { beat: 5, duration: 0.5, piece: "hihat-closed", hand: "R" },
            { beat: 5, duration: 0.5, piece: "snare", hand: "L", accent: true },
            { beat: 5.5, duration: 0.5, piece: "hihat-closed", hand: "R" },
            { beat: 6, duration: 0.25, piece: "tom-floor", hand: "R", accent: true },
            { beat: 6.25, duration: 0.25, piece: "kick" },
            { beat: 6.5, duration: 0.25, piece: "kick" },
            { beat: 6.75, duration: 0.25, piece: "snare", hand: "L" },
            { beat: 7, duration: 0.25, piece: "tom-high", hand: "R", accent: true },
            { beat: 7.25, duration: 0.25, piece: "kick" },
            { beat: 7.5, duration: 0.25, piece: "kick" },
            { beat: 7.75, duration: 0.25, piece: "snare", hand: "L", accent: true },
          ],
        }),
        coaching: {
          focusCue: "Enjoy how ending on '4a' snare (L) leaves your right foot relaxed and ready for the beat-1 crash+kick.",
          checkpoints: [
            "Play clean linear separation—never overlap hands and kicks inside the chops.",
            "Keep K K pairs evenly spaced using the pedal slide motion.",
            "Land Bar 2 beat 1 crash + kick with confidence.",
          ],
          mistakeToAvoid: "Rushing the '4a' snare into Bar 2 beat 1 or clamping the leg on the double kicks.",
          steadyTempoRule: "Start at 70–80 BPM and only speed up when every 16th note sounds laser-even.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "e1E__V2FIQg", title: "This Simple Kick Technique Instantly Transforms Your SPEED", startSec: 516 },
        },
      },
    ],
  },
  {
    unitNumber: 8,
    title: "Pro Grooves, Iconic Shuffles & Legend Studies",
    subtitle: "Apply dynamics, half-time shuffles, Bonham triplets, and Colaiuta's 7/8 over-the-barline feel.",
    unlocksSummary: "Completes the Curriculum",
    corePrinciples: [
      "Dynamic balance makes simple grooves sound pro: keep hi-hat softer than snare and kick, and stop backbeats low so ghost notes whisper.",
      "Build complex grooves layer by layer: hands alone first, then downbeat kick, then offbeat 'a' kick.",
      "Internalize odd meters by chunking into 2s, 3s, and 4s (3+2+2 in 7/8) while keeping a steady pulse across the bar line.",
    ],
    commonMistakes: [
      {
        mistake: "Playing half-time shuffle ghost notes too tall or flaming the beat-3 backbeat with the hi-hat.",
        fix: "Control-stroke the backbeat low and keep ghost taps under 1 inch directly off the snare head.",
      },
      {
        mistake: "Losing the pulse in 7/8 by counting one flat undifferentiated 1-7 string.",
        fix: "Feel 3+2+2 groupings while letting the ride bell flip smoothly across the bar line.",
      },
    ],
    sourceVideos: [
      { videoId: "pgZfzwEBJfc", title: "Top 5 Drum Beats for Beginner Drummers", startSec: 258 },
      { videoId: "Fus8X6dYEbc", title: "this drum beat changed my life", startSec: 324 },
      { videoId: "561_HI5eUtc", title: "Top 3 John Bonham Licks Every Drummer MUST KNOW", startSec: 24 },
      { videoId: "lNdCt445gkM", title: "This is why Vinnie Colaiuta & Sting are GENIUS", startSec: 497 },
    ],
    lessons: [
      {
        id: "df-u8-l1",
        unitNumber: 8,
        lessonNumber: 1,
        title: "16th-Note Ghost-Note Spice Groove",
        summary: "Upgrade a classic syncopated rock groove with whisper-quiet snare ghosts on 2a, 3e, and 4a.",
        focus: "Drum kit (ghost-note pocket)",
        targetBpm: 72,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u8-l1",
          title: "Ghost-Note Spice Groove",
          subtitle: "Fantini Method 8.1 · Backbeat control + ghosts",
          mode: "kit",
          bars: 2,
          bpm: 72,
          notes: repeatBars(2, 4, (_b, o) => [
            ...[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b): HitSpec => ({
              beat: o + b,
              duration: 0.5,
              piece: "hihat-closed",
              hand: "R",
            })),
            { beat: o + 0, duration: 0.5, piece: "kick" },
            { beat: o + 1, duration: 0.5, piece: "snare", hand: "L", accent: true },
            { beat: o + 1.75, duration: 0.25, piece: "snare-ghost", hand: "L", ghost: true },
            { beat: o + 2.25, duration: 0.25, piece: "snare-ghost", hand: "L", ghost: true },
            { beat: o + 2.5, duration: 0.5, piece: "kick" },
            { beat: o + 3, duration: 0.5, piece: "snare", hand: "L", accent: true },
            { beat: o + 3.75, duration: 0.25, piece: "snare-ghost", hand: "L", ghost: true },
          ]),
        }),
        coaching: {
          focusCue: "Stop beats 2 and 4 low with a control stroke so the ghost notes on 2a, 3e, and 4a stay whisper-quiet.",
          checkpoints: [
            "Play the hi-hat softer than your kick and snare backbeat.",
            "Keep all ghost notes under 1 inch from the snare head.",
            "Lock beat 1 and beat 3& kicks strictly in unison with the hi-hat.",
          ],
          mistakeToAvoid: "Letting the backbeat rebound high so the '2a' ghost note slaps loud.",
          steadyTempoRule: "Hold 72 BPM until the groove breathes with clear loud-vs-soft contrast.",
          recommendedSubdivision: 4,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "pgZfzwEBJfc", title: "Top 5 Drum Beats for Beginner Drummers", startSec: 258 },
        },
      },
      {
        id: "df-u8-l2",
        unitNumber: 8,
        lessonNumber: 2,
        title: "Deconstructed Purdie Half-Time Shuffle",
        summary: "Layer hands alone (Bar 1), downbeat kicks (Bar 2), 'a' kicks (Bar 3), and full shuffle kicks (Bar 4).",
        focus: "Drum kit (Purdie half-time shuffle)",
        targetBpm: 65,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u8-l2",
          title: "Purdie Half-Time Shuffle",
          subtitle: "Fantini Method 8.2 · 4-bar progressive build",
          mode: "kit",
          bars: 4,
          bpm: 65,
          notes: repeatBars(4, 4, (bar, o) => {
            const out: HitSpec[] = [];
            for (let b = 0; b < 4; b++) {
              const gid = tripletGroupId("df82", bar, b);
              const isBackbeat = b === 2;
              out.push(
                { beat: o + b, duration: 1 / 3, piece: "hihat-closed", hand: "R", accent: b === 0 || isBackbeat, tuplet: { actual: 3, normal: 2, groupId: gid } },
                ...(isBackbeat
                  ? [{ beat: o + b, duration: 1 / 3, piece: "snare-rimshot" as const, hand: "L" as const, accent: true, tuplet: { actual: 3, normal: 2, groupId: gid } }]
                  : []),
                { beat: o + b + 1 / 3, duration: 1 / 3, piece: "snare-ghost", hand: "L", ghost: true, tuplet: { actual: 3, normal: 2, groupId: gid } },
                { beat: o + b + 2 / 3, duration: 1 / 3, piece: "hihat-closed", hand: "R", tuplet: { actual: 3, normal: 2, groupId: gid } },
              );
              if (bar === 1 || bar === 3) {
                out.push({
                  beat: o + b,
                  duration: 1 / 3,
                  piece: "kick",
                  tuplet: { actual: 3, normal: 2, groupId: `${gid}k` },
                });
              }
              if (bar === 2 || bar === 3) {
                out.push({
                  beat: o + b + 2 / 3,
                  duration: 1 / 3,
                  piece: "kick",
                  tuplet: { actual: 3, normal: 2, groupId: `${gid}k` },
                });
              }
            }
            return out;
          }),
        }),
        coaching: {
          focusCue: "Feather the inner snare ghost right after the beat-3 rimshot while keeping hi-hat motion down-up.",
          checkpoints: [
            "Use down-stroke shoulder on beat 1/2/3/4 hats and soft tip upstroke on every 'a'.",
            "Stop the beat-3 rimshot dead low so the '3&' ghost note whispers underneath.",
            "Align every 'a' kick (Bars 3–4) strictly with the hi-hat upstroke.",
          ],
          mistakeToAvoid: "Playing ghost notes 2–3 inches high or flaming the beat-3 hi-hat + rimshot unison.",
          steadyTempoRule: "Master Bar 1 and Bar 3 at 65 BPM before chaining the full 4-bar build.",
          recommendedSubdivision: 3,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "Fus8X6dYEbc", title: "this drum beat changed my life", startSec: 324 },
        },
      },
      {
        id: "df-u8-l3",
        unitNumber: 8,
        lessonNumber: 3,
        title: "Bonham & Bruford Triplet Fill",
        summary: "Groove with the R K K triplet pickup in Bar 1, then unleash alternating L R K / R L K triplets across Bar 2.",
        focus: "Drum kit (Bonham triplet licks)",
        targetBpm: 88,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u8-l3",
          title: "Bonham & Bruford Triplet Fill",
          subtitle: "Fantini Method 8.3 · R K K & L R K vocabulary",
          mode: "kit",
          bars: 2,
          bpm: 88,
          notes: [
            { beat: 0, duration: 1 / 3, piece: "crash", hand: "R", accent: true, tuplet: { actual: 3, normal: 2, groupId: "df83-b0-t0" } },
            { beat: 0, duration: 1, piece: "kick" },
            { beat: 1, duration: 1 / 3, piece: "hihat-closed", hand: "R", tuplet: { actual: 3, normal: 2, groupId: "df83-b0-t1" } },
            { beat: 1, duration: 1 / 3, piece: "snare-rimshot", hand: "L", accent: true, tuplet: { actual: 3, normal: 2, groupId: "df83-b0-t1" } },
            { beat: 2, duration: 1 / 3, piece: "hihat-closed", hand: "R", tuplet: { actual: 3, normal: 2, groupId: "df83-b0-t2" } },
            { beat: 2, duration: 1 / 3, piece: "kick", tuplet: { actual: 3, normal: 2, groupId: "df83-b0-t2k" } },
            { beat: 2 + 2 / 3, duration: 1 / 3, piece: "kick", tuplet: { actual: 3, normal: 2, groupId: "df83-b0-t2k" } },
            { beat: 3, duration: 1 / 3, piece: "hihat-closed", hand: "R", accent: true, tuplet: { actual: 3, normal: 2, groupId: "df83-b0-t3" } },
            { beat: 3 + 1 / 3, duration: 1 / 3, piece: "kick", tuplet: { actual: 3, normal: 2, groupId: "df83-b0-t3k" } },
            { beat: 3 + 2 / 3, duration: 1 / 3, piece: "kick", tuplet: { actual: 3, normal: 2, groupId: "df83-b0-t3k" } },
            { beat: 4, duration: 1 / 3, piece: "tom-high", hand: "L", accent: true, tuplet: { actual: 3, normal: 2, groupId: "df83-b1-t0" } },
            { beat: 4 + 1 / 3, duration: 1 / 3, piece: "snare", hand: "R", tuplet: { actual: 3, normal: 2, groupId: "df83-b1-t0" } },
            { beat: 4 + 2 / 3, duration: 1 / 3, piece: "kick", tuplet: { actual: 3, normal: 2, groupId: "df83-b1-t0k" } },
            { beat: 5, duration: 1 / 3, piece: "tom-mid", hand: "R", accent: true, tuplet: { actual: 3, normal: 2, groupId: "df83-b1-t1" } },
            { beat: 5 + 1 / 3, duration: 1 / 3, piece: "snare", hand: "L", tuplet: { actual: 3, normal: 2, groupId: "df83-b1-t1" } },
            { beat: 5 + 2 / 3, duration: 1 / 3, piece: "kick", tuplet: { actual: 3, normal: 2, groupId: "df83-b1-t1k" } },
            { beat: 6, duration: 1 / 3, piece: "tom-floor", hand: "L", accent: true, tuplet: { actual: 3, normal: 2, groupId: "df83-b1-t2" } },
            { beat: 6 + 1 / 3, duration: 1 / 3, piece: "tom-high", hand: "R", tuplet: { actual: 3, normal: 2, groupId: "df83-b1-t2" } },
            { beat: 6 + 2 / 3, duration: 1 / 3, piece: "kick", tuplet: { actual: 3, normal: 2, groupId: "df83-b1-t2k" } },
            { beat: 7, duration: 1 / 3, piece: "snare-rimshot", hand: "R", accent: true, tuplet: { actual: 3, normal: 2, groupId: "df83-b1-t3" } },
            { beat: 7 + 1 / 3, duration: 1 / 3, piece: "snare", hand: "L", tuplet: { actual: 3, normal: 2, groupId: "df83-b1-t3" } },
            { beat: 7 + 2 / 3, duration: 1 / 3, piece: "kick", tuplet: { actual: 3, normal: 2, groupId: "df83-b1-t3k" } },
          ],
        }),
        coaching: {
          focusCue: "Give every limb its own clean triplet slot—never rush the kick into the next beat's tom accent.",
          checkpoints: [
            "Keep R K K on Bar 1 beat 4 round and even using the pedal slide motion.",
            "Alternate lead hands smoothly in Bar 2: L R K · R L K · L R K · R L K.",
            "Resolve onto Bar 1 beat 1 crash + kick with calm authority.",
          ],
          mistakeToAvoid: "Rushing the hand-foot triplets or using stiff arm tension on the tom switches.",
          steadyTempoRule: "Loop Bar 2 slowly at 76–88 BPM before pushing toward 105+ BPM rock tempos.",
          recommendedSubdivision: 3,
          recommendCountSyllables: true,
          sourceVideo: { videoId: "561_HI5eUtc", title: "Top 3 John Bonham Licks Every Drummer MUST KNOW", startSec: 24 },
        },
      },
      {
        id: "df-u8-l4",
        unitNumber: 8,
        lessonNumber: 4,
        title: "Colaiuta 7/8 Over-the-Barline Ride",
        summary: "Feel 7/8 as 3+2+2 while strictly alternating ride bell and bow so the bell floats in quarters across the bar line.",
        focus: "Drum kit (7/8 odd meter + 2-bar ride bell cycle)",
        targetBpm: 112,
        minAccuracy: 85,
        score: makeScore({
          id: "df-u8-l4",
          title: "Colaiuta 7/8 Ride Study",
          subtitle: "Fantini Method 8.4 · 3+2+2 with crossing bell pulse",
          mode: "kit",
          timeSignature: { beats: 7, beatValue: 8 },
          bars: 2,
          bpm: 112,
          notes: repeatBars(2, 3.5, (bar, o) => {
            const out: HitSpec[] = [];
            for (let e = 0; e < 7; e++) {
              const globalEighth = bar * 7 + e;
              const isBell = globalEighth % 2 === 0;
              out.push({
                beat: o + e * 0.5,
                duration: 0.5,
                piece: isBell ? "ride-bell" : "ride",
                hand: "R",
                accent: isBell,
              });
            }
            out.push(
              { beat: o + 0, duration: 0.5, piece: "kick" },
              { beat: o + 1.5, duration: 0.5, piece: "snare-rimshot", hand: "L", accent: true },
              { beat: o + 2, duration: 0.5, piece: "kick" },
              { beat: o + 2.5, duration: 0.5, piece: "snare", hand: "L" },
            );
            return out;
          }),
        }),
        coaching: {
          focusCue: "Count 1-2-3  1-2  1-2 while your right hand calmly alternates Bell–bow–Bell–bow across both bars.",
          checkpoints: [
            "Notice how the bell lands on 1, 3, 5, 7 in Bar 1, then flips cleanly onto 2, 4, 6 in Bar 2.",
            "Keep kick (eighths 1 and 5) and snare (eighths 4 and 6) locked solidly inside the 3+2+2 pocket.",
            "Relax into the 2-bar resolution back to bell + kick on Bar 1 beat 1.",
          ],
          mistakeToAvoid: "Accidentally resetting the ride bell on Bar 2 beat 1 instead of continuing the alternating pulse.",
          steadyTempoRule: "Master 95–112 BPM steadily before attempting full song speed.",
          recommendedSubdivision: 2,
          sourceVideo: { videoId: "lNdCt445gkM", title: "This is why Vinnie Colaiuta & Sting are GENIUS", startSec: 497 },
        },
      },
    ],
  },
];

export const ALL_CURRICULUM_LESSONS: readonly CurriculumLesson[] = CURRICULUM_UNITS.flatMap(
  (u) => u.lessons,
);

export function getLessonById(id: string | undefined): CurriculumLesson | undefined {
  if (!id) return undefined;
  return ALL_CURRICULUM_LESSONS.find((l) => l.id === id);
}

export const PLACEMENT_TEST_STAGES: readonly PlacementStage[] = [
  {
    stage: 1,
    title: "Stage 1: Single-Stroke Flow & Moeller Triplets",
    description:
      "Prove relaxed hand speed and triplet kit accents to unlock Units 1–2 and Intermediate Drills.",
    unlocksUpToUnit: 2,
    targetBpm: 80,
    minAccuracy: 85,
    score: {
      ...CURRICULUM_UNITS[1]!.lessons[3]!.score,
      id: "placement-stage-1",
      title: "Placement Stage 1: Moeller Triplets",
      subtitle: "Unlocks Units 1–2",
    },
  },
  {
    stage: 2,
    title: "Stage 2: Double Strokes & Kit Rolls",
    description:
      "Prove crisp 5-stroke roll kit phrasing and weak-hand control to unlock Units 3–4, Polyrhythms, and Tier 3 Rudiments.",
    unlocksUpToUnit: 4,
    targetBpm: 90,
    minAccuracy: 85,
    score: {
      ...CURRICULUM_UNITS[3]!.lessons[3]!.score,
      id: "placement-stage-2",
      title: "Placement Stage 2: 5-Stroke Roll Kit",
      subtitle: "Unlocks Units 3–4",
      bpm: 90,
    },
  },
  {
    stage: 3,
    title: "Stage 3: Rhythmic Checklist & Slide Kick",
    description:
      "Prove 4-limb ostinato and alternating R L K K / L R K K speed to unlock Units 5–6 and Sight-Reading Levels 7–8.",
    unlocksUpToUnit: 6,
    targetBpm: 80,
    minAccuracy: 85,
    score: {
      ...CURRICULUM_UNITS[5]!.lessons[0]!.score,
      id: "placement-stage-3",
      title: "Placement Stage 3: Slide Kick Grid",
      subtitle: "Unlocks Units 5–6",
      bpm: 80,
    },
  },
];

export function evaluateUnlocks(
  lessonProgress: Readonly<Record<string, LessonProgressRecord>>,
  placementLevel: number,
): UnlockState {
  const masteredLessonIds = new Set<string>();
  for (const [id, rec] of Object.entries(lessonProgress)) {
    if (rec.mastered) masteredLessonIds.add(id);
  }

  const placementUnlockedUnit =
    placementLevel >= 3 ? 6 : placementLevel === 2 ? 4 : placementLevel === 1 ? 2 : 0;

  const completedUnitNumbers = new Set<number>();
  for (const unit of CURRICULUM_UNITS) {
    const allMastered = unit.lessons.every((l) => masteredLessonIds.has(l.id));
    if (allMastered || unit.unitNumber <= placementUnlockedUnit) {
      completedUnitNumbers.add(unit.unitNumber);
    }
  }

  let maxCompletedUnit = 0;
  for (const unit of CURRICULUM_UNITS) {
    if (completedUnitNumbers.has(unit.unitNumber)) {
      maxCompletedUnit = Math.max(maxCompletedUnit, unit.unitNumber);
    }
  }

  const unlockedLessonIds = new Set<string>();
  for (let i = 0; i < ALL_CURRICULUM_LESSONS.length; i++) {
    const lesson = ALL_CURRICULUM_LESSONS[i]!;
    if (i === 0 || lesson.unitNumber <= placementUnlockedUnit + 1) {
      if (lesson.unitNumber <= placementUnlockedUnit) {
        unlockedLessonIds.add(lesson.id);
        continue;
      }
      if (lesson.unitNumber === placementUnlockedUnit + 1 && lesson.lessonNumber === 1) {
        unlockedLessonIds.add(lesson.id);
        continue;
      }
    }
    const prev = ALL_CURRICULUM_LESSONS[i - 1];
    if (!prev || masteredLessonIds.has(prev.id)) {
      unlockedLessonIds.add(lesson.id);
    }
  }

  const maxSightReadingLevel =
    maxCompletedUnit >= 5 ? 8 : maxCompletedUnit >= 3 ? 6 : maxCompletedUnit >= 2 ? 4 : 2;
  const maxRudimentTier: 1 | 2 | 3 =
    maxCompletedUnit >= 3 ? 3 : maxCompletedUnit >= 2 ? 2 : 1;

  const nextRecommendedLesson =
    ALL_CURRICULUM_LESSONS.find(
      (l) => unlockedLessonIds.has(l.id) && !masteredLessonIds.has(l.id),
    ) ?? ALL_CURRICULUM_LESSONS[ALL_CURRICULUM_LESSONS.length - 1]!;

  return {
    unlockedLessonIds,
    masteredLessonIds,
    completedUnitNumbers,
    maxCompletedUnit,
    maxSightReadingLevel,
    maxRudimentTier,
    polyrhythmUnlocked: maxCompletedUnit >= 3,
    parrotKitUnlocked: maxCompletedUnit >= 2,
    maxDropoutBars: maxCompletedUnit >= 3 ? 32 : maxCompletedUnit >= 2 ? 16 : 4,
    nextRecommendedLesson,
  };
}
