import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  analyzeClockChanges,
  computeCalendar,
  MAX_CALENDAR_RUNS,
} from "../src/lib/cronHelpers.ts";
import { findOffsetTransitions } from "../src/lib/timezone.ts";

describe("clock changes (DST transitions)", () => {
  it("finds real offset transitions in America/New_York for spring and autumn without hardcoded dates", () => {
    // 2026 spring forward: Mar 8 02:00 EST -> 03:00 EDT (2026-03-08T07:00:00Z)
    const spring = findOffsetTransitions(
      Date.parse("2026-03-01T00:00:00Z"),
      Date.parse("2026-03-15T00:00:00Z"),
      "America/New_York",
    );
    assert.equal(spring.length, 1);
    assert.equal(spring[0].dayKey, "2026-03-08");
    assert.equal(spring[0].direction, "forward");
    assert.equal(spring[0].beforeOffsetMinutes, -300);
    assert.equal(spring[0].afterOffsetMinutes, -240);
    assert.equal(spring[0].deltaMinutes, 60);

    // 2026 fall back: Nov 1 02:00 EDT -> 01:00 EST (2026-11-01T06:00:00Z)
    const autumn = findOffsetTransitions(
      Date.parse("2026-10-25T00:00:00Z"),
      Date.parse("2026-11-08T00:00:00Z"),
      "America/New_York",
    );
    assert.equal(autumn.length, 1);
    assert.equal(autumn[0].dayKey, "2026-11-01");
    assert.equal(autumn[0].direction, "backward");
    assert.equal(autumn[0].beforeOffsetMinutes, -240);
    assert.equal(autumn[0].afterOffsetMinutes, -300);
    assert.equal(autumn[0].deltaMinutes, -60);

    // UTC has no transitions
    const utc = findOffsetTransitions(
      Date.parse("2026-01-01T00:00:00Z"),
      Date.parse("2026-12-31T00:00:00Z"),
      "UTC",
    );
    assert.equal(utc.length, 0);
  });

  it("warns when spring forward in America/New_York skips runs (0 * * * * and 0 1-4 * * *)", () => {
    const start = Date.parse("2026-03-06T00:00:00Z");
    const end = Date.parse("2026-03-10T00:00:00Z");

    const hourly = analyzeClockChanges("0 * * * *", "standard", "America/New_York", start, end);
    assert.equal(hourly.transitions.length, 1);
    assert.equal(hourly.warnings.length, 1);
    assert.equal(hourly.warnings[0].dayKey, "2026-03-08");
    assert.equal(hourly.warnings[0].kind, "skipped");
    assert.deepEqual(hourly.warnings[0].sampleTimes, ["02:00"]);

    const range = analyzeClockChanges("0 1-4 * * *", "standard", "America/New_York", start, end);
    assert.equal(range.warnings.length, 1);
    assert.equal(range.warnings[0].kind, "skipped");
    assert.deepEqual(range.warnings[0].sampleTimes, ["02:00"]);
  });

  it("warns when spring forward in America/New_York shifts a single skipped-hour run (30 2 * * *)", () => {
    const start = Date.parse("2026-03-06T00:00:00Z");
    const end = Date.parse("2026-03-10T00:00:00Z");

    const res = analyzeClockChanges("30 2 * * *", "standard", "America/New_York", start, end);
    assert.equal(res.warnings.length, 1);
    assert.equal(res.warnings[0].dayKey, "2026-03-08");
    assert.equal(res.warnings[0].kind, "shifted");
    assert.deepEqual(res.warnings[0].sampleTimes, ["02:30"]);
    assert.deepEqual(res.warnings[0].shiftedToTimes, ["03:30"]);
  });

  it("warns when autumn fall-back in America/New_York repeats runs (0 * * * *) vs runs once (30 1 * * *)", () => {
    const start = Date.parse("2026-10-30T00:00:00Z");
    const end = Date.parse("2026-11-03T00:00:00Z");

    const hourly = analyzeClockChanges("0 * * * *", "standard", "America/New_York", start, end);
    assert.equal(hourly.transitions.length, 1);
    assert.equal(hourly.warnings.length, 1);
    assert.equal(hourly.warnings[0].dayKey, "2026-11-01");
    assert.equal(hourly.warnings[0].kind, "repeated");
    assert.deepEqual(hourly.warnings[0].sampleTimes, ["01:00"]);

    const single = analyzeClockChanges("30 1 * * *", "standard", "America/New_York", start, end);
    assert.equal(single.warnings.length, 1);
    assert.equal(single.warnings[0].dayKey, "2026-11-01");
    assert.equal(single.warnings[0].kind, "ambiguous-once");
    assert.deepEqual(single.warnings[0].sampleTimes, ["01:30"]);
  });

  it("detects 30-minute spring forward skipped run in Australia/Lord_Howe", () => {
    // 2026-10-04 02:00 +10:30 -> 02:30 +11:00
    const start = Date.parse("2026-10-02T00:00:00Z");
    const end = Date.parse("2026-10-06T00:00:00Z");

    const res = analyzeClockChanges("15 2 * * *", "standard", "Australia/Lord_Howe", start, end);
    assert.equal(res.transitions.length, 1);
    assert.equal(res.transitions[0].dayKey, "2026-10-04");
    assert.equal(res.transitions[0].deltaMinutes, 30);
    assert.equal(res.warnings.length, 1);
    assert.equal(res.warnings[0].kind, "skipped");
    assert.deepEqual(res.warnings[0].sampleTimes, ["02:15"]);
  });

  it("produces no warning when runs do not touch the DST transition window", () => {
    const start = Date.parse("2026-03-06T00:00:00Z");
    const end = Date.parse("2026-03-10T00:00:00Z");
    const noon = analyzeClockChanges("0 12 * * *", "standard", "America/New_York", start, end);
    assert.equal(noon.transitions.length, 1);
    assert.equal(noon.warnings.length, 0);
  });
});

