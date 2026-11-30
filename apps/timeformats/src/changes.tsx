import { createMemo, createSignal, For, Show } from "solid-js";
import { Band, Bar, Button, Field, INPUT } from "@muniee/ui/solid";
import { changesIn, MAX_YEAR, MIN_YEAR, nextChange, offsetNow } from "./lib/changes.ts";
import { relative } from "./lib/relative.ts";
import { S } from "./strings.ts";
import { ZoneField } from "./zone-field.tsx";

const CELL = "px-4 py-3 md:px-5";
export function Changes(props: { zone: string }) {
  const now = Date.now(), thisYear = new Date(now).getFullYear();
  const [zone, setZone] = createSignal(() => props.zone), [year, setYear] = createSignal(thisYear), [yearText, setYearText] = createSignal(String(thisYear)), [error, setError] = createSignal("");
  const list = createMemo(() => changesIn(zone(), year()));
  const next = createMemo(() => nextChange(zone(), now));
  const go = (raw: string) => { const n = Number(raw), ok = /^\d{4}$/.test(raw.trim()) && n >= MIN_YEAR && n <= MAX_YEAR; setYearText(raw); setError(ok ? "" : S.yearBad(MIN_YEAR, MAX_YEAR)); if (ok) setYear(n); };
  const utc = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");
  return (
    <>
      <Band>
        <div class="md:grid md:grid-cols-[7fr_5fr]">
          <ZoneField id="ch-zone" zone={zone()} onZone={setZone} class={CELL} />
          <Field id="ch-year" label={S.year} error={error()} class={[CELL, "border-t md:border-t-0 md:border-l"].join(" ")}>
            <div class="flex gap-2">
              <input id="ch-year" class={INPUT} type="text" inputmode="numeric" autocomplete="off" maxlength="4" aria-invalid={error() ? "true" : "false"} aria-describedby="ch-year-msg" value={yearText()} onInput={(e) => go(e.currentTarget.value)} />
              <Button class="self-center px-3" aria-label={S.yearPrev} disabled={year() <= MIN_YEAR} onClick={() => go(String(year() - 1))}>{S.prev}</Button>
              <Button class="self-center px-3" aria-label={S.yearNext} disabled={year() >= MAX_YEAR} onClick={() => go(String(year() + 1))}>{S.next}</Button>
            </div>
          </Field>
        </div>
        <p role="status" class="border-t px-4 py-3 md:px-5">{S.offsetNow(zone(), offsetNow(zone(), now))} {next() ? S.nextChange(next()!.delta, relative(BigInt(next()!.utcMs) * 1_000_000n, BigInt(now) * 1_000_000n)) : S.noNext}</p>
      </Band>
      <Band>
        <Bar title={S.changesIn(year())} />
        <Show when={list().length} fallback={<p class="px-4 py-4 md:px-5">{S.noChanges(zone(), year())}</p>}>
          <ol><For each={list()} keyed={(c) => c.utcMs}>{(c) => (
            <li class="border-b last:border-b-0 md:grid md:grid-cols-[minmax(0,3fr)_minmax(0,5fr)_minmax(0,4fr)]">
              <div class="px-4 pt-3 md:border-r md:px-5 md:py-4"><span class="inline-block border border-ink bg-orange px-1.5 font-mono text-sm font-bold text-on-fill">{c().delta}</span><span class="mt-1 block font-medium">{c().forward ? S.forward : S.back}</span></div>
              <div class="px-4 py-2 text-sm md:border-r md:px-5 md:py-4"><p class="font-mono text-sm">{c().before} {c().from}</p><p class="font-mono text-sm">{c().after} {c().to}</p><p class="mt-1 text-sm text-ink-2">{utc(c().utcMs)}</p></div>
              <div class="px-4 pb-3 text-sm md:px-5 md:py-4"><p class="text-sm font-medium">{c().forward ? S.skipped : S.repeated}</p><p class="font-mono text-sm">{c().span}</p></div>
            </li>
          )}</For></ol>
        </Show>
        <p class="border-t px-4 py-3 text-sm text-ink-2 md:px-5">{S.changesNote}</p>
      </Band>
    </>
  );
}
