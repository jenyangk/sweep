import { For, type ParentProps } from "solid-js";

/** Scrolling data table with a sticky first column. Rows come from the caller. */
export function DataTable(props: ParentProps<{ label: string; heads: readonly string[] }>) {
  return (
    <div tabindex="0" role="group" aria-label={props.label} class="overflow-x-auto focus-visible:-outline-offset-2">
      <table class="w-full font-mono text-sm tabular-nums [&_td]:px-3 [&_td]:py-2 [&_td]:whitespace-nowrap [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th:first-child]:sticky [&_th:first-child]:left-0 [&_th:first-child]:border-r [&_th:first-child]:bg-paper [&_th:first-child]:pl-4 md:[&_th:first-child]:pl-5">
        <thead><tr><For each={props.heads}>{(h) => <th scope="col" class="border-b">{h}</th>}</For></tr></thead>
        <tbody class="[&>tr]:border-b [&>tr]:border-rule-soft [&>tr:last-child]:border-b-0">{props.children}</tbody>
      </table>
    </div>
  );
}
export function Badge(props: ParentProps<{ tone?: "plain" | "event" | "ok" }>) {
  return <span class={["inline-block shrink-0 border border-ink px-1.5 font-mono text-xs font-bold", { "bg-orange text-on-fill": props.tone === "event", "bg-green text-on-fill": props.tone === "ok" }]}>{props.children}</span>;
}
