import { test } from "node:test";
import assert from "node:assert/strict";
import { convertLines, MAX_LINES, toCsv, toLines } from "../src/lib/batch.ts";
import { changesIn, nextChange } from "../src/lib/changes.ts";
import { DURATION_ROWS, decimal, parseDuration, toClock, toIso, toShort } from "../src/lib/duration.ts";
import { FORMATS } from "../src/lib/formats.ts";
import { hashOf, VIEWS, viewFromHash } from "../src/lib/view.ts";

const ctx = { zone: "UTC", browserZone: "UTC" }, SEC = 1_000_000_000n;
const ns = (s: string) => { const r = parseDuration(s); assert.ok("ns" in r, s); return r.ns; };
const err = (s: string) => { const r = parseDuration(s); return "error" in r ? r.error : `read ${r.ns}`; };

test("the same length in every notation", () => {
  for (const s of ["1h 30m", "1h30m", "90 minutes", "90min", "PT1H30M", "pt90m", "01:30:00", "1:30", "5400", "5400s", "1.5h", "1 hour and 30 minutes", "1 hour, 30 mins", "PT1.5H", "PT1,5H", "5400000ms", "+90m"]) assert.equal(ns(s), 5400n * SEC, s);
  assert.equal(ns("-PT1H"), -3600n * SEC);
  assert.equal(ns("1w 2d 3h 4m 5s 6ms 7us 8ns"), 788645006007008n);
  assert.equal(ns("0.1s") * 3n, ns("0.3s"));
  assert.equal(ns("1µs"), ns("1μs"));
  assert.equal(ns("00:00:00.000000001"), 1n);
});
test("what has no fixed length, or is not a duration, is refused", () => {
  for (const s of ["P1Y", "P1M", "1 month", "2 years", "P1Y2M3DT4H"]) assert.equal(err(s), "calendar", s);
  for (const s of ["", "P", "PT", "P1DT", "abc", "1x", "1h foo", "h", "1:75", "constructor", "1constructor", "1__proto__", "--1", "1e9", "x".repeat(200)]) assert.equal(err(s), "unread", s);
  assert.equal(err("9".repeat(60)), "range");
});
test("every way of writing a duration reads back exactly", () => {
  for (const n of [0n, 1n, -1n, 999n, SEC, 59n * SEC, 5400n * SEC, 86_400n * SEC, -90_061_000_000_001n, 788645006007008n, 10n ** 20n]) {
    for (const w of [toIso, toShort, toClock]) assert.equal(ns(w(n)), n, `${w.name} ${n} ${w(n)}`);
    assert.equal(ns(`${decimal(n, "s")}`), n);
  }
  assert.deepEqual(DURATION_ROWS.map(([, f]) => f(5400n * SEC)), ["1h 30m", "PT1H30M", "01:30:00", "0.0625", "1.5", "90", "5400", "5400000", "5400000000000"]);
});

test("batch reads each line on its own and keeps line numbers", () => {
  const r = convertLines("1764547200\r\n\n  nonsense \n2025-12-01T00:00:00Z", "iso8601-extended", ctx);
  assert.deepEqual(r.rows.map((x) => [x.line, x.value && x.value.slice(0, 19)]), [[1, "2025-12-01T00:00:00"], [3, null], [4, "2025-12-01T00:00:00"]]);
  assert.deepEqual([r.failed, r.dropped], [1, 0]);
  assert.equal(toLines(r.rows).split("\n").length, 3);
});
test("batch agrees with the converter in every format", () => {
  for (const f of FORMATS) assert.equal(convertLines("1764547200", f.id, ctx).rows[0].value, f.format(1764547200n * SEC, ctx), f.id);
});
test("batch is limited, and says how much was left out", () => {
  const r = convertLines("1\n".repeat(MAX_LINES + 5), "iso8601-extended", ctx);
  assert.deepEqual([r.rows.length, r.dropped], [MAX_LINES, 5]);
  assert.deepEqual(convertLines("", "iso8601-extended", ctx).rows, []);
});
test("batch csv quotes cells and neutralises formulas, but not numbers", () => {
  const csv = toCsv([{ line: 1, text: '=HYPERLINK("x","y")', as: null, value: null }, { line: 2, text: "-1", as: "Unix", value: "a,b" }, { line: 3, text: "@x", as: null, value: null }], "ISO");
  assert.equal(csv, 'line,input,read as,ISO\r\n1,"\'=HYPERLINK(""x"",""y"")",,\r\n2,-1,Unix,"a,b"\r\n3,\'@x,,');
});

test("clock changes: skipped and repeated local times", () => {
  const pick = (z: string, y: number) => changesIn(z, y).map((c) => [c.delta, c.forward, c.span]);
  assert.deepEqual(pick("America/New_York", 2025), [["+1h", true, "sun 2025-03-09 02:00 to 03:00"], ["-1h", false, "sun 2025-11-02 01:00 to 02:00"]]);
  assert.deepEqual(pick("Australia/Lord_Howe", 2025), [["-30m", false, "sun 2025-04-06 01:30 to 02:00"], ["+30m", true, "sun 2025-10-05 02:00 to 02:30"]]);
  assert.deepEqual(pick("Asia/Tokyo", 2025), []);
  assert.deepEqual(pick("UTC", 2025), []);
});
test("clock changes at midnight and across the date line keep their dates", () => {
  assert.equal(changesIn("America/Havana", 2025)[0].span, "sun 2025-03-09 00:00 to 01:00");
  const apia = changesIn("Pacific/Apia", 2011).at(-1)!;
  assert.equal(apia.span, "fri 2011-12-30 00:00 to sat 2011-12-31 00:00");
  assert.equal(apia.forward, true);
  assert.equal(changesIn("Asia/Pyongyang", 2015)[0].span, "fri 2015-08-14 23:30 to sat 2015-08-15 00:00");
});
test("the skipped times really do not exist and the repeated ones happen twice", () => {
  for (const z of ["America/New_York", "Europe/London", "Australia/Lord_Howe", "America/Havana", "Pacific/Chatham"]) for (const c of changesIn(z, 2025)) {
    const [, day, at] = /^\w+ (\S+) (\d\d:\d\d)/.exec(c.span)!, want = `${day} ${at}`;
    const f = new Intl.DateTimeFormat("sv-SE", { timeZone: z, dateStyle: "short", timeStyle: "short" });
    let seen = 0;
    for (let t = c.utcMs - 3 * 3_600_000; t < c.utcMs + 3 * 3_600_000; t += 60_000) if (f.format(t) === want) seen++;
    assert.equal(seen, c.forward ? 0 : 2, `${z} ${c.span}`);
  }
});
test("next change", () => {
  assert.deepEqual(nextChange("America/New_York", Date.UTC(2025, 0, 1)), { utcMs: Date.UTC(2025, 2, 9, 7), delta: "+1h" });
  assert.equal(nextChange("Asia/Tokyo", Date.UTC(2025, 0, 1)), null);
});
test("views: links round-trip, and converter links are never taken for a view", () => {
  for (const v of VIEWS) assert.equal(viewFromHash(hashOf(v)), v);
  for (const h of ["", "#t=1", "#t=1&v=batch", "#v=nope", "#v=__proto__", "#v=batch&x"]) assert.equal(viewFromHash(h), "convert");
});
