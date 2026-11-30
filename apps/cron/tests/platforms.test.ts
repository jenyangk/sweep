import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  evaluatePlatforms,
  hasIntervalUnder5Minutes,
  shiftDowToOneBased,
} from "../src/lib/platforms.ts";

const REF_DATE = new Date("2026-06-15T00:00:00Z");

function byId(fields: string[], mode: "standard" | "ncron", tz: string) {
  const list = evaluatePlatforms(fields, mode, tz, { referenceDate: REF_DATE });
  return Object.fromEntries(list.map((p) => [p.id, p]));
}

describe("platform conversions", () => {
  it("shifts standard 0-6/7 day-of-week values to 1-7 while preserving names", () => {
    assert.deepEqual(shiftDowToOneBased("0"), { value: "1", changed: true });
    assert.deepEqual(shiftDowToOneBased("7"), { value: "1", changed: true });
    assert.deepEqual(shiftDowToOneBased("1-5"), { value: "2-6", changed: true });
    assert.deepEqual(shiftDowToOneBased("5-7"), { value: "FRI-SUN", changed: true });
    assert.deepEqual(shiftDowToOneBased("5L"), { value: "6L", changed: true });
    assert.deepEqual(shiftDowToOneBased("5#3"), { value: "6#3", changed: true });
    assert.deepEqual(shiftDowToOneBased("MON-FRI"), { value: "MON-FRI", changed: false });
    assert.deepEqual(shiftDowToOneBased("*"), { value: "*", changed: false });
  });

  it("never misreads month or weekday names (such as THU or JUL) as L/H operators in either case, alone, in ranges, or in lists", () => {
    const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const weekdays = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

    for (const m of months) {
      for (const variant of [m, m.toLowerCase()]) {
        // Alone
        const alone = byId(["0", "9", "1", variant, "*"], "standard", "UTC");
        assert.equal(alone.github.acceptedAsIs, true, `github month ${variant}`);
        assert.equal(alone.cloudflare.acceptedAsIs, true, `cloudflare month ${variant}`);
        assert.equal(alone.kubernetes.acceptedAsIs, true, `k8s month ${variant}`);
        assert.equal(alone.aws.converted, `cron(0 9 1 ${variant} ? *)`, `aws month ${variant}`);
      }
    }

    // Month ranges & lists (including JUL)
    for (const moExpr of ["JAN-JUL", "jan-jul", "JUL-DEC", "jul-dec", "JAN,JUL,DEC", "jan,jul,dec"]) {
      const res = byId(["0", "9", "1", moExpr, "*"], "standard", "UTC");
      assert.equal(res.github.acceptedAsIs, true, `github month ${moExpr}`);
      assert.equal(res.cloudflare.acceptedAsIs, true, `cloudflare month ${moExpr}`);
      assert.equal(res.kubernetes.acceptedAsIs, true, `k8s month ${moExpr}`);
      assert.equal(res.aws.converted, `cron(0 9 1 ${moExpr} ? *)`, `aws month ${moExpr}`);
    }

    for (const d of weekdays) {
      for (const variant of [d, d.toLowerCase()]) {
        // Alone
        const alone = byId(["0", "9", "*", "*", variant], "standard", "UTC");
        assert.equal(alone.github.acceptedAsIs, true, `github dow ${variant}`);
        assert.equal(alone.cloudflare.acceptedAsIs, true, `cloudflare dow ${variant}`);
        assert.equal(alone.kubernetes.acceptedAsIs, true, `k8s dow ${variant}`);
        assert.equal(alone.aws.converted, `cron(0 9 ? * ${variant} *)`, `aws dow ${variant}`);
      }
    }

    // Weekday ranges & lists (including THU)
    for (const dowExpr of ["MON-THU", "mon-thu", "THU-SAT", "thu-sat", "TUE,THU,SAT", "tue,thu,sat"]) {
      const res = byId(["0", "9", "*", "*", dowExpr], "standard", "UTC");
      assert.equal(res.github.acceptedAsIs, true, `github dow ${dowExpr}`);
      assert.equal(res.cloudflare.acceptedAsIs, true, `cloudflare dow ${dowExpr}`);
      assert.equal(res.kubernetes.acceptedAsIs, true, `k8s dow ${dowExpr}`);
      assert.equal(res.aws.converted, `cron(0 9 ? * ${dowExpr} *)`, `aws dow ${dowExpr}`);
    }

    // Real L and # attached to names are still properly detected
    const thuNth = byId(["0", "9", "*", "*", "THU#2"], "standard", "UTC");
    assert.equal(thuNth.github.converted, null);
    assert.equal(thuNth.kubernetes.converted, null);
    assert.equal(thuNth.cloudflare.acceptedAsIs, true);
    assert.equal(thuNth.aws.converted, "cron(0 9 ? * THU#2 *)");

    const friLast = byId(["0", "9", "*", "*", "friL"], "standard", "UTC");
    assert.equal(friLast.github.converted, null);
    assert.equal(friLast.kubernetes.converted, null);
    assert.equal(friLast.cloudflare.acceptedAsIs, true);
    assert.equal(friLast.aws.converted, "cron(0 9 ? * friL *)");
  });

  it("handles a standard daily schedule (0 9 * * *) in UTC and America/Edmonton", () => {
    const utc = byId(["0", "9", "*", "*", "*"], "standard", "UTC");
    assert.equal(utc.github.acceptedAsIs, true);
    assert.equal(utc.github.converted, "0 9 * * *");
    assert.equal(utc.cloudflare.acceptedAsIs, true);
    assert.equal(utc.cloudflare.converted, "0 9 * * *");
    assert.equal(utc.kubernetes.acceptedAsIs, true);
    assert.equal(utc.kubernetes.converted, "0 9 * * *");
    assert.equal(utc.aws.acceptedAsIs, false);
    assert.equal(utc.aws.converted, "cron(0 9 * * ? *)");

    const edm = byId(["0", "9", "*", "*", "*"], "standard", "America/Edmonton");
    assert.equal(edm.github.acceptedAsIs, true);
    assert.equal(edm.github.converted, "cron: '0 9 * * *'\ntimezone: 'America/Edmonton'");
    // In tzdata 2026+, America/Edmonton is permanent UTC-6 (no transitions in next 12 months):
    // 09:00 UTC-6 converts cleanly to 15:00 UTC.
    assert.equal(edm.cloudflare.acceptedAsIs, false);
    assert.equal(edm.cloudflare.converted, "0 15 * * *");
    assert.match(edm.cloudflare.reason, /America\/Edmonton/);
    assert.equal(edm.kubernetes.acceptedAsIs, true);
    assert.equal(edm.kubernetes.converted, 'schedule: "0 9 * * *"\ntimeZone: "America/Edmonton"');
    assert.equal(edm.aws.converted, "cron(0 9 * * ? *)");
    assert.doesNotMatch(edm.aws.zone, /rules/i);
  });

  it("handles Cloudflare UTC conversion strictly: converts exact whole-hour non-DST zones and refuses DST, non-whole-hour, or wrapping hours", () => {
    // Zone with DST transitions in the coming 12 months (America/New_York) -> no copyable form, never accepted
    const nyRange = byId(["0", "9-17", "*", "*", "1-5"], "standard", "America/New_York");
    assert.equal(nyRange.cloudflare.acceptedAsIs, false);
    assert.equal(nyRange.cloudflare.converted, null);
    assert.match(nyRange.cloudflare.reason, /12 months/);

    // America/Edmonton (permanent UTC-6 in 2026+): 9-17 shifts cleanly to 15-23, while 9-18 wraps past midnight
    const edmRangeOk = byId(["0", "9-17", "*", "*", "1-5"], "standard", "America/Edmonton");
    assert.equal(edmRangeOk.cloudflare.acceptedAsIs, false);
    assert.equal(edmRangeOk.cloudflare.converted, "0 15-23 * * 2-6");

    const edmRangeWrap = byId(["0", "9-18", "*", "*", "1-5"], "standard", "America/Edmonton");
    assert.equal(edmRangeWrap.cloudflare.acceptedAsIs, false);
    assert.equal(edmRangeWrap.cloudflare.converted, null);
    assert.match(edmRangeWrap.cloudflare.reason, /midnight/);

    // Half-hour offset (Asia/Kolkata UTC+5:30) -> no copyable form
    const kolkata = byId(["0", "9", "*", "*", "*"], "standard", "Asia/Kolkata");
    assert.equal(kolkata.cloudflare.acceptedAsIs, false);
    assert.equal(kolkata.cloudflare.converted, null);
    assert.match(kolkata.cloudflare.reason, /whole-hour/);

    // Permanent whole-hour offset without wrap: America/Phoenix (UTC-7, no DST)
    const phxSingle = byId(["0", "9", "*", "*", "*"], "standard", "America/Phoenix");
    assert.equal(phxSingle.cloudflare.acceptedAsIs, false);
    assert.equal(phxSingle.cloudflare.converted, "0 16 * * *");
    assert.match(phxSingle.cloudflare.reason, /America\/Phoenix/);

    const phxRangeOk = byId(["0", "9-15", "*", "*", "1-5"], "standard", "America/Phoenix");
    assert.equal(phxRangeOk.cloudflare.acceptedAsIs, false);
    assert.equal(phxRangeOk.cloudflare.converted, "0 16-22 * * 2-6");

    // Permanent whole-hour offset WITH midnight wrap: 9-17 in America/Phoenix -> 16-24 wraps!
    const phxRangeWrap = byId(["0", "9-17", "*", "*", "1-5"], "standard", "America/Phoenix");
    assert.equal(phxRangeWrap.cloudflare.acceptedAsIs, false);
    assert.equal(phxRangeWrap.cloudflare.converted, null);
    assert.match(phxRangeWrap.cloudflare.reason, /midnight/);

    // Permanent positive whole-hour offset: Asia/Tokyo (UTC+9, no DST)
    const tokyoOk = byId(["0", "9", "*", "*", "*"], "standard", "Asia/Tokyo");
    assert.equal(tokyoOk.cloudflare.acceptedAsIs, false);
    assert.equal(tokyoOk.cloudflare.converted, "0 0 * * *");

    const tokyoWrap = byId(["0", "8", "*", "*", "*"], "standard", "Asia/Tokyo");
    assert.equal(tokyoWrap.cloudflare.acceptedAsIs, false);
    assert.equal(tokyoWrap.cloudflare.converted, null);

    // Every hour with restricted DOW in non-UTC whole-hour zone crosses day boundaries
    const tokyoAllHoursDow = byId(["0", "*", "*", "*", "1-5"], "standard", "Asia/Tokyo");
    assert.equal(tokyoAllHoursDow.cloudflare.acceptedAsIs, false);
    assert.equal(tokyoAllHoursDow.cloudflare.converted, null);

    // Every 15 minutes every hour every day in permanent whole-hour zone is identical in UTC
    const phxEvery15 = byId(["*/15", "*", "*", "*", "*"], "standard", "America/Phoenix");
    assert.equal(phxEvery15.cloudflare.acceptedAsIs, true);
    assert.equal(phxEvery15.cloudflare.converted, "*/15 * * * *");
  });

  it("shifts numeric day-of-week for Cloudflare (in UTC) and AWS (0 9 * * 1-5)", () => {
    const res = byId(["0", "9", "*", "*", "1-5"], "standard", "UTC");
    assert.equal(res.github.acceptedAsIs, true);
    assert.equal(res.kubernetes.acceptedAsIs, true);

    assert.equal(res.cloudflare.acceptedAsIs, false);
    assert.equal(res.cloudflare.converted, "0 9 * * 2-6");
    assert.match(res.cloudflare.reason, /1=sun/);

    assert.equal(res.aws.acceptedAsIs, false);
    assert.equal(res.aws.converted, "cron(0 9 ? * 2-6 *)");
  });

  it("decides GitHub Actions <5m interval from field values (not run sampling)", () => {
    // Intra-hour < 5m
    assert.equal(hasIntervalUnder5Minutes("* * * * *"), true);
    assert.equal(hasIntervalUnder5Minutes("*/4 * * * *"), true);
    assert.equal(hasIntervalUnder5Minutes("0,3 9 1 1 *"), true);

    // Intra-hour >= 5m
    assert.equal(hasIntervalUnder5Minutes("*/5 * * * *"), false);
    assert.equal(hasIntervalUnder5Minutes("0,5,10 * * * *"), false);
    assert.equal(hasIntervalUnder5Minutes("0 9 * * *"), false);

    // Across hour boundary: 58 -> 01 is 3 minutes
    assert.equal(hasIntervalUnder5Minutes("58,1 * * * *"), true);
    assert.equal(hasIntervalUnder5Minutes("58,1 9,10 * * *"), true);
    assert.equal(hasIntervalUnder5Minutes("58,1 9 * * *"), false);
    assert.equal(hasIntervalUnder5Minutes("58,1 9,11 * * *"), false);

    // Across midnight: 23:58 -> 00:01 only happens if consecutive days match
    assert.equal(hasIntervalUnder5Minutes("58,1 23,0 * * 1"), false);
    assert.equal(hasIntervalUnder5Minutes("58,1 23,0 * * 1,2"), true);
    assert.equal(hasIntervalUnder5Minutes("58,1 23,0 1 * *"), false);
    assert.equal(hasIntervalUnder5Minutes("58,1 23,0 15,16 * *"), true);
    assert.equal(hasIntervalUnder5Minutes("58,1 23,0 31,1 * *"), true);

    const res = byId(["*", "*", "*", "*", "*"], "standard", "UTC");
    assert.equal(res.github.acceptedAsIs, false);
    assert.equal(res.github.converted, null);
    assert.match(res.github.reason, /5 minutes/);
  });

  it("reports no conversion for GitHub Actions and Kubernetes when L or # is used, while converting Cloudflare and AWS Scheduler", () => {
    const lastDay = byId(["0", "9", "L", "*", "*"], "standard", "UTC");
    assert.equal(lastDay.github.converted, null);
    assert.equal(lastDay.kubernetes.converted, null);
    assert.equal(lastDay.cloudflare.acceptedAsIs, true);
    assert.equal(lastDay.cloudflare.converted, "0 9 L * *");
    assert.equal(lastDay.aws.converted, "cron(0 9 L * ? *)");

    const nthFri = byId(["0", "9", "*", "*", "5#3"], "standard", "UTC");
    assert.equal(nthFri.github.converted, null);
    assert.equal(nthFri.kubernetes.converted, null);
    assert.equal(nthFri.cloudflare.acceptedAsIs, false);
    assert.equal(nthFri.cloudflare.converted, "0 9 * * 6#3");
    assert.equal(nthFri.aws.converted, "cron(0 9 ? * 6#3 *)");

    // AWS EventBridge Scheduler allows only one # expression in day-of-week
    const multiHash = byId(["0", "9", "*", "*", "1#1,5#3"], "standard", "UTC");
    assert.equal(multiHash.aws.converted, null);
    assert.match(multiHash.aws.reason, /one #/);
  });

  it("reports no conversion for AWS EventBridge Scheduler when both day-of-month and day-of-week are restricted", () => {
    const both = byId(["0", "9", "15", "*", "1"], "standard", "UTC");
    assert.equal(both.aws.acceptedAsIs, false);
    assert.equal(both.aws.converted, null);
    assert.match(both.aws.reason, /cannot restrict both/);
  });

  it("reports no conversion across all 4 platforms for ncron with non-zero seconds, and drops leading 0 when seconds=0", () => {
    const nonZeroSec = byId(["30", "0", "9", "*", "*", "*"], "ncron", "UTC");
    for (const id of ["github", "cloudflare", "kubernetes", "aws"] as const) {
      assert.equal(nonZeroSec[id].acceptedAsIs, false);
      assert.equal(nonZeroSec[id].converted, null);
      assert.match(nonZeroSec[id].reason, /seconds/);
    }

    const zeroSec = byId(["0", "0", "9", "*", "*", "MON-FRI"], "ncron", "UTC");
    assert.equal(zeroSec.github.acceptedAsIs, false);
    assert.equal(zeroSec.github.converted, "0 9 * * MON-FRI");
    assert.equal(zeroSec.cloudflare.acceptedAsIs, false);
    assert.equal(zeroSec.cloudflare.converted, "0 9 * * MON-FRI");
    assert.equal(zeroSec.kubernetes.acceptedAsIs, false);
    assert.equal(zeroSec.kubernetes.converted, "0 9 * * MON-FRI");
    assert.equal(zeroSec.aws.acceptedAsIs, false);
    assert.equal(zeroSec.aws.converted, "cron(0 9 ? * MON-FRI *)");
  });
});
