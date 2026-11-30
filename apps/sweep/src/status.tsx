/** A state word with a square that is filled when the state is live. */
export function Status(props: { id: string; text: string; tone: "ok" | "bad" | "off" }) {
  return (
    <span id={props.id} role="status" class={["inline-flex items-center gap-2 text-sm font-medium", props.tone === "bad" ? "text-red" : "text-ink"]}>
      <span aria-hidden="true" class={["size-3 border", props.tone === "ok" ? "border-ink bg-green" : props.tone === "bad" ? "border-red bg-red" : "border-ink bg-paper"]} />{props.text}
    </span>
  );
}
