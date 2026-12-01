import { createMemo, createSignal, For, Show } from "solid-js";
import { Band, Bar, Button, CopyButton, Field, INPUT } from "@muniee/ui/solid";
import { DURATION_ROWS, parseDuration } from "./lib/duration.ts";
import { detect, FORMATS, inRange } from "./lib/formats.ts";
import { S } from "./strings.ts";

const CELL = "px-4 py-3 md:px-5", INPUT_ATTRS = { type: "text", autocomplete: "off", spellcheck: "false", maxlength: "100" } as const;

function Rows(props: { ns: bigint }) {
  return (
    <dl><For each={DURATION_ROWS}>{([name, write]) => {
      const value = () => write(props.ns);
      return (
        <div class="grid grid-cols-[minmax(0,1fr)_auto] items-center border-b border-rule-soft px-4 py-1.5 last:border-b-0 md:grid-cols-[12rem_minmax(0,1fr)_auto] md:px-5">
          <dt class="font-medium">{name}</dt>
          <dd class="font-mono text-[0.9375rem] [overflow-wrap:anywhere]">{value()}</dd>
          <dd class="col-start-2 row-span-2 row-start-1 pl-3 md:col-start-3 md:row-span-1"><CopyButton label={S.copy} aria={S.copyLabel(name)} text={value} copied={S.copied} failed={S.failed} /></dd>
        </div>
      );
    }}</For></dl>
  );
}

export function DurationTool(props: { zone: string }) {
  const [text, setText] = createSignal("1h 30m"), [from, setFrom] = createSignal(""), [to, setTo] = createSignal("");
  const ctx = () => ({ zone: props.zone, browserZone: props.zone });
  const read = createMemo(() => (text().trim() ? parseDuration(text()) : null));
  const ns = () => { const r = read(); return r && "ns" in r ? r.ns : null; };
  const error = () => { const r = read(); return r && "error" in r ? S.durError[r.error] : ""; };
  const start = createMemo(() => detect(from(), ctx())[0]), end = createMemo(() => detect(to(), ctx())[0]);
  const bad = (t: string, m: unknown) => (t.trim() && !m ? S.unread(t.trim()) : "");
  const gap = createMemo(() => { const a = start(), b = end(); return a && b ? b.ns - a.ns : null; });
  const iso = (n: bigint) => (inRange(n) ? FORMATS[0].format(n, ctx()) ?? "" : S.durOutside);
  const now = () => new Date().toISOString();
  const shifted = createMemo(() => { const a = start(), d = ns(); return a && d !== null ? { after: iso(a.ns + d), before: iso(a.ns - d) } : null; });
  return (
    <>
      <Band>
        <Field id="dur-in" label={S.durLabel} error={error()} class={CELL}>
          <input {...INPUT_ATTRS} id="dur-in" class={INPUT} placeholder="1h 30m, PT1H30M, 01:30:00 or 5400" aria-invalid={error() ? "true" : "false"} aria-describedby="dur-in-msg" value={text()} onInput={(e) => setText(e.currentTarget.value)} />
        </Field>
        <Show when={ns() !== null}><div class="border-t"><Rows ns={ns()!} /></div></Show>
        <p class="border-t px-4 py-3 text-sm text-ink-2 md:px-5">{S.durNote}</p>
      </Band>
      <Band>
        <Bar title={S.betweenHeading} />
        <div class="md:grid md:grid-cols-2">
          <Field id="dur-from" label={S.betweenFrom} error={bad(from(), start())} class={CELL}>
            <div class="flex gap-2"><input {...INPUT_ATTRS} id="dur-from" class={INPUT} placeholder={S.placeholder} aria-invalid={bad(from(), start()) ? "true" : "false"} aria-describedby="dur-from-msg" value={from()} onInput={(e) => setFrom(e.currentTarget.value)} /><Button class="self-center" aria-label={S.betweenFromNow} onClick={() => setFrom(now())}>{S.now}</Button></div>
          </Field>
          <Field id="dur-to" label={S.betweenTo} error={bad(to(), end())} class={[CELL, "border-t md:border-t-0 md:border-l"].join(" ")}>
            <div class="flex gap-2"><input {...INPUT_ATTRS} id="dur-to" class={INPUT} placeholder={S.placeholder} aria-invalid={bad(to(), end()) ? "true" : "false"} aria-describedby="dur-to-msg" value={to()} onInput={(e) => setTo(e.currentTarget.value)} /><Button class="self-center" aria-label={S.betweenToNow} onClick={() => setTo(now())}>{S.now}</Button></div>
          </Field>
        </div>
        <Show when={gap() !== null}><div class="border-t"><Rows ns={gap()!} /></div></Show>
        <Show when={shifted()}>{(x) => (
          <dl class="border-t text-sm md:grid md:grid-cols-2">
            <div class={CELL}><dt class="font-medium">{S.plus}</dt><dd class="font-mono [overflow-wrap:anywhere]">{x().after}</dd></div>
            <div class={[CELL, "border-t md:border-t-0 md:border-l"]}><dt class="font-medium">{S.minus}</dt><dd class="font-mono [overflow-wrap:anywhere]">{x().before}</dd></div>
          </dl>
        )}</Show>
      </Band>
    </>
  );
}
