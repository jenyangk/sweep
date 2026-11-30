// Every moment is an integer count of nanoseconds since 1970-01-01 UTC, so no conversion loses digits to floating point.
import { getTimeZoneOffsetMinutes } from "@muniee/ui/time";
import { taiOffset, taiToUtc } from "./leap.ts";

export type Category = "iso" | "unix" | "science" | "system" | "web";
export interface Ctx { zone: string; browserZone: string }
export type Note = "skipped" | "twice" | "leap";
export interface Reading { ns: bigint; note?: Note }
export interface Format {
  id: string; name: string; hint: string; category: Category;
  /** null when the moment has no value in this format. */
  format(ns: bigint, c: Ctx): string | null;
  parse?(s: string, c: Ctx): Reading | null;
}

const MS = 1_000_000n, SEC = 1_000_000_000n, DAY = 86_400n * SEC;
export const MIN_NS = BigInt(Date.parse("0001-01-01T00:00:00Z")) * MS;
export const MAX_NS = BigInt(Date.parse("9999-12-31T23:59:59.999Z")) * MS + 999_999n;
export const inRange = (ns: bigint): boolean => ns >= MIN_NS && ns <= MAX_NS;
const floorDiv = (a: bigint, b: bigint): bigint => { const q = a / b; return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q; };
const mod = (a: bigint, b: bigint): bigint => ((a % b) + b) % b;
const pad = (n: number, w = 2): string => String(n).padStart(w, "0");
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/* ---- wall clock ---- */
interface Wall { y: number; mo: number; d: number; h: number; mi: number; s: number; frac: bigint; wd: number; off: number }
function wallAt(ns: bigint, zone: string): Wall {
  const ms = Number(floorDiv(ns, MS));
  const off = zone === "UTC" ? 0 : getTimeZoneOffsetMinutes(ms, zone);
  const t = new Date(ms + off * 60_000);
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes(), s: t.getUTCSeconds(), frac: mod(ns, SEC), wd: t.getUTCDay(), off };
}
/** At least milliseconds; more digits only when the moment has them. */
function fracText(frac: bigint): string {
  const all = frac.toString().padStart(9, "0");
  return all.endsWith("000000") ? all.slice(0, 3) : all.endsWith("000") ? all.slice(0, 6) : all;
}
const offText = (min: number, colon = true): string => `${min < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(min) / 60))}${colon ? ":" : ""}${pad(Math.abs(min) % 60)}`;
const dateOf = (w: Wall): string => `${pad(w.y, 4)}-${pad(w.mo)}-${pad(w.d)}`;
const timeOf = (w: Wall): string => `${pad(w.h)}:${pad(w.mi)}:${pad(w.s)}`;
const iso = (ns: bigint, zone: string): string => { const w = wallAt(ns, zone); return `${dateOf(w)}T${timeOf(w)}.${fracText(w.frac)}${zone === "UTC" ? "Z" : offText(w.off)}`; };

