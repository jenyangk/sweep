import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as P from "../src/lib/planner.ts";
import { formatLink, parseLink } from "../src/lib/link.ts";
import { buildIcs, fold } from "../src/lib/ics.ts";
import { loadSettings, saveSettings } from "../src/lib/persistence.ts";

const iso = (ms: number) => new Date(ms).toISOString();
const at = (s: string) => Date.parse(s);

describe("days", () => {
  for (const [key, zone, n, first] of [
    ["2027-03-14", "America/New_York", 23, "2027-03-14T05:00:00.000Z"],
    ["2027-11-07", "America/New_York", 25, "2027-11-07T04:00:00.000Z"],
    ["2026-12-01", "America/Edmonton", 24, "2026-12-01T06:00:00.000Z"],
    ["2026-12-01", "Asia/Kolkata", 24, "2026-11-30T18:30:00.000Z"],
    ["2026-12-01", "Asia/Kathmandu", 24, "2026-11-30T18:15:00.000Z"],
  ] as const) it(`${zone} ${key} has ${n} columns`, () => {
    const c = P.dayColumns(key, zone);
    assert.equal(c.length, n); assert.equal(iso(c[0].start), first);
  });
  it("Lord Howe's 30-minute changes give 23.5 and 24.5 hour days", () => {
    const len = (k: string) => { const c = P.dayColumns(k, "Australia/Lord_Howe"); return (c.at(-1)!.end - c[0].start) / P.HOUR; };
    assert.equal(len("2027-10-03"), 23.5); assert.equal(len("2027-04-04"), 24.5);
  });
  it("starts the day at 01:00 where midnight is skipped", () => {
    const c = P.dayColumns("2027-03-28", "Asia/Beirut");
    assert.equal(c.length, 23); assert.equal(P.clockText(c[0].start, "Asia/Beirut", true), "01:00");
  });
  it("rejects impossible dates", () => { for (const d of ["2027-02-30", "2027-13-01", "x", "1500-01-01", ""]) assert.equal(P.isDateKey(d), false, d); });
});

describe("working hours", () => {
  const work = (t: string, z: string, h = P.DEFAULT_HOURS) => P.isWorkingAt(at(t), P.makeClock(z, at(t) - P.DAY, at(t) + P.DAY), h);
  it("is half open and weekdays only", () => {
    assert.equal(work("2026-12-01T15:00Z", "America/Edmonton"), true);
    assert.equal(work("2026-12-01T14:59Z", "America/Edmonton"), false);
    assert.equal(work("2026-12-01T23:00Z", "America/Edmonton"), false);
    assert.equal(work("2026-12-05T16:00Z", "America/Edmonton"), false);
  });
  it("overnight hours belong to the day they start", () => {
    const h = { start: 1320, end: 360 };
    assert.equal(work("2026-12-04T23:00Z", "UTC", h), true);
    assert.equal(work("2026-12-05T05:00Z", "UTC", h), true);
    assert.equal(work("2026-12-05T23:00Z", "UTC", h), false);
    assert.equal(work("2026-12-07T05:00Z", "UTC", h), false);
  });
  it("a half-hour zone is partly working in a whole-hour column", () => {
    const s = at("2026-12-01T03:00Z");
    assert.equal(P.workingShare(s, s + P.HOUR, P.makeClock("Asia/Kolkata", s, s + P.HOUR), P.DEFAULT_HOURS), 0.5);
  });
});

