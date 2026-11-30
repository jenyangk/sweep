import { createMemo, createSignal, flush, For, onSettled, Show } from "solid-js";
import { Band, Bar, Button, CopyButton, Field, Hero, INPUT, Notice, Segmented, Shell } from "@muniee/ui/solid";
import { getSupportedTimeZones, getVisitorTimeZone, resolveTimeZoneInput } from "@muniee/ui/time";
import { detect, FORMATS, formatById, type Category, type Format, type Match } from "./lib/formats.ts";
import { formatLink, parseLink } from "./lib/link.ts";
import { relative } from "./lib/relative.ts";
import { S } from "./strings.ts";

const CATS: readonly Category[] = ["iso", "unix", "science", "system", "web"];
const nowNs = () => BigInt(Date.now()) * 1_000_000n;

export function App() {
  const browserZone = getVisitorTimeZone();
  const link = parseLink(location.hash);
  const [text, setText] = createSignal(link?.text ?? "");
  const [chosen, setChosen] = createSignal<string | null>(link?.as ?? null);
  const [zone, setZone] = createSignal(link?.zone ?? browserZone);
  const [zoneText, setZoneText] = createSignal(link?.zone ?? browserZone);
  const [zoneError, setZoneError] = createSignal("");
  const [linkNote, setLinkNote] = createSignal(!!link?.ignored);
  const [frozen, setFrozen] = createSignal<bigint | null>(null);
  const [now, setNow] = createSignal(nowNs());
  const [cat, setCat] = createSignal<Category | "all">("all");
  const [said, announce] = createSignal("");
  let input: HTMLInputElement | undefined;

  onSettled(() => {
    const timer = setInterval(() => setNow(nowNs()), 1000);
    return () => clearInterval(timer);
  });

  const ctx = createMemo(() => ({ zone: zone(), browserZone }));
  const typed = () => text().trim();
  const matches = createMemo(() => detect(typed(), ctx()));
  const match = createMemo((): Match | undefined => {
    const id = chosen();
    if (!typed() || !id) return matches()[0];
    const r = formatById(id)?.parse?.(typed(), ctx());
    return r ? { ...r, id } : undefined;
  });
  const error = () => (!typed() || match() ? "" : chosen() ? S.unreadAs(typed(), formatById(chosen()!)!.name) : S.unread(typed()));
  const moment = createMemo(() => (typed() ? match()?.ns ?? null : frozen() ?? now()));
  const valueOf = (f: Format) => { const m = moment(); return m === null ? null : f.format(m, ctx()); };
  const iso = () => valueOf(FORMATS[0]) ?? "";
  const options = createMemo(() => [...new Set([...matches().map((m) => m.id), ...(chosen() && typed() ? [chosen()!] : [])])]);

  const pickZone = (z: string) => { setZone(z); setZoneText(z); setZoneError(""); };
  const submitZone = (raw: string) => { setZoneText(raw); const z = resolveTimeZoneInput(raw); if (z) pickZone(z); else setZoneError(S.zoneBad(raw.slice(0, 60))); };
  const type = (v: string) => { setText(v); setChosen(null); setLinkNote(false); flush(); if (v.trim() && match()) announce(`${formatById(match()!.id)!.name}: ${iso()}`); };
  const pause = () => { if (typed()) { type(""); setFrozen(null); input?.focus(); } else { const n = nowNs(); setNow(n); setFrozen(frozen() === null ? n : null); } };
  const shareLink = () => `${location.origin}${location.pathname}${formatLink({ text: typed() || iso(), as: typed() ? match()?.id ?? null : null, zone: zone() })}`;
  const copyText = { copied: S.copied, failed: S.failed, announce };
  const note = () => match()?.note;

  return (
    <Shell current="timeformats" legacyThemeKey="timeformats-theme">
      <Band><Hero title={S.title} lede={S.lede} /></Band>
      <Band>
        <div class="md:grid md:grid-cols-[7fr_5fr]">
          <Field id="tf-in" label={S.inputLabel} error={error()} class="px-4 py-2 md:px-5 md:py-3.5">
            <div class="flex gap-2">
              <input ref={(e) => (input = e)} id="tf-in" class={INPUT} type="text" autocomplete="off" spellcheck="false" maxlength="100" placeholder={S.placeholder} aria-invalid={error() ? "true" : "false"} aria-describedby="tf-in-msg" value={text()} onInput={(e) => type(e.currentTarget.value)} />
              <Button class="self-center" onClick={pause}>{typed() ? S.clear : frozen() === null ? S.pause : S.resume}</Button>
            </div>
          </Field>
          <Field id="tf-zone" label={S.zoneLabel} error={zoneError()} class="border-t px-4 py-2 md:border-t-0 md:border-l md:px-5 md:py-3.5">
            <div class="flex gap-2">
              <input id="tf-zone" class={INPUT} type="text" list="tf-zones" autocomplete="off" spellcheck="false" aria-invalid={zoneError() ? "true" : "false"} aria-describedby="tf-zone-msg" value={zoneText()} onInput={(e) => setZoneText(e.currentTarget.value)} onChange={(e) => submitZone(e.currentTarget.value)} />
              <Button class="self-center px-3" onClick={() => pickZone(browserZone)}>{S.local}</Button>
              <Button class="self-center px-3" onClick={() => pickZone("UTC")}>{S.utc}</Button>
            </div>
            <datalist id="tf-zones"><For each={getSupportedTimeZones()}>{(z) => <option value={z} />}</For></datalist>
          </Field>
        </div>
        <Notice show={linkNote()}>{S.ignored}</Notice>
        <Notice show={!!note()}>{S.notes[note()!]}</Notice>
      </Band>
      <Band>
        <div class="md:grid md:grid-cols-[minmax(0,1fr)_auto]">
          <div class="px-4 py-2 md:px-5 md:py-4">
            <div class="flex items-center gap-2">
              <span data-live={!typed() && frozen() === null ? "true" : "false"} class="tf-tag border border-ink px-2 text-sm font-bold data-[live=true]:border-blue data-[live=true]:bg-blue data-[live=true]:text-on-blue">{typed() ? S.moment : frozen() === null ? S.live : S.paused}</span>
              <p class="text-ink-2"><Show when={moment() !== null}>{relative(moment()!, now())}</Show></p>
            </div>
            <p class="tf-big min-h-[1.5em] font-mono text-lg font-bold break-all tabular-nums md:text-2xl">{iso()}</p>
          </div>
          <div class="flex flex-wrap items-end gap-3 border-t px-4 py-2 md:border-t-0 md:border-l md:px-5 md:py-4">
            <Field id="tf-as" label={S.readAs} hidden={!options().length}>
              <select id="tf-as" class={INPUT} onChange={(e) => setChosen(e.currentTarget.value)}>
                <For each={options()}>{(id) => <option value={id} selected={id === (chosen() ?? match()?.id)}>{formatById(id)!.name}</option>}</For>
              </select>
            </Field>
            <CopyButton label={S.copyLink} text={shareLink} tone="primary" {...copyText} />
          </div>
        </div>
      </Band>
      <Band>
        <Bar title={S.formats}><Segmented label={S.filter} items={[["all", S.all], ...CATS.map((c) => [c, S.cat[c]] as const)]} value={cat()} onChange={setCat} /></Bar>
        <For each={CATS}>{(c) => (
          <div hidden={cat() !== "all" && cat() !== c} class="border-b md:grid md:grid-cols-[8rem_minmax(0,1fr)]">
            <h3 class="border-b px-4 py-2.5 md:border-r md:border-b-0 md:px-5 md:py-4">{S.cat[c]}</h3>
            <table class="tf-table block md:table md:w-full">
              <thead class="sr-only"><tr><th scope="col">{S.colFormat}</th><th scope="col">{S.colValue}</th><th scope="col">{S.colCopy}</th></tr></thead>
              <tbody class="block md:table-row-group">
                <For each={FORMATS.filter((f) => f.category === c)}>{(f) => {
                  const value = createMemo(() => valueOf(f));
                  return (
                    <tr class="grid grid-cols-[minmax(0,1fr)_auto] items-center border-b border-rule-soft px-4 py-1.5 last:border-b-0 md:table-row md:p-0">
                      <th scope="row" class="text-left font-medium md:w-96 md:px-5 md:py-1.5"><span class="block">{f.name}</span><span class="block text-[0.8125rem] leading-tight font-normal text-ink-2">{f.hint}</span></th>
                      <td class="md:py-1.5"><code class={{ "font-sans text-sm text-ink-2": value() === null, "text-[0.9375rem] break-words": value() !== null }}>{value() ?? (moment() === null ? "" : S.none)}</code></td>
                      <td class="col-start-2 row-span-2 row-start-1 pl-3 md:w-px md:py-1 md:pr-5"><CopyButton label={S.copy} aria={S.copyLabel(f.name)} text={() => value() ?? ""} disabled={value() === null} {...copyText} /></td>
                    </tr>
                  );
                }}</For>
              </tbody>
            </table>
          </div>
        )}</For>
        <p class="px-4 py-4 text-sm text-ink-2 md:px-5">{S.note}</p>
      </Band>
      <p role="status" class="sr-only">{said()}</p>
    </Shell>
  );
}
