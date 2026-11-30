import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addCalendarDays,
  findOffsetTransitions,
  formatOffset,
  formatOffsetDelta,
  getLocalParts,
  getTimeZoneOffsetMinutes,
  isValidTimeZone,
  localWallToUtcMs,
  resolveTimeZoneInput,
} from "../src/time.ts";

describe("findOffsetTransitions", () => {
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
    assert.equal(spring[0].utcMs, Date.parse("2026-03-08T07:00:00Z"));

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

  it("finds the 30-minute Lord Howe change", () => {
    const t = findOffsetTransitions(
      Date.parse("2026-09-28T00:00:00Z"),
      Date.parse("2026-10-12T00:00:00Z"),
      "Australia/Lord_Howe",
    );
    assert.equal(t.length, 1);
    assert.equal(t[0].deltaMinutes, 30);
    assert.equal(t[0].beforeOffsetMinutes, 630);
    assert.equal(t[0].afterOffsetMinutes, 660);
  });
});

describe("offsets and local parts", () => {
  it("reads half and quarter hour offsets", () => {
    const t = Date.parse("2026-06-01T12:00:00Z");
    assert.equal(getTimeZoneOffsetMinutes(t, "Asia/Kolkata"), 330);
    assert.equal(getTimeZoneOffsetMinutes(t, "Asia/Kathmandu"), 345);
    assert.equal(getTimeZoneOffsetMinutes(t, "America/St_Johns"), -150);
    const p = getLocalParts(new Date(t), "Asia/Kolkata");
    assert.equal(p.timeKey, "17:30:00");
    assert.equal(p.dateKey, "2026-06-01");
    assert.equal(p.offsetLabel, "UTC+5:30");
  });

  it("converts local wall time to utc", () => {
    assert.equal(
      localWallToUtcMs(2026, 12, 1, 9, 0, 0, "Asia/Tokyo"),
      Date.parse("2026-12-01T00:00:00Z"),
    );
    assert.equal(
      localWallToUtcMs(2026, 12, 1, 9, 0, 0, "Pacific/Auckland"),
      Date.parse("2026-11-30T20:00:00Z"),
    );
  });

  it("formats offsets and deltas", () => {
    assert.equal(formatOffset(0), "UTC");
    assert.equal(formatOffset(-150), "UTC-2:30");
    assert.equal(formatOffset(780), "UTC+13");
    assert.equal(formatOffsetDelta(30), "+30m");
    assert.equal(formatOffsetDelta(-60), "-1h");
  });

  it("adds calendar days across month ends", () => {
    assert.equal(addCalendarDays(2026, 12, 31, 1).dateKey, "2027-01-01");
    assert.equal(addCalendarDays(2026, 3, 1, -1).dateKey, "2026-02-28");
  });

  it("validates and resolves zone input", () => {
    assert.equal(isValidTimeZone("Europe/London"), true);
    assert.equal(isValidTimeZone("<script>"), false);
    assert.equal(isValidTimeZone("Not/AZone"), false);
    assert.equal(resolveTimeZoneInput("europe/london"), "Europe/London");
    assert.equal(resolveTimeZoneInput("utc"), "UTC");
    assert.equal(resolveTimeZoneInput(""), null);
  });
});
