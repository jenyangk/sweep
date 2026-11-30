// Platform compatibility and conversion for:
// 1. GitHub Actions:
//    https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
// 2. Cloudflare Workers Cron Triggers:
//    https://developers.cloudflare.com/workers/configuration/cron-triggers/
// 3. Kubernetes CronJob:
//    https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/
// 4. AWS EventBridge Scheduler:
//    https://docs.aws.amazon.com/scheduler/latest/UserGuide/schedule-types.html#cron-based

import { CronExpressionParser } from "cron-parser";
import type { CronMode } from "./cronHelpers.ts";
import {
  findOffsetTransitions,
  formatOffset,
  getTimeZoneOffsetMinutes,
} from "@muniee/ui/time";

export type PlatformId = "github" | "cloudflare" | "kubernetes" | "aws";

export interface PlatformResult {
  id: PlatformId;
  name: string;
  acceptedAsIs: boolean;
  zone: string;
  converted: string | null;
  reason: string;
  docsUrl: string;
}

export interface EvaluatePlatformsOptions {
  referenceDate?: Date;
}

const DOW_NAMES = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;

const MONTH_NAME_RE = /\b(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\b/gi;
const DOW_NAME_RE = /\b(?:SUN|MON|TUE|WED|THU|FRI|SAT)\b/gi;
// Also strip 3-letter weekday names when directly followed by L or # (e.g. FRIL, THU#2)
const DOW_NAME_ATTACHED_RE = /(?:SUN|MON|TUE|WED|THU|FRI|SAT)(?=[L#]|$|\b|[^A-Za-z])/gi;

type FiveFields = readonly [string, string, string, string, string];

/**
 * Strip valid 3-letter month aliases from month field and weekday aliases from
 * day-of-week field before inspecting operator characters (L, #, H, ?), so names
 * like THU (contains H) and JUL (contains L) are never misread as operators.
 */
function stripAliasesForField(field: string, index: 0 | 1 | 2 | 3 | 4): string {
  if (index === 3) {
    return field.replace(MONTH_NAME_RE, "");
  }
  if (index === 4) {
    return field.replace(DOW_NAME_ATTACHED_RE, "").replace(DOW_NAME_RE, "");
  }
  return field;
}

function detectOperators(five: FiveFields): {
  hasL: boolean;
  hasHash: boolean;
  hasH: boolean;
  hasQuestion: boolean;
} {
  let hasL = false;
  let hasHash = false;
  let hasH = false;
  let hasQuestion = false;

  for (let i = 0; i < 5; i++) {
    const stripped = stripAliasesForField(five[i], i as 0 | 1 | 2 | 3 | 4);
    if (/L/i.test(stripped)) hasL = true;
    if (stripped.includes("#")) hasHash = true;
    if (/H/i.test(stripped)) hasH = true;
    if (stripped.includes("?")) hasQuestion = true;
  }

  return { hasL, hasHash, hasH, hasQuestion };
}

function shiftStandardDowNum(n: number): number {
  return (n % 7) + 1;
}

/**
 * Convert a standard cron day-of-week field (0-6, 0=SUN, 7=SUN) to
 * 1-7 (1=SUN..7=SAT) used by Cloudflare Cron Triggers and AWS EventBridge Scheduler.
 * Preserves 3-letter weekday abbreviations (SUN-SAT) and wildcards unchanged.
 */
export function shiftDowToOneBased(dow: string): { value: string; changed: boolean } {
  const trimmed = dow.trim();
  if (trimmed === "*" || trimmed === "?") {
    return { value: trimmed, changed: false };
  }

  const parts = trimmed.split(",").map((segment) => {
    const s = segment.trim();
    if (/^\*\/\d+$/.test(s)) {
      return s;
    }
    const nthMatch = /^(\d+)#(\d+)$/.exec(s);
    if (nthMatch) {
      return `${shiftStandardDowNum(Number(nthMatch[1]))}#${nthMatch[2]}`;
    }
    const lastMatch = /^(\d+)L$/i.exec(s);
    if (lastMatch) {
      return `${shiftStandardDowNum(Number(lastMatch[1]))}L`;
    }
    const rangeMatch = /^(\d+)-(\d+)(\/(\d+))?$/.exec(s);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      const stepSuffix = rangeMatch[3] ?? "";
      if (a === 0 && (b === 6 || b === 7)) {
        return `1-7${stepSuffix}`;
      }
      if (b === 7 && a > 0 && a <= 6) {
        if (!stepSuffix) {
          return `${DOW_NAMES[a]}-SUN`;
        }
        const step = Number(rangeMatch[4]);
        const vals: number[] = [];
        for (let v = a; v <= 7; v += step) {
          vals.push(shiftStandardDowNum(v));
        }
        return vals.join(",");
      }
      return `${shiftStandardDowNum(a)}-${shiftStandardDowNum(b)}${stepSuffix}`;
    }
    const startStepMatch = /^(\d+)\/(\d+)$/.exec(s);
    if (startStepMatch) {
      return `${shiftStandardDowNum(Number(startStepMatch[1]))}/${startStepMatch[2]}`;
    }
    if (/^\d+$/.test(s)) {
      return String(shiftStandardDowNum(Number(s)));
    }
    return s;
  });

  const value = parts.join(",");
  return { value, changed: value !== trimmed };
}

function isWildcardField(field: string): boolean {
  const t = field.trim();
  return t === "*" || t === "?";
}

const MAX_DAYS_IN_MONTH: Record<number, number> = {
  1: 31,
  2: 29,
  3: 31,
  4: 30,
  5: 31,
  6: 30,
  7: 31,
  8: 31,
  9: 30,
  10: 31,
  11: 30,
  12: 31,
};

/**
 * Determine purely from parsed cron field values whether the schedule can match
 * two consecutive calendar days (used to decide whether 23:xx -> 00:yy across
 * midnight can happen).
 */
function canMatchConsecutiveDays(parsed: ReturnType<typeof CronExpressionParser.parse>): boolean {
  const { dayOfMonth, month, dayOfWeek } = parsed.fields;
  const months = new Set(month.values as number[]);
  if (months.size === 0) return false;

  const domWild = dayOfMonth.isWildcard;
  const dowWild = dayOfWeek.isWildcard;

  if (domWild && dowWild) return true;

  // Check if dayOfMonth matches two consecutive days
  const domNums = new Set(
    (dayOfMonth.values as Array<number | string>).filter((v): v is number => typeof v === "number"),
  );
  const domHasLast = dayOfMonth.hasLastChar;

  const domMatchesConsecutive = (): boolean => {
    for (const m of months) {
      const maxDay = MAX_DAYS_IN_MONTH[m] ?? 31;
      const daysInM = new Set<number>();
      for (const d of domNums) {
        if (d <= maxDay) daysInM.add(d);
      }
      if (domHasLast) {
        daysInM.add(maxDay);
        if (m === 2) daysInM.add(28);
      }
      for (const d of daysInM) {
        if (daysInM.has(d + 1)) return true;
      }
      // Month boundary: last day of month m followed by day 1 of next month
      const nextMonth = (m % 12) + 1;
      if (months.has(nextMonth) && domNums.has(1)) {
        const hasLastOfM =
          domHasLast || daysInM.has(maxDay) || (m === 2 && daysInM.has(28));
        if (hasLastOfM) return true;
      }
    }
    return false;
  };

  // Check if dayOfWeek matches two consecutive weekdays
  const dowNums = new Set(
    (dayOfWeek.values as Array<number | string>)
      .map((v) => (typeof v === "number" ? v % 7 : parseInt(String(v), 10) % 7))
      .filter((n) => Number.isFinite(n)),
  );
  const dowMatchesConsecutive = (): boolean => {
    for (const w of dowNums) {
      if (dowNums.has((w + 1) % 7)) return true;
    }
    return false;
  };

  if (!domWild && dowWild) return domMatchesConsecutive();
  if (domWild && !dowWild) return dowMatchesConsecutive();

  // Both restricted: standard cron uses OR (either dom or dow matches).
  // Any non-empty dom + non-empty dow can land on adjacent dates across years.
  return domNums.size > 0 || domHasLast || dowNums.size > 0;
}

/**
 * Determine purely from parsed field values (without sampling runs) whether a
 * 5-field cron expression can ever fire less than 5 minutes apart.
 */
export function hasIntervalUnder5Minutes(fiveFieldExpr: string): boolean {
  let parsed: ReturnType<typeof CronExpressionParser.parse>;
  try {
    parsed = CronExpressionParser.parse(fiveFieldExpr, { tz: "UTC" });
  } catch {
    return false;
  }

  const minutes = [...(parsed.fields.minute.values as number[])].sort((a, b) => a - b);
  const hours = [...(parsed.fields.hour.values as number[])].sort((a, b) => a - b);

  if (minutes.length === 0 || hours.length === 0) return false;

  // 1. Check intra-hour minute gaps
  for (let i = 1; i < minutes.length; i++) {
    if (minutes[i] - minutes[i - 1] < 5) {
      return true;
    }
  }

  // 2. Check across-hour boundary gap: maxMin of hour h -> minMin of hour h+1
  const wrapGap = 60 - minutes[minutes.length - 1] + minutes[0];
  if (wrapGap >= 5) return false;

  // Does the hour field have two adjacent hours within the same day (h and h+1)?
  for (let i = 1; i < hours.length; i++) {
    if (hours[i] - hours[i - 1] === 1) {
      return true;
    }
  }

  // Does the hour field span midnight (23 and 0) on consecutive matching days?
  if (hours[0] === 0 && hours[hours.length - 1] === 23) {
    return canMatchConsecutiveDays(parsed);
  }

  return false;
}

/**
 * Attempt to shift a cron hour field by -offsetHours (converting local hours to UTC)
 * strictly without crossing midnight or wrapping any range.
 */
function shiftHourFieldToUtc(
  hourField: string,
  offsetHours: number,
  dateFieldsAreAllWildcard: boolean,
): { ok: true; value: string; changed: boolean } | { ok: false; reason: string } {
  const trimmed = hourField.trim();
  if (offsetHours === 0) {
    return { ok: true, value: trimmed, changed: false };
  }

  if (trimmed === "*" || trimmed === "?") {
    if (dateFieldsAreAllWildcard) {
      return { ok: true, value: "*", changed: false };
    }
    return {
      ok: false,
      reason: "shifting every hour across a non-UTC offset crosses day boundaries",
    };
  }

  const segments = trimmed.split(",");
  const converted: string[] = [];

  for (const rawSeg of segments) {
    const seg = rawSeg.trim();

    // Single numeric hour: e.g. 9
    if (/^\d+$/.test(seg)) {
      const h = Number(seg);
      const u = h - offsetHours;
      if (u < 0 || u > 23) {
        return { ok: false, reason: "shifting hours to UTC crosses midnight" };
      }
      converted.push(String(u));
      continue;
    }

    // Explicit range with optional step: e.g. 9-15 or 8-16/2
    const rangeMatch = /^(\d+)-(\d+)(\/(\d+))?$/.exec(seg);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      const stepSuffix = rangeMatch[3] ?? "";
      if (a > b) {
        return { ok: false, reason: "wrapped hour range cannot be shifted without crossing midnight" };
      }
      const ua = a - offsetHours;
      const ub = b - offsetHours;
      if (ua < 0 || ua > 23 || ub < 0 || ub > 23) {
        return { ok: false, reason: "shifting hour range to UTC crosses midnight" };
      }
      converted.push(`${ua}-${ub}${stepSuffix}`);
      continue;
    }

    // Any other form (e.g. */2, 4/3) spans through 23 and cannot shift without wrapping
    return { ok: false, reason: "stepped hour expression crosses midnight when shifted to UTC" };
  }

  const value = converted.join(",");
  return { ok: true, value, changed: value !== trimmed };
}

function extractFiveFields(
  fields: readonly string[],
  mode: CronMode,
): { ok: true; five: FiveFields; droppedZeroSeconds: boolean } | { ok: false } {
  if (mode === "standard" && fields.length === 5) {
    return {
      ok: true,
      five: [fields[0], fields[1], fields[2], fields[3], fields[4]],
      droppedZeroSeconds: false,
    };
  }
  if (mode === "ncron" && fields.length === 6) {
    if (fields[0] === "0") {
      return {
        ok: true,
        five: [fields[1], fields[2], fields[3], fields[4], fields[5]],
        droppedZeroSeconds: true,
      };
    }
    return { ok: false };
  }
  return { ok: false };
}

// GitHub Actions docs:
// https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
// - 5-field POSIX cron: minute, hour, day-of-month, month (1-12 or JAN-DEC), day-of-week (0-6 or SUN-SAT).
// - Supported operators: * , - /
// - Shortest interval: once every 5 minutes.
// - Timezone: defaults to UTC; optional `timezone: '<IANA>'` supported in schedule block.
function convertGitHubActions(
  fields: readonly string[],
  mode: CronMode,
  timeZone: string,
): PlatformResult {
  const docsUrl =
    "https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule";
  const zone =
    timeZone === "UTC"
      ? "UTC (default)"
      : `UTC by default; supports timezone: '${timeZone}'`;

  const extracted = extractFiveFields(fields, mode);
  if (!extracted.ok) {
    return {
      id: "github",
      name: "github actions",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "5-field cron only; non-zero seconds are not supported.",
      docsUrl,
    };
  }

  const { five, droppedZeroSeconds } = extracted;
  const ops = detectOperators(five);
  if (ops.hasL || ops.hasHash || ops.hasH) {
    return {
      id: "github",
      name: "github actions",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "supports only * , - / operators (no L, #, or H).",
      docsUrl,
    };
  }

  const normalizedFive = five.map((f) => f.replace(/\?/g, "*"));
  const expr = normalizedFive.join(" ");

  if (hasIntervalUnder5Minutes(expr)) {
    return {
      id: "github",
      name: "github actions",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "shortest schedule interval is once every 5 minutes.",
      docsUrl,
    };
  }

  const yamlForm =
    timeZone === "UTC" ? expr : `cron: '${expr}'\ntimezone: '${timeZone}'`;

  if (!droppedZeroSeconds && !ops.hasQuestion) {
    return {
      id: "github",
      name: "github actions",
      acceptedAsIs: true,
      zone,
      converted: yamlForm,
      reason:
        timeZone === "UTC"
          ? "accepted as is."
          : `syntax accepted as is; add timezone: '${timeZone}' in workflow yaml.`,
      docsUrl,
    };
  }

  const notes: string[] = [];
  if (droppedZeroSeconds) notes.push("dropped leading 0 seconds");
  if (ops.hasQuestion) notes.push("replaced ? with *");
  return {
    id: "github",
    name: "github actions",
    acceptedAsIs: false,
    zone,
    converted: yamlForm,
    reason: `${notes.join("; ")}.`,
    docsUrl,
  };
}

// Cloudflare Workers Cron Triggers docs:
// https://developers.cloudflare.com/workers/configuration/cron-triggers/
// - 5 fields evaluated strictly in UTC (no timezone setting).
// - Supports * , - /, L (DOM & DOW), # (DOW), JAN-DEC, SUN-SAT.
// - Day-of-week numbers are 1=SUN..7=SAT (differs from standard 0=SUN..6=SAT).
function convertCloudflare(
  fields: readonly string[],
  mode: CronMode,
  timeZone: string,
  referenceDate: Date,
): PlatformResult {
  const docsUrl = "https://developers.cloudflare.com/workers/configuration/cron-triggers/";
  const zone = "UTC only";

  const extracted = extractFiveFields(fields, mode);
  if (!extracted.ok) {
    return {
      id: "cloudflare",
      name: "cloudflare cron triggers",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "5-field cron only; non-zero seconds are not supported.",
      docsUrl,
    };
  }

  const { five, droppedZeroSeconds } = extracted;
  const ops = detectOperators(five);
  if (ops.hasH) {
    return {
      id: "cloudflare",
      name: "cloudflare cron triggers",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "hashed H syntax is not supported.",
      docsUrl,
    };
  }

  const [min, hr, dom, mo, dow] = five;
  const cleanDom = dom.replace(/\?/g, "*");
  const cleanDow = dow.replace(/\?/g, "*");
  const shiftedDow = shiftDowToOneBased(cleanDow);

  let targetHr = hr;
  let hoursConverted = false;
  let offsetNote: string | null = null;

  if (timeZone !== "UTC") {
    const refMs = referenceDate.getTime();
    const transitionsNextYear = findOffsetTransitions(
      refMs,
      refMs + 366 * 86_400_000,
      timeZone,
    );
    if (transitionsNextYear.length > 0) {
      return {
        id: "cloudflare",
        name: "cloudflare cron triggers",
        acceptedAsIs: false,
        zone,
        converted: null,
        reason: `cloudflare runs strictly in UTC; ${timeZone} changes UTC offset in the next 12 months, so no fixed UTC expression matches year-round.`,
        docsUrl,
      };
    }

    const offsetMinutes = getTimeZoneOffsetMinutes(refMs, timeZone);
    if (offsetMinutes % 60 !== 0) {
      return {
        id: "cloudflare",
        name: "cloudflare cron triggers",
        acceptedAsIs: false,
        zone,
        converted: null,
        reason: `cloudflare runs strictly in UTC; ${timeZone} (${formatOffset(offsetMinutes)}) is not a whole-hour offset.`,
        docsUrl,
      };
    }

    const offsetHours = offsetMinutes / 60;
    const allDateFieldsWildcard =
      isWildcardField(cleanDom) && isWildcardField(mo) && isWildcardField(cleanDow);
    const shiftedHr = shiftHourFieldToUtc(hr, offsetHours, allDateFieldsWildcard);
    if (!shiftedHr.ok) {
      return {
        id: "cloudflare",
        name: "cloudflare cron triggers",
        acceptedAsIs: false,
        zone,
        converted: null,
        reason: `cloudflare runs strictly in UTC; ${shiftedHr.reason} for ${timeZone} (${formatOffset(offsetMinutes)}).`,
        docsUrl,
      };
    }
    targetHr = shiftedHr.value;
    hoursConverted = shiftedHr.changed;
    if (hoursConverted) {
      offsetNote = `converted hours from ${timeZone} (${formatOffset(offsetMinutes)}) to UTC`;
    }
  }

  const convertedExpr = [min, targetHr, cleanDom, mo, shiftedDow.value].join(" ");
  const unchanged =
    !droppedZeroSeconds && !ops.hasQuestion && !shiftedDow.changed && !hoursConverted;

  if (unchanged) {
    return {
      id: "cloudflare",
      name: "cloudflare cron triggers",
      acceptedAsIs: true,
      zone,
      converted: convertedExpr,
      reason: "accepted as is.",
      docsUrl,
    };
  }

  const notes: string[] = [];
  if (droppedZeroSeconds) notes.push("dropped leading 0 seconds");
  if (ops.hasQuestion) notes.push("replaced ? with *");
  if (offsetNote) notes.push(offsetNote);
  if (shiftedDow.changed) notes.push("shifted day of week to 1=sun..7=sat");

  return {
    id: "cloudflare",
    name: "cloudflare cron triggers",
    acceptedAsIs: false,
    zone,
    converted: convertedExpr,
    reason: `${notes.join("; ")}.`,
    docsUrl,
  };
}

// Kubernetes CronJob docs:
// https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/
// - 5 fields: minute, hour, day-of-month, month (1-12 or JAN-DEC), day-of-week (0-6 or SUN-SAT, 0=SUN).
// - Supported operators: * , - / ? (no L, #, or H).
// - Timezone: .spec.timeZone accepts any IANA zone (stable since v1.27);
//   omitted uses kube-controller-manager's local timezone (typically UTC).
function convertKubernetes(
  fields: readonly string[],
  mode: CronMode,
  timeZone: string,
): PlatformResult {
  const docsUrl = "https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/";
  const zone =
    timeZone === "UTC"
      ? 'controller-manager local time (usually UTC); set .spec.timeZone: "Etc/UTC"'
      : `set .spec.timeZone: "${timeZone}" (k8s 1.27+)`;

  const extracted = extractFiveFields(fields, mode);
  if (!extracted.ok) {
    return {
      id: "kubernetes",
      name: "kubernetes cronjob",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "5-field cron only; non-zero seconds are not supported.",
      docsUrl,
    };
  }

  const { five, droppedZeroSeconds } = extracted;
  const ops = detectOperators(five);
  if (ops.hasL || ops.hasHash || ops.hasH) {
    return {
      id: "kubernetes",
      name: "kubernetes cronjob",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "supports * , - / ? only (no L, #, or H).",
      docsUrl,
    };
  }

  const expr = five.join(" ");
  const manifestSnippet =
    timeZone === "UTC" ? expr : `schedule: "${expr}"\ntimeZone: "${timeZone}"`;

  if (!droppedZeroSeconds) {
    return {
      id: "kubernetes",
      name: "kubernetes cronjob",
      acceptedAsIs: true,
      zone,
      converted: manifestSnippet,
      reason:
        timeZone === "UTC"
          ? "accepted as is."
          : `syntax accepted as is; set .spec.timeZone to "${timeZone}".`,
      docsUrl,
    };
  }

  return {
    id: "kubernetes",
    name: "kubernetes cronjob",
    acceptedAsIs: false,
    zone,
    converted: manifestSnippet,
    reason: "dropped leading 0 seconds for 5-field schedule.",
    docsUrl,
  };
}

// AWS EventBridge Scheduler docs:
// https://docs.aws.amazon.com/scheduler/latest/UserGuide/schedule-types.html#cron-based
// - 6 fields: cron(minutes hours day-of-month month day-of-week year). No seconds.
// - Exactly one of day-of-month or day-of-week must be `?` (cannot restrict both, cannot put `*` in both).
// - Day-of-month supports , - * ? / L W.
// - Day-of-week numbers are 1=SUN..7=SAT (or SUN-SAT); supports , - * ? L # (at most one # expression).
// - No H operator.
// - Timezone: supports any IANA timezone via ScheduleExpressionTimezone (defaults to UTC).
function convertAwsEventBridge(
  fields: readonly string[],
  mode: CronMode,
  timeZone: string,
): PlatformResult {
  const docsUrl =
    "https://docs.aws.amazon.com/scheduler/latest/UserGuide/schedule-types.html#cron-based";
  const zone =
    timeZone === "UTC"
      ? "any IANA timezone (default UTC)"
      : `set ScheduleExpressionTimezone to ${timeZone} (default UTC)`;

  const extracted = extractFiveFields(fields, mode);
  if (!extracted.ok) {
    return {
      id: "aws",
      name: "aws eventbridge scheduler",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "no seconds field; 6th field in eventbridge scheduler is year.",
      docsUrl,
    };
  }

  const { five, droppedZeroSeconds } = extracted;
  const ops = detectOperators(five);
  if (ops.hasH) {
    return {
      id: "aws",
      name: "aws eventbridge scheduler",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "hashed H syntax is not supported.",
      docsUrl,
    };
  }

  const [min, hr, dom, mo, dow] = five;
  const hashCount = (dow.match(/#/g) ?? []).length;
  if (hashCount > 1) {
    return {
      id: "aws",
      name: "aws eventbridge scheduler",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "allows only one # expression in day of week.",
      docsUrl,
    };
  }

  const domWild = isWildcardField(dom);
  const dowWild = isWildcardField(dow);

  if (!domWild && !dowWild) {
    return {
      id: "aws",
      name: "aws eventbridge scheduler",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "requires ? in either day of month or day of week (cannot restrict both).",
      docsUrl,
    };
  }

  let awsDom: string;
  let awsDow: string;
  let dowShifted = false;

  if (domWild && dowWild) {
    awsDom = "*";
    awsDow = "?";
  } else if (!domWild && dowWild) {
    awsDom = dom;
    awsDow = "?";
  } else {
    awsDom = "?";
    const shifted = shiftDowToOneBased(dow);
    awsDow = shifted.value;
    dowShifted = shifted.changed;
  }

  const converted = `cron(${min} ${hr} ${awsDom} ${mo} ${awsDow} *)`;
  const notes = ["wrapped in cron(...) with * year and ? day wildcard"];
  if (droppedZeroSeconds) notes.push("dropped leading 0 seconds");
  if (dowShifted) notes.push("shifted day of week to 1=sun..7=sat");

  return {
    id: "aws",
    name: "aws eventbridge scheduler",
    acceptedAsIs: false,
    zone,
    converted,
    reason: `${notes.join("; ")}.`,
    docsUrl,
  };
}

export function evaluatePlatforms(
  fields: readonly string[],
  mode: CronMode,
  timeZone: string,
  options: EvaluatePlatformsOptions = {},
): PlatformResult[] {
  const referenceDate = options.referenceDate ?? new Date();
  return [
    convertGitHubActions(fields, mode, timeZone),
    convertCloudflare(fields, mode, timeZone, referenceDate),
    convertKubernetes(fields, mode, timeZone),
    convertAwsEventBridge(fields, mode, timeZone),
  ];
}
