import { createMemo, createSignal, For, Show } from "solid-js";
import { Band, Bar, Button, CopyButton, Field, INPUT } from "@muniee/ui/solid";
import { convertLines, MAX_LINES, toCsv, toLines } from "./lib/batch.ts";
import { FORMATS, formatById } from "./lib/formats.ts";
import { S } from "./strings.ts";
import { ZoneField } from "./zone-field.tsx";

const CELL = "px-4 py-3 md:px-5", TD = "border-b border-rule-soft px-4 py-1.5 text-left group-last:border-b-0 md:first:pl-5";

export function Batch(props: { zone: string }) {
  const [text, setText] = createSignal(""), [to, setTo] = createSignal("iso8601-extended"), [zone, setZone] = createSignal(() => props.zone);
  const result = createMemo(() => convertLines(text(), to(), { zone: zone(), browserZone: props.zone }));
  const any = () => result().rows.length > 0;
  const summary = () => (any() ? [S.batchCount(result().rows.length), result().failed ? S.batchFailed(result().failed) : "", result().dropped ? S.batchDropped(result().dropped, MAX_LINES) : ""].filter(Boolean).join(" ") : "");
  const download = () => {
    const url = URL.createObjectURL(new Blob([toCsv(result().rows, formatById(to())!.name)], { type: "text/csv;charset=utf-8" })), a = document.createElement("a");
    a.href = url; a.download = "timestamps.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <>
      <Band>
        <div class="md:grid md:grid-cols-[7fr_5fr]">
          <Field id="batch-in" label={S.batchLabel} class={[CELL, "md:border-r"].join(" ")}>
            <textarea id="batch-in" rows="8" spellcheck="false" autocomplete="off" class="resize-y rounded-control border border-ink bg-paper px-3.5 py-2.5 font-mono text-[0.9375rem] text-ink placeholder:text-ink-2" placeholder={"1764547200\n2026-11-30T12:00:00Z"} value={text()} onInput={(e) => setText(e.currentTarget.value)} />
          </Field>
          <div class="border-t md:border-t-0">
            <Field id="batch-to" label={S.batchTo} class={CELL}>
              <select id="batch-to" class={INPUT} onChange={(e) => setTo(e.currentTarget.value)}><For each={FORMATS}>{(f) => <option value={f.id} selected={f.id === to()}>{f.name}</option>}</For></select>
            </Field>
            <ZoneField id="batch-zone" zone={zone()} onZone={setZone} class={[CELL, "border-t"].join(" ")} />
          </div>
        </div>
      </Band>
      <Band>
        <Bar title={S.batchResults}>
          <div class="flex flex-wrap gap-2">
            <CopyButton label={S.copy} aria={S.batchCopy} text={() => toLines(result().rows)} disabled={!any()} copied={S.copied} failed={S.failed} />
            <Button disabled={!any()} onClick={download}>{S.csv}</Button>
          </div>
        </Bar>
        <p role="status" class="px-4 py-3 text-sm md:px-5">{summary() || S.batchEmpty}</p>
        <Show when={any()}>
          <div role="region" aria-label={S.batchResults} tabindex="0" class="relative max-h-[36rem] overflow-auto border-t focus-visible:-outline-offset-2">
            <table class="w-full border-collapse text-sm">
              <thead><tr><For each={S.batchCols}>{(c, i) => <th scope="col" class={["border-b px-4 py-2 text-left font-bold md:first:pl-5", i() === 2 ? "hidden md:table-cell" : ""]}>{c}</th>}</For></tr></thead>
              <tbody><For each={result().rows} keyed={false}>{(r) => (
                <tr class="group">
                  <th scope="row" class={[TD, "font-mono font-normal text-ink-2"]}>{r().line}</th>
                  <td class={[TD, "font-mono [overflow-wrap:anywhere]"]}>{r().text}</td>
                  <td class={[TD, "hidden whitespace-nowrap md:table-cell"]}>{r().as ?? ""}</td>
                  <td class={[TD, "font-mono [overflow-wrap:anywhere]", r().value === null ? "text-red" : "text-ink"]}>{r().value ?? (r().as ? S.none : S.batchUnread)}</td>
                </tr>
              )}</For></tbody>
            </table>
          </div>
        </Show>
      </Band>
    </>
  );
}
