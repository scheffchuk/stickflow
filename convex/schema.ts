import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  profiles: defineTable({
    userId: v.string(),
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
    updatedAt: v.number(),
  }).index("by_user", ["userId"]),

  lessonProgress: defineTable({
    userId: v.string(),
    lessonId: v.string(),
    bestAccuracy: v.number(),
    bestBpm: v.number(),
    mastered: v.boolean(),
    attempts: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_lesson", ["userId", "lessonId"]),

  rudimentProgress: defineTable({
    userId: v.string(),
    rudimentId: v.string(),
    inputLane: v.union(v.literal("keys"), v.literal("midi"), v.literal("mic")),
    bestBpm: v.number(),
    bestAccuracy: v.number(),
    attempts: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_rudiment_lane", ["userId", "rudimentId", "inputLane"]),

  customScores: defineTable({
    userId: v.string(),
    scoreId: v.string(),
    title: v.string(),
    mode: v.union(v.literal("snare"), v.literal("kit")),
    bpm: v.number(),
    bars: v.number(),
    scoreJson: v.string(),
    source: v.union(v.literal("editor"), v.literal("midi"), v.literal("musicxml")),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_score", ["userId", "scoreId"]),

  dailyScores: defineTable({
    dateKey: v.string(),
    userId: v.string(),
    displayName: v.string(),
    accuracy: v.number(),
    grade: v.union(
      v.literal("S"),
      v.literal("A"),
      v.literal("B"),
      v.literal("C"),
      v.literal("TRY_AGAIN"),
    ),
    bpm: v.number(),
    inputLane: v.union(v.literal("keys"), v.literal("midi"), v.literal("mic")),
    createdAt: v.number(),
  })
    .index("by_date", ["dateKey"])
    .index("by_user_date", ["userId", "dateKey"]),
});
