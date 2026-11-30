import { createSignal, flush, For, onSettled, Show } from "solid-js";
import { Band, Bar, Button, Hero, Shell } from "@muniee/ui/solid";
import type { ScanRecord, ScanSource } from "./lib/output.ts";
import { createPairing, type PairView } from "./lib/pairing.ts";
import { describeType, type ParsedQr } from "./lib/parse-qr.ts";
import { decodeImageFile, enumerateCameras, startCamera, type ScanHandle, type ScanStatus } from "./lib/scan.ts";
import { summarize } from "./lib/summary.ts";
import { Pair } from "./pair.tsx";
import { PasteDialog, type PasteKind } from "./paste.tsx";
import { Results } from "./results.tsx";
import { Status } from "./status.tsx";
import { STRINGS as S } from "./strings.ts";

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export function App() {
  const [records, setRecords] = createSignal<ScanRecord[]>([]);
  const [live, setLive] = createSignal("");
  const [notes, setNotes] = createSignal<string[]>([]);
  const [pair, setPair] = createSignal<PairView>({ status: "idle", state: "idle", url: "", log: [] });
  const [open, setOpen] = createSignal(false);
  const [status, setStatus] = createSignal<ScanStatus>("idle");
  const [error, setError] = createSignal("");
  const [hit, setHit] = createSignal(false);
  const [cameras, setCameras] = createSignal<MediaDeviceInfo[]>([]);
  const [device, setDevice] = createSignal("");
  const [paste, setPaste] = createSignal<PasteKind>("base64");
  let video: HTMLVideoElement | undefined, files: HTMLInputElement | undefined, startBtn: HTMLButtonElement | undefined, stopBtn: HTMLButtonElement | undefined;
  let pasteOpener: HTMLElement | null = null, showPaste = () => {}, hitTimer: ReturnType<typeof setTimeout> | undefined;

  // A remote scan is never sent back, or two paired devices would echo it forever.
  const addScan = (parsed: ParsedQr, source: ScanSource = "local", timestamp = Date.now()) => {
    setRecords((r) => [{ id: newId(), timestamp, parsed, source }, ...r]);
    setLive(S.announce(describeType(parsed.type), summarize(parsed)));
    setHit(true); clearTimeout(hitTimer); hitTimer = setTimeout(() => setHit(false), 220);
    if (source === "local") void pairing.send(parsed, timestamp);
  };
  const pairing = createPairing({ origin: location.origin, onView: setPair, onScan: (p, t) => addScan(p, "remote", t) });

  // Each start gets a number. Stopping while the browser is still asking for permission must also
  // release the camera once it is granted, so a start that is no longer current stops itself.
  // Starts run one at a time: two at once would share the <video>, and stopping one would blank the other.
  let run = 0, handle: ScanHandle | null = null, last: Promise<unknown> = Promise.resolve();
  const halt = () => { run++; handle?.stop(); handle = null; setStatus("idle"); };
  const openCamera = async (deviceId: string) => {
    halt();
    const id = run, mine = () => id === run;
    setOpen(true); setError(""); setStatus("starting"); flush();
    const before = last;
    let done = () => {};
    last = new Promise<void>((r) => (done = r));
    await before;
    if (!mine()) { done(); return; }
    let h: ScanHandle;
    try {
      h = await startCamera(video!, (text, parsed) => {
        if (!mine()) return;
        if (pairing.joinFromScan(text)) closeCamera(); else addScan(parsed);
      }, (msg) => {
        // A granted stream that failed to play is still recording.
        if (video?.srcObject instanceof MediaStream) for (const t of video.srcObject.getTracks()) t.stop();
        if (mine()) setError(S.cameraError(msg));
      }, (st) => { if (mine()) setStatus(st); }, deviceId || undefined);
      if (!mine()) h.stop();
    } finally { done(); }
    if (!mine()) return;
    handle = h;
    const found = await enumerateCameras();
    if (mine()) setCameras(found.length > 1 ? found : []);
  };
  const closeCamera = () => { const had = document.activeElement === stopBtn; halt(); setOpen(false); setError(""); flush(); if (had) startBtn?.focus(); };
  const start = async () => { const p = openCamera(device()); stopBtn?.focus(); stopBtn?.scrollIntoView({ block: "nearest" }); await p; };
  const pickCamera = (id: string) => { if (!id || id === device()) return; setDevice(id); if (open()) void openCamera(id); };

  const readFiles = async (input: HTMLInputElement) => {
    const list = Array.from(input.files ?? []);
    input.value = "";
    if (list.length) setNotes([]);
    for (const f of list) {
      let note = "";
      try { const p = await decodeImageFile(f); if (p) addScan(p); else note = S.noQrInFile(f.name); } catch { note = S.badFile(f.name); }
      if (note) setNotes((n) => [...n, note]);
    }
  };
  const openPaste = (kind: PasteKind, from: HTMLElement) => { pasteOpener = from; setPaste(kind); flush(); showPaste(); };

  onSettled(() => {
    // The key leaves the address bar and history as soon as it has been read.
    const join = () => { if (pairing.joinFromUrl(location.href)) history.replaceState(null, "", location.pathname); };
    join();
    window.addEventListener("hashchange", join);
    return () => { window.removeEventListener("hashchange", join); halt(); pairing.close(); clearTimeout(hitTimer); };
  });

  return (
    <Shell current="sweep" legacyThemeKey="sweep-theme">
      <Band><Hero title={S.title} lede={S.lede} /></Band>
      <Band>
        <div class="lg:grid lg:grid-cols-[7fr_5fr]">
          <div class="flex min-w-0 flex-col border-b lg:border-r lg:border-b-0">
            <Bar title={S.scanHeading}><Status id="scan-status" text={S.scanStatus[status()]} tone={status() === "scanning" ? "ok" : status() === "error" ? "bad" : "off"} /></Bar>
            <div class="grid gap-2 px-4 py-4 min-[420px]:grid-cols-2 md:px-5">
              <Button ref={(e: HTMLButtonElement) => (startBtn = e)} id="start-camera" tone="primary" disabled={status() === "starting" || status() === "scanning"} onClick={() => void start()}>{status() === "starting" ? S.starting : status() === "scanning" ? S.scanning : S.startCamera}</Button>
              <Button id="upload-btn" onClick={() => files?.click()}>{S.uploadImage}</Button>
              <Button id="base64-btn" onClick={(e) => openPaste("base64", e.currentTarget)}>{S.pasteBase64}</Button>
              <Button id="paste-url-btn" onClick={(e) => openPaste("url", e.currentTarget)}>{S.pasteUrl}</Button>
              <input ref={(e) => (files = e)} id="image-upload" type="file" accept="image/*" multiple hidden aria-label={S.fileLabel} onChange={(e) => void readFiles(e.currentTarget)} />
            </div>
            <div role="alert" class="empty:hidden border-t px-4 py-3 text-sm md:px-5"><For each={notes()} keyed={false}>{(n) => <p class="text-sm break-words">{n()}</p>}</For></div>
            <div id="scanner" hidden={!open()} class="border-t">
              <div hidden={status() === "error"} class="relative aspect-video max-h-[28rem] w-full overflow-hidden bg-on-fill">
                <video ref={(e) => (video = e)} aria-label={S.videoLabel} autoplay muted playsinline class="size-full object-contain" />
                <div aria-hidden="true" class={["absolute inset-[12%] border-2", hit() ? "border-green" : "border-blue"]} />
              </div>
              <p role="alert" class="px-4 py-3 text-sm break-words text-red empty:hidden md:px-5">{error()}</p>
              <div class="flex flex-wrap items-center gap-3 border-t px-4 py-3 md:px-5">
                <Button ref={(e: HTMLButtonElement) => (stopBtn = e)} id="stop-camera" onClick={closeCamera}>{status() === "error" ? S.close : S.stop}</Button>
                <Show when={cameras().length}>
                  <label class="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">{S.cameraLabel}
                    <select class="h-11 min-w-0 flex-1 rounded-control border border-ink bg-paper px-3 text-sm text-ink" value={device()} onChange={(e) => pickCamera(e.currentTarget.value)}>
                      <For each={cameras()} keyed={(c) => c.deviceId}>{(c, i) => <option value={c().deviceId} selected={c().deviceId === device()}>{c().label || S.cameraName(i() + 1)}</option>}</For>
                    </select>
                  </label>
                </Show>
              </div>
            </div>
          </div>
          <div class="min-w-0"><Pair view={pair()} onPair={() => void pairing.host()} /></div>
        </div>
      </Band>
      <Results records={records()} onRemove={(id) => { setRecords((r) => r.filter((x) => x.id !== id)); setLive(S.removed); }} onClear={() => { setRecords([]); setLive(S.cleared); }} />
      <p role="status" class="sr-only">{live()}</p>
      <PasteDialog kind={paste()} ref={(fn) => (showPaste = fn)} onScan={(p) => addScan(p)} onClose={() => pasteOpener?.focus()} />
    </Shell>
  );
}
