// Night side of the earth as map bands. Accurate to a fraction of a degree, enough for a world map.
export interface Band { y: number; xStart: number; xEnd: number }
const R = Math.PI / 180;

/** Point where the sun is overhead, in degrees. */
export function subsolarPoint(ms: number): { lat: number; lon: number } {
  const n = ms / 86_400_000 + 2440587.5 - 2451545;
  const g = (357.528 + 0.9856003 * n) * R;
  const lambda = (280.466 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R;
  const eps = (23.439 - 4e-7 * n) * R;
  // Equation of time, in degrees of longitude.
  const eot = -1.915 * Math.sin(g) - 0.02 * Math.sin(2 * g) + 2.466 * Math.sin(2 * lambda) - 0.053 * Math.sin(4 * lambda);
  const lon = 180 - (((ms / 86_400_000) % 1) * 360 + eot);
  return { lat: Math.asin(Math.sin(eps) * Math.sin(lambda)) / R, lon: ((lon + 540) % 360) - 180 };
}

/** Night spans per latitude row, as fractions of the map. A wrapped span becomes two bands. */
export function nightBands(ms: number, steps = 90): Band[] {
  const { lat, lon } = subsolarPoint(ms);
  const out: Band[] = [];
  for (let i = 0; i < steps; i++) {
    const y = (i + 0.5) / steps;
    const c = -Math.tan((90 - y * 180) * R) * Math.tan(lat * R);
    if (c < -1) continue;
    if (c > 1) { out.push({ y, xStart: 0, xEnd: 1 }); continue; }
    const half = Math.acos(c) / R;
    const a = (((lon + half + 180) / 360) % 1 + 1) % 1, b = a + (360 - 2 * half) / 360;
    if (b <= 1) out.push({ y, xStart: a, xEnd: b });
    else out.push({ y, xStart: a, xEnd: 1 }, { y, xStart: 0, xEnd: b - 1 });
  }
  return out;
}