describe("find a time", () => {
  const now = at("2026-12-01T00:00Z");
  it("finds overlap of Edmonton and London, in order and not overlapping", () => {
    const r = P.findSlots(now, 60, ["America/Edmonton", "Europe/London"], {});
    assert.equal(r.exact, true); assert.equal(r.slots.length, 5);
    assert.equal(iso(r.slots[0].start), "2026-12-01T15:00:00.000Z");
    r.slots.slice(1).forEach((s, i) => assert.ok(s.start >= r.slots[i].end));
  });
  it("falls back to the fewest people outside", () => {
    const zones = ["America/Edmonton", "Europe/London", "Asia/Kolkata", "Australia/Lord_Howe", "Pacific/Auckland"];
    const r = P.findSlots(now, 30, zones, {});
    assert.equal(r.exact, false); assert.equal(r.slots.length, 5);
    const n = r.slots[0].outside.length;
    assert.ok(n > 0 && n < zones.length); assert.ok(r.slots.every((s) => s.outside.length === n));
  });
  it("agrees with a brute-force Intl check on every slot", () => {
    const zones = ["America/New_York", "Europe/London"];
    const inside = (ms: number, z: string) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: z, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(ms).map((x) => [x.type, x.value])); const m = +p.hour * 60 + +p.minute; return !["Sat", "Sun"].includes(p.weekday) && m >= 540 && m < 1020; };
    const start = at("2027-03-08T00:00Z"); // New York changes on the 14th, London on the 28th
    const got = new Set(P.findSlots(start, 30, zones, {}, { count: 1000 }).slots.map((s) => s.start));
    for (let t = start; t + 30 * P.MIN <= start + 14 * P.DAY; t += 30 * P.MIN) assert.equal(got.has(t), zones.every((z) => inside(t, z) && inside(t + 15 * P.MIN, z)), iso(t));
  });
  it("lists clock changes ahead", () => {
    const c = P.upcomingChanges(at("2027-03-08T00:00Z"), ["America/New_York", "Asia/Tokyo"]);
    assert.deepEqual(c.map((x) => [x.zone, iso(x.change.utcMs), x.change.deltaMinutes]), [["America/New_York", "2027-03-14T07:00:00.000Z", 60]]);
  });
});

describe("range text", () => {
  it("shows both dates over midnight", () => assert.equal(P.rangeText({ start: at("2026-12-01T14:30Z"), end: at("2026-12-01T15:30Z") }, "Asia/Tokyo", true), "tue dec 1, 23:30 to wed dec 2, 00:30"));
  it("crosses a clock change", () => assert.equal(P.rangeText({ start: at("2027-03-14T06:30Z"), end: at("2027-03-14T07:30Z") }, "America/New_York", false), "sun mar 14, 1:30 am to 3:30 am"));
});

describe("links", () => {
  const plan = { zones: ["America/Edmonton", "Etc/GMT+5", "Asia/Kolkata"], date: "2026-12-01", range: { start: at("2026-12-01T15:00Z"), end: at("2026-12-01T16:00Z") }, hours: { "Asia/Kolkata": { start: 660, end: 1200 } } };
  it("round trips", () => {
    const r = parseLink(formatLink(plan))!;
    assert.deepEqual(r.ignored, []); assert.deepEqual({ ...r.plan, hours: { ...r.plan.hours } }, plan);
  });
  it("is not a link without zones", () => { for (const h of ["", "#", "#x=1", "#c=0_9_*_*_*"]) assert.equal(parseLink(h), null); });
  for (const [h, part] of [
    ["#z=Mars/X", "zones"], ["#z=%E0%A4%A", "zones"], ["#z=<img src=x onerror=alert(1)>", "zones"], ["#z=UTC&d=2027-02-30", "date"],
    ["#z=UTC&d=<script>", "date"], ["#z=UTC&r=20261201T160000Z/20261201T150000Z", "range"], ["#z=UTC&r=20261301T160000Z/20261301T170000Z", "range"],
    ["#z=UTC&r=20261201T000000Z/20261209T000000Z", "range"], ["#z=UTC&r=a/b/c", "range"], ["#z=UTC&w=UTC:2500-2600", "hours"], ["#z=UTC&w=__proto__:0900-1000", "hours"], ["#z=UTC&w=%E0:0900-1000", "hours"],
  ] as const) it(`ignores bad ${part}: ${h}`, () => assert.ok(parseLink(h)!.ignored.includes(part)));
  it("caps zones and does not pollute prototypes", () => {
    const many = Intl.supportedValuesOf("timeZone").slice(0, 20);
    const r = parseLink(`#z=${many.join(",")}`)!;
    assert.equal(r.plan.zones.length, 12); assert.ok(r.ignored.includes("zones"));
    assert.equal(({} as Record<string, unknown>).start, undefined);
  });
});

