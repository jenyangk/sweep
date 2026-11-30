import { CronExpressionParser } from "cron-parser";
import cronstrue from "cronstrue";
import {
  addCalendarDays,
  findOffsetTransitions,
  formatOffset,
  formatOffsetDelta,
  getLocalParts,
  getVisitorTimeZone,
  isValidTimeZone,
  localWallToUtcMs,
  type OffsetTransition,
} from "@muniee/ui/time";

export type CronMode = "standard" | "ncron";

export type CronErrorCode =
  | "EMPTY"
  | "SIX_FIELDS_IN_STANDARD"
  | "FIVE_FIELDS_IN_NCRON"
  | "INVALID_TIMEZONE"
  | "IMPOSSIBLE_DATE"
  | "PARSE_ERROR";

export interface ParseCronOptions {
  timeZone?: string;
  currentDate?: Date;
  count?: number;
}

export interface CronInfo {
  expression: string;
  mode: CronMode;
  timeZone: string;
  fields: string[];
  description: string;
  nextRun: Date | null;
  nextRuns: Date[];
  isValid: boolean;
  error?: string;
  errorCode?: CronErrorCode;
}

export type ClockChangeEffectKind = "skipped" | "shifted" | "repeated" | "ambiguous-once";

export interface ClockChangeWarning {
  dayKey: string;
  transition: OffsetTransition;
  kind: ClockChangeEffectKind;
  /** Wall-clock times (HH:MM:SS) affected, capped for display */
  sampleTimes: string[];
  /** For shifted runs, the local times cron-parser actually runs at */
  shiftedToTimes?: string[];
  totalAffected: number;
  summary: string;
}

export interface CalendarDay {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  weekday: number; // 0 = Sun .. 6 = Sat
  isPast: boolean;
  isToday: boolean;
  isUncalculated: boolean; // beyond 2000-run cap
  runs: Date[];
  transitions: OffsetTransition[];
  warnings: ClockChangeWarning[];
}

export interface CalendarResult {
  timeZone: string;
  days: CalendarDay[];
  totalRuns: number;
  capped: boolean;
  maxRuns: number;
  cappedAt: Date | null;
  transitions: OffsetTransition[];
  warnings: ClockChangeWarning[];
}

export const DEFAULT_RUN_COUNT = 10;
export const MAX_CALENDAR_RUNS = 2000;
const MAX_GAP_SAMPLE_CHECK = 120;

const normalizeWhitespace = (value: string): string => value.trim().replace(/\s+/g, " ");

interface PreparedExpression {
  expression: string;
  display: string;
  parts: string[];
}

function prepareExpression(
  expression: string,
  mode: CronMode,
): { ok: true; value: PreparedExpression } | { ok: false; error: string; errorCode: CronErrorCode } {
  const normalized = normalizeWhitespace(expression);
  if (!normalized) {
    return { ok: false, error: "enter a cron expression", errorCode: "EMPTY" };
  }
  const parts = normalized.split(" ");

  if (mode === "standard") {
    if (parts.length === 6) {
      return {
        ok: false,
        error: "standard cron takes 5 fields, got 6. switch to ncron to include seconds.",
        errorCode: "SIX_FIELDS_IN_STANDARD",
      };
    }
    if (parts.length !== 5) {
      return {
        ok: false,
        error: `standard cron expects 5 fields, got ${parts.length}.`,
        errorCode: "PARSE_ERROR",
      };
    }
    return {
      ok: true,
      value: {
        expression: parts.join(" "),
        display: parts.join(" "),
        parts,
      },
    };
  }

  if (parts.length === 5) {
    return {
      ok: false,
      error: "ncron takes 6 fields (seconds first), got 5. switch to standard mode or prepend a seconds field.",
      errorCode: "FIVE_FIELDS_IN_NCRON",
    };
  }
  if (parts.length !== 6) {
    return {
      ok: false,
      error: `ncron expects 6 fields (seconds first), got ${parts.length}.`,
      errorCode: "PARSE_ERROR",
    };
  }
  return {
    ok: true,
    value: {
      expression: parts.join(" "),
      display: parts.join(" "),
      parts,
    },
  };
}

