import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { munieeThemePlugin } from "@muniee/ui/vite-plugin";
import { staticPage } from "./src/static.ts";

// landing: muniee.com tool directory. The Worker rewrites muniee.com requests to /landing/* in public/.
export default defineConfig({
  base: "/",
  plugins: [
    solid(), tailwindcss(), munieeThemePlugin({ legacyStorageKey: "muniee-theme" }),
    { name: "muniee-static-page", transformIndexHtml: (html) => html.replace("<!--static-->", () => staticPage()) },
  ],
  build: { target: "esnext", outDir: "dist", assetsDir: "assets", modulePreload: { polyfill: false } },
  publicDir: "public",
});
