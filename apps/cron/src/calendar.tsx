import { createMemo, createSignal, flush, For, Show } from "solid-js";
import { Bar, Button } from "@muniee/ui/solid";
import { formatLocalRun, formatOffset, formatOffsetDelta, formatShortDate, formatUtcRun, getLocalParts, type OffsetTransition } from "@muniee/ui/time";
import type { CalendarDay, CalendarResult, ClockChangeWarning } from "./lib/cronHelpers.ts";
import { STRINGS as S } from "./strings.ts";
import { Badge, DataTable } from "./table.tsx";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] as const;
const LIMIT = 100;
const PAD = "px-4 py-3 md:px-5";
const Key = (p: { color: string; text: string }) => <span class="inline-flex items-center gap-2 text-sm"><span aria-hidden="true" class={["size-3 border border-ink", p.color]} />{p.text}</span>;

/** Clock changes with their effect on this schedule, or a line saying there is none. */
function Changes(props: { transitions: OffsetTransition[]; warnings: ClockChangeWarning[]; dated?: boolean }) {
  const lines = createMemo(() => props.transitions.flatMap((t) => {
    const warned = props.warnings.filter((w) => w.transition.utcMs === t.utcMs), delta = formatOffsetDelta(t.deltaMinutes), day = props.dated ? `${t.dayKey} ` : "";
    return warned.length ? warned.map((w) => ({ tag: `${day}${w.kind}`, event: true, text: w.summary })) : [{ tag: `${day}dst ${delta}`, event: false, text: `clock changes ${delta} (${formatOffset(t.beforeOffsetMinutes)} to ${formatOffset(t.afterOffsetMinutes)}). ${S.calendarClockNoEffect}` }];
  }));
  return <Show when={lines().length}><ul class={["cron-changes border-b", PAD]}><For each={lines()} keyed={false}>{(l) => <li class="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-1 text-sm"><Badge tone={l().event ? "event" : "plain"}>{l().tag}</Badge><span>{l().text}</span></li>}</For></ul></Show>;
}

function label(d: CalendarDay): string {
  const runs = d.isPast ? S.calendarDayPast : d.isUncalculated ? S.calendarUncalculatedTag : S.calendarDayRunsCount(d.runs.length);
  return [`${S.calendarWeekdays[d.weekday]} ${MONTHS[d.month - 1]} ${d.day} ${d.year}`, ...(d.isToday ? [S.calendarTodayTag] : []), runs, ...d.transitions.map((t) => `clock change ${formatOffsetDelta(t.deltaMinutes)}`)].join(", ");
}

function DayRuns(props: { day: CalendarDay; timeZone: string; seconds: boolean }) {
  const [all, setAll] = createSignal(() => { void props.day.dateKey; return false; });
  const title = () => formatShortDate(props.day.year, props.day.month, props.day.day, props.day.weekday);
  const runs = () => (all() ? props.day.runs : props.day.runs.slice(0, LIMIT));
  const empty = () => (props.day.isPast ? S.calendarDayPast : props.day.isUncalculated ? S.calendarDayUncalculated : S.calendarDayNoRuns);
  return (
    <>
      <div class={["flex flex-wrap items-baseline justify-between gap-x-4 border-b", PAD]}><h3>{title()}</h3><span class="font-mono text-sm text-ink-2">{S.calendarDayRunsCount(props.day.runs.length)}</span></div>
      <Changes transitions={props.day.transitions} warnings={props.day.warnings} />
      <Show when={props.day.runs.length} fallback={<p class={PAD}>{empty()}</p>}>
        <DataTable label={`${title()} runs table`} heads={[S.nextRunsColIndex, S.nextRunsColLocal(props.timeZone), S.nextRunsColUtc]}>
          <For each={runs()} keyed={false}>{(d, i) => { const p = createMemo(() => getLocalParts(d(), props.timeZone)); return <tr><th scope="row">{i + 1}</th><td>{props.seconds ? p().timeKey : p().timeKey.slice(0, 5)} {p().offsetLabel}</td><td>{formatUtcRun(d(), props.seconds)}</td></tr>; }}</For>
        </DataTable>
        <Show when={!all() && props.day.runs.length > LIMIT}><div class={PAD}><Button onClick={() => setAll(true)}>{S.calendarShowAllRuns(props.day.runs.length)}</Button></div></Show>
      </Show>
    </>
  );
}

