export const appEnv = {
  convexUrl: (import.meta.env.VITE_CONVEX_URL as string | undefined) ?? "",
  convexSiteUrl: (import.meta.env.VITE_CONVEX_SITE_URL as string | undefined) ?? "",
} as const;
