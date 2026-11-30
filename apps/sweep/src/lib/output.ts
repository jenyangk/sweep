import type { ParsedQr } from "./parse-qr";

export type ScanSource = "local" | "remote";

export interface ScanRecord {
  id: string;
  timestamp: number;
  parsed: ParsedQr;
  /**
   * Where the scan came from: "local" (camera/upload/paste on this device)
   * or "remote" (synced from the paired device over the encrypted session).
   * Labels appear in the results table and CSV/TXT exports.
   */
  source: ScanSource;
}

/** Human-readable origin label for exports (CSV/TXT). */
export function describeSource(source: ScanSource): string {
  return source === "remote" ? "paired device" : "this device";
}

function csvCell(s: unknown): string {
  let str = String(s ?? "");
  // Scanned text is untrusted, and a spreadsheet runs a cell that starts like this as a formula.
  if (/^[=+\-@\t\r\n\uFF1D\uFF0B\uFF0D\uFF20]/.test(str)) str = `'${str}`;
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function toCsv(records: ScanRecord[]): string {
  const header = ["#", "timestamp", "type", "content", "fields", "source"];
  const rows = records.map((r, i) => {
    const fields = Object.entries(r.parsed.fields)
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
    return [i + 1, new Date(r.timestamp).toISOString(), r.parsed.type, r.parsed.raw, fields, describeSource(r.source)];
  });
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}

export function toTxt(records: ScanRecord[]): string {
  return records
    .map((r, i) => {
      const time = new Date(r.timestamp).toLocaleString();
      const fields = Object.entries(r.parsed.fields)
        .map(([k, v]) => `  ${k}: ${v}`)
        .join("\n");
      const origin = `  (from ${describeSource(r.source)})`;
      return `[${i + 1}] ${time}\n${r.parsed.type}${origin}\n${r.parsed.raw}${fields ? "\n" + fields : ""}`;
    })
    .join("\n\n");
}

function stamp(): string {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
}

function download(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadCsv(records: ScanRecord[]): void {
  download(`sweep-${stamp()}.csv`, toCsv(records), "text/csv;charset=utf-8");
}

export function downloadTxt(records: ScanRecord[]): void {
  download(`sweep-${stamp()}.txt`, toTxt(records), "text/plain;charset=utf-8");
}

export async function copyResults(records: ScanRecord[]): Promise<boolean> {
  const text = records.map((r) => r.parsed.raw).join("\n");
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}