export function Calendar(props: { cal: CalendarResult; seconds: boolean }) {
  let host: HTMLDivElement | undefined;
  const [selected, setSelected] = createSignal<string | null>(null);
  const [moved, setMoved] = createSignal<string | null>(null);
  const index = (key: string | null) => props.cal.days.findIndex((d) => d.dateKey === key);
  const day = createMemo(() => props.cal.days[index(selected())]);
  const focus = createMemo(() => [index(moved()), index(selected()), props.cal.days.findIndex((d) => d.isToday), 0].find((i) => i >= 0)!);
  const go = (to: number) => { const d = props.cal.days[Math.max(0, Math.min(props.cal.days.length - 1, to))]; setMoved(d.dateKey); flush(); host?.querySelector<HTMLElement>(`button[data-date-key="${d.dateKey}"]`)?.focus(); };
  const key = (e: KeyboardEvent, i: number) => {
    const to = ({ ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + 7, ArrowUp: i - 7, Home: i - (i % 7), End: i - (i % 7) + 6, PageUp: 0, PageDown: props.cal.days.length - 1 } as Record<string, number>)[e.key];
    if (to !== undefined) { e.preventDefault(); go(to); }
  };
  const pick = (d: CalendarDay) => { setSelected(d.dateKey); setMoved(d.dateKey); };
  return (
    <>
      <Bar title={S.calendarHeading}>
        <span class="font-mono text-sm text-ink-2">{S.calendarSummary(props.cal.totalRuns, props.cal.capped)}</span>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1"><Key color="bg-orange" text={S.calendarLegendRun} /><Key color="bg-blue" text={S.calendarLegendToday} /><span class="inline-flex items-center gap-2 text-sm"><span aria-hidden="true"><Badge>dst</Badge></span>{S.calendarLegendClock}</span></div>
      </Bar>
      <Show when={props.cal.capped && props.cal.cappedAt}>{(at) => <p class={["border-b text-sm", PAD]}><Badge tone="event">capped</Badge> {S.calendarCappedNotice(props.cal.maxRuns, formatLocalRun(at(), props.cal.timeZone, props.seconds))}</p>}</Show>
      <Changes transitions={props.cal.transitions} warnings={props.cal.warnings} dated />
      <div ref={(e) => (host = e)} class="overflow-x-auto">
        <table role="grid" aria-label={S.calendarGridLabel} class="cron-cal w-full min-w-72 table-fixed border-collapse font-mono">
          <thead><tr role="row"><For each={S.calendarWeekdays}>{(w) => <th role="columnheader" scope="col" class="border-r border-b border-rule-soft py-2 text-xs last:border-r-0 md:text-sm">{w}</th>}</For></tr></thead>
          <tbody>
            <For each={[0, 7, 14, 21, 28]}>{(from) => (
              <tr role="row">
                <For each={props.cal.days.slice(from, from + 7)} keyed={(d) => d.dateKey}>{(d, c) => {
                  const i = () => from + c(), on = () => selected() === d().dateKey, runs = () => d().runs.length > 0;
                  return (
                    <td role="gridcell" aria-selected={on() ? "true" : "false"} class={["relative border-r border-b p-0 last:border-r-0", { "border-on-fill bg-orange text-on-fill": runs(), "border-rule-soft": !runs() }]}>
                      <Show when={!runs()}><svg aria-hidden="true" class="pointer-events-none absolute inset-0 size-full stroke-rule-soft" preserveAspectRatio="none" viewBox="0 0 10 10"><line x1="0" y1="10" x2="10" y2="0" stroke-width="1" vector-effect="non-scaling-stroke" /></svg></Show>
                      <button type="button" data-date-key={d().dateKey} tabindex={i() === focus() ? 0 : -1} aria-pressed={on() ? "true" : "false"} aria-label={label(d())} onClick={() => pick(d())} onKeyDown={(e) => key(e, i())}
                        class={["relative flex min-h-17 w-full flex-col justify-between border-t-[3px] px-1.5 py-1 text-left text-sm focus-visible:z-1 focus-visible:-outline-offset-4 md:px-2", { "border-transparent": !d().isToday && !on(), "border-blue": d().isToday || on(), "text-ink-2": d().isPast || d().isUncalculated, "focus-visible:outline-on-fill": runs() }]}>
                        <span class="flex w-full flex-wrap items-center justify-between gap-x-1 font-bold">{d().day === 1 || i() === 0 ? `${MONTHS[d().month - 1]} ${d().day}` : String(d().day)}<Show when={d().isToday || on()}><span class={["px-1 text-xs", { "bg-blue text-on-blue": true, "max-md:hidden": !d().isToday }]}>{d().isToday ? S.calendarTodayTag : "✓"}</span></Show></span>
                        <span class="flex flex-wrap gap-x-1 text-xs font-bold">{runs() ? d().runs.length : d().isUncalculated ? "..." : ""}<Show when={d().transitions[0]}>{(t) => <span class="border border-current bg-paper px-0.5 text-ink">dst {formatOffsetDelta(t().deltaMinutes)}</span>}</Show></span>
                      </button>
                    </td>
                  );
                }}</For>
              </tr>
            )}</For>
          </tbody>
        </table>
      </div>
      <div aria-live="polite" class="cron-day"><Show when={day()} fallback={<p class={["text-ink-2", PAD]}>{S.calendarNoSelection}</p>}>{(d) => <DayRuns day={d()} timeZone={props.cal.timeZone} seconds={props.seconds} />}</Show></div>
    </>
  );
}
