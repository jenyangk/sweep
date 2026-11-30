// Pure IANA timezone helpers built on Intl.DateTimeFormat.
// Never depends on the host or browser timezone unless getVisitorTimeZone() is called.

export interface LocalDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
  weekday: number; // 0 (Sun) - 6 (Sat)
  dateKey: string; // YYYY-MM-DD
  timeKey: string; // HH:MM:SS
  offsetMinutes: number;
  offsetLabel: string; // e.g. UTC-6, UTC+5:30, UTC
  shortZone: string; // e.g. MDT, EST, IST, UTC
}

export interface OffsetTransition {
  utcMs: number;
  date: Date;
  dayKey: string; // YYYY-MM-DD in target timezone
  beforeOffsetMinutes: number;
  afterOffsetMinutes: number;
  deltaMinutes: number;
  direction: "forward" | "backward";
  beforeLocal: LocalDateParts;
  afterLocal: LocalDateParts;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const WEEKDAY_SHORT = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const MONTH_SHORT = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
] as const;

const partsFormatCache = new Map<string, Intl.DateTimeFormat>();
const zoneNameFormatCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = partsFormatCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    partsFormatCache.set(timeZone, fmt);
  }
  return fmt;
}

function getZoneNameFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = zoneNameFormatCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "short",
    });
    zoneNameFormatCache.set(timeZone, fmt);
  }
  return fmt;
}

const IANA_SYNTAX = /^[A-Za-z_][A-Za-z0-9_+\/-]*$/;

export function isValidTimeZone(tz: string): boolean {
  if (!tz || typeof tz !== "string") return false;
  if (!IANA_SYNTAX.test(tz)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function getVisitorTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidTimeZone(tz)) return tz;
  } catch {
    // ignore
  }
  return "UTC";
}

let cachedZones: readonly string[] | null = null;

export function getSupportedTimeZones(): readonly string[] {
  if (cachedZones) return cachedZones;
  let zones: string[] = [];
  try {
    if (typeof Intl.supportedValuesOf === "function") {
      zones = [...Intl.supportedValuesOf("timeZone")];
    }
  } catch {
    zones = [];
  }
  if (!zones.includes("UTC")) {
    zones.unshift("UTC");
  }
  const unique = Array.from(new Set(zones)).sort((a, b) => {
    if (a === "UTC") return -1;
    if (b === "UTC") return 1;
    return a.localeCompare(b);
  });
  cachedZones = unique;
  return cachedZones;
}

/**
 * Resolve user-typed timezone input case-insensitively to canonical IANA casing.
 * Returns null if invalid.
 */
export function resolveTimeZoneInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === "utc" || lower === "etc/utc") return "UTC";
  const supported = getSupportedTimeZones();
  const exact = supported.find((z) => z.toLowerCase() === lower);
  if (exact) return exact;
  if (isValidTimeZone(trimmed)) return trimmed;
  return null;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatOffset(offsetMinutes: number): string {
  if (offsetMinutes === 0) return "UTC";
  const sign = offsetMinutes > 0 ? "+" : "-";
  const abs = Math.abs(Math.round(offsetMinutes));
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return mins === 0 ? `UTC${sign}${hours}` : `UTC${sign}${hours}:${pad2(mins)}`;
}

export function formatOffsetDelta(deltaMinutes: number): string {
  const sign = deltaMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(Math.round(deltaMinutes));
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  if (hours > 0 && mins > 0) return `${sign}${hours}h ${mins}m`;
  if (hours > 0) return `${sign}${hours}h`;
  return `${sign}${mins}m`;
}

export function getTimeZoneOffsetMinutes(utcMs: number, timeZone: string): number {
  const secMs = Math.floor(utcMs / 1000) * 1000;
  const parts = getPartsFormatter(timeZone).formatToParts(new Date(secMs));
  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const p of parts) {
    if (p.type === "year") year = Number(p.value);
    else if (p.type === "month") month = Number(p.value);
    else if (p.type === "day") day = Number(p.value);
    else if (p.type === "hour") hour = Number(p.value) % 24;
    else if (p.type === "minute") minute = Number(p.value);
    else if (p.type === "second") second = Number(p.value);
  }
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  return Math.round((asUtc - secMs) / 60000);
}

export function getLocalParts(date: Date, timeZone: string): LocalDateParts {
  const secMs = Math.floor(date.getTime() / 1000) * 1000;
  const secDate = new Date(secMs);
  const parts = getPartsFormatter(timeZone).formatToParts(secDate);
  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let weekday = 0;
  for (const p of parts) {
    if (p.type === "year") year = Number(p.value);
    else if (p.type === "month") month = Number(p.value);
    else if (p.type === "day") day = Number(p.value);
    else if (p.type === "hour") hour = Number(p.value) % 24;
    else if (p.type === "minute") minute = Number(p.value);
    else if (p.type === "second") second = Number(p.value);
    else if (p.type === "weekday") weekday = WEEKDAY_MAP[p.value] ?? 0;
  }
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const offsetMinutes = Math.round((asUtc - secMs) / 60000);
  const offsetLabel = formatOffset(offsetMinutes);

  let shortZone = offsetLabel;
  try {
    const zParts = getZoneNameFormatter(timeZone).formatToParts(secDate);
    const tzName = zParts.find((p) => p.type === "timeZoneName")?.value;
    if (tzName) shortZone = tzName;
  } catch {
    // keep offsetLabel
  }

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday,
    dateKey: `${year}-${pad2(month)}-${pad2(day)}`,
    timeKey: `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`,
    offsetMinutes,
    offsetLabel,
    shortZone,
  };
}

