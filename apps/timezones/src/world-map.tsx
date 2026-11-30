import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import { geoZoneAt } from "./lib/geoZone.ts";
import { H, loadLand, px, py, W } from "./lib/land.ts";
import { nightBands } from "./lib/terminator.ts";
import { loadZoneCoords, type Coord } from "./lib/zoneCoords.ts";
import { S } from "./strings.ts";

const STEPS = 90;
const MERIDIANS = Array.from({ length: 23 }, (_, i) => -165 + i * 15);

export function WorldMap(props: { zones: readonly string[]; at: number; onPick: (zone: string) => void }) {
  const [land, setLand] = createSignal("");
  const [failed, setFailed] = createSignal(false);
  const [coords, setCoords] = createSignal<Record<string, Coord>>({});
  onSettled(() => {
    loadLand().then(setLand).catch(() => setFailed(true));
    void loadZoneCoords().then(setCoords);
  });
  const night = createMemo(() => nightBands(props.at, STEPS).map((b) => `M${(b.xStart * W).toFixed(1)} ${(b.y * H - H / STEPS / 2).toFixed(2)}h${((b.xEnd - b.xStart) * W).toFixed(1)}v${(H / STEPS + 0.3).toFixed(2)}h${(-(b.xEnd - b.xStart) * W).toFixed(1)}z`).join(""));
  const marks = createMemo(() => props.zones.flatMap((z, i) => (Object.hasOwn(coords(), z) ? [{ z, home: i === 0, x: px(coords()[z][1]), y: py(coords()[z][0]) }] : [])));
  const pick = (e: MouseEvent & { currentTarget: SVGSVGElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const zone = geoZoneAt(90 - ((e.clientY - r.top) / r.height) * 180, ((e.clientX - r.left) / r.width) * 360 - 180);
    if (zone) props.onPick(zone);
  };
  return (
    <div class="px-4 py-4 md:px-5">
      <svg class="tz-map mb-3 block h-auto w-full cursor-crosshair border" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={S.mapLabel} onClick={pick}>
        <path class="fill-rule-soft" d={night()} />
        <For each={MERIDIANS}>{(lon) => <line class="stroke-ink-2" stroke-width="0.25" x1={px(lon)} x2={px(lon)} y1="0" y2={H} />}</For>
        <path class="fill-none stroke-ink" stroke-width="0.8" d={land()} />
        <For each={marks()} keyed={(x) => x.z}>{(m) => <rect class={["stroke-ink", { "fill-ink": m().home, "fill-paper": !m().home }]} stroke-width="2" x={m().x - 5} y={m().y - 5} width="10" height="10"><title>{m().z}</title></rect>}</For>
      </svg>
      <p class="text-ink-2"><Show when={failed()} fallback={S.mapNote}>{S.mapFail}</Show></p>
    </div>
  );
}
