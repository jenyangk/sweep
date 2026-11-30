import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { FORMATS, detect, formatById, weekDate, MIN_NS, MAX_NS } from "../src/lib/formats.ts";
import { LEAPS, taiOffset, taiToUtc } from "../src/lib/leap.ts";
import { formatLink, parseLink } from "../src/lib/link.ts";

const C = { zone: "UTC", browserZone: "UTC" };
const ns = (iso: string, extra = 0n) => BigInt(Date.parse(iso)) * 1_000_000n + extra;
const f = (id: string, t: bigint, zone = "UTC") => formatById(id)!.format(t, { ...C, zone });
const p = (id: string, s: string, zone = "UTC") => formatById(id)!.parse!(s, { ...C, zone });
const X = ns("2026-11-30T16:14:53.945Z", 123_456n);

describe("values", () => {
  for (const [id, want] of [
    ["iso8601-extended", "2026-11-30T16:14:53.945123456Z"], ["iso8601-basic", "20261130T161453.945123456Z"], ["iso8601-week", "2026-W49-1"], ["iso8601-ordinal", "2026-334"],
    ["rfc2822", "Mon, 30 Nov 2026 16:14:53 +0000"], ["unix-seconds", "1796055293"], ["unix-milliseconds", "1796055293945"], ["unix-microseconds", "1796055293945123"], ["unix-nanoseconds", "1796055293945123456"],
    ["windows-filetime", "134405288939451234"], ["windows-ticks", "639316520939451234"], ["modified-julian-date", "61374.677013254"], ["julian-date", "2461375.177013254"],
    ["http-date", "Mon, 30 Nov 2026 16:14:53 GMT"], ["sql-datetime", "2026-11-30 16:14:53.945123456"], ["js-iso-string", "2026-11-30T16:14:53.945Z"], ["tai", "2026-11-30T16:15:30.945123456 TAI"], ["gps-time", "1480090511"],
  ] as const) it(id, () => assert.equal(f(id, X), want));
  it("uses the chosen zone", () => {
    assert.equal(f("iso8601-extended", X, "Asia/Kathmandu"), "2026-11-30T21:59:53.945123456+05:45");
    assert.equal(f("rfc2822", X, "America/St_Johns"), "Mon, 30 Nov 2026 12:44:53 -0330");
  });
  it("floors before 1970", () => { assert.equal(f("unix-seconds", -1n), "-1"); assert.equal(f("iso8601-extended", -1n), "1969-12-31T23:59:59.999999999Z"); });
});

describe("leap seconds", () => {
  it("match the system's list", { skip: !existsSync("/usr/share/zoneinfo/leapseconds") }, () => {
    const M = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
    const sys = readFileSync("/usr/share/zoneinfo/leapseconds", "utf8").split("\n").filter((l) => l.startsWith("Leap")).map((l) => { const [, y, mo, d] = l.split(/\s+/); return BigInt(Date.UTC(+y, M.indexOf(mo), +d + 1)) * 1_000_000n; });
    assert.deepEqual(LEAPS.slice(1).map((l) => l.utc), sys);
    assert.deepEqual(LEAPS.map((l) => l.offset), LEAPS.map((_, i) => BigInt(10 + i) * 1_000_000_000n));
  });
  for (const [t, tai, gps] of [["2000-01-01T00:00:00Z", "2000-01-01T00:00:32.000 TAI", "630720013"], ["1980-01-06T00:00:00Z", "1980-01-06T00:00:19.000 TAI", "0"], ["2017-01-01T00:00:00Z", "2017-01-01T00:00:37.000 TAI", "1167264018"], ["2016-12-31T23:59:59Z", "2017-01-01T00:00:35.000 TAI", "1167264016"]] as const)
    it(t, () => { assert.equal(f("tai", ns(t)), tai); assert.equal(f("gps-time", ns(t)), gps); });
  it("have no value before their systems began", () => { assert.equal(f("tai", ns("1971-12-31T23:59:59Z")), null); assert.equal(f("gps-time", ns("1980-01-05T23:59:59Z")), null); assert.equal(f("windows-filetime", ns("1600-12-31T00:00:00Z")), null); });
  it("round trip around every step", () => { for (const l of LEAPS) for (const d of [-2n, -1n, 0n, 1n, 2n]) { const t = l.utc + d * 1_000_000_000n, o = taiOffset(t); if (o !== null) assert.deepEqual(taiToUtc(t + o), { ns: t, inLeap: false }); } });
  it("flag a reading inside a leap second", () => { assert.equal(p("gps-time", "1167264017")!.note, "leap"); assert.equal(p("iso8601-extended", "2016-12-31T23:59:60Z")!.note, "leap"); assert.equal(p("iso8601-extended", "2016-12-31T12:59:60Z"), null); });
});