function describeExpression(prepared: string): string {
  try {
    const raw = cronstrue.toString(prepared, {
      throwExceptionOnParseError: true,
      verbose: true,
      use24HourTimeFormat: true,
      locale: "en",
    });
    return raw.charAt(0).toLowerCase() + raw.slice(1);
  } catch {
    if (/\bH\b|H\(/.test(prepared)) {
      return "hashed schedule (human description unavailable for H)";
    }
    return "valid cron schedule";
  }
}

function isImpossibleDateError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    /invalid explicit day of month definition/i.test(error.message) ||
    /loop limit exceeded/i.test(error.message)
  );
}

/**
 * Parse and analyze a cron expression in a specific IANA timezone.
 */
export function parseCronExpression(
  expression: string,
  mode: CronMode,
  options: ParseCronOptions = {},
): CronInfo {
  const timeZone = options.timeZone ?? getVisitorTimeZone();
  const currentDate = options.currentDate ?? new Date();
  const count = options.count ?? DEFAULT_RUN_COUNT;

  if (!isValidTimeZone(timeZone)) {
    return {
      expression,
      mode,
      timeZone,
      fields: [],
      description: "",
      nextRun: null,
      nextRuns: [],
      isValid: false,
      error: `invalid timezone "${timeZone}"`,
      errorCode: "INVALID_TIMEZONE",
    };
  }

  const prep = prepareExpression(expression, mode);
  if (!prep.ok) {
    return {
      expression,
      mode,
      timeZone,
      fields: [],
      description: "",
      nextRun: null,
      nextRuns: [],
      isValid: false,
      error: prep.error,
      errorCode: prep.errorCode,
    };
  }

  try {
    const interval = CronExpressionParser.parse(prep.value.expression, {
      currentDate,
      tz: timeZone,
    });

    const nextRuns: Date[] = [];
    for (let i = 0; i < count; i++) {
      try {
        nextRuns.push(interval.next().toDate());
      } catch (iterError) {
        if (isImpossibleDateError(iterError)) {
          return {
            expression,
            mode,
            timeZone,
            fields: prep.value.parts,
            description: "",
            nextRun: null,
            nextRuns: [],
            isValid: false,
            error: "this date never occurs on the calendar (check day of month against month).",
            errorCode: "IMPOSSIBLE_DATE",
          };
        }
        break;
      }
    }

    const description = describeExpression(prep.value.expression);

    return {
      expression: prep.value.display,
      mode,
      timeZone,
      fields: prep.value.parts,
      description,
      nextRun: nextRuns[0] ?? null,
      nextRuns,
      isValid: true,
    };
  } catch (error) {
    if (isImpossibleDateError(error)) {
      return {
        expression,
        mode,
        timeZone,
        fields: prep.value.parts,
        description: "",
        nextRun: null,
        nextRuns: [],
        isValid: false,
        error: "this date never occurs on the calendar (check day of month against month).",
        errorCode: "IMPOSSIBLE_DATE",
      };
    }
    return {
      expression,
      mode,
      timeZone,
      fields: prep.value.parts,
      description: "",
      nextRun: null,
      nextRuns: [],
      isValid: false,
      error: error instanceof Error ? error.message.toLowerCase() : "invalid cron expression",
      errorCode: "PARSE_ERROR",
    };
  }
}

