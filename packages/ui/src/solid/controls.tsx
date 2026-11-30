import { createSignal, For, omit, onSettled, type ParentProps } from "solid-js";
import type { JSX } from "@solidjs/web";

const BTN = "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 whitespace-nowrap rounded-control border px-4 text-sm leading-none font-medium transition-[color,background-color,border-color] duration-100 disabled:cursor-not-allowed disabled:opacity-45";
const TONE = {
  plain: "border-ink bg-paper text-ink enabled:hover:bg-ink enabled:hover:text-paper",
  primary: "border-ink bg-ink text-paper enabled:hover:bg-paper enabled:hover:text-ink",
  ok: "border-green bg-green text-on-fill",
  bad: "border-red bg-paper text-red",
};
export const INPUT = "h-12 w-full min-w-0 rounded-control border border-ink bg-paper px-3.5 font-mono text-[0.9375rem] tabular-nums text-ink placeholder:text-ink-2 aria-[invalid=true]:border-red aria-[invalid=true]:text-red";

type ButtonProps = JSX.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof TONE };
export function Button(props: ButtonProps) {
  const rest = omit(props, "tone", "class");
  return <button type="button" {...rest} class={[BTN, TONE[props.tone ?? "plain"], props.class]} />;
}

/** Copies text() and shows the result on the button. `announce` feeds the app's live region. */
export function CopyButton(props: { label: string; text: () => string; copied: string; failed: string; announce?: (t: string) => void; aria?: string; tone?: "plain" | "primary"; disabled?: boolean }) {
  const [state, setState] = createSignal<"ok" | "bad" | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  onSettled(() => () => clearTimeout(timer));
  const copy = async () => {
    let ok = true;
    try { await navigator.clipboard.writeText(props.text()); } catch { ok = false; }
    setState(ok ? "ok" : "bad");
    props.announce?.(ok ? props.copied : props.failed);
    clearTimeout(timer);
    timer = setTimeout(() => setState(null), 1400);
  };
  return <Button tone={state() ?? props.tone} aria-label={props.aria} disabled={props.disabled} onClick={() => void copy()}>{state() === "ok" ? props.copied : state() === "bad" ? props.failed : props.label}</Button>;
}

export function Segmented<T extends string>(props: { label: string; items: ReadonlyArray<readonly [T, string]>; value: T; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={props.label} class="inline-flex max-w-full flex-wrap gap-y-px">
      <For each={props.items}>{([v, text]) => (
        <button type="button" aria-pressed={props.value === v ? "true" : "false"} onClick={() => props.onChange(v)}
          class="relative -ml-px min-h-11 min-w-11 border border-ink bg-paper px-3.5 text-sm font-medium text-ink transition-[color,background-color,border-color] duration-100 first:ml-0 first:rounded-l-control last:rounded-r-control hover:bg-ink hover:text-paper focus-visible:z-1 aria-pressed:bg-ink aria-pressed:text-paper">{text}</button>
      )}</For>
    </div>
  );
}

export function Field(props: ParentProps<{ id: string; label: string; error?: string; class?: string; hidden?: boolean }>) {
  return (
    <div class={["flex min-w-0 flex-col gap-1.5", props.class]} hidden={props.hidden}>
      <label for={props.id} class="text-sm font-medium">{props.label}</label>
      {props.children}
      <p id={`${props.id}-msg`} role="alert" class="text-sm break-words text-red empty:hidden">{props.error}</p>
    </div>
  );
}
