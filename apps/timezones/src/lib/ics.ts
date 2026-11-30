// RFC 5545 event file. UTC times only, so no VTIMEZONE is needed.
import type { Range } from "./planner.ts";

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");
export const escapeText = (s: string): string =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");

/** Fold at 75 octets without splitting a UTF-8 sequence. */
export function fold(line: string): string {
  const out: string[] = [];
  let cur = "", size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > 75) { out.push(cur); cur = " "; size = 1; }
    cur += ch; size += n;
  }
  out.push(cur);
  return out.join("\r\n");
}

export interface IcsEvent { range: Range; title: string; description: string; uid: string; now: number }
export function buildIcs(e: IcsEvent): string {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//muniee//timezones//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${escapeText(e.uid)}`, `DTSTAMP:${stamp(e.now)}`, `DTSTART:${stamp(e.range.start)}`, `DTEND:${stamp(e.range.end)}`,
    `SUMMARY:${escapeText(e.title)}`, `DESCRIPTION:${escapeText(e.description)}`, "END:VEVENT", "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}
