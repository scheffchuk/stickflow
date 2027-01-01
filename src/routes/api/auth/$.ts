import { convexBetterAuthReactStart } from "@convex-dev/better-auth/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { appEnv } from "@/env";

function getAuthHandler() {
  if (!appEnv.convexUrl || !appEnv.convexSiteUrl) {
    return async () =>
      new Response(
        JSON.stringify({
          error:
            "Convex is not configured yet. Run `npx convex dev` to set VITE_CONVEX_URL and VITE_CONVEX_SITE_URL.",
        }),
        { status: 503, headers: { "content-type": "application/json" } },
      );
  }
  const { handler } = convexBetterAuthReactStart({
    convexUrl: appEnv.convexUrl,
    convexSiteUrl: appEnv.convexSiteUrl,
  });
  return handler;
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => getAuthHandler()(request),
      POST: ({ request }) => getAuthHandler()(request),
    },
  },
});
