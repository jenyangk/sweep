import { createMemo, createSignal, flush, For, onSettled, Show } from "solid-js";
import { formatOffset, getLocalParts } from "@muniee/ui/time";
import * as P from "./lib/planner.ts";
import { S } from "./strings.ts";

const pad = (n: number) => String(n).padStart(2, "0");
const HEAD = "sticky left-0 z-2 w-28 min-w-28 border-r border-b bg-paper py-1 pr-2 pl-4 text-left text-sm md:w-42 md:min-w-42 md:px-5 md:text-base";

export function PlanGrid(props: { cols: P.Column[]; zones: readonly string[]; hours: P.HoursByZone; h24: boolean; now: number; range: P.Range | null; onRange: (r: P.Range | null) => void }) {
  let host: HTMLDivElement | undefined;
  let dragging = false, tapped = false;
  const [anchor, setAnchor] = createSignal(-1);
  const inRange = (c: P.Column) => !!props.range && c.start < props.range.end && c.end > props.range.start;
  const nowCol = createMemo(() => props.cols.findIndex((c) => props.now >= c.start && props.now < c.end));
  const first = () => { const r = props.cols.findIndex(inRange); return r >= 0 ? r : nowCol() >= 0 ? nowCol() : Math.min(9, props.cols.length - 1); };
  // Where the keyboard is. Starts over when the day or the order of zones changes.
  const [focus, setFocus] = createSignal<{ r: number; c: number } | null>(() => { void props.cols; void props.zones; return null; });
  const at = createMemo(() => focus() ?? { r: 0, c: first() });
  const clocks = createMemo(() => P.clocksFor(props.zones, props.cols[0].start, props.cols[props.cols.length - 1].end));
  const rows = createMemo(() => props.zones.map((zone) => {
    const clock = clocks().get(zone)!, h = P.hoursFor(props.hours, zone);
    return { zone, offset: formatOffset(clock.offsetAt(props.cols[0].start)), shares: props.cols.map((c) => P.workingShare(c.start, c.end, clock, h)), parts: props.cols.map((c) => getLocalParts(new Date(c.start), zone)) };
  }));
  const everyone = createMemo(() => props.cols.map((_, i) => rows().every((r) => r.shares[i] === 1)));

  const cell = (r: number, c: number) => host?.querySelector<HTMLElement>(`td[data-r="${r}"][data-c="${c}"]`);
  const pos = (t: EventTarget | null) => { const td = (t as Element | null)?.closest?.<HTMLElement>("td[data-c]"); return td ? { r: Number(td.dataset.r), c: Number(td.dataset.c) } : null; };
  const select = (a: number, b: number) => { const [x, y] = a <= b ? [a, b] : [b, a]; props.onRange({ start: props.cols[x].start, end: props.cols[y].end }); };
  const start = (c: number) => { setAnchor(c); select(c, c); };

  const down = (e: PointerEvent) => {
    const p = pos(e.target);
    if (!p || e.button !== 0 || e.pointerType === "touch") return;
    e.preventDefault();
    setFocus(p); dragging = true;
    if (e.shiftKey && anchor() >= 0) select(anchor(), p.c); else start(p.c);
    flush();
    cell(p.r, p.c)?.focus({ preventScroll: true });
  };
  const over = (e: PointerEvent) => { const p = dragging ? pos(e.target) : null; if (p) select(anchor(), p.c); };
  // Touch: a swipe scrolls. A tap starts a range and the next tap ends it.
  const tap = (e: MouseEvent) => {
    const p = pos(e.target);
    if (!p || (e as PointerEvent).pointerType !== "touch") return;
    setFocus(p);
    if (tapped && anchor() >= 0 && props.range) { select(anchor(), p.c); tapped = false; } else { start(p.c); tapped = true; }
  };
  const key = (e: KeyboardEvent) => {
    const p = pos(e.target);
    if (!p) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); start(p.c); return; }
    if (e.key === "Escape") { props.onRange(null); setAnchor(-1); tapped = false; return; }
    const step = ({ ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0], Home: [0, -99], End: [0, 99] } as Record<string, [number, number]>)[e.key];
    if (!step) return;
    e.preventDefault();
    const next = { r: Math.max(0, Math.min(props.zones.length - 1, p.r + step[0])), c: Math.max(0, Math.min(props.cols.length - 1, p.c + step[1])) };
    setFocus(next);
    if (e.shiftKey && step[1]) { const a = anchor() < 0 || !props.range ? p.c : anchor(); setAnchor(a); select(a, next.c); }
    flush();
    cell(next.r, next.c)?.focus();
  };
  onSettled(() => {
    const up = () => { dragging = false; };
    window.addEventListener("pointerup", up);
    // On a narrow screen start at the hour that matters instead of at midnight.
    const td = cell(at().r, at().c);
    if (td && host && host.scrollWidth > host.clientWidth) host.scrollLeft = Math.max(0, td.offsetLeft - host.clientWidth / 2);
    return () => window.removeEventListener("pointerup", up);
  });

  return (
    <div ref={(e) => (host = e)} class="tz-scroll relative overflow-x-auto" onPointerDown={down} onPointerOver={over} onClick={tap} onKeyDown={key}>
      <table role="grid" aria-label={S.gridLabel} aria-multiselectable="true" class="tz-grid w-full border-separate border-spacing-0 font-mono tabular-nums select-none">
        <tbody role="rowgroup">
          <For each={rows()} keyed={(x) => x.zone}>{(row, r) => (
            <tr role="row">
              <th role="rowheader" scope="row" class={HEAD}><span class="block font-sans font-bold break-words">{P.cityOf(row().zone)}</span><span class="block text-xs font-normal text-ink-2">{row().offset}<Show when={r() === 0}>, {S.home}</Show></span></th>
              <For each={props.cols} keyed={(x) => x.start}>{(c, i) => {
                const p = () => row().parts[i()], share = () => row().shares[i()], isNow = () => i() === nowCol();
                const newDay = () => i() === 0 || row().parts[i() - 1].dateKey !== p().dateKey;
                const work = () => share() === 1 && !isNow();
                return (
                  <td role="gridcell" data-r={r()} data-c={i()} tabindex={at().r === r() && at().c === i() ? 0 : -1} aria-selected={inRange(c()) ? "true" : "false"}
                    aria-label={`${P.cityOf(row().zone)}, ${P.dateText(c().start, row().zone)}, ${P.clockText(c().start, row().zone, props.h24)}, ${share() === 1 ? S.working : share() ? S.partly : S.off}${isNow() ? `, ${S.nowTag}` : ""}`}
                    class={["tz-cell relative h-13 min-w-11 cursor-pointer border-r border-b p-0 text-center align-middle text-sm leading-[1.1] last:border-r-0 focus-visible:z-1 focus-visible:-outline-offset-4", {
                      "bg-yellow text-on-fill border-r-on-fill": work(), "border-r-rule-soft": !work(), "tz-cell--now bg-blue text-on-blue focus-visible:outline-on-blue": isNow(), "border-l": newDay() && i() > 0,
                      "before:absolute before:inset-x-0 before:bottom-0 before:h-[5px] before:border-t before:border-ink before:bg-yellow": share() > 0 && share() < 1,
                      "after:pointer-events-none after:absolute after:inset-0 after:border-y-[3px]": inRange(c()), "after:border-on-fill": inRange(c()) && (work() || isNow()), "after:border-ink": inRange(c()) && !work() && !isNow(),
                    }]}>
                    <span aria-hidden="true" class="block min-h-[0.9rem] text-xs font-bold tracking-tighter whitespace-nowrap">{newDay() ? `${P.WEEKDAYS[p().weekday]} ${p().day}` : isNow() && r() === 0 ? S.nowTag : ""}</span>
                    <span aria-hidden="true" class="font-medium">{props.h24 ? pad(p().hour) : `${p().hour % 12 || 12}${p().hour < 12 ? "a" : "p"}`}</span>
                    <span aria-hidden="true" class="block min-h-[0.9rem] text-xs">{p().minute ? `:${pad(p().minute)}` : ""}</span>
                  </td>
                );
              }}</For>
            </tr>
          )}</For>
          <tr role="row">
            <th role="rowheader" scope="row" class={[HEAD, "border-b-0 font-sans font-bold"]}>{S.overlapRow}</th>
            <For each={props.cols} keyed={(x) => x.start}>{(c, i) => (
              <td role="gridcell" aria-label={`${P.clockText(c().start, props.zones[0], props.h24)}, ${everyone()[i()] ? S.allWorking : S.notAll}`} class={["relative h-9 border-r text-center font-bold last:border-r-0", { "border-r-on-fill bg-green text-on-fill": everyone()[i()], "border-r-rule-soft": !everyone()[i()] }]}>
                <Show when={everyone()[i()]} fallback={<svg aria-hidden="true" class="absolute inset-0 size-full stroke-rule-soft" preserveAspectRatio="none" viewBox="0 0 10 10"><line x1="0" y1="10" x2="10" y2="0" stroke-width="1" vector-effect="non-scaling-stroke" /></svg>}><span aria-hidden="true">✓</span></Show>
              </td>
            )}</For>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
