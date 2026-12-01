// Palette suggestions, checked against the parsers of the tools they link to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cronMode, hrefOf, looksLikeTime, suggest } from "../src/commands.ts";
import { parseHash } from "../../../apps/cron/src/lib/hash.ts";
import { parseCronExpression } from "../../../apps/cron/src/lib/cronHelpers.ts";
import { CRON_EXAMPLES, NCRON_EXAMPLES } from "../../../apps/cron/src/lib/cronHelpers.ts";
import { parseLink as parseTime } from "../../../apps/timeformats/src/lib/link.ts";
import { detect, FORMATS } from "../../../apps/timeformats/src/lib/formats.ts";
import { viewFromHash } from "../../../apps/timeformats/src/lib/view.ts";
import { parseLink as parsePlan } from "../../../apps/timezones/src/lib/link.ts";

const ZONE = "America/Edmonton";
const first = (q: string) => suggest(q, ZONE)[0];

test("empty input lists every tool and the theme", () => {
  assert.deepEqual(suggest("", ZONE).map((c) => c.id), ["timeformats", "timezones", "cron", "sweep", "theme"]);
});

test("every cron example opens in cron unchanged", () => {
  for (const [list, mode] of [[CRON_EXAMPLES, "standard"], [NCRON_EXAMPLES, "ncron"]] as const) for (const { expression } of list) {
    const c = first(expression);
    assert.equal(c.id, "cron-expr", expression);
    const p = parseHash(c.hash!, ZONE)!;
    assert.deepEqual([p.mode, p.expr], [mode, expression]);
  }
});

test("other valid cron expressions are recognised", () => {
  for (const e of ["*/15 9-17 * * 1-5", "0 0 L * *", "0 9 * JAN-MAR MON", "0 0 * * 5#3", "0 0 * * 5L", "5,10 * ? * *", "0 0 1 1 *", "  0   9 * * *  "]) {
    assert.equal(cronMode(e), "standard", e);
    const p = parseHash(first(e).hash!, ZONE)!;
    assert.equal(p.expr, e.trim().replace(/\s+/g, " "));
    assert.ok(parseCronExpression(p.expr, "standard", { timeZone: ZONE, currentDate: new Date(0), count: 1 }).isValid, e);
  }
});

test("dates and sentences are not cron", () => {
  for (const e of ["30 nov 2026 10 00", "2026 11 30 10 00", "nov 30 2026 10 00", "the cat sat on it", "a b c d e", "1 2 3 4", "* * * * * * *", ""]) assert.equal(cronMode(e), null, e);
});

test("everything timeformats prints is offered back to it, and read there", () => {
  const ns = BigInt(Date.UTC(2026, 10, 30, 12, 34, 56)) * 1_000_000n, ctx = { zone: ZONE, browserZone: ZONE };
  for (const f of FORMATS) {
    const text = f.format(ns, ctx);
    if (!text || !detect(text, ctx).length) continue;
    assert.ok(looksLikeTime(text), `${f.id}: ${text}`);
    const c = suggest(text, ZONE).find((x) => x.id === "time");
    assert.equal(parseTime(c!.hash!)!.text, text, f.id);
  }
});

test("a city is compared with the visitor's zone", () => {
  for (const [q, zone] of [["tokyo", "Asia/Tokyo"], ["nyc", "America/New_York"], ["Asia/Kolkata", "Asia/Kolkata"], ["utc", "UTC"]]) {
    const c = suggest(q, ZONE).find((x) => x.id === `zone-${zone}`);
    assert.ok(c, q);
    assert.deepEqual(parsePlan(c.hash!), { plan: { zones: [ZONE, zone], date: null, range: null, hours: Object.create(null) }, ignored: [] });
  }
  assert.deepEqual(parsePlan(suggest("edmonton", ZONE).find((c) => c.tool === "timezones" && c.hash)!.hash!)!.plan.zones, [ZONE]);
});

test("tools are found by name and by what they do", () => {
  assert.equal(first("cron").id, "cron");
  assert.equal(first("sw").id, "sweep");
  assert.ok(suggest("qr codes", ZONE).some((c) => c.id === "sweep"));
  assert.ok(suggest("dark", ZONE).some((c) => c.theme));
  assert.deepEqual(suggest("zzqqxx", ZONE), []);
});

test("links cannot leave muniee, whatever is typed", () => {
  for (const q of ["//evil.example", "javascript:alert(1)", "https://evil.example/2026", "2026-01-01&tz=x#y", "* * * * */5", "2026-01-01\"><img src=x>", "__proto__", "constructor", "\ud800 2026-01-01", "2026-01-01\ud800"]) {
    for (const c of suggest(q, ZONE)) {
      if (!c.tool) continue;
      const u = new URL(hrefOf(c, "landing", "/"));
      assert.match(u.origin, /^https:\/\/[a-z]+\.muniee\.com$/);
      assert.equal(u.search, "");
    }
  }
  assert.equal(hrefOf({ id: "time", label: "", detail: "", tool: "timeformats", hash: "#t=1" }, "timeformats", "/x?y=1"), "/x?y=1#t=1");
});

test("suggestions stay fast on hostile input", () => {
  const t = performance.now();
  for (const q of ["1-".repeat(50), "a,".repeat(50), "* ".repeat(50), "l-1w".repeat(25), "1,1,1,".repeat(16) + "!"]) suggest(q, ZONE);
  assert.ok(performance.now() - t < 500);
});

test("the tools inside timeformats open by name", () => {
  for (const [q, id] of [["batch", "batch"], ["dst", "changes"], ["duration", "duration"], ["daylight saving", "changes"]]) {
    const c = suggest(q, ZONE).find((x) => x.id === id);
    assert.equal(viewFromHash(c!.hash!), id);
  }
});
