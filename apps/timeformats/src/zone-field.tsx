import { createSignal, For } from "solid-js";
import { Button, Field, INPUT } from "@muniee/ui/solid";
import { getSupportedTimeZones, getVisitorTimeZone, resolveTimeZoneInput } from "@muniee/ui/time";
import { S } from "./strings.ts";

export function ZoneField(props: { id: string; zone: string; onZone: (z: string) => void; class?: string }) {
  const [text, setText] = createSignal(() => props.zone), [error, setError] = createSignal("");
  const pick = (z: string) => { setText(z); setError(""); props.onZone(z); };
  const submit = (raw: string) => { setText(raw); const z = resolveTimeZoneInput(raw); if (z) pick(z); else setError(S.zoneBad(raw.slice(0, 60))); };
  return (
    <Field id={props.id} label={S.zoneLabel} error={error()} class={props.class}>
      <div class="flex gap-2">
        <input id={props.id} class={INPUT} type="text" list={`${props.id}-list`} autocomplete="off" spellcheck="false" aria-invalid={error() ? "true" : "false"} aria-describedby={`${props.id}-msg`} value={text()} onInput={(e) => setText(e.currentTarget.value)} onChange={(e) => submit(e.currentTarget.value)} />
        <Button class="self-center px-3" onClick={() => pick(getVisitorTimeZone())}>{S.local}</Button>
        <Button class="self-center px-3" onClick={() => pick("UTC")}>{S.utc}</Button>
      </div>
      <datalist id={`${props.id}-list`}><For each={getSupportedTimeZones()}>{(z) => <option value={z} />}</For></datalist>
    </Field>
  );
}
