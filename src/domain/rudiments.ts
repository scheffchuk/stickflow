import { getCountSyllable, type DrumNote, type DrumScore, type GraceType, type Hand } from "./score";

export type RudimentFamily = "rolls" | "paradiddles" | "flams" | "drags";

interface RudimentStep {
  hand: Hand;
  duration: number;
  accent?: boolean;
  grace?: GraceType;
  tuplet?: { actual: number; normal: number };
}

export interface RudimentDefinition {
  id: string;
  number: number;
  name: string;
  family: RudimentFamily;
  tier: 1 | 2 | 3;
  targetBpm: number;
  description: string;
  stickingSummary: string;
  pattern: readonly RudimentStep[];
  repeats: number;
}

function parseSteps(
  tokens: string,
  duration: number,
  tuplet?: { actual: number; normal: number },
): RudimentStep[] {
  return tokens
    .trim()
    .split(/\s+/)
    .map((tok): RudimentStep => {
      let rest = tok;
      let accent = false;
      let grace: GraceType | undefined;
      if (rest.startsWith(">")) {
        accent = true;
        rest = rest.slice(1);
      }
      if (rest.startsWith("f")) {
        grace = "flam";
        rest = rest.slice(1);
      } else if (rest.startsWith("d")) {
        grace = "drag";
        rest = rest.slice(1);
      } else if (rest.startsWith("z")) {
        grace = "buzz";
        rest = rest.slice(1);
      }
      const hand: Hand = rest.toUpperCase() === "L" ? "L" : "R";
      return { hand, duration, accent, grace, tuplet };
    });
}

function concatSteps(...groups: readonly RudimentStep[][]): RudimentStep[] {
  const out: RudimentStep[] = [];
  for (const g of groups) {
    for (const s of g) out.push(s);
  }
  return out;
}

