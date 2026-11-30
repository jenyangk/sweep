import { createMemo, createSignal, flush, For, onSettled, Show } from "solid-js";
import { Band, Bar, Button, CopyButton, Field, Hero, INPUT, Notice, Segmented, Shell } from "@muniee/ui/solid";
import { formatOffset, formatOffsetDelta, getLocalParts, getTimeZoneOffsetMinutes } from "@muniee/ui/time";
import { AddZone } from "./add-zone.tsx";
import { PlanGrid } from "./grid.tsx";
import { buildIcs } from "./lib/ics.ts";
import { formatLink, MAX_ZONES, parseLink } from "./lib/link.ts";
import { browserStore, loadSettings, saveSettings, type Settings } from "./lib/persistence.ts";
import * as P from "./lib/planner.ts";
import { S } from "./strings.ts";
import { WorldMap } from "./world-map.tsx";
import { ZoneList } from "./zones.tsx";

const LENGTHS = ["30", "60", "90"] as const;
const PAD = "px-4 py-4 md:px-5";
const today = (zone: string) => getLocalParts(new Date(), zone).dateKey;
const names = (zones: readonly string[]) => zones.map(P.cityOf).join(", ");
const Key = (props: { color: string; text: string }) => <span class="inline-flex items-center gap-2 text-sm"><span aria-hidden="true" class={["size-3 border border-ink", props.color]} />{props.text}</span>;

