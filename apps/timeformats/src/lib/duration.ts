// Exact lengths of time in integer nanoseconds. A day is 24 hours and a week 7 days. Months and years
// have no fixed length, so they are refused rather than guessed.
const NS: Record<string, bigint> = { ns: 1n, us: 1_000n, ms: 1_000_000n, s: 1_000_000_000n, m: 60_000_000_000n, h: 3_600_000_000_000n, d: 86_400_000_000_000n, w: 604_800_000_000_000n };
const ALIAS: Record<string, string> = {
  ns: "ns", nanosecond: "ns", us: "us", "µs": "us", "μs": "us", microsecond: "us", ms: "ms", msec: "ms", millisecond: "ms",
  s: "s", sec: "s", second: "s", m: "m", min: "m", minute: "m", h: "h", hr: "h", hour: "h", d: "d", day: "d", w: "w", wk: "w", week: "w",
};
const LIMIT = 10n ** 24n;
export type DurationError = "unread" | "calendar" | "range";
export type Duration = { ns: bigint } | { error: DurationError };

/** Decimal text times a unit, in ns, dropping anything finer than a nanosecond. */
function scale(text: string, unit: bigint): bigint {
  const [whole, frac = ""] = text.replace(",", ".").split(".");
  return BigInt(whole || "0") * unit + (frac ? (BigInt(frac) * unit) / 10n ** BigInt(frac.length) : 0n);
}
const done = (ns: bigint, neg: boolean): Duration => (ns > LIMIT ? { error: "range" } : { ns: neg ? -ns : ns });

/** Reads 1h 30m, PT1H30M, 01:30:00, 5400 (seconds) and "90 minutes". */
export function parseDuration(input: string): Duration {
  let s = input.trim();
  if (!s || s.length > 100) return { error: "unread" };
  const neg = s.startsWith("-");
  s = s.replace(/^[+-]\s*/, "");
  if (/^(\d+\.?\d*|\.\d+)$/.test(s)) return done(scale(s, NS.s), neg);
  const iso = /^P(?:(\d+(?:[.,]\d+)?)Y)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)W)?(?:(\d+(?:[.,]\d+)?)D)?(T(?:(\d+(?:[.,]\d+)?)H)?(?:(\d+(?:[.,]\d+)?)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$/i.exec(s);
  if (iso) {
    const [, y, mo, w, d, t, h, mi, sec] = iso;
    if (t?.toUpperCase() === "T" || ![y, mo, w, d, h, mi, sec].some(Boolean)) return { error: "unread" };
    if (y || mo) return { error: "calendar" };
    return done(([[w, NS.w], [d, NS.d], [h, NS.h], [mi, NS.m], [sec, NS.s]] as const).reduce((a, [v, u]) => a + (v ? scale(v, u) : 0n), 0n), neg);
  }
  const clock = /^(\d{1,9}):([0-5]\d)(?::([0-5]\d)(?:[.,](\d{1,9}))?)?$/.exec(s);
  if (clock) return done(BigInt(clock[1]) * NS.h + BigInt(clock[2]) * NS.m + BigInt(clock[3] ?? 0) * NS.s + BigInt((clock[4] ?? "").padEnd(9, "0")), neg);
  let total = 0n, rest = s.toLowerCase();
  while (rest) {
    const m = /^(\d+(?:\.\d+)?)\s*([a-zµμ]+)(?:\s*,\s*|\s+and\s+|\s*)/.exec(rest);
    if (!m) return { error: "unread" };
    const name = m[2].length > 2 && m[2].endsWith("s") ? m[2].slice(0, -1) : m[2];
    if (/^(y|yr|year|mo|mon|month)$/.test(name)) return { error: "calendar" };
    if (!Object.hasOwn(ALIAS, name)) return { error: "unread" };
    total += scale(m[1], NS[ALIAS[name]]);
    rest = rest.slice(m[0].length);
  }
  return done(total, neg);
}

const split = (ns: bigint, units: readonly string[]) => { let r = ns; return units.map((u) => { const q = r / NS[u]; r %= NS[u]; return q; }); };
const abs = (n: bigint) => (n < 0n ? -n : n);
const sign = (n: bigint) => (n < 0n ? "-" : "");
export function decimal(ns: bigint, unit: string): string {
  const a = abs(ns), u = NS[unit], frac = ((a % u) * 10n ** 9n) / u, text = frac.toString().padStart(9, "0").replace(/0+$/, "");
  return `${sign(ns)}${a / u}${text ? `.${text}` : ""}`;
}
const seconds = (ns: bigint) => decimal(abs(ns) % NS.m, "s");
export function toIso(ns: bigint): string {
  const [d, h, m] = split(abs(ns), ["d", "h", "m"]), sec = seconds(ns);
  const t = `${h ? `${h}H` : ""}${m ? `${m}M` : ""}${sec !== "0" ? `${sec}S` : ""}`;
  return d || t ? `${sign(ns)}P${d ? `${d}D` : ""}${t ? `T${t}` : ""}` : "PT0S";
}
export function toShort(ns: bigint): string {
  const units = ["w", "d", "h", "m", "s", "ms", "us", "ns"], parts = split(abs(ns), units);
  return parts.some(Boolean) ? sign(ns) + parts.flatMap((v, i) => (v ? [`${v}${units[i]}`] : [])).join(" ") : "0s";
}
export function toClock(ns: bigint): string {
  const [h, m] = split(abs(ns), ["h", "m"]), [w, f] = seconds(ns).split(".");
  return `${sign(ns)}${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${w.padStart(2, "0")}${f ? `.${f}` : ""}`;
}
export const DURATION_ROWS: ReadonlyArray<readonly [string, (ns: bigint) => string]> = [
  ["units", toShort], ["ISO 8601", toIso], ["clock", toClock], ["days", (n) => decimal(n, "d")], ["hours", (n) => decimal(n, "h")],
  ["minutes", (n) => decimal(n, "m")], ["seconds", (n) => decimal(n, "s")], ["milliseconds", (n) => decimal(n, "ms")], ["nanoseconds", (n) => n.toString()],
];