export function validateCron(
  expression: string,
  mode: CronMode,
  timeZone?: string,
): { valid: boolean; error?: string; errorCode?: CronErrorCode } {
  const res = parseCronExpression(expression, mode, { timeZone, count: 0 });
  return res.isValid
    ? { valid: true }
    : { valid: false, error: res.error, errorCode: res.errorCode };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatWallTime(h: number, m: number, s: number, includeSeconds: boolean): string {
  return includeSeconds ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(h)}:${pad2(m)}`;
}

/**
 * Inspect real offset transitions in [startUtcMs, endUtcMs] and determine how
 * cron-parser behaves on each transition (skipped, shifted, repeated, or ambiguous-once).
 */
export function analyzeClockChanges(
  expression: string,
  mode: CronMode,
  timeZone: string,
  startUtcMs: number,
  endUtcMs: number,
): { transitions: OffsetTransition[]; warnings: ClockChangeWarning[] } {
  const transitions = findOffsetTransitions(startUtcMs, endUtcMs, timeZone);
  if (transitions.length === 0) {
    return { transitions: [], warnings: [] };
  }

  const prep = prepareExpression(expression, mode);
  if (!prep.ok) {
    return { transitions, warnings: [] };
  }

  const includeSeconds = mode === "ncron";
  const warnings: ClockChangeWarning[] = [];

  for (const tr of transitions) {
    const absDeltaMs = Math.abs(tr.deltaMinutes) * 60_000;
    const beforeOff = formatOffset(tr.beforeOffsetMinutes);
    const afterOff = formatOffset(tr.afterOffsetMinutes);
    const deltaText = formatOffsetDelta(tr.deltaMinutes);

    // Start iterating from local 00:00:00 of the transition day (or 2h before transition if near midnight)
    // so cron-parser steps across the transition boundary the same way it does in normal iteration.
    const dayStartUtc = localWallToUtcMs(
      tr.afterLocal.year,
      tr.afterLocal.month,
      tr.afterLocal.day,
      0,
      0,
      0,
      timeZone,
    );
    const scanStartUtc = Math.min(dayStartUtc, tr.utcMs - 2 * 3600_000) - 1000;
    const scanEndUtc = tr.utcMs + absDeltaMs + 2 * 3600_000;

    // Collect actual runs emitted by cron-parser around the transition
    const actualRuns: Date[] = [];
    try {
      const it = CronExpressionParser.parse(prep.value.expression, {
        currentDate: new Date(scanStartUtc),
        endDate: new Date(scanEndUtc),
        tz: timeZone,
      });
      // Cap scan to avoid runaway on per-second schedules (e.g. * * * * * *)
      const scanCap = includeSeconds ? 8000 : 1000;
      for (let i = 0; i < scanCap; i++) {
        try {
          actualRuns.push(it.next().toDate());
        } catch {
          break;
        }
      }
    } catch {
      continue;
    }

    if (tr.direction === "forward") {
      // Synthetic UTC wall-clock window for the non-existent gap:
      // from (beforeLocal + 1s) up to (afterLocal), exclusive.
      const gapStartWallUtc =
        Date.UTC(
          tr.beforeLocal.year,
          tr.beforeLocal.month - 1,
          tr.beforeLocal.day,
          tr.beforeLocal.hour,
          tr.beforeLocal.minute,
          tr.beforeLocal.second,
        ) + 1000;
      const gapEndWallUtc = Date.UTC(
        tr.afterLocal.year,
        tr.afterLocal.month - 1,
        tr.afterLocal.day,
        tr.afterLocal.hour,
        tr.afterLocal.minute,
        tr.afterLocal.second,
      );

      if (gapEndWallUtc <= gapStartWallUtc) continue;

      // Find scheduled wall-clock times inside the skipped gap using cron-parser in UTC
      const expectedInGap: Date[] = [];
      let utcCheckExpr;
      try {
        utcCheckExpr = CronExpressionParser.parse(prep.value.expression, {
          currentDate: new Date(gapStartWallUtc - 1000),
          endDate: new Date(gapEndWallUtc - 1),
          tz: "UTC",
        });
        for (let i = 0; i < MAX_GAP_SAMPLE_CHECK; i++) {
          try {
            expectedInGap.push(utcCheckExpr.next().toDate());
          } catch {
            break;
          }
        }
      } catch {
        continue;
      }

      if (expectedInGap.length === 0) continue;

      // Check whether cron-parser shifted runs into a non-scheduled landing hour
      // (e.g. `30 2 * * *` in NY runs at `03:30 EDT` even though hour 3 is not in the schedule).
      const shiftedRuns: string[] = [];
      for (const run of actualRuns) {
        if (run.getTime() < tr.utcMs || run.getTime() >= tr.utcMs + absDeltaMs + 3600_000) continue;
        const lp = getLocalParts(run, timeZone);
        const asUtcWall = new Date(
          Date.UTC(lp.year, lp.month - 1, lp.day, lp.hour, lp.minute, lp.second),
        );
        if (!utcCheckExpr.includesDate(asUtcWall)) {
          shiftedRuns.push(formatWallTime(lp.hour, lp.minute, lp.second, includeSeconds));
        }
      }

      const expectedLabels = expectedInGap.map((d) =>
        formatWallTime(d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), includeSeconds),
      );

      if (shiftedRuns.length > 0) {
        const sample = expectedLabels.slice(0, 3);
        const shiftedSample = shiftedRuns.slice(0, 3);
        warnings.push({
          dayKey: tr.dayKey,
          transition: tr,
          kind: "shifted",
          sampleTimes: sample,
          shiftedToTimes: shiftedSample,
          totalAffected: shiftedRuns.length,
          summary: `clock jumps ${deltaText} (${beforeOff} to ${afterOff}): ${sample.join(", ")} does not exist, shifted to ${shiftedSample.join(", ")}.`,
        });
      } else {
        const sample = expectedLabels.slice(0, 3);
        const extra =
          expectedInGap.length > sample.length
            ? ` (+${expectedInGap.length - sample.length} more)`
            : "";
        warnings.push({
          dayKey: tr.dayKey,
          transition: tr,
          kind: "skipped",
          sampleTimes: sample,
          totalAffected: expectedInGap.length,
          summary: `clock jumps ${deltaText} (${beforeOff} to ${afterOff}): ${sample.join(", ")}${extra} skipped.`,
        });
      }
    } else {
      // Fall-back transition: repeated local window is [afterLocal .. afterLocal + |deltaMinutes|)
      // In real UTC time: first pass is [tr.utcMs - absDeltaMs, tr.utcMs),
      // second pass is [tr.utcMs, tr.utcMs + absDeltaMs).
      const windowStart = tr.utcMs - absDeltaMs;
      const windowEnd = tr.utcMs + absDeltaMs;

      const byWall = new Map<string, { label: string; offsets: string[] }>();
      for (const run of actualRuns) {
        const t = run.getTime();
        if (t < windowStart || t >= windowEnd) continue;
        const lp = getLocalParts(run, timeZone);
        const wallKey = `${lp.dateKey} ${lp.timeKey}`;
        const label = formatWallTime(lp.hour, lp.minute, lp.second, includeSeconds);
        const entry = byWall.get(wallKey);
        if (entry) {
          entry.offsets.push(lp.offsetLabel);
        } else {
          byWall.set(wallKey, { label, offsets: [lp.offsetLabel] });
        }
      }

      const repeatedLabels: string[] = [];
      const singleInAmbiguous: string[] = [];
      for (const entry of byWall.values()) {
        if (entry.offsets.length >= 2) {
          repeatedLabels.push(entry.label);
        } else {
          singleInAmbiguous.push(entry.label);
        }
      }

      if (repeatedLabels.length > 0) {
        const sample = repeatedLabels.slice(0, 3);
        const extra =
          repeatedLabels.length > sample.length
            ? ` (+${repeatedLabels.length - sample.length} more)`
            : "";
        warnings.push({
          dayKey: tr.dayKey,
          transition: tr,
          kind: "repeated",
          sampleTimes: sample,
          totalAffected: repeatedLabels.length,
          summary: `clock falls back ${deltaText} (${beforeOff} to ${afterOff}): ${sample.join(", ")}${extra} runs twice.`,
        });
      } else if (singleInAmbiguous.length > 0) {
        const sample = singleInAmbiguous.slice(0, 3);
        const extra =
          singleInAmbiguous.length > sample.length
            ? ` (+${singleInAmbiguous.length - sample.length} more)`
            : "";
        warnings.push({
          dayKey: tr.dayKey,
          transition: tr,
          kind: "ambiguous-once",
          sampleTimes: sample,
          totalAffected: singleInAmbiguous.length,
          summary: `clock falls back ${deltaText} (${beforeOff} to ${afterOff}): ${sample.join(", ")}${extra} occurs twice; runs once at ${beforeOff}.`,
        });
      }
    }
  }

  return { transitions, warnings };
}

/**
 * Compute the 5-week (35-day, Sun-Sat) calendar grid starting from the Sunday
 * of the week containing `nowDate` in `timeZone`.
 * Caps run enumeration at `maxRuns` (default 2000).
 */
export function computeCalendar(
  expression: string,
  mode: CronMode,
  timeZone: string,
  nowDate: Date = new Date(),
  maxRuns: number = MAX_CALENDAR_RUNS,
): CalendarResult | null {
  if (!isValidTimeZone(timeZone)) return null;
  const prep = prepareExpression(expression, mode);
  if (!prep.ok) return null;

  const todayParts = getLocalParts(nowDate, timeZone);
  const sunday = addCalendarDays(todayParts.year, todayParts.month, todayParts.day, -todayParts.weekday);

  const days: CalendarDay[] = [];
  const dayMap = new Map<string, CalendarDay>();

  for (let i = 0; i < 35; i++) {
    const d = addCalendarDays(sunday.year, sunday.month, sunday.day, i);
    const cell: CalendarDay = {
      dateKey: d.dateKey,
      year: d.year,
      month: d.month,
      day: d.day,
      weekday: d.weekday,
      isPast: d.dateKey < todayParts.dateKey,
      isToday: d.dateKey === todayParts.dateKey,
      isUncalculated: false,
      runs: [],
      transitions: [],
      warnings: [],
    };
    days.push(cell);
    dayMap.set(d.dateKey, cell);
  }

  const firstDay = days[0];
  const lastDay = days[days.length - 1];
  const nextAfterLast = addCalendarDays(lastDay.year, lastDay.month, lastDay.day, 1);

  const gridStartUtc = localWallToUtcMs(
    firstDay.year,
    firstDay.month,
    firstDay.day,
    0,
    0,
    0,
    timeZone,
  );
  const gridEndUtc =
    localWallToUtcMs(
      nextAfterLast.year,
      nextAfterLast.month,
      nextAfterLast.day,
      0,
      0,
      0,
      timeZone,
    ) - 1;

  // Compute runs from `nowDate` through the end of the 35th day
  let totalRuns = 0;
  let capped = false;
  let cappedAt: Date | null = null;

  try {
    const it = CronExpressionParser.parse(prep.value.expression, {
      currentDate: nowDate,
      endDate: new Date(gridEndUtc),
      tz: timeZone,
    });

    while (totalRuns < maxRuns) {
      let next: Date;
      try {
        next = it.next().toDate();
      } catch {
        break;
      }
      const lp = getLocalParts(next, timeZone);
      const bucket = dayMap.get(lp.dateKey);
      if (bucket) {
        bucket.runs.push(next);
      }
      totalRuns++;
      cappedAt = next;
    }

    if (totalRuns === maxRuns) {
      // Probe if at least one more run exists before gridEndUtc
      try {
        it.next();
        capped = true;
      } catch {
        capped = false;
      }
    }
  } catch {
    return null;
  }

  if (capped && cappedAt) {
    const cappedDayKey = getLocalParts(cappedAt, timeZone).dateKey;
    for (const day of days) {
      if (day.dateKey > cappedDayKey) {
        day.isUncalculated = true;
      }
    }
  } else {
    cappedAt = null;
  }

  // Detect all real offset transitions and clock-change warnings across the full 5-week grid
  const { transitions, warnings } = analyzeClockChanges(
    expression,
    mode,
    timeZone,
    gridStartUtc,
    gridEndUtc,
  );

  for (const tr of transitions) {
    const bucket = dayMap.get(tr.dayKey);
    if (bucket) bucket.transitions.push(tr);
  }
  for (const w of warnings) {
    const bucket = dayMap.get(w.dayKey);
    if (bucket) bucket.warnings.push(w);
  }

  return {
    timeZone,
    days,
    totalRuns,
    capped,
    maxRuns,
    cappedAt,
    transitions,
    warnings,
  };
}

/**
 * Common cron expression examples (20 standard, 5 ncron)
 */
export const CRON_EXAMPLES: ReadonlyArray<{ expression: string; description: string }> = [
  { expression: "* * * * *", description: "every minute" },
  { expression: "*/5 * * * *", description: "every 5 minutes" },
  { expression: "*/15 * * * *", description: "every 15 minutes" },
  { expression: "0 * * * *", description: "every hour" },
  { expression: "5 * * * *", description: "at minute 5 past every hour" },
  { expression: "0 */2 * * *", description: "every 2 hours" },
  { expression: "0 0 * * *", description: "every day at midnight" },
  { expression: "0 2 * * *", description: "every day at 02:00" },
  { expression: "0 9 * * *", description: "every day at 09:00" },
  { expression: "0 12 * * *", description: "every day at noon" },
  { expression: "0 9 * * MON-FRI", description: "weekdays at 09:00" },
  { expression: "0 9-17 * * 1-5", description: "every hour 09:00 to 17:00 on weekdays" },
  { expression: "30 21 * * MON", description: "every monday at 21:30" },
  { expression: "30 3 * * 6", description: "every saturday at 03:30" },
  { expression: "0 0 * * 0", description: "every sunday at midnight" },
  { expression: "0 0 * * 1,3,5", description: "monday, wednesday, friday at midnight" },
  { expression: "0 0 1 * *", description: "first day of every month at midnight" },
  { expression: "0 0 1,15 * *", description: "1st and 15th of every month at midnight" },
  { expression: "0 12 1 */2 *", description: "noon on the 1st of every other month" },
  { expression: "0 0 1 1 *", description: "january 1st at midnight" },
];

export const NCRON_EXAMPLES: ReadonlyArray<{ expression: string; description: string }> = [
  { expression: "0 * * * * *", description: "every minute at 0 seconds" },
  { expression: "30 */10 * * * *", description: "every 10 minutes at 30 seconds past" },
  { expression: "0 0 9-17 * * MON-FRI", description: "every hour 09:00 to 17:00 on weekdays" },
  { expression: "15 30 8 * * *", description: "daily at 08:30:15" },
  { expression: "0 0/5 9-17 * * MON-FRI", description: "every 5 minutes during work hours" },
];

/**
 * Field descriptions matching only what cron-parser accepts (no W).
 */
export const CRON_FIELD_DESCRIPTIONS: ReadonlyArray<{
  field: string;
  range: string;
  wildcards: string;
}> = [
  { field: "seconds (ncron)", range: "0-59", wildcards: "* , - / ?" },
  { field: "minute", range: "0-59", wildcards: "* , - / ?" },
  { field: "hour", range: "0-23", wildcards: "* , - / ?" },
  { field: "day of month", range: "1-31", wildcards: "* , - / ? L" },
  { field: "month", range: "1-12 or JAN-DEC", wildcards: "* , - / ?" },
  { field: "day of week", range: "0-6 or SUN-SAT (7 = SUN)", wildcards: "* , - / ? L #" },
];

/**
 * Special characters accepted by cron-parser (W is intentionally omitted).
 */
export const CRON_SPECIAL_CHARS: ReadonlyArray<{ char: string; meaning: string }> = [
  { char: "*", meaning: "any value" },
  { char: ",", meaning: "list of values" },
  { char: "-", meaning: "range of values" },
  { char: "/", meaning: "step interval" },
  { char: "?", meaning: "any value (alias for *)" },
  { char: "L", meaning: "last day of month or last weekday of month (e.g. 5L)" },
  { char: "#", meaning: "nth weekday of month (e.g. 5#3 for 3rd friday)" },
];