describe("ics", () => {
  const e = { range: plan0(), title: "a; b, c\\d\nnext", description: "é€😀 ".repeat(40), uid: "u@muniee.com", now: at("2026-11-30T00:00Z") };
  function plan0() { return { start: at("2026-12-01T15:00Z"), end: at("2026-12-01T16:00Z") }; }
  const out = buildIcs(e);
  it("uses CRLF only, UTC times and escaped text", () => {
    assert.ok(!/[^\r]\n/.test(out) && out.endsWith("\r\n"));
    assert.match(out, /DTSTART:20261201T150000Z\r\nDTEND:20261201T160000Z/);
    assert.ok(out.includes("SUMMARY:a\; b\\, c\\\\d\\nnext"));
  });
  it("folds at 75 octets and unfolds to the same text", () => {
    for (const l of out.split("\r\n")) assert.ok(Buffer.byteLength(l) <= 75);
    const long = "X:" + "é€😀".repeat(60);
    assert.equal(fold(long).replaceAll("\r\n ", ""), long); assert.ok(!fold(long).includes("\ufffd"));
  });
  it("cannot be split into extra properties", () => assert.ok(!/^ATTACH/m.test(buildIcs({ ...e, title: "x\r\nATTACH:http://evil" }))));
});

describe("night side", () => {
  it("puts the sun within half a degree of almanac positions", async () => {
    const { subsolarPoint } = await import("../src/lib/terminator.ts");
    // NOAA equation of time: Nov 3 +16.4 min, Feb 11 -14.2 min. Declination: June solstice +23.44, equinox 0.
    for (const [t, lat, lon] of [["2026-06-21T12:00Z", 23.44, 0.45], ["2026-11-03T12:00Z", -15.1, -4.1], ["2026-02-11T12:00Z", -14.0, 3.55], ["2026-03-20T14:46Z", 0, -39.6]] as const) {
      const p = subsolarPoint(at(t));
      assert.ok(Math.abs(p.lat - lat) < 0.5 && Math.abs(p.lon - lon) < 0.5, `${t} ${p.lat} ${p.lon}`);
    }
  });
});

describe("settings", () => {
  const store = (o: Record<string, string>) => ({ getItem: (k: string) => o[k] ?? null, setItem: (k: string, v: string) => void (o[k] = v) });
  it("reads the previous release's keys, home first", () => {
    const s = loadSettings(store({ "timezones-zones": '["Europe/London","Asia/Tokyo"]', "timezones-home": "Asia/Tokyo", "timezones-24h": "1", "timezones-range": '{"startCol":1}' }), "UTC");
    assert.deepEqual(s.zones, ["Asia/Tokyo", "Europe/London"]); assert.equal(s.h24, true);
  });
  it("survives bad data", () => { for (const bad of ["{", "null", "[1,2]", '["Mars/X"]', "[]"]) assert.equal(loadSettings(store({ "timezones-zones": bad, "timezones-hours": bad }), "Asia/Kolkata").zones[0], "Asia/Kolkata"); });
  it("round trips", () => { const o: Record<string, string> = {}; const s = { zones: ["UTC", "Asia/Tokyo"], h24: true, hours: { UTC: { start: 0, end: 60 } } }; saveSettings(store(o), s); const r = loadSettings(store(o), "UTC"); assert.deepEqual({ ...r, hours: { ...r.hours } }, s); });
  it("works with storage blocked", () => assert.equal(loadSettings(null, "UTC").zones[0], "UTC"));
});
