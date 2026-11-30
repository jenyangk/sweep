import { createEffect, For, Show } from "solid-js";
import { Bar, Button } from "@muniee/ui/solid";
import type { PairView } from "./lib/pairing.ts";
import { renderQrSvg } from "./lib/qr.ts";
import { Status } from "./status.tsx";
import { STRINGS as S } from "./strings.ts";

export function Pair(props: { view: PairView; onPair: () => void }) {
  let box: HTMLDivElement | undefined, log: HTMLDivElement | undefined;
  createEffect(() => (props.view.state === "waiting" ? props.view.url : ""), (url) => { box?.replaceChildren(...(url ? [renderQrSvg(url)] : [])); });
  createEffect(() => props.view.log.length, () => { if (log) log.scrollTop = log.scrollHeight; });
  return (
    <>
      <Bar title={S.pairHeading}><Status id="sync-status" text={S.syncStatus[props.view.status]} tone={props.view.status === "connected" ? "ok" : "off"} /></Bar>
      <div class="flex flex-col gap-3 px-4 py-4 md:px-5">
        <p class="text-sm text-ink-2">{S.pairNote}</p>
        <div><Button id="pair-device" onClick={() => props.onPair()}>{S.pairBtn}</Button></div>
        <div hidden={props.view.state !== "waiting"} class="flex flex-col gap-2">
          <div id="pair-qr" ref={(e) => (box = e)} class="size-64 max-w-full border [&>svg]:size-full" />
          <p class="text-sm">{S.pairHint}</p>
        </div>
        <p role="status" class="font-medium empty:hidden">{props.view.state === "paired" ? S.paired : ""}</p>
        <Show when={props.view.log.length}>
          <div id="sync-log" ref={(e) => (log = e)} role="log" aria-label={S.logLabel} tabindex="0" class="max-h-40 overflow-y-auto border border-rule-soft px-3 py-2 font-mono text-xs leading-relaxed text-ink-2">
            <For each={props.view.log} keyed={false}>{(line) => <p class="text-xs [overflow-wrap:anywhere]">{line()}</p>}</For>
          </div>
        </Show>
      </div>
    </>
  );
}
