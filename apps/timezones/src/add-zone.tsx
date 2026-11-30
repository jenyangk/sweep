import { createMemo, createSignal, For, onSettled } from "solid-js";
import { Button, Field, INPUT } from "@muniee/ui/solid";
import { cityOf } from "./lib/planner.ts";
import { searchZones } from "@muniee/ui/zones";
import { S } from "./strings.ts";

/** Combobox. onAdd returns an error message, or "" when the zone was added. */
export function AddZone(props: { onAdd: (zone: string) => string; ref: (el: HTMLInputElement) => void }) {
  const [text, setText] = createSignal("");
  const [open, setOpen] = createSignal(false);
  const [active, setActive] = createSignal(-1);
  const [error, setError] = createSignal("");
  const matches = createMemo(() => (open() ? searchZones(text()) : []));
  let box: HTMLDivElement | undefined;
  onSettled(() => {
    const away = (e: MouseEvent) => { if (!box?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("click", away);
    return () => document.removeEventListener("click", away);
  });
  const add = (zone: string | undefined) => {
    const problem = zone ? props.onAdd(zone) : S.addNone(text());
    setError(problem); setOpen(false); setActive(-1);
    if (!problem) setText("");
  };
  const submit = () => { if (text().trim()) add(matches()[active()] ?? searchZones(text())[0]); };
  const key = (e: KeyboardEvent) => {
    const n = matches().length;
    if (e.key === "Enter") { e.preventDefault(); submit(); }
    else if (e.key === "Escape") setOpen(false);
    else if (n && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); setActive(e.key === "ArrowDown" ? (active() + 1) % n : (active() <= 0 ? n : active()) - 1); }
  };
  return (
    <Field id="tz-add" label={S.addLabel} error={error()} class="tz-add px-4 py-2 md:px-5 md:py-3.5">
      <div class="flex gap-2">
        <div ref={(e) => (box = e)} class="relative min-w-0 flex-1">
          <input ref={(e) => props.ref(e)} id="tz-add" class={INPUT} type="text" role="combobox" autocomplete="off" spellcheck="false" placeholder={S.addPlaceholder}
            aria-autocomplete="list" aria-controls="tz-matches" aria-expanded={matches().length ? "true" : "false"} aria-activedescendant={active() >= 0 ? `tz-m${active()}` : undefined} aria-invalid={error() ? "true" : "false"} aria-describedby="tz-add-msg"
            value={text()} onInput={(e) => { setText(e.currentTarget.value); setError(""); setActive(-1); setOpen(true); }} onKeyDown={key} />
          <ul id="tz-matches" role="listbox" aria-label={S.matches} hidden={!matches().length} class="absolute inset-x-0 top-full z-5 border border-t-0 border-ink bg-paper">
            <For each={matches()}>{(z, i) => (
              <li id={`tz-m${i()}`} role="option" aria-selected={i() === active() ? "true" : "false"} onClick={() => add(z)} class="group flex min-h-11 cursor-pointer items-center justify-between gap-4 border-b border-rule-soft px-3.5 text-sm last:border-b-0 hover:bg-ink hover:text-paper aria-selected:bg-ink aria-selected:text-paper">
                <span>{cityOf(z)}</span><span class="truncate font-mono text-xs text-ink-2 group-hover:text-paper group-aria-selected:text-paper">{z}</span>
              </li>
            )}</For>
          </ul>
        </div>
        <Button tone="primary" class="self-center" onClick={submit}>{S.addBtn}</Button>
      </div>
    </Field>
  );
}