export function App() {
  const store = browserStore(), link = parseLink(location.hash), saved = loadSettings(store);
  const shared = !!link?.plan.zones.length;
  const [plan, setPlan] = createSignal<Settings>(shared ? { zones: link!.plan.zones, hours: link!.plan.hours, h24: saved.h24 } : saved);
  const [range, setRange] = createSignal<P.Range | null>(link?.plan.range ?? null);
  const startHome = shared ? link!.plan.zones[0] : saved.zones[0];
  const [date, setDate] = createSignal(link?.plan.date ?? (link?.plan.range ? getLocalParts(new Date(link.plan.range.start), startHome).dateKey : today(startHome)));
  const [length, setLength] = createSignal<(typeof LENGTHS)[number]>("60");
  const [now, setNow] = createSignal(Date.now());
  const [note, setNote] = createSignal([link?.ignored.length ? S.ignored(link.ignored.map((p) => S.parts[p]).join(", ")) : "", shared ? S.fromLink : ""].filter(Boolean).join(" "));
  const [said, say] = createSignal("");
  let addInput: HTMLInputElement | undefined, results: HTMLDivElement | undefined;

  onSettled(() => {
    const timer = setInterval(() => { const t = Math.floor(Date.now() / 900_000); if (t !== Math.floor(now() / 900_000)) setNow(Date.now()); }, 20_000);
    return () => clearInterval(timer);
  });

  const zones = createMemo(() => plan().zones);
  const home = createMemo(() => zones()[0]);
  const hours = () => plan().hours;
  const h24 = () => plan().h24;
  const cols = createMemo(() => P.dayColumns(date(), home()));
  const dayLength = () => (cols()[cols().length - 1].end - cols()[0].start) / P.HOUR;
  const outside = createMemo(() => (range() ? P.outsideHours(range()!, zones(), hours()) : []));
  const found = createMemo(() => P.findSlots(now(), Number(length()), zones(), hours()));
  const changes = createMemo(() => P.upcomingChanges(now(), zones()));
  const verdict = () => (outside().length ? S.rangeOutside(names(outside())) : S.rangeAll);
  const spoken = () => (range() ? `${P.rangeText(range()!, home(), h24())}. ${verdict()}` : "");

  /** Any edit makes the plan the visitor's own: store it and drop the shared link from the address. */
  const edit = (change: Partial<Settings>) => {
    const next = { ...plan(), ...change };
    setPlan(next); saveSettings(store, next); setNote("");
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  };
  const add = (zone: string): string => {
    if (zones().includes(zone)) return S.addDup(P.cityOf(zone));
    if (zones().length >= MAX_ZONES) return S.addFull;
    edit({ zones: [...zones(), zone] }); say(S.added(P.cityOf(zone)));
    return "";
  };
  const pickDate = (key: string) => { if (P.isDateKey(key) && key > "1970-01-01" && key < "2099-12-31") { setDate(key); setRange(null); } };
  const useSlot = (s: P.Slot) => { setRange({ start: s.start, end: s.end }); setDate(getLocalParts(new Date(s.start), home()).dateKey); flush(); results?.scrollIntoView({ block: "nearest" }); };
  const shareLink = () => `${location.origin}${location.pathname}${formatLink({ zones: zones(), date: date(), range: range(), hours: hours() })}`;
  const asText = () => zones().map((z) => `${P.cityOf(z)}: ${P.rangeText(range()!, z, h24())} (${formatOffset(getTimeZoneOffsetMinutes(range()!.start, z))})`).join("\n");
  const [icsSaved, setIcsSaved] = createSignal(false);
  const download = () => {
    const url = URL.createObjectURL(new Blob([buildIcs({ range: range()!, title: S.eventTitle, description: asText(), uid: `${crypto.randomUUID()}@muniee.com`, now: Date.now() })], { type: "text/calendar;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: S.fileName });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setIcsSaved(true); say(S.saved);
    setTimeout(() => setIcsSaved(false), 1400);
  };
  const copy = { copied: S.copied, failed: S.failed, announce: say };

  return (
    <Shell current="timezones" legacyThemeKey="timezones-theme">
      <Band><Hero title={S.title} lede={S.lede} /></Band>
      <Band>
        <div class="md:grid md:grid-cols-2 lg:grid-cols-[minmax(0,5fr)_minmax(0,5fr)_auto]">
          <AddZone onAdd={add} ref={(e) => (addInput = e)} />
          <Field id="tz-date" label={S.dateLabel} class="border-t px-4 py-2 md:border-t-0 md:border-l md:px-5 md:py-3.5">
            <div class="flex gap-1.5">
              <Button class="self-center px-2" aria-label={S.prev} onClick={() => pickDate(P.shiftDate(date(), -1))}>‹</Button>
              <input id="tz-date" type="date" min="1970-01-02" max="2099-12-30" class={[INPUT, "px-1.5 text-[0.8125rem] md:px-3.5 md:text-[0.9375rem]"]} value={date()} onChange={(e) => { pickDate(e.currentTarget.value); flush(); e.currentTarget.value = date(); }} />
              <Button class="self-center px-2" aria-label={S.next} onClick={() => pickDate(P.shiftDate(date(), 1))}>›</Button>
              <Button class="self-center px-2 md:px-4" onClick={() => pickDate(today(home()))}>{S.now}</Button>
            </div>
          </Field>
          <div class="flex items-center gap-4 border-t px-4 py-1.5 md:col-span-2 md:px-5 lg:col-span-1 lg:flex-col lg:items-start lg:gap-1.5 lg:border-t-0 lg:border-l lg:py-3.5">
            <span class="text-sm font-medium">{S.clockLabel}</span>
            <Segmented label={S.clockLabel} items={[["12", S.h12], ["24", S.h24]]} value={h24() ? "24" : "12"} onChange={(v) => edit({ h24: v === "24" })} />
          </div>
        </div>
        <Notice show={!!note()}>{note()}</Notice>
      </Band>
      <Band>
        <Bar title={S.planHeading}><div class="flex flex-wrap gap-x-4"><Key color="bg-yellow" text={S.legendWork} /><Key color="bg-green" text={S.legendAll} /><Key color="bg-blue" text={S.legendNow} /></div></Bar>
        <PlanGrid cols={cols()} zones={zones()} hours={hours()} h24={h24()} now={now()} range={range()} onRange={setRange} />
        <Notice show={dayLength() !== 24}>{S.shortDay(String(dayLength()))}</Notice>
      </Band>
      <Band>
        <Bar title={S.rangeHeading} />
        <div ref={(e) => (results = e)} class="tz-result">
          <Show when={range()} fallback={<div class={[PAD, "flex flex-wrap items-center justify-between gap-3"]}><p class="text-ink-2">{S.rangeEmpty}</p><CopyButton label={S.copyLink} text={shareLink} {...copy} /></div>}>
            <p class={[PAD, "font-bold"]}><Show when={!outside().length}><span aria-hidden="true" class="mr-2 inline-block size-3 border border-ink bg-green" /></Show>{verdict()}</p>
            <div tabindex="0" role="region" aria-label={S.rangeHeading} class="overflow-x-auto border-y focus-visible:-outline-offset-2">
              <table class="w-full font-mono text-sm tabular-nums [&_td]:px-3 [&_td]:py-2 [&_td]:whitespace-nowrap [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th:first-child]:pl-4 md:[&_th:first-child]:pl-5">
                <thead><tr class="border-b"><For each={[S.colZone, S.colTime, S.colHours]}>{(t) => <th scope="col">{t}</th>}</For></tr></thead>
                <tbody><For each={zones()}>{(z) => <tr class="border-b border-rule-soft last:border-b-0"><th scope="row" class="sticky left-0 border-r bg-paper font-sans">{P.cityOf(z)}</th><td>{range() ? P.rangeText(range()!, z, h24()) : ""}</td><td>{outside().includes(z) ? S.outside : S.inside}</td></tr>}</For></tbody>
              </table>
            </div>
            <div class={[PAD, "flex flex-wrap gap-2"]}>
              <CopyButton label={S.copyLink} text={shareLink} tone="primary" {...copy} /><CopyButton label={S.copyText} text={asText} {...copy} />
              <Button tone={icsSaved() ? "ok" : "plain"} onClick={download}>{icsSaved() ? S.saved : S.ics}</Button><Button onClick={() => setRange(null)}>{S.clear}</Button>
            </div>
          </Show>
        </div>
      </Band>
      <Band>
        <Bar title={S.findHeading}><Segmented label={S.lengthLabel} items={LENGTHS.map((n) => [n, S.minutes(Number(n))] as const)} value={length()} onChange={setLength} /></Bar>
        <Show when={found().exact || (found().slots[0]?.outside.length ?? 0) < zones().length} fallback={<p class={PAD}>{S.findNobody}</p>}>
          <p class={PAD}>{found().exact ? S.findExact : S.findNone(found().slots[0].outside.length, zones().length)}</p>
          <ul><For each={found().slots} keyed={(x) => x.start}>{(slot) => (
            <li class="tz-slot grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-t px-4 py-1.5 md:grid-cols-[5fr_5fr_auto] md:px-5">
              <span class="font-mono">{P.rangeText(slot(), home(), h24())}</span>
              <span class={["row-start-2 justify-self-start md:row-start-auto", slot().outside.length ? "text-ink-2" : "bg-green px-2 text-sm font-bold text-on-fill"]}>{slot().outside.length ? S.without(names(slot().outside)) : S.all}</span>
              <Button class="col-start-2 row-span-2 row-start-1 md:col-start-auto md:row-span-1 md:row-start-auto" aria-label={S.useLabel(P.rangeText(slot(), home(), h24()))} onClick={() => useSlot(slot())}>{S.use}</Button>
            </li>
          )}</For></ul>
        </Show>
      </Band>
      <Band>
        <Bar title={S.zonesHeading} />
        <ZoneList zones={zones()} hours={hours()} onOrder={(z, t) => { edit({ zones: z }); say(t); }} onHours={(z, h) => edit({ hours: Object.assign(Object.create(null) as P.HoursByZone, hours(), { [z]: h }) })} onEmptyFocus={() => addInput?.focus()} />
        <p class={[PAD, "text-ink-2"]}>{S.hoursNote}</p>
      </Band>
      <Band>
        <Bar title={S.changesHeading} />
        <div class={PAD}><Show when={changes().length} fallback={<p class="text-ink-2">{S.changesNone}</p>}>
          <ul class="tz-changes"><For each={changes()} keyed={(x) => `${x.zone} ${x.change.utcMs}`}>{(x) => <li class="flex items-baseline gap-2 py-1"><span aria-hidden="true" class="size-3 shrink-0 border border-ink bg-orange" />{S.change(P.cityOf(x().zone), P.dateText(x().change.utcMs, x().zone), x().change.deltaMinutes > 0 ? S.forward : S.back, formatOffsetDelta(Math.abs(x().change.deltaMinutes)).slice(1), formatOffset(x().change.beforeOffsetMinutes), formatOffset(x().change.afterOffsetMinutes))}</li>}</For></ul>
        </Show></div>
      </Band>
      <Band><Bar title={S.mapHeading} /><WorldMap zones={zones()} at={range()?.start ?? now()} onPick={(z) => { const err = add(z); if (err) say(err); }} /></Band>
      <p role="status" class="sr-only">{spoken()}</p>
      <p role="status" class="sr-only">{said()}</p>
    </Shell>
  );
}