export function localWallToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  const o1 = getTimeZoneOffsetMinutes(guess, timeZone);
  const pass1 = guess - o1 * 60000;
  const o2 = getTimeZoneOffsetMinutes(pass1, timeZone);
  return guess - o2 * 60000;
}

export function addCalendarDays(
  year: number,
  month: number,
  day: number,
  deltaDays: number,
): { year: number; month: number; day: number; weekday: number; dateKey: string } {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  const dy = d.getUTCDate();
  return {
    year: y,
    month: m,
    day: dy,
    weekday: d.getUTCDay(),
    dateKey: `${y}-${pad2(m)}-${pad2(dy)}`,
  };
}

export function formatLocalRun(date: Date, timeZone: string, includeSeconds = true): string {
  const p = getLocalParts(date, timeZone);
  const time = includeSeconds ? p.timeKey : `${pad2(p.hour)}:${pad2(p.minute)}`;
  return `${WEEKDAY_SHORT[p.weekday]} ${MONTH_SHORT[p.month - 1]} ${pad2(p.day)} ${p.year} ${time} ${p.offsetLabel}`;
}

export function formatUtcRun(date: Date, includeSeconds = true): string {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth();
  const d = date.getUTCDate();
  const wd = date.getUTCDay();
  const hh = pad2(date.getUTCHours());
  const mm = pad2(date.getUTCMinutes());
  const ss = pad2(date.getUTCSeconds());
  const time = includeSeconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`;
  return `${WEEKDAY_SHORT[wd]} ${MONTH_SHORT[m]} ${pad2(d)} ${y} ${time} UTC`;
}

export function formatShortDate(year: number, month: number, day: number, weekday?: number): string {
  const prefix = weekday !== undefined ? `${WEEKDAY_SHORT[weekday]} ` : "";
  return `${prefix}${MONTH_SHORT[month - 1]} ${day}, ${year}`;
}

export function formatRelativeTime(target: Date, now: Date): string {
  const diffSec = Math.round((target.getTime() - now.getTime()) / 1000);
  if (diffSec <= 0) return "now";
  if (diffSec < 60) return `in ${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  const remSec = diffSec % 60;
  if (diffMin < 60) {
    return remSec > 0 && diffMin < 5 ? `in ${diffMin}m ${remSec}s` : `in ${diffMin}m`;
  }
  const diffHours = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  if (diffHours < 24) {
    return remMin > 0 ? `in ${diffHours}h ${remMin}m` : `in ${diffHours}h`;
  }
  const diffDays = Math.floor(diffHours / 24);
  const remHours = diffHours % 24;
  if (diffDays < 14) {
    return remHours > 0 ? `in ${diffDays}d ${remHours}h` : `in ${diffDays}d`;
  }
  const diffWeeks = Math.floor(diffDays / 7);
  const remDays = diffDays % 7;
  return remDays > 0 ? `in ${diffWeeks}w ${remDays}d` : `in ${diffWeeks}w`;
}

/**
 * Find all UTC offset transitions in [startUtcMs, endUtcMs] for an IANA timezone
 * by inspecting real Intl offsets and binary searching to 1-second precision.
 * Uses no hardcoded dates or DST rule tables.
 */
export function findOffsetTransitions(
  startUtcMs: number,
  endUtcMs: number,
  timeZone: string,
): OffsetTransition[] {
  const startSecMs = Math.floor(startUtcMs / 1000) * 1000;
  const endSecMs = Math.floor(endUtcMs / 1000) * 1000;
  if (endSecMs <= startSecMs) return [];
  const transitions: OffsetTransition[] = [];
  const stepMs = 3 * 3600 * 1000; // 3 hours: safe for all real IANA zones

  let prevT = startSecMs;
  let prevOffset = getTimeZoneOffsetMinutes(prevT, timeZone);

  while (prevT < endSecMs) {
    const nextT = Math.min(prevT + stepMs, endSecMs);
    const nextOffset = getTimeZoneOffsetMinutes(nextT, timeZone);

    if (nextOffset !== prevOffset) {
      // Binary search for the first second where offset !== prevOffset
      let lo = prevT;
      let hi = nextT;
      while (hi - lo > 1000) {
        const mid = Math.floor((lo + hi) / 2000) * 1000;
        if (mid === lo) break;
        const midOffset = getTimeZoneOffsetMinutes(mid, timeZone);
        if (midOffset === prevOffset) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      const exactOffset = getTimeZoneOffsetMinutes(hi, timeZone);
      const beforeLocal = getLocalParts(new Date(hi - 1000), timeZone);
      const afterLocal = getLocalParts(new Date(hi), timeZone);
      const deltaMinutes = exactOffset - prevOffset;

      transitions.push({
        utcMs: hi,
        date: new Date(hi),
        dayKey: afterLocal.dateKey,
        beforeOffsetMinutes: prevOffset,
        afterOffsetMinutes: exactOffset,
        deltaMinutes,
        direction: deltaMinutes > 0 ? "forward" : "backward",
        beforeLocal,
        afterLocal,
      });

      prevOffset = exactOffset;
      prevT = hi;
    } else {
      prevT = nextT;
    }
  }

  return transitions;
}
