// Settings in localStorage. The first four keys are shared with earlier releases. Bad data falls back to defaults.
import { getVisitorTimeZone, isValidTimeZone } from "@muniee/ui/time";
import { MAX_ZONES } from "./link.ts";
import type { HoursByZone } from "./planner.ts";

const KEY = { zones: "timezones-zones", home: "timezones-home", h24: "timezones-24h", hours: "timezones-hours" } as const;
export interface Settings { zones: string[]; h24: boolean; hours: HoursByZone }
type Store = Pick<Storage, "getItem" | "setItem">;

const read = (s: Store | null, k: string): string | null => { try { return s?.getItem(k) ?? null; } catch { return null; } };
const json = (t: string | null): unknown => { try { return t ? JSON.parse(t) : null; } catch { return null; } };
export const browserStore = (): Store | null => { try { return localStorage; } catch { return null; } };

/** Zones come back home first. */
export function loadSettings(store: Store | null, visitor = getVisitorTimeZone()): Settings {
  const raw = json(read(store, KEY.zones));
  let zones = Array.isArray(raw) ? [...new Set(raw.filter((z): z is string => typeof z === "string" && isValidTimeZone(z)))] : [];
  if (!zones.length) zones = [...new Set([visitor, "America/New_York", "Europe/London", "Asia/Tokyo"])];
  const home = read(store, KEY.home);
  if (home && isValidTimeZone(home)) zones = [home, ...zones.filter((z) => z !== home)];
  const hours: HoursByZone = Object.create(null) as HoursByZone;
  const h = json(read(store, KEY.hours));
  if (h && typeof h === "object") for (const [z, v] of Object.entries(h as Record<string, { start?: unknown; end?: unknown } | null>)) {
    const ok = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < 1440;
    if (isValidTimeZone(z) && v && ok(v.start) && ok(v.end) && v.start !== v.end) hours[z] = { start: v.start, end: v.end };
  }
  return { zones: zones.slice(0, MAX_ZONES), h24: read(store, KEY.h24) === "1", hours };
}

export function saveSettings(store: Store | null, s: Settings): void {
  try {
    store?.setItem(KEY.zones, JSON.stringify(s.zones));
    store?.setItem(KEY.home, s.zones[0]);
    store?.setItem(KEY.h24, s.h24 ? "1" : "0");
    store?.setItem(KEY.hours, JSON.stringify(s.hours));
  } catch { /* storage blocked or full */ }
}
