import type { Plugin } from "vite";
import { getThemeBootstrapScript } from "./theme.ts";

export interface MunieeThemePluginOptions {
  legacyStorageKey?: string;
}

export function munieeThemePlugin(options: MunieeThemePluginOptions = {}): Plugin {
  const script = getThemeBootstrapScript(options.legacyStorageKey);
  return {
    name: "muniee-theme-bootstrap",
    transformIndexHtml() {
      return [
        {
          tag: "script",
          attrs: { "data-muniee-theme-bootstrap": "" },
          children: script,
          injectTo: "head-prepend",
        },
      ];
    },
  };
}
