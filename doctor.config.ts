import type { ReactDoctorConfig } from "react-doctor/api";

export default {
  ignore: {
    files: [
      ".nitro/**",
      ".output/**",
      ".vercel/**",
      "convex/**",
      "src/routeTree.gen.ts",
    ],
  },
} satisfies ReactDoctorConfig;