/** UTC ms for a date and time, or null if the fields are not a real date. Years below 100 stay as written. */
function utcMs(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): number | null {
  if (mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || s > 59) return null;
  const t = new Date(0);
  t.setUTCFullYear(y, mo - 1, d); t.setUTCHours(h, mi, s, 0);
  return t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? t.getTime() : null;
}
function fromWall(wall: number, zone: string): { ms: number; note?: Note } {
  if (zone === "UTC") return { ms: wall };
  const before = getTimeZoneOffsetMinutes(wall - 86_400_000, zone), after = getTimeZoneOffsetMinutes(wall + 86_400_000, zone);
  const real = [...new Set([before, after])].map((o) => wall - o * 60_000).filter((t) => t + getTimeZoneOffsetMinutes(t, zone) * 60_000 === wall).sort((a, b) => a - b);
  if (real.length) return real.length > 1 ? { ms: real[0], note: "twice" } : { ms: real[0] };
  return { ms: wall - before * 60_000, note: "skipped" };
}
interface Parts { y: number; mo: number; d: number; h?: number; mi?: number; s?: number; frac?: string; off?: string | null }
function build(p: Parts, zone: string): Reading | null {
  let { h = 0, mi = 0, s = 0 } = p;
  let plus = 0, leap = false;
  if (h === 24 && mi === 0 && s === 0 && !Number(p.frac ?? 0)) { h = 0; plus = 86_400_000; }
  if (s === 60) { s = 59; plus = 1000; leap = true; }
  const wall = utcMs(p.y, p.mo, p.d, h, mi, s);
  if (wall === null) return null;
  let ms: number, note: Note | undefined;
  const m = p.off ? /^([+-])(\d{2}):?(\d{2})?$/.exec(p.off) : null;
  if (p.off && !m && !/^(Z|GMT|UTC?)$/i.test(p.off)) return null;
  if (m) {
    const oh = Number(m[2]), om = Number(m[3] ?? 0);
    if (oh > 23 || om > 59) return null;
    ms = wall - (m[1] === "-" ? -1 : 1) * (oh * 60 + om) * 60_000;
  } else if (p.off) ms = wall;
  else ({ ms, note } = fromWall(wall, zone));
  if (leap) {
    const utc = new Date(ms);
    if (utc.getUTCHours() !== 23 || utc.getUTCMinutes() !== 59) return null;
    note = "leap";
  }
  const ns = BigInt(ms + plus) * MS + (leap ? 0n : BigInt((p.frac ?? "").slice(0, 9).padEnd(9, "0")));
  return inRange(ns) ? { ns, note } : null;
}
const T = String.raw`(\d{2}):?(\d{2})(?::?(\d{2})(?:[.,](\d{1,12}))?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?`;
const ISO_RE = new RegExp(String.raw`^(\d{4})(?:-(\d{2})-(\d{2})|(\d{2})(\d{2})|-W(\d{2})(?:-(\d))?|W(\d{2})(\d)|-(\d{3}))(?:[Tt]${T})?$`);
export function weekDate(y: number, w: number, d: number): Pick<Parts, "y" | "mo" | "d"> | null {
  if (w < 1 || w > 53 || d < 1 || d > 7) return null;
  const jan4 = new Date(0); jan4.setUTCFullYear(y, 0, 4);
  const monday = jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 86_400_000;
  const t = new Date(monday + ((w - 1) * 7 + d - 1) * 86_400_000);
  return isoWeek(t).year === y && isoWeek(t).week === w ? { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate() } : null;
}
function isoWeek(t: Date): { year: number; week: number } {
  const thu = new Date(t.getTime() + (3 - ((t.getUTCDay() + 6) % 7)) * 86_400_000);
  const jan1 = new Date(0); jan1.setUTCFullYear(thu.getUTCFullYear(), 0, 1);
  return { year: thu.getUTCFullYear(), week: Math.floor((thu.getTime() - jan1.getTime()) / 604_800_000) + 1 };
}
function parseIso(s: string, zone: string): Reading | null {
  const m = ISO_RE.exec(s.trim());
  if (!m) return null;
  const y = Number(m[1]);
  let date: Pick<Parts, "y" | "mo" | "d"> | null;
  if (m[6] ?? m[8]) date = weekDate(y, Number(m[6] ?? m[8]), Number(m[7] ?? m[9] ?? 1));
  else if (m[10]) {
    const t = new Date(0); t.setUTCFullYear(y, 0, Number(m[10]));
    date = Number(m[10]) > 0 && t.getUTCFullYear() === y ? { y, mo: t.getUTCMonth() + 1, d: t.getUTCDate() } : null;
  } else date = { y, mo: Number(m[2] ?? m[4]), d: Number(m[3] ?? m[5]) };
  return date && build({ ...date, h: Number(m[11] ?? 0), mi: Number(m[12] ?? 0), s: Number(m[13] ?? 0), frac: m[14], off: m[15] ?? null }, zone);
}
function parseSql(s: string, c: Ctx): Reading | null {
  const m = /^(\d{4}-\d{2}-\d{2}) +(\d{2}:\d{2}.*)$/.exec(s.trim());
  return m && parseIso(`${m[1]}T${m[2].replace(/\s+(?=[Z+-])/, "")}`, c.zone);
}
const NAMED: Record<string, string> = { EST: "-0500", EDT: "-0400", CST: "-0600", CDT: "-0500", MST: "-0700", MDT: "-0600", PST: "-0800", PDT: "-0700" };
function parseMail(s: string): Reading | null {
  const m = /^(?:([A-Za-z]{3}),?\s+)?(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?\s+([+-]\d{4}|[A-Za-z]{1,3})(?:\s*\([^)]*\))?$/.exec(s.trim());
  if (!m) return null;
  return dated(m[1], m[2], m[3], m[4], m[5], m[6], m[7], NAMED[m[8].toUpperCase()] ?? m[8]);
}
function parseJs(s: string): Reading | null {
  const m = /^([A-Za-z]{3})\s+([A-Za-z]{3})\s+(\d{1,2})\s+(\d{4})\s+(\d{2}):(\d{2}):(\d{2})\s+(?:GMT|UTC)([+-]\d{4})(?:\s*\([^)]*\))?$/.exec(s.trim());
  return m && dated(m[1], m[3], m[2], m[4], m[5], m[6], m[7], m[8]);
}
function dated(wd: string | undefined, d: string, mon: string, y: string, h: string, mi: string, sec: string | undefined, off: string): Reading | null {
  const mo = MO.findIndex((x) => x.toLowerCase() === mon.toLowerCase()) + 1;
  const day = utcMs(Number(y), mo, Number(d));
  // A weekday that contradicts the date means the value is corrupt.
  if (day === null || (wd && WD[new Date(day).getUTCDay()].toLowerCase() !== wd.toLowerCase())) return null;
  return build({ y: Number(y), mo, d: Number(d), h: Number(h), mi: Number(mi), s: Number(sec ?? 0), off }, "UTC");
}