export const PAS_40_RUDIMENTS: readonly RudimentDefinition[] = [
  {
    id: "single-stroke-roll",
    number: 1,
    name: "Single Stroke Roll",
    family: "rolls",
    tier: 1,
    targetBpm: 120,
    description: "Even alternating single strokes right and left.",
    stickingSummary: "R L R L",
    pattern: parseSteps("R L R L R L R L", 0.25),
    repeats: 4,
  },
  {
    id: "single-stroke-four",
    number: 2,
    name: "Single Stroke Four",
    family: "rolls",
    tier: 1,
    targetBpm: 110,
    description: "Three quick triplet singles resolving to an accented fourth stroke.",
    stickingSummary: "R L R >L | L R L >R",
    pattern: concatSteps(
      parseSteps("R L R", 1 / 3, { actual: 3, normal: 2 }),
      parseSteps(">L", 1),
      parseSteps("L R L", 1 / 3, { actual: 3, normal: 2 }),
      parseSteps(">R", 1),
    ),
    repeats: 2,
  },
  {
    id: "single-stroke-seven",
    number: 3,
    name: "Single Stroke Seven",
    family: "rolls",
    tier: 2,
    targetBpm: 105,
    description: "Six sextuplet singles resolving onto an accented seventh stroke.",
    stickingSummary: "R L R L R L >R",
    pattern: concatSteps(
      parseSteps("R L R L R L", 1 / 6, { actual: 6, normal: 4 }),
      parseSteps(">R", 1),
      parseSteps("L R L R L R", 1 / 6, { actual: 6, normal: 4 }),
      parseSteps(">L", 1),
    ),
    repeats: 2,
  },
  {
    id: "multiple-bounce-roll",
    number: 4,
    name: "Multiple Bounce Roll",
    family: "rolls",
    tier: 1,
    targetBpm: 100,
    description: "Controlled buzz strokes alternating hands for a sustained roll texture.",
    stickingSummary: "zR zL zR zL",
    pattern: parseSteps("zR zL zR zL", 0.5),
    repeats: 4,
  },
  {
    id: "triple-stroke-roll",
    number: 5,
    name: "Triple Stroke Roll",
    family: "rolls",
    tier: 2,
    targetBpm: 105,
    description: "Three even strokes per hand in triplet rhythm.",
    stickingSummary: "R R R L L L",
    pattern: parseSteps("R R R L L L", 1 / 3, { actual: 3, normal: 2 }),
    repeats: 4,
  },
  {
    id: "double-stroke-open-roll",
    number: 6,
    name: "Double Stroke Open Roll",
    family: "rolls",
    tier: 1,
    targetBpm: 115,
    description: "Two crisp, even strokes per hand.",
    stickingSummary: "R R L L R R L L",
    pattern: parseSteps("R R L L R R L L", 0.25),
    repeats: 4,
  },
  {
    id: "five-stroke-roll",
    number: 7,
    name: "Five Stroke Roll",
    family: "rolls",
    tier: 1,
    targetBpm: 110,
    description: "Two doubles into an accented single release, alternating lead.",
    stickingSummary: "R R L L >R | L L R R >L",
    pattern: concatSteps(
      parseSteps("R R L L", 0.25),
      parseSteps(">R", 1),
      parseSteps("L L R R", 0.25),
      parseSteps(">L", 1),
    ),
    repeats: 2,
  },
  {
    id: "six-stroke-roll",
    number: 8,
    name: "Six Stroke Roll",
    family: "rolls",
    tier: 2,
    targetBpm: 110,
    description: "Accented outer singles framing two inner doubles.",
    stickingSummary: ">R L L R R >L",
    pattern: concatSteps(
      parseSteps(">R", 0.5),
      parseSteps("L L R R", 0.25),
      parseSteps(">L", 0.5),
    ),
    repeats: 4,
  },
  {
    id: "seven-stroke-roll",
    number: 9,
    name: "Seven Stroke Roll",
    family: "rolls",
    tier: 2,
    targetBpm: 105,
    description: "Three doubles leading into a strong single accent.",
    stickingSummary: "R R L L R R >L",
    pattern: concatSteps(
      parseSteps("R R L L R R", 0.25),
      parseSteps(">L", 0.5),
      parseSteps("L L R R L L", 0.25),
      parseSteps(">R", 0.5),
    ),
    repeats: 2,
  },
  {
    id: "nine-stroke-roll",
    number: 10,
    name: "Nine Stroke Roll",
    family: "rolls",
    tier: 2,
    targetBpm: 105,
    description: "Four doubles resolving to an accented ninth stroke.",
    stickingSummary: "R R L L R R L L >R",
    pattern: concatSteps(
      parseSteps("R R L L R R L L", 0.25),
      parseSteps(">R", 1),
      parseSteps("L L R R L L R R", 0.25),
      parseSteps(">L", 1),
    ),
    repeats: 2,
  },
  {
    id: "ten-stroke-roll",
    number: 11,
    name: "Ten Stroke Roll",
    family: "rolls",
    tier: 2,
    targetBpm: 100,
    description: "Four doubles followed by two accented singles.",
    stickingSummary: "R R L L R R L L >R >L",
    pattern: concatSteps(
      parseSteps("R R L L R R L L", 0.25),
      parseSteps(">R >L", 0.5),
      parseSteps("L L R R L L R R", 0.25),
      parseSteps(">L >R", 0.5),
    ),
    repeats: 2,
  },
  {
    id: "eleven-stroke-roll",
    number: 12,
    name: "Eleven Stroke Roll",
    family: "rolls",
    tier: 3,
    targetBpm: 100,
    description: "Five doubles resolving onto an accented opposite hand.",
    stickingSummary: "R R L L R R L L R R >L",
    pattern: concatSteps(
      parseSteps("R R L L R R L L R R", 0.25),
      parseSteps(">L", 1.5),
    ),
    repeats: 2,
  },
  {
    id: "thirteen-stroke-roll",
    number: 13,
    name: "Thirteen Stroke Roll",
    family: "rolls",
    tier: 3,
    targetBpm: 100,
    description: "Six doubles resolving to an accented thirteenth stroke.",
    stickingSummary: "R R L L R R L L R R L L >R",
    pattern: concatSteps(
      parseSteps("R R L L R R L L R R L L", 0.25),
      parseSteps(">R", 1),
    ),
    repeats: 2,
  },
  {
    id: "fifteen-stroke-roll",
    number: 14,
    name: "Fifteen Stroke Roll",
    family: "rolls",
    tier: 3,
    targetBpm: 95,
    description: "Seven doubles into an accented fifteenth stroke.",
    stickingSummary: "R R L L R R L L R R L L R R >L",
    pattern: concatSteps(
      parseSteps("R R L L R R L L R R L L R R", 0.25),
      parseSteps(">L", 0.5),
    ),
    repeats: 2,
  },
  {
    id: "seventeen-stroke-roll",
    number: 15,
    name: "Seventeen Stroke Roll",
    family: "rolls",
    tier: 3,
    targetBpm: 95,
    description: "Eight consecutive doubles resolving on the downbeat.",
    stickingSummary: "R R L L (x4) >R",
    pattern: concatSteps(
      parseSteps("R R L L R R L L R R L L R R L L", 0.25),
      parseSteps(">R", 1),
    ),
    repeats: 2,
  },
  {
    id: "single-paradiddle",
    number: 16,
    name: "Single Paradiddle",
    family: "paradiddles",
    tier: 1,
    targetBpm: 115,
    description: "Two alternating singles followed by a double, switching lead each beat.",
    stickingSummary: ">R L R R >L R L L",
    pattern: parseSteps(">R L R R >L R L L", 0.25),
    repeats: 4,
  },
  {
    id: "double-paradiddle",
    number: 17,
    name: "Double Paradiddle",
    family: "paradiddles",
    tier: 2,
    targetBpm: 110,
    description: "Four singles followed by a double, great in 6/8 or triplet grooves.",
    stickingSummary: ">R L R L R R >L R L R L L",
    pattern: parseSteps(">R L R L R R >L R L R L L", 1 / 3, { actual: 3, normal: 2 }),
    repeats: 2,
  },
  {
    id: "triple-paradiddle",
    number: 18,
    name: "Triple Paradiddle",
    family: "paradiddles",
    tier: 2,
    targetBpm: 105,
    description: "Six alternating singles before the closing double stroke.",
    stickingSummary: ">R L R L R L R R >L R L R L R L L",
    pattern: parseSteps(">R L R L R L R R >L R L R L R L L", 0.25),
    repeats: 2,
  },
  {
    id: "single-paradiddle-diddle",
    number: 19,
    name: "Single Paradiddle-Diddle",
    family: "paradiddles",
    tier: 2,
    targetBpm: 110,
    description: "Two singles followed by two doubles; quintessential sextuplet fill vocabulary.",
    stickingSummary: ">R L R R L L >R L R R L L",
    pattern: parseSteps(">R L R R L L >R L R R L L", 1 / 3, { actual: 3, normal: 2 }),
    repeats: 2,
  },
  {
    id: "flam",
    number: 20,
    name: "Flam",
    family: "flams",
    tier: 1,
    targetBpm: 105,
    description: "A soft grace note immediately preceding a primary stroke.",
    stickingSummary: "fR fL fR fL",
    pattern: parseSteps("fR fL fR fL", 1),
    repeats: 4,
  },
  {
    id: "flam-accent",
    number: 21,
    name: "Flam Accent",
    family: "flams",
    tier: 2,
    targetBpm: 105,
    description: "Alternating triplets with a flam on the first note of each group.",
    stickingSummary: ">fR L R >fL R L",
    pattern: parseSteps(">fR L R >fL R L", 1 / 3, { actual: 3, normal: 2 }),
    repeats: 4,
  },
  {
    id: "flam-tap",
    number: 22,
    name: "Flam Tap",
    family: "flams",
    tier: 2,
    targetBpm: 105,
    description: "Alternating flams each followed by a tap on the same hand.",
    stickingSummary: ">fR R >fL L",
    pattern: parseSteps(">fR R >fL L >fR R >fL L", 0.5),
    repeats: 2,
  },
  {
    id: "flamacue",
    number: 23,
    name: "Flamacue",
    family: "flams",
    tier: 2,
    targetBpm: 100,
    description: "Syncopated accent on the second sixteenth note framed by flams.",
    stickingSummary: "fR >L R L fR",
    pattern: concatSteps(
      parseSteps("fR >L R L", 0.25),
      parseSteps("fR", 1),
      parseSteps("fL >R L R", 0.25),
      parseSteps("fL", 1),
    ),
    repeats: 2,
  },
  {
    id: "flam-paradiddle",
    number: 24,
    name: "Flam Paradiddle",
    family: "flams",
    tier: 2,
    targetBpm: 100,
    description: "Single paradiddle with a flam on every downbeat.",
    stickingSummary: ">fR L R R >fL R L L",
    pattern: parseSteps(">fR L R R >fL R L L", 0.25),
    repeats: 4,
  },
  {
    id: "single-flammed-mill",
    number: 25,
    name: "Single Flammed Mill",
    family: "flams",
    tier: 3,
    targetBpm: 100,
    description: "Inverted paradiddle beginning with a flammed double.",
    stickingSummary: ">fR R L R >fL L R L",
    pattern: parseSteps(">fR R L R >fL L R L", 0.25),
    repeats: 4,
  },
  {
    id: "flam-paradiddle-diddle",
    number: 26,
    name: "Flam Paradiddle-Diddle",
    family: "flams",
    tier: 3,
    targetBpm: 100,
    description: "Paradiddle-diddle initiated with an alternating flam.",
    stickingSummary: ">fR L R R L L >fL R L L R R",
    pattern: parseSteps(">fR L R R L L >fL R L L R R", 1 / 3, { actual: 3, normal: 2 }),
    repeats: 2,
  },
  {
    id: "pataflafla",
    number: 27,
    name: "Pataflafla",
    family: "flams",
    tier: 3,
    targetBpm: 95,
    description: "Four-note figure framed by flams on the first and fourth sixteenths.",
    stickingSummary: "fR L R fL",
    pattern: parseSteps("fR L R fL fR L R fL", 0.25),
    repeats: 4,
  },
  {
    id: "swiss-army-triplet",
    number: 28,
    name: "Swiss Army Triplet",
    family: "flams",
    tier: 2,
    targetBpm: 105,
    description: "Flammed double followed by an opposite-hand tap in triplet feel.",
    stickingSummary: ">fR R L >fR R L",
    pattern: parseSteps(">fR R L >fR R L", 1 / 3, { actual: 3, normal: 2 }),
    repeats: 4,
  },
  {
    id: "inverted-flam-tap",
    number: 29,
    name: "Inverted Flam Tap",
    family: "flams",
    tier: 3,
    targetBpm: 100,
    description: "Flam tap shifted so the double occurs across the beat boundary.",
    stickingSummary: "fR L fL R",
    pattern: parseSteps("fR L fL R fR L fL R", 0.5),
    repeats: 2,
  },
  {
    id: "flam-drag",
    number: 30,
    name: "Flam Drag",
    family: "flams",
    tier: 3,
    targetBpm: 95,
    description: "Flam accent with a diddle on the second note of each triplet.",
    stickingSummary: ">fR dL R >fL dR L",
    pattern: parseSteps(">fR dL R >fL dR L", 1 / 3, { actual: 3, normal: 2 }),
    repeats: 4,
  },
  {
    id: "drag",
    number: 31,
    name: "Drag (Ruff)",
    family: "drags",
    tier: 1,
    targetBpm: 100,
    description: "Two quick grace notes from one hand leading into an accented primary stroke.",
    stickingSummary: "dR dL dR dL",
    pattern: parseSteps("dR dL dR dL", 1),
    repeats: 4,
  },
  {
    id: "single-drag-tap",
    number: 32,
    name: "Single Drag Tap",
    family: "drags",
    tier: 2,
    targetBpm: 105,
    description: "Alternating drags followed by an accented opposite tap.",
    stickingSummary: "dR >L dL >R",
    pattern: parseSteps("dR >L dL >R dR >L dL >R", 0.5),
    repeats: 2,
  },
  {
    id: "double-drag-tap",
    number: 33,
    name: "Double Drag Tap",
    family: "drags",
    tier: 2,
    targetBpm: 100,
    description: "Two drags on the same hand followed by an accented opposite tap.",
    stickingSummary: "dR dR >L dL dL >R",
    pattern: parseSteps("dR dR >L dL dL >R", 1 / 3, { actual: 3, normal: 2 }),
    repeats: 4,
  },
  {
    id: "lesson-25",
    number: 34,
    name: "Lesson 25",
    family: "drags",
    tier: 2,
    targetBpm: 105,
    description: "Drag into two alternating notes resolving on a strong downbeat accent.",
    stickingSummary: "dR L >R dL R >L",
    pattern: concatSteps(
      parseSteps("dR L", 0.25),
      parseSteps(">R", 0.5),
      parseSteps("dL R", 0.25),
      parseSteps(">L", 0.5),
    ),
    repeats: 4,
  },
  {
    id: "single-dragadiddle",
    number: 35,
    name: "Single Dragadiddle",
    family: "drags",
    tier: 2,
    targetBpm: 100,
    description: "Single paradiddle with a drag on the first stroke.",
    stickingSummary: ">dR L R R >dL R L L",
    pattern: parseSteps(">dR L R R >dL R L L", 0.25),
    repeats: 4,
  },
  {
    id: "drag-paradiddle-1",
    number: 36,
    name: "Drag Paradiddle #1",
    family: "drags",
    tier: 3,
    targetBpm: 100,
    description: "Accented lead note followed by a dragged paradiddle.",
    stickingSummary: ">R dR L R R >L dL R L L",
    pattern: concatSteps(
      parseSteps(">R", 0.5),
      parseSteps("dR L R R", 0.25),
      parseSteps(">L", 0.5),
      parseSteps("dL R L L", 0.25),
    ),
    repeats: 2,
  },
  {
    id: "drag-paradiddle-2",
    number: 37,
    name: "Drag Paradiddle #2",
    family: "drags",
    tier: 3,
    targetBpm: 95,
    description: "Accented lead note, two drags, and a paradiddle ending.",
    stickingSummary: ">R dR dR L R R",
    pattern: concatSteps(
      parseSteps(">R dR", 0.5),
      parseSteps("dR L R R", 0.25),
      parseSteps(">L dL", 0.5),
      parseSteps("dL R L L", 0.25),
    ),
    repeats: 2,
  },
  {
    id: "single-ratamacue",
    number: 38,
    name: "Single Ratamacue",
    family: "drags",
    tier: 2,
    targetBpm: 100,
    description: "Dragged triplet resolving to an accented opposite-hand quarter note.",
    stickingSummary: "dR L R >L | dL R L >R",
    pattern: concatSteps(
      parseSteps("dR L R", 1 / 3, { actual: 3, normal: 2 }),
      parseSteps(">L", 1),
      parseSteps("dL R L", 1 / 3, { actual: 3, normal: 2 }),
      parseSteps(">R", 1),
    ),
    repeats: 2,
  },
  {
    id: "double-ratamacue",
    number: 39,
    name: "Double Ratamacue",
    family: "drags",
    tier: 3,
    targetBpm: 95,
    description: "Extra drag preceding a Single Ratamacue.",
    stickingSummary: "dR dR L R >L",
    pattern: concatSteps(
      parseSteps("dR", 1),
      parseSteps("dR L R", 1 / 3, { actual: 3, normal: 2 }),
      parseSteps(">L", 1),
      parseSteps("dL", 1),
      parseSteps("dL R L", 1 / 3, { actual: 3, normal: 2 }),
      parseSteps(">R", 1),
    ),
    repeats: 1,
  },
  {
    id: "triple-ratamacue",
    number: 40,
    name: "Triple Ratamacue",
    family: "drags",
    tier: 3,
    targetBpm: 90,
    description: "Two extra drags leading into a Single Ratamacue.",
    stickingSummary: "dR dR dR L R >L",
    pattern: concatSteps(
      parseSteps("dR dR", 0.5),
      parseSteps("dR L R", 1 / 3, { actual: 3, normal: 2 }),
      parseSteps(">L", 1),
      parseSteps("dL dL", 0.5),
      parseSteps("dL R L", 1 / 3, { actual: 3, normal: 2 }),
      parseSteps(">R", 1),
    ),
    repeats: 1,
  },
];

