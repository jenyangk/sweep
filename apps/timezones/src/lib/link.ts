// Share links: #z=<zones, home first>&d=<date>&r=<start>/<end>&w=<zone>:<hhmm>-<hhmm>,...
// Everything here is untrusted input. Nothing throws, and bad parts are reported, not used.
import { isValidTimeZone } from "@muniee/ui/time";
import { DAY, MIN, DEFAULT_HOURS, isDateKey, minutesToText, textToMinutes, type HoursByZone, type Range } from "./planner.ts";

export const MAX_ZONES = 12;
export interface Plan { zones: string[]; date: string | null; range: Range | null; hours: HoursByZone }
export type LinkPart = "zones" | "date" | "range" | "hours";
export interface ParsedLink { plan: Plan; ignored: LinkPart[] }

const enc = (s: string) => encodeURIComponent(s).replaceAll("%2F", "/");
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
const readStamp = (s: string | undefined): number | null => {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(s ?? "");
  if (!m) return null;
  const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`);
  return Number.isFinite(ms) && stamp(ms) === s ? ms : null;
};

export function formatLink(p: Plan): string {
  const parts = [`z=${p.zones.map(enc).join(",")}`];
  if (p.date) parts.push(`d=${p.date}`);
  if (p.range) parts.push(`r=${stamp(p.range.start)}/${stamp(p.range.end)}`);
  const w = p.zones.filter((z) => Object.hasOwn(p.hours, z) && (p.hours[z].start !== DEFAULT_HOURS.start || p.hours[z].end !== DEFAULT_HOURS.end));
  if (w.length) parts.push(`w=${w.map((z) => `${enc(z)}:${minutesToText(p.hours[z].start).replace(":", "")}-${minutesToText(p.hours[z].end).replace(":", "")}`).join(",")}`);
  return `#${parts.join("&")}`;
}

/** null when the hash is not a plan link at all. */
export function parseLink(hash: string): ParsedLink | null {
  const raw = hash.replace(/^#/, "");
  if (!/(^|&)z=/.test(raw)) return null;
  const ignored = new Set<LinkPart>();
  const f = new Map<string, string>();
  for (const part of raw.slice(0, 4000).split("&")) { const i = part.indexOf("="); if (i > 0 && !f.has(part.slice(0, i))) f.set(part.slice(0, i), part.slice(i + 1)); }
  const dec = (s: string): string | null => { try { return decodeURIComponent(s); } catch { return null; } };

  const zones: string[] = [];
  for (const item of (f.get("z") ?? "").split(",").filter(Boolean)) {
    const z = dec(item);
    if (!z || !isValidTimeZone(z) || zones.length >= MAX_ZONES) ignored.add("zones");
    else if (!zones.includes(z)) zones.push(z);
  }
  if (!zones.length) ignored.add("zones");

  let date: string | null = null;
  const d = f.get("d");
  if (d !== undefined) { if (isDateKey(d)) date = d; else ignored.add("date"); }

  let range: Range | null = null;
  const r = f.get("r");
  if (r !== undefined) {
    const [a, b, extra] = r.split("/");
    const start = readStamp(a), end = readStamp(b);
    if (start !== null && end !== null && extra === undefined && end > start && end - start <= DAY && start % MIN === 0 && end % MIN === 0) range = { start, end };
    else ignored.add("range");
  }

  const hours: HoursByZone = Object.create(null) as HoursByZone;
  for (const item of (f.get("w") ?? "").split(",").filter(Boolean)) {
    const m = /^(.+):(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(item);
    const z = m && dec(m[1]);
    const start = m && textToMinutes(`${m[2]}:${m[3]}`), end = m && textToMinutes(`${m[4]}:${m[5]}`);
    if (z && zones.includes(z) && start !== null && end !== null && start !== end) hours[z] = { start, end };
    else ignored.add("hours");
  }
  return { plan: { zones, date, range, hours }, ignored: [...ignored] };
}
