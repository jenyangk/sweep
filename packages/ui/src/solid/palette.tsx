import { createMemo, createSignal, flush, For, onSettled, Show } from "solid-js";
import { hrefOf, suggest, type Command } from "../commands.ts";
import { DEFAULT_UI_STRINGS as S } from "../strings.ts";
import { getVisitorTimeZone } from "../time.ts";
import type { ToolId } from "../tools.ts";
import { Button, INPUT } from "./controls.tsx";

/** Command palette. Opens with ⌘K or Ctrl+K, or from the header through `ref`. */
export function Palette(props: { current: ToolId | "landing"; onTheme: () => void; ref: (open: () => void) => void }) {
  const zone = getVisitorTimeZone();
  const [text, setText] = createSignal(""), [at, setAt] = createSignal(0);
  const items = createMemo(() => suggest(text(), zone));
  let dialog: HTMLDialogElement | undefined, input: HTMLInputElement | undefined, list: HTMLUListElement | undefined;
  const optId = (i: number) => `palette-opt-${i}`;
  const open = () => { if (dialog?.open) return; setText(""); setAt(0); flush(); dialog?.showModal(); input?.focus(); };
  const run = (c: Command | undefined) => {
    if (!c) return;
    dialog?.close();
    if (c.theme) { props.onTheme(); return; }
    if (c.tool === props.current && !c.hash) return;
    const href = hrefOf(c, props.current, location.pathname + location.search);
    // A change of hash alone does not load a page, and the tools read their link when they load.
    if (c.tool === props.current) { history.pushState(null, "", href); location.reload(); } else location.assign(href);
  };
  const move = (to: number) => { const n = items().length; if (!n) return; setAt((to + n) % n); flush(); list?.children[at()]?.scrollIntoView({ block: "nearest" }); };
  const key = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    if (e.key === "ArrowDown") move(at() + 1);
    else if (e.key === "ArrowUp") move(at() - 1);
    else if (e.key === "Enter") run(items()[at()]);
    else return;
    e.preventDefault();
  };
  onSettled(() => {
    props.ref(open);
    const hot = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.repeat) return;
      if (dialog?.open) { e.preventDefault(); dialog.close(); return; }
      if (document.querySelector("dialog[open]")) return;
      e.preventDefault(); open();
    };
    document.addEventListener("keydown", hot);
    return () => document.removeEventListener("keydown", hot);
  });
  return (
    <dialog ref={(e) => (dialog = e)} id="palette" aria-label={S.searchLabel} onClick={(e) => { if (e.target === dialog) dialog?.close(); }}
      class="mx-auto mt-4 w-[min(40rem,calc(100vw-2rem))] border bg-paper p-0 text-ink backdrop:bg-on-fill/60 sm:mt-20">
      <div class="flex gap-2 border-b p-3">
        <input ref={(e) => (input = e)} class={INPUT} type="text" role="combobox" aria-label={S.searchLabel} aria-autocomplete="list" aria-expanded={items().length ? "true" : "false"} aria-controls="palette-list" aria-activedescendant={items().length ? optId(at()) : undefined} autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="100" placeholder={S.searchPlaceholder} value={text()} onInput={(e) => { setText(e.currentTarget.value); setAt(0); }} onKeyDown={key} />
        <Button class="self-center" onClick={() => dialog?.close()}>{S.searchClose}</Button>
      </div>
      <ul ref={(e) => (list = e)} id="palette-list" role="listbox" aria-label={S.searchResults} class="max-h-[min(24rem,50dvh)] overflow-y-auto">
        <For each={items()} keyed={false}>{(c, i) => (
          <li id={optId(i)} role="option" aria-selected={at() === i ? "true" : "false"} onMouseMove={() => { if (at() !== i) setAt(i); }} onMouseDown={(e) => e.preventDefault()} onClick={() => run(c())}
            class="group flex min-h-12 cursor-pointer flex-col justify-center border-b border-rule-soft px-4 py-1.5 last:border-b-0 aria-selected:bg-ink aria-selected:text-paper">
            <span class="font-medium [overflow-wrap:anywhere]">{c().label}</span><span class="text-sm text-ink-2 group-aria-selected:text-paper">{c().detail}</span>
          </li>
        )}</For>
      </ul>
      <Show when={!items().length}><p class="px-4 py-3">{S.searchNone}</p></Show>
      <p role="status" class="sr-only">{items().length ? "" : S.searchNone}</p>
      <p class="border-t px-4 py-2 text-sm text-ink-2">{S.searchHint}</p>
    </dialog>
  );
}
