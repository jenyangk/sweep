// #t=<text>&as=<format id>&tz=<zone>. Untrusted: nothing throws, unknown parts are dropped.
import { isValidTimeZone } from "@muniee/ui/time";
import { formatById } from "./formats.ts";
export interface State { text: string; as: string | null; zone: string | null }
export function parseLink(hash: string): (State & { ignored: boolean }) | null {
  const f = new Map<string, string>();
  let ignored = false;
  for (const p of hash.replace(/^#/, "").slice(0, 1000).split("&")) {
    const i = p.indexOf("=");
    if (i < 1) continue;
    try { f.set(p.slice(0, i), decodeURIComponent(p.slice(i + 1))); } catch { ignored = true; }
  }
  const text = f.get("t");
  if (text === undefined) return ignored ? { text: "", as: null, zone: null, ignored } : null;
  const as = f.get("as") ?? null, zone = f.get("tz") ?? null;
  const okAs = as !== null && !!formatById(as)?.parse, okZone = zone !== null && isValidTimeZone(zone);
  return { text: text.slice(0, 100), as: okAs ? as : null, zone: okZone ? zone : null, ignored: ignored || text.length > 100 || (as !== null && !okAs) || (zone !== null && !okZone) };
}
export function formatLink(s: State): string {
  return `#t=${encodeURIComponent(s.text)}${s.as ? `&as=${s.as}` : ""}${s.zone ? `&tz=${encodeURIComponent(s.zone).replaceAll("%2F", "/")}` : ""}`;
}