describe("round trips", () => {
  const whole = new Set(["unix-seconds", "posix-time", "rfc2822", "http-date", "js-utc-string", "js-date-string", "gps-time", "gps-week"]), ms = new Set(["unix-milliseconds", "js-iso-string", "julian-date", "modified-julian-date"]);
  const day = new Set(["iso8601-date", "iso8601-week", "iso8601-ordinal"]);
  for (const fm of FORMATS.filter((x) => x.parse)) it(`${fm.id} at 400 moments`, () => {
    for (let i = 0; i < 400; i++) {
      const t = ns("1984-01-01T00:00:00Z") + BigInt(i) * 4_567_891_234_567_800n;
      const c = { zone: "UTC", browserZone: "UTC" }, s = fm.format(t, c)!;
      const unit = whole.has(fm.id) ? 1_000_000_000n : ms.has(fm.id) ? 1_000_000n : fm.id === "unix-microseconds" ? 1000n : day.has(fm.id) ? 86_400_000_000_000n : 100n;
      const r = fm.parse!(s, c)!;
      const want = t / unit * unit;
      const diff = r.ns - want;
      assert.ok(fm.id.endsWith("julian-date") ? diff >= -1_000_000n && diff <= 1_000_000n : diff === 0n, `${fm.id} ${s} ${diff}`);
    }
  });
  it("days agree with Date for every day of 400 years", () => { for (let d = Date.UTC(1800, 0); d < Date.UTC(2200, 0); d += 86_400_000) { const s = new Date(d).toISOString().slice(0, 10), t = BigInt(d) * 1_000_000n; assert.equal(f("iso8601-date", t), s); for (const id of ["iso8601-week", "iso8601-ordinal"]) assert.equal(p(id, f(id, t)!)!.ns, t, s); } });
});

describe("parsing", () => {
  it("rejects what is not a real value", () => {
    for (const s of ["", " ", "abc", "1e30", "NaN", "Infinity", "0x10", "2026-02-30", "2026-13-01", "2026-W54-1", "2025-W53-1", "2025-366", "2026-01-01T25:00", "2026-01-01T10:61", "Tue, 30 Nov 2026 16:14:53 GMT", "2026-01-01T00:00:00+25:00", "99999999999999999999999999", "Week 1, 999999s", "1".repeat(101)]) assert.deepEqual(detect(s, C), [], s);
  });
  it("reads offsets, fractions and 24:00", () => {
    assert.equal(p("iso8601-extended", "2026-11-30T10:14:53.5-06:00")!.ns, ns("2026-11-30T16:14:53.500Z"));
    assert.equal(p("iso8601-extended", "2026-11-30T24:00:00Z")!.ns, ns("2026-12-01T00:00:00Z"));
    assert.equal(p("rfc2822", "Mon, 30 Nov 2026 09:14:53 MST")!.ns, ns("2026-11-30T16:14:53Z"));
    assert.equal(p("js-date-string", "Mon Nov 30 2026 10:14:53 GMT-0600 (Mountain Daylight Time)")!.ns, ns("2026-11-30T16:14:53Z"));
  });
  it("local times use the zone and report gaps and repeats", () => {
    assert.equal(p("sql-datetime", "2026-11-30 10:14:53", "America/Edmonton")!.ns, ns("2026-11-30T16:14:53Z"));
    assert.equal(p("iso8601-extended", "2027-03-14T02:30:00", "America/New_York")!.note, "skipped");
    const r = p("iso8601-extended", "2027-11-07T01:30:00", "America/New_York")!;
    assert.equal(r.note, "twice"); assert.equal(r.ns, ns("2027-11-07T05:30:00Z"));
  });
  it("keeps years below 100", () => assert.equal(f("iso8601-date", p("iso8601-date", "0050-03-04")!.ns), "0050-03-04"));
  it("stays in range", () => { for (const fm of FORMATS) for (const t of [MIN_NS, MAX_NS]) fm.format(t, C); assert.equal(p("unix-seconds", "253402300800"), null); });
  it("knows 53-week years", () => { assert.ok(weekDate(2026, 53, 7)); assert.equal(weekDate(2025, 53, 1), null); });
});

describe("detection", () => {
  for (const [s, id] of [["1796055293", "unix-seconds"], ["1796055293945", "unix-milliseconds"], ["1796055293945123", "unix-microseconds"], ["1796055293945123456", "unix-nanoseconds"], ["134405288939451234", "windows-filetime"], ["639316520939451234", "windows-ticks"],
    ["2461375.177013254", "julian-date"], ["61374.677", "modified-julian-date"], ["20261130", "iso8601-basic"], ["0", "unix-seconds"], ["-1", "unix-seconds"], ["2026-11-30", "iso8601-extended"], ["2026-W49-1", "iso8601-week"], ["2026W491", "iso8601-week"], ["2026-334", "iso8601-ordinal"], ["2026-11-30 16:14:53", "sql-datetime"],
    ["Mon, 30 Nov 2026 16:14:53 GMT", "rfc2822"], ["2026-11-30T16:15:30.945 TAI", "tai"], ["Week 2447, 144911s", "gps-week"], ["1796055293.5", "unix-seconds"]] as const) it(`${s} is ${id}`, () => assert.equal(detect(s, C)[0]?.id, id));
  it("offers alternatives", () => assert.ok(detect("1480090511", C).some((m) => m.id === "gps-time")));
});

describe("links", () => {
  it("round trip", () => { const s = { text: "Mon, 30 Nov 2026 16:14:53 +0000", as: "rfc2822", zone: "America/Edmonton" }; assert.deepEqual(parseLink(formatLink(s)), { ...s, ignored: false }); });
  it("drop bad parts", () => { for (const h of ["#t=1&as=nope", "#t=1&as=__proto__", "#t=1&tz=<b>", "#t=%E0%A4%A", "#t=" + "1".repeat(300)]) assert.equal(parseLink(h)!.ignored, true, h); assert.equal(parseLink(""), null); assert.equal(parseLink("#x"), null); });
});
