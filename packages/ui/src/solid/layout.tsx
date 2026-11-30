import type { ParentProps } from "solid-js";
import type { JSX } from "@solidjs/web";

export function Band(props: ParentProps) {
  return <section class="border-b"><div class="mx-auto max-w-[1280px] xl:border-x">{props.children}</div></section>;
}
export function Hero(props: { title: string; lede: string }) {
  return (
    <div class="md:grid md:grid-cols-[5fr_7fr]">
      <h1 class="px-4 pt-2.5 pb-1 md:flex md:items-end md:border-r md:px-5 md:py-4">{props.title}</h1>
      <p class="px-4 pb-2.5 text-sm text-ink-2 md:flex md:items-end md:px-5 md:py-4 md:text-base">{props.lede}</p>
    </div>
  );
}
export function Bar(props: { title: string; children?: JSX.Element }) {
  return <div class="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-2 md:px-5"><h2>{props.title}</h2>{props.children}</div>;
}
export function Notice(props: ParentProps<{ show: boolean }>) {
  return <p role="status" hidden={!props.show} class="border-t px-4 py-3 md:px-5">{props.show ? props.children : ""}</p>;
}