/* ---- numbers ---- */
/** Exact decimal times unit, rounded down to a nanosecond. */
function decimal(s: string, unit: bigint): bigint | null {
  const m = /^([+-]?)(\d{1,30})(?:\.(\d{1,30}))?$/.exec(s.trim());
  if (!m) return null;
  const scale = 10n ** BigInt((m[3] ?? "").length);
  const v = floorDiv(BigInt(m[2] + (m[3] ?? "")) * unit * (m[1] === "-" ? -1n : 1n), scale);
  return v;
}
const count = (unit: bigint, epoch = 0n) => ({
  format: (ns: bigint) => floorDiv(ns - epoch, unit).toString(),
  parse: (s: string): Reading | null => { const v = decimal(s, unit); return v !== null && inRange(v + epoch) ? { ns: v + epoch } : null; },
});
/** Fractional days with 9 decimals, rounded to nearest. */
function days(ns: bigint): string {
  const t = floorDiv(ns * 1_000_000_000n * 2n + DAY, DAY * 2n);
  const abs = t < 0n ? -t : t;
  return `${t < 0n ? "-" : ""}${abs / 1_000_000_000n}.${(abs % 1_000_000_000n).toString().padStart(9, "0")}`;
}
const JD_EPOCH = -(2_440_587n * DAY + DAY / 2n), MJD_EPOCH = -40_587n * DAY;
const dayCount = (epoch: bigint) => ({
  format: (ns: bigint) => days(ns - epoch),
  parse: (s: string): Reading | null => {
    const v = decimal(s, DAY);
    if (v === null) return null;
    // 9 decimals of a day is 86.4 microseconds, so a printed value is only good to the millisecond.
    const ns = floorDiv(v + epoch + 500_000n, MS) * MS;
    return inRange(ns) ? { ns } : null;
  },
});
const TICK = 100n;
const FILETIME_EPOCH = -11_644_473_600n * SEC, DOTNET_EPOCH = -62_135_596_800n * SEC, GPS_EPOCH = 315_964_800n * SEC, GPS_TAI = 19n * SEC, WEEK = 604_800n * SEC;
const toGps = (ns: bigint): bigint | null => { const o = taiOffset(ns); return o === null || ns < GPS_EPOCH ? null : ns + o - GPS_TAI - GPS_EPOCH; };
function fromGps(g: bigint): Reading | null {
  if (g < 0n) return null;
  const r = taiToUtc(g + GPS_EPOCH + GPS_TAI);
  return r && inRange(r.ns) ? { ns: r.ns, note: r.inLeap ? "leap" : undefined } : null;
}

