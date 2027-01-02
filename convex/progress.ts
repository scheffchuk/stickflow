import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { authComponent } from "./auth";

const MAX_SCORE_JSON_BYTES = 200_000;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function gradeFromAccuracy(accuracy: number): "S" | "A" | "B" | "C" | "TRY_AGAIN" {
  if (accuracy >= 97) return "S";
  if (accuracy >= 90) return "A";
  if (accuracy >= 80) return "B";
  if (accuracy >= 70) return "C";
  return "TRY_AGAIN";
}

export const getMyProgress = query({
  args: {},
  handler: async (ctx) => {
    const authUser = await authComponent.safeGetAuthUser(ctx);
    if (!authUser) return null;
    const userId = authUser._id;

    const [profile, lessons, rudiments, customScores, dailyEntries] = await Promise.all([
      ctx.db.query("profiles").withIndex("by_user", (q) => q.eq("userId", userId)).unique(),
      ctx.db.query("lessonProgress").withIndex("by_user", (q) => q.eq("userId", userId)).collect(),
      ctx.db.query("rudimentProgress").withIndex("by_user", (q) => q.eq("userId", userId)).collect(),
      ctx.db.query("customScores").withIndex("by_user", (q) => q.eq("userId", userId)).collect(),
      ctx.db.query("dailyScores").withIndex("by_user_date", (q) => q.eq("userId", userId)).collect(),
    ]);

    return {
      user: {
        id: userId,
        name: authUser.name ?? profile?.displayName ?? "Drummer",
        email: authUser.email,
      },
      profile,
      lessons,
      rudiments,
      customScores,
      completedDailyDates: dailyEntries.map((d) => d.dateKey),
    };
  },
});

