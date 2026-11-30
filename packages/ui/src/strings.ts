export interface UiStrings {
  brand: string;
  mu: string;
  homeLabel: string;
  skipToContent: string;
  navLabel: string;
  mobileNavLabel: string;
  searchText: string;
  searchShortcut: string;
  searchShortcutMac: string;
  searchLabel: string;
  searchPlaceholder: string;
  searchResults: string;
  searchNone: string;
  searchClose: string;
  searchHint: string;
  menuText: string;
  menuOpenLabel: string;
  menuCloseLabel: string;
  themeToLightLabel: string;
  themeToDarkLabel: string;
  themeLightText: string;
  themeDarkText: string;
  privacyLine: string;
  sourceText: string;
  sourceUrl: string;
}

export const DEFAULT_UI_STRINGS: UiStrings = {
  brand: "muniee",
  mu: "μ",
  homeLabel: "muniee home",
  skipToContent: "skip to content",
  navLabel: "muniee tools",
  mobileNavLabel: "muniee tools menu",
  searchText: "search",
  searchShortcut: "ctrl k",
  searchShortcutMac: "⌘k",
  searchLabel: "search tools, or paste a time, cron or city",
  searchPlaceholder: "a tool, time, cron or city",
  searchResults: "results",
  searchNone: "nothing matches. try a timestamp, a cron expression, a city or a tool name.",
  searchClose: "close",
  searchHint: "what you type stays in your browser.",
  menuText: "menu",
  menuOpenLabel: "open tools menu",
  menuCloseLabel: "close tools menu",
  themeToLightLabel: "switch to light theme",
  themeToDarkLabel: "switch to dark theme",
  themeLightText: "light",
  themeDarkText: "dark",
  privacyLine: "runs in your browser. no accounts, no analytics, no tracking.",
  sourceText: "source",
  sourceUrl: "https://github.com/jenyangk/sweep",
};
