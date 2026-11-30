import { mesh } from "topojson-client";
import { clear, svgEl } from "@muniee/ui/dom";
import { geoZoneAt } from "./geoZone.ts";
import { nightBands } from "./terminator.ts";
import { loadZoneCoords } from "./zoneCoords.ts";

const W = 800, H = 400, STEPS = 90;
const px = (lon: number) => ((lon + 180) / 360) * W;
const py = (lat: number) => ((90 - lat) / 180) * H;

interface Topology { type: "Topology"; objects: { land: { type: "GeometryCollection"; geometries: Array<{ type: "MultiPolygon"; arcs: number[][][] }> } }; arcs: number[][][]; transform?: { scale: [number, number]; translate: [number, number] } }

async function landPath(): Promise<string> {
  const res = await fetch("/data/land-110m.json");
  if (!res.ok) throw new Error(String(res.status));
  const topo = (await res.json()) as Topology;
  return mesh(topo, topo.objects.land).coordinates
    .map((line) => line.map(([lon, lat], i) => `${i && Math.abs(lon - line[i - 1][0]) < 180 && !(Math.abs(lon) > 179.9 && Math.abs(line[i - 1][0]) > 179.9) ? "L" : "M"}${px(lon).toFixed(1)} ${py(lat).toFixed(1)}`).join("")).join("");
}

export interface WorldMap { svg: SVGSVGElement; update(zones: readonly string[], ms: number): void }

export function createMap(label: string, onPick: (zone: string) => void, onFail: () => void): WorldMap {
  const land = svgEl("path", { class: "tz-map__land" });
  const night = svgEl("g", { class: "tz-map__night" });
  const marks = svgEl("g");
  const grid = svgEl("g", { class: "tz-map__grid" });
  for (let lon = -165; lon < 180; lon += 15) grid.appendChild(svgEl("line", { x1: px(lon), x2: px(lon), y1: 0, y2: H }));
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "tz-map", role: "img", "aria-label": label }, [night, grid, land, marks]);
  landPath().then((d) => land.setAttribute("d", d)).catch(onFail);
  svg.addEventListener("click", (e) => {
    const r = svg.getBoundingClientRect();
    const zone = geoZoneAt(90 - ((e.clientY - r.top) / r.height) * 180, ((e.clientX - r.left) / r.width) * 360 - 180);
    if (zone) onPick(zone);
  });
  let seq = 0;
  return {
    svg,
    update(zones, ms) {
      clear(night);
      for (const b of nightBands(ms, STEPS)) night.appendChild(svgEl("rect", { x: (b.xStart * W).toFixed(2), width: ((b.xEnd - b.xStart) * W).toFixed(2), y: (b.y * H - H / STEPS / 2).toFixed(2), height: (H / STEPS + 0.3).toFixed(2) }));
      const mine = ++seq;
      void loadZoneCoords().then((coords) => {
        if (mine !== seq) return;
        clear(marks);
        zones.forEach((zone, i) => {
          const c = Object.hasOwn(coords, zone) ? coords[zone] : null;
          if (!c) return;
          const t = svgEl("title");
          t.textContent = zone;
          marks.appendChild(svgEl("rect", { class: i ? "tz-map__mark" : "tz-map__mark tz-map__mark--home", x: px(c[1]) - 5, y: py(c[0]) - 5, width: 10, height: 10 }, [t]));
        });
      });
    },
  };
}
