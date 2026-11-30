import { createMemo, createSignal, For, Show } from "solid-js";
import { Bar, Segmented } from "@muniee/ui/solid";
import { applyFieldPreset, detectFieldPreset, explainField, getFieldsForMode, type PresetKind } from "./lib/builder.ts";
import type { CronMode } from "./lib/cronHelpers.ts";
import { STRINGS as S } from "./strings.ts";

const BOX = "h-11 min-w-0 rounded-control border border-ink bg-paper px-2.5 font-mono text-sm tabular-nums";
type Kind = Exclude<PresetKind, "custom">;
const KINDS: ReadonlyArray<readonly [Kind, string]> = [["every", S.presetEvery], ["every-n", S.presetEveryN], ["specific", S.presetSpecific], ["range", S.presetRange]];

/** One cell per field. `onFields` gets every field's text; `now` skips the typing delay. */
export function Builder(props: { mode: CronMode; fields: readonly string[]; onFields: (fields: string[], now: boolean) => void }) {
  const specs = createMemo(() => getFieldsForMode(props.mode));
  const [picked, setPicked] = createSignal(0);
  const active = () => Math.min(picked(), specs().length - 1);
  const spec = () => specs()[active()];
  const token = () => props.fields[active()] ?? "";
  const preset = createMemo(() => detectFieldPreset(token(), spec()));
  // What is being typed in a number box, so that an unfinished value is not overwritten by the parsed one.
  const [draft, setDraft] = createSignal<Record<string, string>>(() => { void active(); void props.mode; void preset().kind; return {}; });
  const shown = (key: "step" | "from" | "to") => draft()[key] ?? String(preset()[key]);

  const set = (i: number, value: string, now: boolean) => {
    const empty = props.fields.every((f) => !f.trim());
    const next = specs().map((_, k) => props.fields[k] || (empty && now ? (props.mode === "ncron" && k === 0 ? "0" : "*") : ""));
    next[i] = value;
    props.onFields(next, now);
  };
  const apply = (kind: Kind, params?: { step?: number; from?: number; to?: number }) => set(active(), applyFieldPreset(kind, spec(), params), true);
  const number = (key: "step" | "from" | "to", raw: string) => {
    const next = { ...draft(), [key]: raw };
    setDraft(next);
    const read = (k: "step" | "from" | "to") => Number(next[k] ?? preset()[k]);
    if (raw.trim() === "" || !Number.isInteger(Number(raw))) return;
    if (key === "step") { if (read("step") >= 1) apply("every-n", { step: read("step") }); } else apply("range", { from: read("from"), to: read("to") });
  };
  const Num = (p: { id: string; label: string; k: "step" | "from" | "to"; min: number; max: number }) => (
    <span class="flex items-center gap-2"><label for={p.id} class="text-sm text-ink-2">{p.label}</label><input id={p.id} type="number" class={[BOX, "w-24"]} min={p.min} max={p.max} value={shown(p.k)} onInput={(e) => number(p.k, e.currentTarget.value)} /></span>
  );
  return (
    <>
      <Bar title={S.builderHeading} />
      <div class={["cron-builder grid grid-cols-2 md:grid-cols-3", specs().length === 6 ? "lg:grid-cols-6" : "lg:grid-cols-5"]}>
        <For each={specs()} keyed={(s) => s.id}>{(s, i) => (
          <div class={["relative border-b p-3 md:px-4", { "max-md:odd:border-r": true, "md:max-lg:not-nth-[3n]:border-r": true, "lg:not-last:border-r": true, "before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:bg-blue": i() === active() }]}>
            <div class="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2"><label for={`cron-field-${s().id}`} class="text-sm font-bold">{s().label}</label><span class="font-mono text-xs text-ink-2">{s().rangeLabel}</span></div>
            <input id={`cron-field-${s().id}`} class={[BOX, "w-full font-bold"]} type="text" autocomplete="off" spellcheck="false" placeholder="*" value={props.fields[i()] ?? ""} onFocus={() => setPicked(i())} onInput={(e) => set(i(), e.currentTarget.value, false)} />
          </div>
        )}</For>
      </div>
      <p aria-live="polite" class="border-b px-4 py-3 text-sm text-ink-2 md:px-5">{explainField(spec(), token())}</p>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-5">
        <span class="text-sm font-bold">{S.presetLabel(spec().label)}</span>
        <Segmented label={S.presetLabel(spec().label)} items={KINDS} value={preset().kind as Kind} onChange={(k) => { setDraft({}); apply(k); }} />
        <Show when={preset().kind === "every-n"}><Num id="cron-preset-step" label={S.presetStepLabel} k="step" min={1} max={spec().max - spec().min + 1} /></Show>
        <Show when={preset().kind === "specific"}><span class="flex min-w-0 items-center gap-2"><label for="cron-preset-specific" class="text-sm text-ink-2">{S.presetValuesLabel}</label><input id="cron-preset-specific" class={[BOX, "w-40"]} type="text" autocomplete="off" spellcheck="false" value={token()} onInput={(e) => set(active(), e.currentTarget.value, false)} /></span></Show>
        <Show when={preset().kind === "range"}><Num id="cron-preset-from" label={S.presetFromLabel} k="from" min={spec().min} max={spec().max} /><Num id="cron-preset-to" label={S.presetToLabel} k="to" min={spec().min} max={spec().max} /></Show>
      </div>
    </>
  );
}
