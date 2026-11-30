// Pure planner logic. Every function takes explicit instants and zones; nothing reads the host zone or clock.
import { addCalendarDays, findOffsetTransitions, getLocalParts, getTimeZoneOffsetMinutes, type OffsetTransition } from "@muniee/ui/time";

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
const QUARTER = 15 * MIN;

/** Working hours in minutes after local midnight, on weekdays. end <= start runs past midnight. */
export interface Hours { start: number; end: number }
export const DEFAULT_HOURS: Hours = { start: 540, end: 1020 };
export type HoursByZone = Record<string, Hours>;
export const hoursFor = (h: HoursByZone, zone: string): Hours => (Object.hasOwn(h, zone) ? h[zone] : DEFAULT_HOURS);

/** Local wall clock for one zone over a window, from real offsets, without a formatter call per lookup. */
export interface Clock { offsetAt(ms: number): number; transitions: OffsetTransition[] }
export function makeClock(zone: string, fromMs: number, toMs: number): Clock {
  const base = getTimeZoneOffsetMinutes(fromMs, zone);
  const transitions = findOffsetTransitions(fromMs, toMs, zone);
  return {
    transitions,
    offsetAt(ms) {
      let off = base;
      for (const t of transitions) { if (t.utcMs > ms) break; off = t.afterOffsetMinutes; }
      return off;
    },
  };
}

export function isWorkingAt(ms: number, clock: Clock, h: Hours): boolean {
  if (h.start === h.end) return false;
  const local = new Date(ms + clock.offsetAt(ms) * MIN);
  const m = local.getUTCHours() * 60 + local.getUTCMinutes();
  const dow = local.getUTCDay();
  const weekday = (d: number) => d >= 1 && d <= 5;
  if (h.end > h.start) return weekday(dow) && m >= h.start && m < h.end;
  // Overnight: the shift belongs to the day it started on.
  return (m >= h.start && weekday(dow)) || (m < h.end && weekday((dow + 6) % 7));
}

/** Share of [start, end) that is working time: 0, 1, or something between. */
export function workingShare(start: number, end: number, clock: Clock, h: Hours): number {
  let hit = 0, n = 0;
  for (let t = start; t < end; t += QUARTER) { n++; if (isWorkingAt(t, clock, h)) hit++; }
  return n ? hit / n : 0;
}

export function isDateKey(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return y >= 1970 && y <= 2099 && addCalendarDays(y, mo, d, 0).dateKey === s;
}

export function shiftDate(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return addCalendarDays(y, m, d, days).dateKey;
}

/** First instant of a local date. Handles zones whose clocks change at midnight. */
export function startOfDay(key: string, zone: string): number {
  const [y, m, d] = key.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d);
  const from = utc - 15 * HOUR, to = utc + 15 * HOUR;
  const candidates = new Set<number>();
  const changes = findOffsetTransitions(from, to, zone);
  for (const o of [getTimeZoneOffsetMinutes(from, zone), ...changes.map((t) => t.afterOffsetMinutes)]) candidates.add(utc - o * MIN);
  for (const t of changes) candidates.add(t.utcMs);
  for (const c of [...candidates].sort((a, b) => a - b)) if (getLocalParts(new Date(c), zone).dateKey === key) return c;
  // The date does not exist in this zone (a skipped day at the date line).
  return utc - getTimeZoneOffsetMinutes(utc, zone) * MIN;
}

export interface Column { start: number; end: number }
/** Hour columns from home midnight to the next: 23, 24 or 25 on clock-change days. */
export function dayColumns(key: string, home: string): Column[] {
  const start = startOfDay(key, home);
  const end = startOfDay(shiftDate(key, 1), home);
  const out: Column[] = [];
  for (let t = start; t < end; t += HOUR) out.push({ start: t, end: Math.min(t + HOUR, end) });
  return out;
}

export interface Range { start: number; end: number }
export interface Slot extends Range { outside: string[] }

export const clocksFor = (zones: readonly string[], from: number, to: number): Map<string, Clock> =>
  new Map(zones.map((z) => [z, makeClock(z, from, to)]));

export function outsideHours(r: Range, zones: readonly string[], hours: HoursByZone, clocks = clocksFor(zones, r.start, r.end)): string[] {
  return zones.filter((z) => workingShare(r.start, r.end, clocks.get(z)!, hoursFor(hours, z)) < 1);
}

/** Next slots where everyone works; if there are none, the slots with the fewest people outside hours. */
export function findSlots(nowMs: number, minutes: number, zones: readonly string[], hours: HoursByZone, opts: { days?: number; count?: number } = {}): { exact: boolean; slots: Slot[] } {
  const { days = 14, count = 5 } = opts;
  const len = minutes * MIN, step = 30 * MIN;
  const from = Math.ceil(nowMs / step) * step, to = nowMs + days * DAY;
  const clocks = clocksFor(zones, from, to + len);
  const all: Slot[] = [];
  for (let t = from; t + len <= to; t += step) all.push({ start: t, end: t + len, outside: outsideHours({ start: t, end: t + len }, zones, hours, clocks) });
  const fewest = all.reduce((m, s) => Math.min(m, s.outside.length), Infinity);
  const slots: Slot[] = [];
  for (const s of all) {
    if (s.outside.length !== fewest || (slots.length && s.start < slots[slots.length - 1].end)) continue;
    slots.push(s);
    if (slots.length === count) break;
  }
  return { exact: fewest === 0, slots };
}

export function upcomingChanges(nowMs: number, zones: readonly string[], days = 14): Array<{ zone: string; change: OffsetTransition }> {
  return zones.flatMap((zone) => findOffsetTransitions(nowMs, nowMs + days * DAY, zone).map((change) => ({ zone, change })))
    .sort((a, b) => a.change.utcMs - b.change.utcMs);
}

const pad = (n: number) => String(n).padStart(2, "0");
export const minutesToText = (m: number): string => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
export function textToMinutes(s: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] as const;
export const cityOf = (zone: string): string => (zone === "UTC" ? "utc" : zone.split("/").pop()!.replaceAll("_", " ").toLowerCase());
export function clockText(ms: number, zone: string, h24: boolean): string {
  const p = getLocalParts(new Date(ms), zone);
  return h24 ? `${pad(p.hour)}:${pad(p.minute)}` : `${p.hour % 12 || 12}:${pad(p.minute)} ${p.hour < 12 ? "am" : "pm"}`;
}
export function dateText(ms: number, zone: string): string {
  const p = getLocalParts(new Date(ms), zone);
  return `${WEEKDAYS[p.weekday]} ${MONTHS[p.month - 1]} ${p.day}`;
}
export function rangeText(r: Range, zone: string, h24: boolean): string {
  const a = dateText(r.start, zone), b = dateText(r.end, zone);
  return a === b ? `${a}, ${clockText(r.start, zone, h24)} to ${clockText(r.end, zone, h24)}` : `${a}, ${clockText(r.start, zone, h24)} to ${b}, ${clockText(r.end, zone, h24)}`;
}
