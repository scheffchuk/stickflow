import type { ComponentApi as BetterAuthComponentApi } from "@convex-dev/better-auth/_generated/component.js";
import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";
import type * as progress from "../progress.js";

declare const fullApi: ApiFromModules<{
  progress: typeof progress;
}>;

export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<"query" | "mutation" | "action", "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<"query" | "mutation" | "action", "internal">
>;
export declare const components: {
  betterAuth: BetterAuthComponentApi;
};
