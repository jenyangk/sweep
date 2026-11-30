import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildHash, parseHash } from "../src/lib/hash.ts";

describe("URL hash encoding and decoding", () => {
  it("round-trips standard and ncron links with timezone", () => {
    const stdHash = buildHash("standard", "0 9 * * 1-5", "America/Edmonton");
    assert.equal(stdHash, "#c=0_9_*_*_1-5&tz=America/Edmonton");
    const parsedStd = parseHash(stdHash, "UTC");
    assert.deepEqual(parsedStd, {
      mode: "standard",
      expr: "0 9 * * 1-5",
      timeZone: "America/Edmonton",
    });

    const ncronHash = buildHash("ncron", "30 */10 * * * *", "Asia/Kolkata");
    assert.equal(ncronHash, "#n=30_*/10_*_*_*_*&tz=Asia/Kolkata");
    const parsedNcron = parseHash(ncronHash, "UTC");
    assert.deepEqual(parsedNcron, {
      mode: "ncron",
      expr: "30 */10 * * * *",
      timeZone: "Asia/Kolkata",
    });
  });

  it("keeps old #c= and #n= links without &tz= working using the visitor zone", () => {
    const oldStd = parseHash("#c=*/15_*_*_*_*", "America/Edmonton");
    assert.deepEqual(oldStd, {
      mode: "standard",
      expr: "*/15 * * * *",
      timeZone: "America/Edmonton",
    });

    const oldNcron = parseHash("#n=15_30_8_*_*_*", "Australia/Lord_Howe");
    assert.deepEqual(oldNcron, {
      mode: "ncron",
      expr: "15 30 8 * * *",
      timeZone: "Australia/Lord_Howe",
    });
  });

  it("falls back to visitor zone with invalidTimeZone note when &tz= is invalid", () => {
    const res = parseHash("#c=0_9_*_*_*&tz=Mars/Olympus", "America/Edmonton");
    assert.deepEqual(res, {
      mode: "standard",
      expr: "0 9 * * *",
      timeZone: "America/Edmonton",
      invalidTimeZone: "Mars/Olympus",
    });
  });

  it("accepts percent-encoded timezones like &tz=America%2FEdmonton", () => {
    const res = parseHash("#c=0_9_*_*_*&tz=America%2FEdmonton", "UTC");
    assert.deepEqual(res, {
      mode: "standard",
      expr: "0 9 * * *",
      timeZone: "America/Edmonton",
    });
  });

  it("never throws on malformed percent-encoding or junk hashes", () => {
    const malformedCases = [
      "#c=%E0%A4%A",
      "#n=%E0%A4%A",
      "#c=0_9_*_*_*&tz=%E0%A4%A",
      "#c=%",
      "#",
      "",
      "#unrelated=foo%E0%A4%A",
      "#c=",
      "#c=0_9_*_*_*&tz=",
    ];
    for (const h of malformedCases) {
      assert.doesNotThrow(() => parseHash(h, "UTC"), `threw on ${h}`);
    }

    const badTz = parseHash("#c=0_9_*_*_*&tz=%E0%A4%A", "UTC");
    assert.ok(badTz);
    assert.equal(badTz.timeZone, "UTC");
    assert.equal(badTz.invalidTimeZone, "%E0%A4%A");
  });
});
