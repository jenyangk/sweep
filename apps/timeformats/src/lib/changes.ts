import { findOffsetTransitions, formatOffset, formatOffsetDelta, getLocalParts, getTimeZoneOffsetMinutes } from "@muniee/ui/time";

export const MIN_YEAR = 1900, MAX_YEAR = 2100;
export interface Change { utcMs: number; forward: boolean; delta: string; before: string; after: string; from: string; to: string; span: string }
const WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const pad = (n: number, w = 2) => String(n).padStart(w, "0");
// A wall time is carried as the UTC moment with the same digits.
const wall = (ms: number, zone: string) => { const p = getLocalParts(new Date(ms), zone); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second); };
const date = (w: number) => { const d = new Date(w); return `${WD[d.getUTCDay()]} ${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const time = (w: number) => { const d = new Date(w); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}${d.getUTCSeconds() ? `:${pad(d.getUTCSeconds())}` : ""}`; };
const stamp = (w: number) => `${date(w)} ${time(w)}`;
const span = (a: number, b: number) => `${stamp(a)} to ${date(a) === date(b) ? time(b) : stamp(b)}`;

/** Clock changes in the local year, and the local times each one skips (forward) or repeats. */
export function changesIn(zone: string, year: number): Change[] {
  const DAY = 86_400_000, a = Date.UTC(year, 0, 1) - 2 * DAY, b = Date.UTC(year + 1, 0, 1) + 2 * DAY;
  return findOffsetTransitions(a, b, zone).flatMap((t) => {
    // The second before, plus one: what the old clock would have shown at the moment of the change.
    const old = wall(t.utcMs - 1000, zone) + 1000, now = wall(t.utcMs, zone);
    if (new Date(old).getUTCFullYear() !== year) return [];
    return [{ utcMs: t.utcMs, forward: now > old, delta: formatOffsetDelta(t.deltaMinutes), before: stamp(old), after: stamp(now), from: formatOffset(t.beforeOffsetMinutes), to: formatOffset(t.afterOffsetMinutes), span: now > old ? span(old, now) : span(now, old) }];
  });
}
/** The next change within two years, if the zone has one. */
export function nextChange(zone: string, now: number): { utcMs: number; delta: string } | null {
  const t = findOffsetTransitions(now, now + 2 * 366 * 86_400_000, zone)[0];
  return t ? { utcMs: t.utcMs, delta: formatOffsetDelta(t.deltaMinutes) } : null;
}
export const offsetNow = (zone: string, now: number): string => formatOffset(getTimeZoneOffsetMinutes(now, zone));
