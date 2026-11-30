// All user-facing copy for apps/cron.
// Voice: lowercase, short, plain, no em dashes.

export const STRINGS = {
  title: "cron",
  lede: "parse, build, and check 5- or 6-field cron schedules in any timezone.",

  // Controls
  modeLabel: "format",
  modeStandard: "standard (5)",
  modeNcron: "ncron (6)",
  modeGroupLabel: "cron format",

  timezoneLabel: "timezone",
  timezonePlaceholder: "America/Edmonton",
  timezoneLocalBtn: "local",
  timezoneUtcBtn: "utc",
  timezoneInvalidInput: (raw: string) => `unknown timezone "${raw}". pick a valid IANA zone.`,
  timezoneFallbackNote: (bad: string, fallback: string) =>
    `link timezone "${bad}" is not valid. using ${fallback} instead.`,

  expressionLabel: "expression",
  expressionPlaceholderStandard: "0 9 * * 1-5",
  expressionPlaceholderNcron: "0 0 9 * * 1-5",
  copyExpression: "copy expression",
  copyLink: "copy link",
  copySnippet: "copy",
  copied: "copied",
  copyFailed: "copy failed",
  examplesBtn: "examples",
  referenceBtn: "reference",
  switchToNcron: "switch to ncron",
  switchToStandard: "switch to standard",

  emptyPrompt:
    "enter a cron expression, edit a field below, or pick an example to see runs, calendar, and platform equivalents.",

  // Builder
  builderHeading: "builder",
  presetLabel: (fieldLabel: string) => `${fieldLabel} preset`,
  presetEvery: "every",
  presetEveryN: "every n",
  presetSpecific: "specific",
  presetRange: "range",
  presetStepLabel: "step",
  presetValuesLabel: "values",
  presetFromLabel: "from",
  presetToLabel: "to",

  // Examples & reference drawers
  examplesHeading: "examples",
  referenceHeading: "reference",
  referenceFieldsHeading: "fields",
  referenceSymbolsHeading: "symbols",
  referenceColField: "field",
  referenceColRange: "range",
  referenceColSymbols: "symbols",

  // Next 10 runs
  nextRunsHeading: "next 10 runs",
  nextRunsColIndex: "#",
  nextRunsColLocal: (tz: string) => `local (${tz})`,
  nextRunsColUtc: "utc",
  nextRunsColRelative: "from now",
  nextRunsNone: "no upcoming runs found in range.",
  nextRunsNowPrefix: "from",

  // Calendar
  calendarHeading: "next 5 weeks",
  calendarGridLabel: "next 5 weeks of scheduled runs",
  calendarWeekdays: ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const,
  calendarLegendRun: "runs",
  calendarLegendToday: "today / selected",
  calendarLegendClock: "clock change",
  calendarLegendEmpty: "no runs / past",
  calendarTodayTag: "today",
  calendarUncalculatedTag: "not calculated",
  calendarCappedNotice: (maxRuns: number, throughLocal: string) =>
    `capped at ${maxRuns.toLocaleString("en-US")} runs (through ${throughLocal}). later days are not calculated.`,
  calendarSummary: (totalRuns: number, capped: boolean) =>
    capped
      ? `${totalRuns.toLocaleString("en-US")}+ runs (capped)`
      : `${totalRuns.toLocaleString("en-US")} ${totalRuns === 1 ? "run" : "runs"} in window`,
  calendarNoSelection: "select a day in the calendar to list its runs.",
  calendarDayRunsCount: (count: number) => `${count} ${count === 1 ? "run" : "runs"}`,
  calendarDayNoRuns: "no runs scheduled on this day.",
  calendarDayPast: "past day (before current time).",
  calendarDayUncalculated: "beyond the 2,000-run calculation limit.",
  calendarShowAllRuns: (count: number) => `show all ${count} runs`,
  calendarClockSectionTitle: "clock changes in this window",
  calendarClockNoEffect: "no scheduled runs fall inside this clock change.",

  // Platforms
  platformsHeading: "platforms",
  platformsColPlatform: "platform",
  platformsColStatus: "status",
  platformsColZone: "timezone",
  platformsColForm: "equivalent",
  platformAccepted: "accepted as is",
  platformConverted: "converted",
  platformUnsupported: "no direct form",
  platformNone: "none",
} as const;
