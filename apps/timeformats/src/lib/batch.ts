import { detect, formatById, type Ctx } from "./formats.ts";

export const MAX_LINES = 1000;
export interface BatchRow { line: number; text: string; as: string | null; value: string | null }

/** Each non-empty line read on its own and written in one format. */
export function convertLines(text: string, to: string, c: Ctx): { rows: BatchRow[]; failed: number; dropped: number } {
  const out = formatById(to), all = text.split(/\r\n|\r|\n/).map((t, i) => ({ t: t.trim(), line: i + 1 })).filter((x) => x.t);
  const rows = all.slice(0, MAX_LINES).map(({ t, line }): BatchRow => {
    const m = detect(t, c)[0];
    return { line, text: t, as: m ? formatById(m.id)!.name : null, value: m && out ? out.format(m.ns, c) : null };
  });
  return { rows, failed: rows.filter((r) => r.value === null).length, dropped: all.length - rows.length };
}

// Pasted text is untrusted, and a spreadsheet runs a cell that starts like this as a formula. Numbers are left alone.
const cell = (s: string): string => {
  const t = /^[=+\-@\t\r＝＋－＠]/.test(s) && !/^[+-]?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
};
export const toCsv = (rows: readonly BatchRow[], format: string): string =>
  [["line", "input", "read as", format], ...rows.map((r) => [String(r.line), r.text, r.as ?? "", r.value ?? ""])].map((r) => r.map(cell).join(",")).join("\r\n");
/** One output line per input line, so that it can be pasted back beside the source. */
export const toLines = (rows: readonly BatchRow[]): string => rows.map((r) => r.value ?? "").join("\n");