export function getRudimentById(id: string): RudimentDefinition | undefined {
  return PAS_40_RUDIMENTS.find((r) => r.id === id);
}

export function buildRudimentScore(rudiment: RudimentDefinition, bpm?: number): DrumScore {
  const notes: DrumNote[] = [];
  let cursor = 0;
  let noteIdx = 0;

  for (let rep = 0; rep < rudiment.repeats; rep++) {
    let tupletCounter = 0;
    for (const step of rudiment.pattern) {
      const beatInBar = cursor % 4;
      notes.push({
        id: `${rudiment.id}-${noteIdx}`,
        beat: Number(cursor.toFixed(4)),
        duration: step.duration,
        piece: "snare",
        hand: step.hand,
        accent: step.accent,
        grace: step.grace,
        tuplet: step.tuplet
          ? {
              actual: step.tuplet.actual,
              normal: step.tuplet.normal,
              groupId: `t-${rep}-${Math.floor(tupletCounter / step.tuplet.actual)}`,
            }
          : undefined,
        syllable: getCountSyllable(beatInBar),
      });
      if (step.tuplet) tupletCounter++;
      cursor += step.duration;
      noteIdx++;
    }
  }

  const bars = Math.max(1, Math.ceil((cursor - 1e-4) / 4));
  return {
    id: `rudiment-${rudiment.id}`,
    title: `#${rudiment.number} ${rudiment.name}`,
    subtitle: `${rudiment.family.charAt(0).toUpperCase()}${rudiment.family.slice(1)} (${rudiment.stickingSummary.replaceAll(" | ", "  ")})`,
    mode: "snare",
    timeSignature: { beats: 4, beatValue: 4 },
    bars,
    bpm: bpm ?? Math.round(rudiment.targetBpm * 0.75),
    enforceSticking: true,
    notes,
    tags: ["rudiment", rudiment.family],
  };
}
