import { defineConfig } from "vite";
import { munieeThemePlugin } from "@muniee/ui/vite-plugin";

// landing — muniee.com tool directory.
// Built as a self-contained static site with `base: '/'`.
// The Worker rewrites muniee.com requests to /landing/* in public/.
export default defineConfig({
  base: "/",
  plugins: [munieeThemePlugin({ legacyStorageKey: "muniee-theme" })],
  build: {
    target: "esnext",
    outDir: "dist",
    assetsDir: "assets",
    modulePreload: { polyfill: false },
  },
  publicDir: "public",
});
