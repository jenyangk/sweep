import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluatePlatforms, shiftDowToOneBased } from "../src/lib/platforms.ts";

function byId(fields: string[], mode: "standard" | "ncron", tz: string) {
  const list = evaluatePlatforms(fields, mode, tz);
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
    assert.equal(edm.cloudflare.acceptedAsIs, true);
    assert.match(edm.cloudflare.reason, /UTC/);
    assert.equal(edm.kubernetes.acceptedAsIs, true);
    assert.equal(edm.kubernetes.converted, 'schedule: "0 9 * * *"\ntimeZone: "America/Edmonton"');
    assert.equal(edm.aws.converted, "cron(0 9 * * ? *)");
  });

  it("shifts numeric day-of-week for Cloudflare and AWS (0 9 * * 1-5)", () => {
    const res = byId(["0", "9", "*", "*", "1-5"], "standard", "UTC");
    assert.equal(res.github.acceptedAsIs, true);
    assert.equal(res.kubernetes.acceptedAsIs, true);

    assert.equal(res.cloudflare.acceptedAsIs, false);
    assert.equal(res.cloudflare.converted, "0 9 * * 2-6");
    assert.match(res.cloudflare.reason, /1=sun/);

    assert.equal(res.aws.acceptedAsIs, false);
    assert.equal(res.aws.converted, "cron(0 9 ? * 2-6 *)");
  });

  it("reports no conversion for GitHub Actions when interval is under 5 minutes (* * * * *)", () => {
    const res = byId(["*", "*", "*", "*", "*"], "standard", "UTC");
    assert.equal(res.github.acceptedAsIs, false);
    assert.equal(res.github.converted, null);
    assert.match(res.github.reason, /5 minutes/);

    assert.equal(res.cloudflare.acceptedAsIs, true);
    assert.equal(res.kubernetes.acceptedAsIs, true);
    assert.equal(res.aws.converted, "cron(* * * * ? *)");
  });

  it("reports no conversion for GitHub Actions and Kubernetes when L or # is used, while converting Cloudflare and AWS", () => {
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
  });

  it("reports no conversion for AWS EventBridge when both day-of-month and day-of-week are restricted", () => {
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
