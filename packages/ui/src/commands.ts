// What the command palette offers for a piece of text. Pure: the palette renders these and follows the links.
// Text travels in the URL hash, which browsers do not send to a server.
import { TOOLS, type ToolId } from "./tools.ts";
import { cityOf, searchZones } from "./zones.ts";

export interface Command { id: string; label: string; detail: string; tool?: ToolId; hash?: string; theme?: true }

const MAX = 100;
// A lone half of an emoji cannot be encoded.
const enc = (s: string) => encodeURIComponent(s.replace(/\p{Surrogate}/gu, "\ufffd")).replaceAll("%2F", "/");

const VALUE = "(?:\\d{1,4}|[a-z]{3})";
const ATOM = `(?:[*?]|l(?:-\\d{1,2})?w?|${VALUE}(?:-${VALUE})?(?:[lw]|#[1-5])?)(?:/\\d{1,4})?`;
const CRON_FIELD = new RegExp(`^${ATOM}(?:,${ATOM})*$`, "i");
/** 5 or 6 fields that look like cron. The cron page reports any value that is out of range. */
export function cronMode(text: string): "standard" | "ncron" | null {
  const f = text.trim().split(/\s+/);
  if ((f.length !== 5 && f.length !== 6) || !f.every((x) => CRON_FIELD.test(x)) || !f.slice(0, 3).some((x) => /[\d*?]/.test(x))) return null;
  // "30 nov 2026 10 00" is a date: minutes and hours are never names.
  if (f.slice(0, f.length - 3).some((x) => /^[a-z]/i.test(x))) return null;
  if (/^\d{4}$/.test(f[2] ?? "") || /^\d{3,4}$/.test(f[0])) return null;
  return f.length === 5 ? "standard" : "ncron";
}

/** Text that is worth handing to timeformats, which decides what it is. */
export function looksLikeTime(text: string): boolean {
  const s = text.trim();
  if (!s || s.length > MAX) return false;
  return /^[+-]?\d{4,}(\.\d+)?$/.test(s) || /^[+-]?\d+\.\d+$/.test(s) || /^\d{4}-(\d{2}|W\d{2}|\d{3})/i.test(s) || /^\d{8}T\d/.test(s)
    || (/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(s) && /\d{4}/.test(s)) || /^week \d{1,5}, *\d+/i.test(s) || /^\/Date\(-?\d+\)\/$/.test(s);
}

// Tools inside timeformats. The ids are its #v= names.
const VIEWS = [
  ["batch", "convert many times at once", "batch convert many times at once bulk epoch list csv"],
  ["duration", "durations and time between two dates", "durations and time between two dates difference elapsed seconds iso 8601 period"],
  ["changes", "clock changes by timezone", "clock changes by timezone dst daylight saving transitions"],
] as const;

export function suggest(query: string, zone: string): Command[] {
  const raw = query.trim().slice(0, MAX), q = raw.toLowerCase(), out: Command[] = [];
  const mode = cronMode(raw);
  if (mode) out.push({ id: "cron-expr", label: `explain ${raw.replace(/\s+/g, " ")}`, detail: "cron", tool: "cron", hash: `#${mode === "standard" ? "c" : "n"}=${raw.split(/\s+/).map(enc).join("_")}` });
  if (!mode && looksLikeTime(raw)) out.push({ id: "time", label: `convert ${raw}`, detail: "timeformats", tool: "timeformats", hash: `#t=${enc(raw)}` });
  const named = TOOLS.filter((t) => !q || t.name.includes(q));
  for (const t of named) out.push({ id: t.id, label: t.name, detail: t.description, tool: t.id });
  if (q && "toggle theme dark light".includes(q) || !q) out.push({ id: "theme", label: "switch theme", detail: "dark or light", theme: true });
  if (q.length > 2) for (const [id, label, words] of VIEWS) if (words.includes(q)) out.push({ id, label, detail: "timeformats", tool: "timeformats", hash: `#v=${id}` });
  if (!mode && q.length > 1) for (const z of searchZones(raw, 5)) {
    const zones = z === zone ? [z] : [zone, z];
    out.push({ id: `zone-${z}`, label: z === zone ? `show ${cityOf(z)}` : `compare with ${cityOf(z)}`, detail: z, tool: "timezones", hash: `#z=${zones.map(enc).join(",")}` });
  }
  // Last resort: a tool whose description mentions it.
  if (q.length > 2) for (const t of TOOLS) if (!out.some((c) => c.id === t.id) && t.description.includes(q)) out.push({ id: t.id, label: t.name, detail: t.description, tool: t.id });
  return out;
}

/** Where a command goes. On its own page it stays on this host, so local previews work. */
export function hrefOf(c: Command, current: ToolId | "landing", path: string): string {
  if (!c.tool) return "";
  return (c.tool === current ? path : TOOLS.find((t) => t.id === c.tool)!.url) + (c.hash ?? "");
}
