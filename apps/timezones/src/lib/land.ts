import { mesh } from "topojson-client";

interface Topology { type: "Topology"; objects: { land: { type: "GeometryCollection"; geometries: Array<{ type: "MultiPolygon"; arcs: number[][][] }> } }; arcs: number[][][]; transform?: { scale: [number, number]; translate: [number, number] } }
export const W = 800, H = 400;
export const px = (lon: number) => ((lon + 180) / 360) * W;
export const py = (lat: number) => ((90 - lat) / 180) * H;

/** Coastlines as one SVG path. Lines break at the date line instead of crossing the map. */
export async function loadLand(): Promise<string> {
  const res = await fetch("/data/land-110m.json");
  if (!res.ok) throw new Error(`land data: ${res.status}`);
  const topo = (await res.json()) as Topology;
  const edge = (lon: number) => Math.abs(lon) > 179.9;
  return mesh(topo, topo.objects.land).coordinates.map((line) => line.map(([lon, lat], i) => {
    const prev = line[i - 1];
    const joined = prev && Math.abs(lon - prev[0]) < 180 && !(edge(lon) && edge(prev[0]));
    return `${joined ? "L" : "M"}${px(lon).toFixed(1)} ${py(lat).toFixed(1)}`;
  }).join("")).join("");
}
