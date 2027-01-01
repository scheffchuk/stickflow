import type { ReactDoctorConfig } from "react-doctor/api";

export default {
  ignore: {
    files: [
      "convex/**",
      "src/routeTree.gen.ts",
      ".output/**"
    ]
  }
} satisfies ReactDoctorConfig;
