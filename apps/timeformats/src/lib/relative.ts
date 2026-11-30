const UNITS: Array<[bigint, string]> = [[31_557_600n, "year"], [86_400n, "day"], [3600n, "hour"], [60n, "minute"], [1n, "second"]];
const part = (n: bigint, name: string) => `${n} ${name}${n === 1n ? "" : "s"}`;
/** Distance between two moments in at most two units, such as "3 hours 40 minutes ago". */
export function relative(ns: bigint, now: bigint): string {
  const d = ns - now, abs = (d < 0n ? -d : d) / 1_000_000_000n;
  const i = UNITS.findIndex(([u]) => abs >= u);
  if (i < 0) return "now";
  const [u, name] = UNITS[i], next = UNITS[i + 1], rest = next ? (abs % u) / next[0] : 0n;
  const t = rest ? `${part(abs / u, name)} ${part(rest, next[1])}` : part(abs / u, name);
  return d < 0n ? `${t} ago` : `in ${t}`;
}
