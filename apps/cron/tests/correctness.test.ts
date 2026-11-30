import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  CRON_FIELD_DESCRIPTIONS,
  CRON_SPECIAL_CHARS,
  parseCronExpression,
} from "../src/lib/cronHelpers.ts";

const CRON_HELPERS_URL = new URL("../src/lib/cronHelpers.ts", import.meta.url).href;

function computeNextRunInSubprocess(
  hostTz: string,
  expr: string,
  targetTz: string,
  isoNow: string,
): { utcIso: string; timeZone?: string } {
  const script = `
    import { parseCronExpression } from ${JSON.stringify(CRON_HELPERS_URL)};
    const res = parseCronExpression(
      ${JSON.stringify(expr)},
      "standard",
      { timeZone: ${JSON.stringify(targetTz)}, currentDate: new Date(${JSON.stringify(isoNow)}), count: 1 }
    );
    if (!res.isValid || !res.nextRun) {
      console.error(JSON.stringify(res));
      process.exit(2);
    }
    console.log(JSON.stringify({ utcIso: res.nextRun.toISOString(), timeZone: res.timeZone }));
  `;
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
    env: { ...process.env, TZ: hostTz },
    encoding: "utf8",
  });
  return JSON.parse(out.trim());
}

describe("cron correctness (Edmonton bug & parser rules)", () => {
  it("computes 0 9 * * * in America/Edmonton as 09:00 MDT (15:00 UTC) regardless of host TZ", () => {
    const now = "2026-06-15T00:00:00.000Z";
    const fromUtcHost = computeNextRunInSubprocess("UTC", "0 9 * * *", "America/Edmonton", now);
    const fromTokyoHost = computeNextRunInSubprocess("Asia/Tokyo", "0 9 * * *", "America/Edmonton", now);

    // 2026-06-15 09:00 America/Edmonton (MDT, UTC-6) === 2026-06-15T15:00:00.000Z
    assert.equal(fromUtcHost.utcIso, "2026-06-15T15:00:00.000Z");
    assert.equal(fromTokyoHost.utcIso, "2026-06-15T15:00:00.000Z");
    assert.equal(fromUtcHost.timeZone, "America/Edmonton");
    assert.equal(fromTokyoHost.timeZone, "America/Edmonton");
  });

  it("computes runs accurately across Edmonton, UTC, Asia/Kolkata, and Australia/Lord_Howe under two host TZs", () => {
    const now = "2026-06-15T00:00:00.000Z";
    const expected: Array<[string, string]> = [
      // America/Edmonton in June is MDT (UTC-6): 09:00 local = 15:00 UTC
      ["America/Edmonton", "2026-06-15T15:00:00.000Z"],
      // UTC: 09:00 UTC
      ["UTC", "2026-06-15T09:00:00.000Z"],
      // Asia/Kolkata is UTC+5:30: 09:00 IST = 03:30 UTC
      ["Asia/Kolkata", "2026-06-15T03:30:00.000Z"],
      // Australia/Lord_Howe in June (winter) is UTC+10:30: 00:00Z is already 10:30 local on Jun 15,
      // so next 09:00 local is Jun 16 09:00 +10:30 = 2026-06-15T22:30:00.000Z
      ["Australia/Lord_Howe", "2026-06-15T22:30:00.000Z"],
    ];

    for (const [tz, wantUtc] of expected) {
      const a = computeNextRunInSubprocess("UTC", "0 9 * * *", tz, now);
      const b = computeNextRunInSubprocess("America/New_York", "0 9 * * *", tz, now);
      assert.equal(a.utcIso, wantUtc, `host TZ=UTC target=${tz}`);
      assert.equal(b.utcIso, wantUtc, `host TZ=America/New_York target=${tz}`);
    }
  });

  it("rejects 6-field expressions in standard mode instead of silently dropping the first field", () => {
    const result = parseCronExpression("30 0 9 * * *", "standard");
    assert.equal(result.isValid, false);
    assert.equal(result.errorCode, "SIX_FIELDS_IN_STANDARD");
  });

  it("explains plainly when a calendar date never occurs (e.g. Feb 30, Apr 31)", () => {
    for (const expr of ["0 0 30 2 *", "0 0 31 2 *", "0 0 31 4 *", "0 0 31 4,6,9,11 *"]) {
      const result = parseCronExpression(expr, "standard", { timeZone: "UTC" });
      assert.equal(result.isValid, false, `expected ${expr} to be invalid`);
      assert.equal(result.errorCode, "IMPOSSIBLE_DATE", `expected IMPOSSIBLE_DATE for ${expr}`);
      assert.match(result.error ?? "", /never occurs/i);
    }

    // Feb 29 DOES occur (leap years) and must remain valid
    const leap = parseCronExpression("0 0 29 2 *", "standard", {
      timeZone: "UTC",
      currentDate: new Date("2026-01-01T00:00:00Z"),
    });
    assert.equal(leap.isValid, true);
    assert.equal(leap.nextRun?.toISOString(), "2028-02-29T00:00:00.000Z");
  });

  it("lists only symbols accepted by cron-parser and never lists W", () => {
    const listedSymbols = CRON_SPECIAL_CHARS.map((c) => c.char);
    assert.ok(!listedSymbols.includes("W"), "W must not be listed in CRON_SPECIAL_CHARS");
    for (const f of CRON_FIELD_DESCRIPTIONS) {
      assert.ok(!f.wildcards.includes("W"), `W must not be listed in ${f.field}`);
    }

    // Verify W is indeed rejected by the parser
    assert.equal(parseCronExpression("0 9 15W * *", "standard").isValid, false);

    // Every listed symbol must parse cleanly in a real expression
    const symbolSamples: Record<string, string[]> = {
      "*": ["* * * * *"],
      ",": ["0,30 * * * *"],
      "-": ["0 9-17 * * *"],
      "/": ["*/15 * * * *"],
      "?": ["0 9 ? * 1", "0 9 1 * ?"],
      L: ["0 9 L * *", "0 9 * * 5L"],
      "#": ["0 9 * * 5#3"],
    };

    for (const sym of listedSymbols) {
      const samples = symbolSamples[sym];
      assert.ok(samples && samples.length > 0, `Missing test sample for listed symbol "${sym}"`);
      for (const expr of samples) {
        const res = parseCronExpression(expr, "standard");
        assert.equal(res.isValid, true, `Listed symbol "${sym}" failed on "${expr}": ${res.error}`);
      }
    }
  });
});

// Keep unused import check satisfied when running directly
void fileURLToPath;