export const syncGuestProgress = mutation({
  args: {
    displayName: v.string(),
    xp: v.number(),
    placementLevel: v.number(),
    dailyGoalMinutes: v.union(v.literal(5), v.literal(10), v.literal(15), v.literal(30)),
    currentStreak: v.number(),
    bestStreak: v.number(),
    streakFreezes: v.number(),
    lastPracticeDate: v.union(v.string(), v.null()),
    todayMinutes: v.number(),
    dropoutBestBars: v.number(),
    parrotClears: v.number(),
    polyrhythmStagesCleared: v.number(),
    customPatternsCreated: v.number(),
    importedScoresCount: v.number(),
    totalTakes: v.number(),
    sGradeTakes: v.number(),
    maxComboEver: v.number(),
    speedTrainerBumps: v.number(),
    leaderboardOptIn: v.boolean(),
    latencyOffsetMs: v.number(),
    timingPreset: v.union(v.literal("strict"), v.literal("normal"), v.literal("lenient")),
    theme: v.union(v.literal("dark"), v.literal("light")),
    lessons: v.array(
      v.object({
        lessonId: v.string(),
        bestAccuracy: v.number(),
        bestBpm: v.number(),
        mastered: v.boolean(),
        attempts: v.number(),
      }),
    ),
    rudiments: v.array(
      v.object({
        rudimentId: v.string(),
        inputLane: v.union(v.literal("keys"), v.literal("midi"), v.literal("mic")),
        bestBpm: v.number(),
        bestAccuracy: v.number(),
        attempts: v.number(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const authUser = await authComponent.getAuthUser(ctx);
    const userId = authUser._id;
    const now = Date.now();

    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();

    const mergedProfile = {
      userId,
      displayName: args.displayName.trim().slice(0, 40) || authUser.name || "Drummer",
      xp: Math.max(existing?.xp ?? 0, clamp(args.xp, 0, 1_000_000)),
      placementLevel: Math.max(existing?.placementLevel ?? 0, clamp(args.placementLevel, 0, 3)),
      dailyGoalMinutes: args.dailyGoalMinutes,
      currentStreak: Math.max(existing?.currentStreak ?? 0, clamp(args.currentStreak, 0, 10_000)),
      bestStreak: Math.max(existing?.bestStreak ?? 0, clamp(args.bestStreak, 0, 10_000)),
      streakFreezes: Math.max(existing?.streakFreezes ?? 0, clamp(args.streakFreezes, 0, 5)),
      lastPracticeDate: args.lastPracticeDate ?? existing?.lastPracticeDate ?? null,
      todayMinutes: Math.max(existing?.todayMinutes ?? 0, clamp(args.todayMinutes, 0, 1440)),
      dropoutBestBars: Math.max(existing?.dropoutBestBars ?? 0, clamp(args.dropoutBestBars, 0, 64)),
      parrotClears: Math.max(existing?.parrotClears ?? 0, clamp(args.parrotClears, 0, 100_000)),
      polyrhythmStagesCleared: Math.max(
        existing?.polyrhythmStagesCleared ?? 0,
        clamp(args.polyrhythmStagesCleared, 0, 100_000),
      ),
      customPatternsCreated: Math.max(
        existing?.customPatternsCreated ?? 0,
        clamp(args.customPatternsCreated, 0, 10_000),
      ),
      importedScoresCount: Math.max(
        existing?.importedScoresCount ?? 0,
        clamp(args.importedScoresCount, 0, 10_000),
      ),
      totalTakes: Math.max(existing?.totalTakes ?? 0, clamp(args.totalTakes, 0, 1_000_000)),
      sGradeTakes: Math.max(existing?.sGradeTakes ?? 0, clamp(args.sGradeTakes, 0, 1_000_000)),
      maxComboEver: Math.max(existing?.maxComboEver ?? 0, clamp(args.maxComboEver, 0, 100_000)),
      speedTrainerBumps: Math.max(
        existing?.speedTrainerBumps ?? 0,
        clamp(args.speedTrainerBumps, 0, 100_000),
      ),
      leaderboardOptIn: args.leaderboardOptIn,
      latencyOffsetMs: clamp(args.latencyOffsetMs, -400, 600),
      timingPreset: args.timingPreset,
      theme: args.theme,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, mergedProfile);
    } else {
      await ctx.db.insert("profiles", mergedProfile);
    }

    await Promise.all(
      args.lessons.slice(0, 128).map(async (l) => {
        const row = await ctx.db
          .query("lessonProgress")
          .withIndex("by_user_lesson", (q) => q.eq("userId", userId).eq("lessonId", l.lessonId))
          .unique();
        const next = {
          userId,
          lessonId: l.lessonId,
          bestAccuracy: Math.max(row?.bestAccuracy ?? 0, clamp(l.bestAccuracy, 0, 100)),
          bestBpm: Math.max(row?.bestBpm ?? 0, clamp(l.bestBpm, 20, 300)),
          mastered: Boolean(row?.mastered || l.mastered),
          attempts: Math.max(row?.attempts ?? 0, clamp(l.attempts, 0, 100_000)),
          updatedAt: now,
        };
        if (row) {
          await ctx.db.patch(row._id, next);
        } else {
          await ctx.db.insert("lessonProgress", next);
        }
      }),
    );

    await Promise.all(
      args.rudiments.slice(0, 160).map(async (r) => {
        const row = await ctx.db
          .query("rudimentProgress")
          .withIndex("by_user_rudiment_lane", (q) =>
            q.eq("userId", userId).eq("rudimentId", r.rudimentId).eq("inputLane", r.inputLane),
          )
          .unique();
        const next = {
          userId,
          rudimentId: r.rudimentId,
          inputLane: r.inputLane,
          bestBpm: Math.max(row?.bestBpm ?? 0, clamp(r.bestBpm, 20, 300)),
          bestAccuracy: Math.max(row?.bestAccuracy ?? 0, clamp(r.bestAccuracy, 0, 100)),
          attempts: Math.max(row?.attempts ?? 0, clamp(r.attempts, 0, 100_000)),
          updatedAt: now,
        };
        if (row) {
          await ctx.db.patch(row._id, next);
        } else {
          await ctx.db.insert("rudimentProgress", next);
        }
      }),
    );

    return { ok: true };
  },
});

export const saveCustomScore = mutation({
  args: {
    scoreId: v.string(),
    title: v.string(),
    mode: v.union(v.literal("snare"), v.literal("kit")),
    bpm: v.number(),
    bars: v.number(),
    scoreJson: v.string(),
    source: v.union(v.literal("editor"), v.literal("midi"), v.literal("musicxml")),
  },
  handler: async (ctx, args) => {
    if (args.scoreJson.length > MAX_SCORE_JSON_BYTES) {
      throw new Error("Custom score exceeds 200 KB limit");
    }
    const authUser = await authComponent.getAuthUser(ctx);
    const userId = authUser._id;

    const existing = await ctx.db
      .query("customScores")
      .withIndex("by_user_score", (q) => q.eq("userId", userId).eq("scoreId", args.scoreId))
      .unique();

    const doc = {
      userId,
      scoreId: args.scoreId.slice(0, 80),
      title: args.title.trim().slice(0, 100) || "Untitled Groove",
      mode: args.mode,
      bpm: clamp(args.bpm, 20, 300),
      bars: clamp(args.bars, 1, 64),
      scoreJson: args.scoreJson,
      source: args.source,
      updatedAt: Date.now(),
    };

    if (existing) {
      await ctx.db.patch(existing._id, doc);
    } else {
      await ctx.db.insert("customScores", doc);
    }
    return { ok: true };
  },
});

export const submitDailyScore = mutation({
  args: {
    dateKey: v.string(),
    displayName: v.string(),
    accuracy: v.number(),
    bpm: v.number(),
    inputLane: v.union(v.literal("keys"), v.literal("midi"), v.literal("mic")),
  },
  handler: async (ctx, args) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(args.dateKey)) {
      throw new Error("Invalid daily date key");
    }
    const authUser = await authComponent.getAuthUser(ctx);
    const userId = authUser._id;

    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (!profile?.leaderboardOptIn) {
      throw new Error("Daily leaderboard posting requires opt-in in Settings");
    }

    const existing = await ctx.db
      .query("dailyScores")
      .withIndex("by_user_date", (q) => q.eq("userId", userId).eq("dateKey", args.dateKey))
      .unique();

    const boundedAcc = Math.round(clamp(args.accuracy, 0, 100) * 10) / 10;
    const boundedBpm = Math.round(clamp(args.bpm, 20, 300));
    const computedGrade = gradeFromAccuracy(boundedAcc);

    if (existing) {
      if (boundedAcc > existing.accuracy) {
        await ctx.db.patch(existing._id, {
          accuracy: boundedAcc,
          grade: computedGrade,
          bpm: boundedBpm,
          inputLane: args.inputLane,
          displayName: args.displayName.trim().slice(0, 32) || "Drummer",
        });
      }
      return { ok: true };
    }

    await ctx.db.insert("dailyScores", {
      dateKey: args.dateKey,
      userId,
      displayName: args.displayName.trim().slice(0, 32) || "Drummer",
      accuracy: boundedAcc,
      grade: computedGrade,
      bpm: boundedBpm,
      inputLane: args.inputLane,
      createdAt: Date.now(),
    });
    return { ok: true };
  },
});

export const getDailyLeaderboard = query({
  args: { dateKey: v.string() },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("dailyScores")
      .withIndex("by_date", (q) => q.eq("dateKey", args.dateKey))
      .collect();

    return rows
      .sort((a, b) => b.accuracy - a.accuracy || b.bpm - a.bpm)
      .slice(0, 25)
      .map((r) => ({
        displayName: r.displayName,
        accuracy: r.accuracy,
        grade: r.grade,
        bpm: r.bpm,
        inputLane: r.inputLane,
      }));
  },
});