export const FORMATS: readonly Format[] = [
  { id: "iso8601-extended", name: "ISO 8601 extended", hint: "YYYY-MM-DDTHH:mm:ss.sss and offset", category: "iso", format: (n, c) => iso(n, c.zone), parse: (s, c) => parseIso(s, c.zone) },
  { id: "iso8601-basic", name: "ISO 8601 basic", hint: "no separators", category: "iso", format: (n, c) => { const w = wallAt(n, c.zone); return `${dateOf(w).replaceAll("-", "")}T${timeOf(w).replaceAll(":", "")}.${fracText(w.frac)}${c.zone === "UTC" ? "Z" : offText(w.off, false)}`; }, parse: (s, c) => (/^\d{8}(T|$)/i.test(s.trim()) ? parseIso(s, c.zone) : null) },
  { id: "iso8601-date", name: "ISO 8601 date", hint: "YYYY-MM-DD", category: "iso", format: (n, c) => dateOf(wallAt(n, c.zone)), parse: (s, c) => (/^\d{4}-\d{2}-\d{2}$/.test(s.trim()) ? parseIso(s, c.zone) : null) },
  { id: "iso8601-time", name: "ISO 8601 time", hint: "HH:mm:ss.sss", category: "iso", format: (n, c) => { const w = wallAt(n, c.zone); return `${timeOf(w)}.${fracText(w.frac)}`; } },
  { id: "iso8601-week", name: "ISO 8601 week date", hint: "YYYY-Www-D", category: "iso", format: (n, c) => { const w = wallAt(n, c.zone); const t = new Date(utcMs(w.y, w.mo, w.d)!); const k = isoWeek(t); return `${pad(k.year, 4)}-W${pad(k.week)}-${t.getUTCDay() || 7}`; }, parse: (s, c) => (/^\d{4}-?W/.test(s.trim()) ? parseIso(s, c.zone) : null) },
  { id: "iso8601-ordinal", name: "ISO 8601 ordinal date", hint: "YYYY-DDD, day of the year", category: "iso", format: (n, c) => { const w = wallAt(n, c.zone); return `${pad(w.y, 4)}-${pad((utcMs(w.y, w.mo, w.d)! - utcMs(w.y, 1, 1)!) / 86_400_000 + 1, 3)}`; }, parse: (s, c) => (/^\d{4}-\d{3}(T|$)/i.test(s.trim()) ? parseIso(s, c.zone) : null) },
  { id: "rfc3339", name: "RFC 3339", hint: "internet timestamp", category: "iso", format: (n, c) => iso(n, c.zone), parse: (s, c) => (/T.*(Z|[+-]\d{2}:\d{2})$/i.test(s.trim()) ? parseIso(s, c.zone) : null) },
  { id: "rfc2822", name: "RFC 2822", hint: "email headers, whole seconds", category: "iso", format: (n, c) => { const w = wallAt(n, c.zone); return `${WD[w.wd]}, ${pad(w.d)} ${MO[w.mo - 1]} ${pad(w.y, 4)} ${timeOf(w)} ${offText(w.off, false)}`; }, parse: parseMail },
  { id: "unix-seconds", name: "Unix seconds", hint: "since 1970-01-01 UTC", category: "unix", ...count(SEC) },
  { id: "unix-milliseconds", name: "Unix milliseconds", hint: "JavaScript, Java", category: "unix", ...count(MS) },
  { id: "unix-microseconds", name: "Unix microseconds", hint: "PostgreSQL, Python", category: "unix", ...count(1000n) },
  { id: "unix-nanoseconds", name: "Unix nanoseconds", hint: "Go, InfluxDB", category: "unix", ...count(1n) },
  { id: "tai", name: "TAI", hint: "atomic time, no leap seconds, from 1972", category: "science", format: (n) => { const o = taiOffset(n); return o === null || n + o > MAX_NS ? null : `${iso(n + o, "UTC").slice(0, -1)} TAI`; }, parse: (s) => { const m = /^(.+?)Z?\s*TAI$/i.exec(s.trim()); const r = m && parseIso(`${m[1]}Z`, "UTC"); const u = r && !r.note ? taiToUtc(r.ns) : null; return u && { ns: u.ns, note: u.inLeap ? "leap" : undefined }; } },
  { id: "gps-time", name: "GPS seconds", hint: "since 1980-01-06, no leap seconds", category: "science", format: (n) => { const g = toGps(n); return g === null ? null : floorDiv(g, SEC).toString(); }, parse: (s) => { const v = decimal(s, SEC); return v === null ? null : fromGps(v); } },
  { id: "gps-week", name: "GPS week", hint: "full week number and seconds into it", category: "science", format: (n) => { const g = toGps(n); return g === null ? null : `Week ${g / WEEK}, ${(g % WEEK) / SEC}s`; }, parse: (s) => { const m = /^week\s+(\d{1,6}),?\s+(\d{1,6})s?$/i.exec(s.trim()); return m && Number(m[2]) < 604_800 ? fromGps(BigInt(m[1]) * WEEK + BigInt(m[2]) * SEC) : null; } },
  { id: "julian-date", name: "Julian date (UTC)", hint: "days since noon, 1 January 4713 BC", category: "science", ...dayCount(JD_EPOCH) },
  { id: "modified-julian-date", name: "Modified Julian date (UTC)", hint: "days since 17 November 1858", category: "science", ...dayCount(MJD_EPOCH) },
  { id: "windows-filetime", name: "Windows FILETIME", hint: "100 ns since 1601-01-01 UTC", category: "system", ...count(TICK, FILETIME_EPOCH), format: (n) => (n < FILETIME_EPOCH ? null : floorDiv(n - FILETIME_EPOCH, TICK).toString()) },
  { id: "windows-ticks", name: ".NET ticks (UTC)", hint: "100 ns since 0001-01-01", category: "system", ...count(TICK, DOTNET_EPOCH) },
  { id: "posix-time", name: "POSIX time", hint: "same as Unix seconds", category: "system", ...count(SEC) },
  { id: "sql-datetime", name: "SQL datetime", hint: "YYYY-MM-DD HH:mm:ss.sss, no offset", category: "system", format: (n, c) => { const w = wallAt(n, c.zone); return `${dateOf(w)} ${timeOf(w)}.${fracText(w.frac)}`; }, parse: parseSql },
  { id: "http-date", name: "HTTP date", hint: "headers, whole seconds, always GMT", category: "web", format: (n) => { const w = wallAt(n, "UTC"); return `${WD[w.wd]}, ${pad(w.d)} ${MO[w.mo - 1]} ${pad(w.y, 4)} ${timeOf(w)} GMT`; }, parse: (s) => (/GMT$/.test(s.trim()) ? parseMail(s) : null) },
  { id: "js-iso-string", name: "Date.toISOString()", hint: "always UTC, milliseconds", category: "web", format: (n) => new Date(Number(floorDiv(n, MS))).toISOString(), parse: (s) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s.trim()) ? parseIso(s, "UTC") : null) },
  { id: "js-utc-string", name: "Date.toUTCString()", hint: "always GMT", category: "web", format: (n) => new Date(Number(floorDiv(n, MS))).toUTCString(), parse: (s) => (/GMT$/.test(s.trim()) ? parseMail(s) : null) },
  { id: "js-date-string", name: "Date.toString()", hint: "in this browser's zone", category: "web", format: (n) => new Date(Number(floorDiv(n, MS))).toString(), parse: parseJs },
  { id: "js-locale-string", name: "Date.toLocaleString()", hint: "in this browser's zone and language", category: "web", format: (n) => new Date(Number(floorDiv(n, MS))).toLocaleString() },
  { id: "js-time-string", name: "Date.toTimeString()", hint: "in this browser's zone", category: "web", format: (n) => new Date(Number(floorDiv(n, MS))).toTimeString() },
];
export const formatById = (id: string): Format | undefined => FORMATS.find((f) => f.id === id);

