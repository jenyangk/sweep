// Platform compatibility and conversion for:
// 1. GitHub Actions:
//    https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule
// 2. Cloudflare Workers Cron Triggers:
//    https://developers.cloudflare.com/workers/configuration/cron-triggers/
// 3. Kubernetes CronJob:
//    https://kubernetes.io/docs/concepts/workloads/controllers/cron-jobs/
// 4. AWS EventBridge (Scheduler & Rules):
//    https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-cron-expressions.html
//    https://docs.aws.amazon.com/scheduler/latest/UserGuide/schedule-types.html#cron-based

import { CronExpressionParser } from "cron-parser";
import type { CronMode } from "./cronHelpers.ts";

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

const DOW_NAMES = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;

function shiftStandardDowNum(n: number): number {
  return (n % 7) + 1;
}

/**
 * Convert a standard cron day-of-week field (0-6, 0=SUN, 7=SUN) to
 * 1-7 (1=SUN..7=SAT) used by Cloudflare Cron Triggers and AWS EventBridge.
 * Preserves 3-letter weekday abbreviations (SUN-SAT) and wildcards unchanged.
 */
export function shiftDowToOneBased(dow: string): { value: string; changed: boolean } {
  const trimmed = dow.trim();
  if (trimmed === "*" || trimmed === "?") {
    return { value: trimmed, changed: false };
  }

  const parts = trimmed.split(",").map((segment) => {
    const s = segment.trim();
    // Wildcard step: */2 (same day set on 0-6 and 1-7: Sun, Tue, Thu, Sat)
    if (/^\*\/\d+$/.test(s)) {
      return s;
    }
    // Nth weekday: e.g. 5#3 -> 6#3 (preserve named like FRI#3)
    const nthMatch = /^(\d+)#(\d+)$/.exec(s);
    if (nthMatch) {
      return `${shiftStandardDowNum(Number(nthMatch[1]))}#${nthMatch[2]}`;
    }
    // Last weekday: e.g. 5L -> 6L (preserve named like FRIL)
    const lastMatch = /^(\d+)L$/i.exec(s);
    if (lastMatch) {
      return `${shiftStandardDowNum(Number(lastMatch[1]))}L`;
    }
    // Numeric range with optional step: e.g. 1-5, 0-6, 5-7, 1-5/2
    const rangeMatch = /^(\d+)-(\d+)(\/(\d+))?$/.exec(s);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      const stepSuffix = rangeMatch[3] ?? "";
      if (a === 0 && (b === 6 || b === 7)) {
        return `1-7${stepSuffix}`;
      }
      if (b === 7 && a > 0 && a <= 6) {
        // Wrap-around ending at Sunday (7): use unambiguous 3-letter names if no step,
        // or expand explicitly if stepped.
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
    // Numeric start with step: e.g. 1/2 -> 2/2
    const startStepMatch = /^(\d+)\/(\d+)$/.exec(s);
    if (startStepMatch) {
      return `${shiftStandardDowNum(Number(startStepMatch[1]))}/${startStepMatch[2]}`;
    }
    // Single numeric day: 0 -> 1, 1 -> 2, ..., 6 -> 7, 7 -> 1
    if (/^\d+$/.test(s)) {
      return String(shiftStandardDowNum(Number(s)));
    }
    // Already uses names (MON, MON-FRI, FRI#3, etc.)
    return s;
  });

  const value = parts.join(",");
  return { value, changed: value !== trimmed };
}

function containsToken(fields: readonly string[], regex: RegExp): boolean {
  return fields.some((f) => regex.test(f));
}

function isWildcardDay(field: string): boolean {
  const t = field.trim();
  return t === "*" || t === "?";
}

/**
 * Checks whether a 5-field cron expression can fire more frequently than every 5 minutes.
 * Uses cron-parser to sample consecutive run intervals.
 */
function hasIntervalUnder5Minutes(fiveFieldExpr: string): boolean {
  try {
    const it = CronExpressionParser.parse(fiveFieldExpr, {
      currentDate: new Date("2026-01-01T00:00:00Z"),
      tz: "UTC",
    });
    let prev = it.next().getTime();
    for (let i = 0; i < 60; i++) {
      let curr: number;
      try {
        curr = it.next().getTime();
      } catch {
        break;
      }
      if (curr - prev < 5 * 60_000) {
        return true;
      }
      prev = curr;
    }
    return false;
  } catch {
    return false;
  }
}

function extractFiveFields(
  fields: readonly string[],
  mode: CronMode,
): { ok: true; five: [string, string, string, string, string]; droppedZeroSeconds: boolean } | { ok: false } {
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
  if (containsToken(five, /[LH#]/i)) {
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

  const hasQuestion = containsToken(five, /\?/);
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

  if (!droppedZeroSeconds && !hasQuestion) {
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
  if (hasQuestion) notes.push("replaced ? with *");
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
  if (containsToken(five, /H/i)) {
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
  const hasQuestion = containsToken(five, /\?/);
  const cleanDom = dom.replace(/\?/g, "*");
  const cleanDow = dow.replace(/\?/g, "*");
  const shiftedDow = shiftDowToOneBased(cleanDow);

  const convertedExpr = [min, hr, cleanDom, mo, shiftedDow.value].join(" ");
  const syntaxUnchanged = !droppedZeroSeconds && !hasQuestion && !shiftedDow.changed;

  const notes: string[] = [];
  if (droppedZeroSeconds) notes.push("dropped leading 0 seconds");
  if (hasQuestion) notes.push("replaced ? with *");
  if (shiftedDow.changed) notes.push("shifted day of week to 1=sun..7=sat");
  if (timeZone !== "UTC") notes.push(`runs strictly in UTC, not ${timeZone}`);

  if (syntaxUnchanged) {
    return {
      id: "cloudflare",
      name: "cloudflare cron triggers",
      acceptedAsIs: true,
      zone,
      converted: convertedExpr,
      reason:
        timeZone === "UTC"
          ? "accepted as is."
          : `syntax accepted as is, but cloudflare evaluates strictly in UTC (not ${timeZone}).`,
      docsUrl,
    };
  }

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
  if (containsToken(five, /[LH#]/i)) {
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

// AWS EventBridge docs:
// https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-cron-expressions.html
// https://docs.aws.amazon.com/scheduler/latest/UserGuide/schedule-types.html#cron-based
// - 6 fields: cron(minutes hours day-of-month month day-of-week year). No seconds.
// - Exactly one of day-of-month or day-of-week must be `?` (cannot restrict both, cannot put `*` in both).
// - Day-of-week numbers are 1=SUN..7=SAT (or SUN-SAT). Supports * , - / ? L #. No H.
// - Timezone: EventBridge Scheduler supports any IANA ScheduleExpressionTimezone (default UTC);
//   EventBridge Rules run in UTC only.
function convertAwsEventBridge(
  fields: readonly string[],
  mode: CronMode,
  timeZone: string,
): PlatformResult {
  const docsUrl = "https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-cron-expressions.html";
  const zone =
    timeZone === "UTC"
      ? "UTC (scheduler also supports any IANA zone)"
      : `scheduler: ScheduleExpressionTimezone=${timeZone}; rules: UTC only`;

  const extracted = extractFiveFields(fields, mode);
  if (!extracted.ok) {
    return {
      id: "aws",
      name: "aws eventbridge",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "no seconds field; 6th field in eventbridge is year.",
      docsUrl,
    };
  }

  const { five, droppedZeroSeconds } = extracted;
  if (containsToken(five, /H/i)) {
    return {
      id: "aws",
      name: "aws eventbridge",
      acceptedAsIs: false,
      zone,
      converted: null,
      reason: "hashed H syntax is not supported.",
      docsUrl,
    };
  }

  const [min, hr, dom, mo, dow] = five;
  const domWild = isWildcardDay(dom);
  const dowWild = isWildcardDay(dow);

  if (!domWild && !dowWild) {
    return {
      id: "aws",
      name: "aws eventbridge",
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
    name: "aws eventbridge",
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
): PlatformResult[] {
  return [
    convertGitHubActions(fields, mode, timeZone),
    convertCloudflare(fields, mode, timeZone),
    convertKubernetes(fields, mode, timeZone),
    convertAwsEventBridge(fields, mode, timeZone),
  ];
}
