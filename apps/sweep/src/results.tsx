import { For, Show } from "solid-js";
import { Band, Button, CopyButton } from "@muniee/ui/solid";
import { describeSource, downloadCsv, downloadTxt, type ScanRecord } from "./lib/output.ts";
import { describeType } from "./lib/parse-qr.ts";
import { summarize } from "./lib/summary.ts";
import { STRINGS as S } from "./strings.ts";

const TD = "border-b border-rule-soft px-4 py-1.5 text-left align-middle group-last:border-b-0";
// Phones show time, type and source as a second line under the content.
const TD_WIDE = `${TD} hidden md:table-cell`;
const WIDE = new Set([1, 2, 4]);

/** Scanned content is untrusted. It is only ever rendered as text. */
export function Results(props: { records: readonly ScanRecord[]; onRemove: (id: string) => void; onClear: () => void }) {
  const any = () => props.records.length > 0;
  let heading: HTMLSpanElement | undefined;
  const refocus = () => heading?.focus();
  return (
    <Band>
      <div class="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-2 md:px-5">
        <h2><span ref={(e) => (heading = e)} tabindex="-1">{S.resultsHeading}</span><Show when={any()}><span class="ml-3 font-mono text-sm font-normal text-ink-2">{S.resultsCount(props.records.length)}</span></Show></h2>
        <Show when={any()}>
          <div class="flex flex-wrap gap-2">
            <CopyButton label={S.copy} text={() => props.records.map((r) => r.parsed.raw).join("\n")} copied={S.copied} failed={S.copyFailed} />
            <Button onClick={() => downloadCsv([...props.records])}>{S.csv}</Button>
            <Button onClick={() => downloadTxt([...props.records])}>{S.txt}</Button>
            <Button aria-label={S.clearLabel} onClick={() => { refocus(); props.onClear(); }}>{S.clear}</Button>
          </div>
        </Show>
      </div>
      <Show when={any()} fallback={<p class="px-4 py-4 text-ink-2 md:px-5">{S.resultsEmpty}</p>}>
        <div role="region" aria-label={`${S.resultsHeading} table`} tabindex="0" class="relative overflow-x-auto focus-visible:-outline-offset-2">
          <table class="w-full border-collapse text-sm">
            <thead><tr><For each={S.columns}>{(c, i) => <th scope="col" class={["border-b px-4 py-2 text-left font-bold first:md:pl-5 last:md:pr-5", i() === 3 ? "max-md:px-0" : "", WIDE.has(i()) ? "hidden md:table-cell" : ""]}><span class={{ "sr-only": i() === S.columns.length - 1 }}>{c}</span></th>}</For></tr></thead>
            <tbody>
              <For each={props.records} keyed={(r) => r.id}>{(r, i) => {
                const n = () => props.records.length - i();
                return (
                  <tr class="group">
                    <th scope="row" class={[TD, "font-mono font-normal md:pl-5"]}>{n()}</th>
                    <td class={[TD_WIDE, "font-mono whitespace-nowrap"]}>{new Date(r().timestamp).toLocaleTimeString()}</td>
                    <td class={TD_WIDE}>{describeType(r().parsed.type)}</td>
                    <td class={[TD, "w-full font-mono [overflow-wrap:anywhere] max-md:px-0"]}>
                      <span class="block">{summarize(r().parsed)}</span>
                      <span class="block font-sans text-ink-2 md:hidden">{describeType(r().parsed.type)} · {new Date(r().timestamp).toLocaleTimeString()} · {describeSource(r().source)}</span>
                    </td>
                    <td class={[TD_WIDE, "whitespace-nowrap"]}>{describeSource(r().source)}</td>
                    <td class={[TD, "md:pr-5"]}><Button class="px-3" aria-label={S.removeLabel(n())} onClick={() => { refocus(); props.onRemove(r().id); }}>{S.remove}</Button></td>
                  </tr>
                );
              }}</For>
            </tbody>
          </table>
        </div>
      </Show>
    </Band>
  );
}