/* ---- detection ---- */
export interface Match extends Reading { id: string }
// Window starts at 2000 because .NET ticks for today, read as nanoseconds, land in 1990.
const LIKELY: [bigint, bigint] = [BigInt(Date.UTC(2000, 0)) * MS, BigInt(Date.UTC(2050, 0)) * MS];
// Same reading under another name: listing both would only add noise.
const ALIAS = new Set(["posix-time", "rfc3339", "js-iso-string", "js-utc-string", "iso8601-date"]);

/** Every format that can read the text, best guess first. A plain number is read as whatever puts it between 2000 and 2050. */
export function detect(text: string, c: Ctx): Match[] {
  const s = text.trim();
  if (!s || s.length > 100) return [];
  const all: Match[] = [];
  for (const f of FORMATS) {
    if (!f.parse || ALIAS.has(f.id)) continue;
    const r = f.parse(s, c);
    if (r && !(f.id === "iso8601-extended" && !/^\d{4}-\d{2}-/.test(s))) all.push({ ...r, id: f.id });
  }
  if (!/^[+-]?[\d.]+$/.test(s)) return all;
  const likely = (m: Match) => m.ns >= LIKELY[0] && m.ns < LIKELY[1];
  const order = all.filter((m) => m.id !== "gps-time").concat(all.filter((m) => m.id === "gps-time"));
  return [...order.filter(likely), ...order.filter((m) => !likely(m))].sort((a, b) => Number(likely(b)) - Number(likely(a)));
}
