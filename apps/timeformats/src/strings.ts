// All user-facing copy for apps/timeformats. Voice: lowercase, short, plain.
export const S = {
  title: "timeformats", lede: "one moment in 27 formats. paste anything, copy any of them.",
  inputLabel: "time", placeholder: "paste a timestamp, date or number", now: "now", pause: "pause", resume: "resume", clear: "clear",
  zoneLabel: "timezone", local: "local", utc: "utc", zoneBad: (z: string) => `unknown timezone "${z}".`,
  readAs: "read as", live: "live", paused: "paused", moment: "moment", unread: (t: string) => `"${t}" is not in a format this tool reads.`, unreadAs: (t: string, f: string) => `"${t}" is not a valid ${f} value.`,
  notes: { skipped: "this local time was skipped when the clocks went forward. it is read with the offset from before the change.", twice: "this local time happened twice when the clocks went back. the first is shown.", leap: "this is inside a leap second, which unix time cannot represent. the next second is shown." },
  ignored: "part of this link could not be read and was ignored.",
  formats: "formats", all: "all", filter: "filter formats", cat: { iso: "iso", unix: "unix", science: "science", system: "system", web: "web" },
  copy: "copy", copyLabel: (n: string) => `copy ${n}`, copied: "copied", failed: "copy failed", none: "no value at this moment", copyLink: "copy link",
  colFormat: "format", colValue: "value", colCopy: "copy",
  note: "tai and gps use the published leap seconds, the latest in 2017. julian dates are on the utc scale.",
} as const;