describe("5-week calendar computation", () => {
  it("builds a 35-day (5x7) grid starting on Sunday and marks DST transitions", () => {
    const now = new Date("2026-03-04T15:00:00Z"); // Wed Mar 4, 2026 in America/New_York
    const cal = computeCalendar("0 * * * *", "standard", "America/New_York", now);
    assert.ok(cal);
    assert.equal(cal.days.length, 35);
    assert.equal(cal.days[0].weekday, 0); // Sunday Mar 1
    assert.equal(cal.days[0].dateKey, "2026-03-01");
    assert.equal(cal.days[0].isPast, true);
    assert.equal(cal.days[3].dateKey, "2026-03-04");
    assert.equal(cal.days[3].isToday, true);
    assert.equal(cal.capped, false);

    // Sunday Mar 8 has 23 runs (02:00 skipped) and a transition + skipped warning
    const dstDay = cal.days.find((d) => d.dateKey === "2026-03-08");
    assert.ok(dstDay);
    assert.equal(dstDay.runs.length, 23);
    assert.equal(dstDay.transitions.length, 1);
    assert.equal(dstDay.warnings.length, 1);
    assert.equal(dstDay.warnings[0].kind, "skipped");
  });

  it("caps run computation at 2000 runs and marks later days uncalculated", () => {
    const now = new Date("2026-06-15T00:00:00Z");
    const cal = computeCalendar("* * * * *", "standard", "UTC", now);
    assert.ok(cal);
    assert.equal(cal.capped, true);
    assert.equal(cal.totalRuns, MAX_CALENDAR_RUNS);
    assert.ok(cal.cappedAt instanceof Date);
    const uncalcCount = cal.days.filter((d) => d.isUncalculated).length;
    assert.ok(uncalcCount > 25, `expected later days to be uncalculated, got ${uncalcCount}`);
  });
});
