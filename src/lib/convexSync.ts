import { ConvexHttpClient } from "convex/browser";
import { api } from "../../convex/_generated/api";
import type { DrumScore, InputLane } from "@/domain/score";
import { appEnv } from "@/env";
import { authClient, isConvexConfigured } from "@/lib/auth";
import {
  buildConvexGuestSyncPayload,
  hydrateLocalStore,
  mergeCloudProgressIntoLocal,
  type LocalDailyEntry,
} from "@/storage/progressStore";

async function getAuthedHttpClient(): Promise<ConvexHttpClient | null> {
  if (!isConvexConfigured() || typeof window === "undefined") return null;
  const tokenRes = await authClient.convex.token();
  const token = tokenRes?.data?.token;
  if (!token) return null;
  const client = new ConvexHttpClient(appEnv.convexUrl);
  client.setAuth(token);
  return client;
}

export async function syncGuestAndPullCloud(): Promise<boolean> {
  const client = await getAuthedHttpClient();
  if (!client) return false;
  const local = hydrateLocalStore();
  await client.mutation(api.progress.syncGuestProgress, buildConvexGuestSyncPayload(local));
  if (local.customScores.length > 0) {
    await Promise.allSettled(
      local.customScores.slice(0, 100).map((item) =>
        client.mutation(api.progress.saveCustomScore, {
          scoreId: item.score.id,
          title: item.score.title,
          mode: item.score.mode,
          bpm: item.score.bpm,
          bars: item.score.bars,
          scoreJson: JSON.stringify(item.score),
          source: item.source,
        }),
      ),
    );
  }
  const cloud = await client.query(api.progress.getMyProgress, {});
  if (cloud) {
    mergeCloudProgressIntoLocal(cloud);
  }
  return true;
}

export async function syncCustomScoreToConvex(
  score: DrumScore,
  source: "editor" | "midi" | "musicxml",
): Promise<boolean> {
  const client = await getAuthedHttpClient();
  if (!client) return false;
  await client.mutation(api.progress.saveCustomScore, {
    scoreId: score.id,
    title: score.title,
    mode: score.mode,
    bpm: score.bpm,
    bars: score.bars,
    scoreJson: JSON.stringify(score),
    source,
  });
  return true;
}

export async function submitDailyScoreToConvex(params: {
  dateKey: string;
  displayName: string;
  accuracy: number;
  bpm: number;
  inputLane: InputLane;
}): Promise<boolean> {
  const client = await getAuthedHttpClient();
  if (!client) return false;
  await client.mutation(api.progress.submitDailyScore, params);
  return true;
}

export async function fetchDailyLeaderboardFromConvex(
  dateKey: string,
): Promise<LocalDailyEntry[]> {
  if (!isConvexConfigured() || typeof window === "undefined") return [];
  const client = new ConvexHttpClient(appEnv.convexUrl);
  const rows = await client.query(api.progress.getDailyLeaderboard, { dateKey });
  return rows.map((r) => ({
    dateKey,
    displayName: r.displayName,
    accuracy: r.accuracy,
    grade: r.grade,
    bpm: r.bpm,
    inputLane: r.inputLane,
  }));
}
