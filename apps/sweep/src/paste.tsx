import { createSignal, flush, Show } from "solid-js";
import { Button, Field, INPUT } from "@muniee/ui/solid";
import type { ParsedQr } from "./lib/parse-qr.ts";
import { decodeBase64Image, decodeImageUrl } from "./lib/scan.ts";
import { STRINGS as S } from "./strings.ts";

export type PasteKind = "base64" | "url";

/** One dialog for both paste inputs. Closing it abandons a decode in progress. */
export function PasteDialog(props: { kind: PasteKind; onScan: (p: ParsedQr) => void; onClose: () => void; ref: (open: () => void) => void }) {
  const [text, setText] = createSignal(""), [error, setError] = createSignal(""), [busy, setBusy] = createSignal(false);
  let dialog: HTMLDialogElement | undefined, box: HTMLInputElement | HTMLTextAreaElement | undefined, run = 0;
  const b64 = () => props.kind === "base64";
  const decode = async () => {
    const raw = text().trim(), id = ++run, isB64 = b64();
    if (!raw || busy()) return;
    setBusy(true); setError("");
    let parsed: ParsedQr | null = null, failed = "";
    try { parsed = await (isB64 ? decodeBase64Image(raw) : decodeImageUrl(raw)); if (!parsed) failed = S.noQr; } catch { failed = isB64 ? S.base64Error : S.urlError; }
    if (id !== run) return;
    setBusy(false); setError(failed);
    if (parsed) { props.onScan(parsed); dialog?.close(); }
  };
  const open = () => { run++; setText(""); setError(""); setBusy(false); flush(); dialog?.showModal(); box?.focus(); };
  return (
    <dialog ref={(e) => { dialog = e; props.ref(open); }} aria-labelledby="paste-title" onClose={() => { run++; props.onClose(); }}
      class="m-auto w-[min(40rem,calc(100vw-2rem))] border bg-paper p-0 text-ink backdrop:bg-on-fill/60">
      <form onSubmit={(e) => { e.preventDefault(); void decode(); }}>
        <h2 id="paste-title" class="border-b px-4 py-3 md:px-5">{b64() ? S.base64Title : S.urlTitle}</h2>
        <Field id="paste-text" label={b64() ? S.base64Label : S.urlLabel} error={error()} class="px-4 py-4 md:px-5">
          <Show when={b64()} fallback={<input ref={(e) => (box = e)} id="paste-text" type="url" placeholder="https://example.com/qr.png" autocomplete="off" class={INPUT} value={text()} aria-describedby="paste-text-msg" onInput={(e) => setText(e.currentTarget.value)} />}>
            <textarea ref={(e) => (box = e)} id="paste-text" rows="6" spellcheck="false" class={["resize-y rounded-control border border-ink bg-paper px-3.5 py-2.5 font-mono text-sm break-all text-ink"]} value={text()} aria-describedby="paste-text-msg" onInput={(e) => setText(e.currentTarget.value)} />
          </Show>
          <Show when={!b64()}><p class="text-sm text-ink-2">{S.urlNote}</p></Show>
        </Field>
        <div class="flex justify-end gap-2 border-t px-4 py-3 md:px-5">
          <Button onClick={() => dialog?.close()}>{S.cancel}</Button>
          <Button type="submit" tone="primary" disabled={busy()}>{busy() ? S.decoding : S.decode}</Button>
        </div>
      </form>
    </dialog>
  );
}
