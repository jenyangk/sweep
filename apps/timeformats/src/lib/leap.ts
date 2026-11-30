// TAI minus UTC, from the IERS leap second list. Starts where UTC began stepping in whole seconds (1972).
// None has been scheduled after 2017. Update this list if IERS Bulletin C announces one.
const STEPS: ReadonlyArray<readonly [utc: string, taiMinusUtc: number]> = [
  ["1972-01-01", 10], ["1972-07-01", 11], ["1973-01-01", 12], ["1974-01-01", 13], ["1975-01-01", 14], ["1976-01-01", 15], ["1977-01-01", 16],
  ["1978-01-01", 17], ["1979-01-01", 18], ["1980-01-01", 19], ["1981-07-01", 20], ["1982-07-01", 21], ["1983-07-01", 22], ["1985-07-01", 23],
  ["1988-01-01", 24], ["1990-01-01", 25], ["1991-01-01", 26], ["1992-07-01", 27], ["1993-07-01", 28], ["1994-07-01", 29], ["1996-01-01", 30],
  ["1997-07-01", 31], ["1999-01-01", 32], ["2006-01-01", 33], ["2009-01-01", 34], ["2012-07-01", 35], ["2015-07-01", 36], ["2017-01-01", 37],
];
const S = 1_000_000_000n;
export const LEAPS = STEPS.map(([d, offset]) => ({ utc: BigInt(Date.parse(`${d}T00:00:00Z`)) * 1_000_000n, offset: BigInt(offset) * S }));

/** Offset in ns for a UTC instant, or null before 1972. */
export function taiOffset(utcNs: bigint): bigint | null {
  let out: bigint | null = null;
  for (const l of LEAPS) { if (l.utc > utcNs) break; out = l.offset; }
  return out;
}
/** UTC for a TAI reading. A reading inside a leap second maps to the second after it, which UTC counts cannot tell apart. */
export function taiToUtc(taiNs: bigint): { ns: bigint; inLeap: boolean } | null {
  let off: bigint | null = null;
  for (const l of LEAPS) {
    if (l.utc + l.offset <= taiNs) off = l.offset;
    else if (off !== null && l.utc + off <= taiNs) return { ns: l.utc, inLeap: true };
    else break;
  }
  return off === null ? null : { ns: taiNs - off, inLeap: false };
}
