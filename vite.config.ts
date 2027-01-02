import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { wgslVitePlugin } from "@vgpu/wgsl/loader-vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  plugins: [wgslVitePlugin({ minify: true }), tanstackStart(), nitro(), viteReact(), tailwindcss()],
  ssr: {
    noExternal: ["@convex-dev/better-auth", "@base-ui/react", "motion"],
  },
});
