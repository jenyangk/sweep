import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { munieeThemePlugin } from "@muniee/ui/vite-plugin";

// cron — cron expression workbench.
// Built as a self-contained static site. `base: '/'` produces absolute
// asset paths (/assets/..., /fonts/...). The Worker rewrites all
// cron.muniee.com requests to /cron/* in the assets directory, so
// absolute paths resolve correctly at the subdomain root.
// Build output is pure static (HTML/CSS/JS). SolidJS 2 and Tailwind 4, no SSR.
export default defineConfig({
  base: "/",
  plugins: [solid(), tailwindcss(), munieeThemePlugin({ legacyStorageKey: "cron-theme" })],
  build: {
    target: "esnext",
    outDir: "dist",
    assetsDir: "assets",
    modulePreload: { polyfill: false },
  },
  publicDir: "public",
});
