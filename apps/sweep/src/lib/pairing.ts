// Pairing state for one page: which session is open, its key, and what the visitor should see.
// DOM-free. The wire protocol is in sync.ts and the encryption in crypto.ts.
import { decryptScan, encryptScan, exportKeyToBase64, generateSessionKey, importKeyFromBase64 } from "./crypto.ts";
import { parseQrContent, type ParsedQr } from "./parse-qr.ts";
import { buildJoinUrl, connectSession, parseJoinUrl, type SyncHandle, type SyncMessage, type SyncStatus } from "./sync.ts";

/** waiting: our QR is up. paired: 1:1 reached. ended: the session is over and must be paired again. */
export type PairState = "idle" | "waiting" | "paired" | "ended";
export interface PairView { status: SyncStatus; state: PairState; url: string; log: readonly string[] }
export interface PairingOptions {
  origin: string;
  onView(view: PairView): void;
  onScan(parsed: ParsedQr, timestamp: number): void;
  connect?: typeof connectSession;
}

const MAX_TIME = 8.64e15;

/** A peer's payload is untrusted: only its raw text is used, and the fields are parsed again here. */
export function readPayload(payload: unknown, now = Date.now()): { parsed: ParsedQr; timestamp: number } {
  const p = payload as { parsed?: { raw?: unknown }; timestamp?: unknown } | null;
  const raw = p?.parsed?.raw;
  if (typeof raw !== "string") throw new Error("payload has no parsed scan");
  const t = p?.timestamp;
  return { parsed: parseQrContent(raw), timestamp: typeof t === "number" && Math.abs(t) <= MAX_TIME ? t : now };
}

export function createPairing(opts: PairingOptions) {
  const connect = opts.connect ?? connectSession;
  let view: PairView = { status: "idle", state: "idle", url: "", log: [] };
  let handle: SyncHandle | null = null, key: CryptoKey | null = null;
  // Callbacks from a session that has been replaced must not touch the new one.
  let current = 0;
  const show = (change: Partial<PairView>) => { view = { ...view, ...change }; opts.onView(view); };
  const log = (line: string) => show({ log: [...view.log, line] });

  async function receive(message: SyncMessage, id: number, k: CryptoKey | null): Promise<void> {
    if (!k) throw new Error("no session key for this pairing");
    if (typeof message.ct !== "string" || typeof message.iv !== "string" || !message.ct || !message.iv) throw new Error("missing ciphertext or iv");
    const scan = readPayload(await decryptScan<unknown>(k, message.ct, message.iv));
    if (id !== current) return;
    opts.onScan(scan.parsed, scan.timestamp);
    log("scan received from paired device");
  }

  function start(sessionId: string, k: CryptoKey | null, change: Partial<PairView> = {}): void {
    const id = ++current;
    handle?.close();
    key = k;
    show({ status: "connecting", state: "idle", url: "", log: [], ...change });
    const mine = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => { if (id === current) fn(...a); };
    handle = connect(sessionId, {
      onMessage: mine((m) => {
        if (m.type === "hello") { show({ state: "paired" }); log(`hello from ${String(m.peerId).slice(0, 8)}`); }
        else if (m.type === "peer-joined") { show({ state: "paired" }); log("peer joined, session is 1:1"); }
        else if (m.type === "peer-left") { show({ state: "ended" }); log("peer left, session ended"); }
        else if (m.type === "scan") receive(m, id, k).catch((e: unknown) => { if (id === current) log(`bad scan from peer: ${e instanceof Error && e.message ? e.message : "could not decrypt"}`); });
      }),
      onStatus: mine((status) => show(status === "closed" && view.state !== "idle" ? { status, state: "ended" } : { status })),
      onRejected: mine((code, reason) => { show({ state: "ended" }); log(`rejected (${code}): ${reason}. this session already has two devices`); }),
    });
    log(`joined session ${sessionId.slice(0, 8)}`);
  }

  const join = (id: string, k: string, invalid: string) => { importKeyFromBase64(k).then((ck) => start(id, ck), () => log(invalid)); };

  return {
    /** Open a new session with a fresh key and show its QR. */
    async host(): Promise<void> {
      try {
        const k = await generateSessionKey(), id = crypto.randomUUID();
        const url = buildJoinUrl(opts.origin, id, { k: await exportKeyToBase64(k) });
        start(id, k, { state: "waiting", url });
        log(`share this link to pair: ${url}`);
      } catch { log("could not create a session key, pairing aborted"); }
    },
    /** Join from a scanned QR. False when it is not a usable join link and should be kept as a scan. */
    joinFromScan(raw: string): boolean {
      const parsed = parseJoinUrl(raw, opts.origin);
      if (!parsed) return false;
      const k = parsed.extra.k;
      if (!k) { log("join link carries no session key, pairing rejected"); return false; }
      join(parsed.sessionId, k, "session key from QR is invalid, pairing rejected");
      return true;
    },
    /** Join the session the page was opened with. Only a key in the fragment is used: one in the query has been sent to the server. */
    joinFromUrl(href: string): boolean {
      const parsed = parseJoinUrl(href, opts.origin);
      if (!parsed) return false;
      const k = new URLSearchParams(new URL(href).hash.slice(1)).get("k");
      if (k) { join(parsed.sessionId, k, "session key in the link is invalid, pairing rejected"); return true; }
      start(parsed.sessionId, null);
      log("this link has no private key, so this device cannot share scans. pair again with a new link or QR");
      return true;
    },
    async send(parsed: ParsedQr, timestamp: number): Promise<void> {
      const h = handle, k = key;
      if (!h || !k) return;
      try { h.send(await encryptScan(k, { parsed, timestamp })); } catch { /* the local scan still counts */ }
    },
    close(): void { current++; handle?.close(); handle = null; key = null; },
  };
}
export type Pairing = ReturnType<typeof createPairing>;
