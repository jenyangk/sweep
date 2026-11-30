// Pure-logic tests for CSV/TXT export labeling (#3: remote scans are
// included and labeled as from the paired device).
// Run with `npm test -w @muniee/sweep` (node:test, no browser needed).

import { test } from "node:test";
import assert from "node:assert/strict";
import { toCsv, toTxt, type ScanRecord } from "../src/lib/output.ts";

function record(source: "local" | "remote"): ScanRecord {
  return {
    id: "r1",
    timestamp: 1720000000000,
    source,
    parsed: {
      type: "url",
      raw: "https://example.com/qr",
      fields: { url: "https://example.com/qr" },
    },
  };
}

test("toCsv includes a source column labeled for remote scans", () => {
  const csv = toCsv([record("local"), record("remote")]);
  const lines = csv.split("\r\n");
  assert.equal(lines[0], "#,timestamp,type,content,fields,source");
  assert.match(lines[2], /,paired device$/);
  assert.match(lines[1], /,this device$/);
});

test("toTxt labels remote scans as from the paired device", () => {
  const txt = toTxt([record("remote")]);
  assert.match(txt, /\(from paired device\)/);
});

test("toTxt labels local scans as from this device", () => {
  const txt = toTxt([record("local")]);
  assert.match(txt, /\(from this device\)/);
});

test("a cell that a spreadsheet would run as a formula is neutralised", () => {
  const cell = (raw: string) => toCsv([{ ...record("local"), parsed: { type: "text", raw, fields: {} } }]).split("\r\n").slice(1).join("\r\n").split("Z,text,")[1].replace(/,,this device$/, "");
  for (const c of ["=1+1", "+123", "-1", "@SUM(A1)", "\t=1", "\uFF1D1"]) assert.equal(cell(c), `'${c}`);
  assert.equal(cell('=HYPERLINK("http://x","y")'), `"'=HYPERLINK(""http://x"",""y"")"`);
  for (const c of ["a=1", "https://x.example/?a=1", "1-2", "a@b.co"]) assert.equal(cell(c), c);
});

test("the text export is left exactly as scanned", () => {
  assert.match(toTxt([{ ...record("local"), parsed: { type: "text", raw: "=1+1", fields: {} } }]), /\n=1\+1$/);
});
