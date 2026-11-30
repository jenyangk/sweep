import { createSignal, flush, For } from "solid-js";
import { Button } from "@muniee/ui/solid";
import * as P from "./lib/planner.ts";
import { S } from "./strings.ts";

const TIME = "h-12 w-full min-w-0 rounded-control border border-ink bg-paper px-1 font-mono text-xs tabular-nums md:w-38 md:px-3.5 md:text-sm";

export function ZoneList(props: { zones: readonly string[]; hours: P.HoursByZone; onOrder: (zones: string[], said: string) => void; onHours: (zone: string, h: P.Hours) => void; onEmptyFocus: () => void }) {
  let host: HTMLUListElement | undefined, dragged: string | null = null;
  const refocus = (zone: string, act: string) => {
    flush();
    const row = [...(host?.children ?? [])].find((li) => (li as HTMLElement).dataset.zone === zone);
    const b = row?.querySelector<HTMLButtonElement>(`button[data-act="${act}"]:not(:disabled)`) ?? row?.querySelector<HTMLButtonElement>("button:not(:disabled)");
    if (b) b.focus(); else props.onEmptyFocus();
  };
  const move = (zone: string, to: number) => {
    if (to < 0 || to >= props.zones.length) return;
    const next = props.zones.filter((z) => z !== zone);
    next.splice(to, 0, zone);
    props.onOrder(next, S.moved(P.cityOf(zone), to + 1));
  };
  return (
    <ul ref={(e) => (host = e)}>
      <For each={props.zones}>{(zone, i) => {
        const name = P.cityOf(zone);
        const [bad, setBad] = createSignal(false);
        const h = () => P.hoursFor(props.hours, zone);
        const change = (which: "start" | "end", input: HTMLInputElement) => {
          const v = P.textToMinutes(input.value), next = { ...h(), [which]: v ?? h()[which] };
          const same = next.start === next.end;
          setBad(same);
          if (v === null || same) input.value = P.minutesToText(h()[which]); else props.onHours(zone, next);
        };
        const remove = () => { const rest = props.zones.filter((z) => z !== zone), near = rest[Math.min(i(), rest.length - 1)]; props.onOrder(rest, S.removed(name)); refocus(near, "remove"); };
        return (
          <li data-zone={zone} draggable="true" class="tz-zone grid cursor-grab items-center gap-x-4 gap-y-3 border-b px-4 py-2 md:px-5 lg:grid-cols-[minmax(0,4fr)_minmax(0,4fr)_auto]"
            onDragStart={(e) => { if ((e.target as Element).closest?.("input")) { e.preventDefault(); return; } dragged = zone; e.dataTransfer?.setData("text/plain", zone); }}
            onDragOver={(e) => { if (dragged) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); const z = dragged; dragged = null; if (z) move(z, i()); }} onDragEnd={() => { dragged = null; }}>
            <div class="min-w-0"><span class="block font-bold">{name}</span><span class="block font-mono text-xs text-ink-2">{zone}{i() === 0 ? `, ${S.home}` : ""}</span></div>
            <div class="flex min-w-0 items-center gap-2">
              <span aria-hidden="true" class="text-ink-2">{S.from}</span><input type="time" step="900" class={["tz-time", TIME]} aria-label={S.fromLabel(name)} value={P.minutesToText(h().start)} onChange={(e) => change("start", e.currentTarget)} />
              <span aria-hidden="true" class="text-ink-2">{S.to}</span><input type="time" step="900" class={["tz-time", TIME]} aria-label={S.toLabel(name)} value={P.minutesToText(h().end)} onChange={(e) => change("end", e.currentTarget)} />
            </div>
            <div class="flex flex-wrap gap-2">
              <Button data-act="up" aria-label={S.upLabel(name)} disabled={i() === 0} onClick={() => { move(zone, i() - 1); refocus(zone, "up"); }}>{S.up}</Button>
              <Button data-act="down" aria-label={S.downLabel(name)} disabled={i() === props.zones.length - 1} onClick={() => { move(zone, i() + 1); refocus(zone, "down"); }}>{S.down}</Button>
              <Button data-act="home" aria-label={S.makeHomeLabel(name)} disabled={i() === 0} onClick={() => { props.onOrder([zone, ...props.zones.filter((z) => z !== zone)], S.homeSet(name)); refocus(zone, "home"); }}>{S.makeHome}</Button>
              <Button data-act="remove" aria-label={S.removeLabel(name)} disabled={props.zones.length === 1} onClick={remove}>{S.remove}</Button>
            </div>
            <p role="alert" class="tz-same text-sm text-red empty:hidden lg:col-span-full">{bad() ? S.sameHours : ""}</p>
          </li>
        );
      }}</For>
    </ul>
  );
}
