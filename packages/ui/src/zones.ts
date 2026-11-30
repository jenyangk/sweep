import { getSupportedTimeZones, resolveTimeZoneInput } from "./time.ts";
import { CITY_ALIASES } from "./city-aliases.ts";

export const cityOf = (zone: string): string => (zone === "UTC" ? "utc" : zone.split("/").pop()!.replaceAll("_", " ").toLowerCase());

/** Zones matching a city or zone name, best first. */
export function searchZones(query: string, limit = 6): string[] {
  const t = query.trim().toLowerCase().replaceAll("_", " ");
  if (!t) return [];
  const all = getSupportedTimeZones(), exact = resolveTimeZoneInput(query);
  return [...new Set([
    ...(Object.hasOwn(CITY_ALIASES, t) ? [CITY_ALIASES[t]] : []),
    ...all.filter((z) => cityOf(z).startsWith(t)),
    ...Object.entries(CITY_ALIASES).filter(([a]) => a.startsWith(t)).map(([, z]) => z),
    ...all.filter((z) => z.toLowerCase().replaceAll("_", " ").includes(t)),
    ...(exact ? [exact] : []),
  ])].slice(0, limit);
}
