import { convexClient } from "@convex-dev/better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { appEnv } from "@/env";

export function isConvexConfigured(): boolean {
  return Boolean(
    appEnv.convexUrl &&
      !appEnv.convexUrl.includes("placeholder.convex.cloud") &&
      !appEnv.convexUrl.includes("your-deployment"),
  );
}

export const authClient = createAuthClient({
  baseURL:
    appEnv.convexSiteUrl ||
    (typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"),
  plugins: [convexClient()],
});
