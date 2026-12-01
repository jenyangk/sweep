// The pairing state machine (src/lib/pairing.ts), with a fake relay connection.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createPairing, readPayload, type PairView } from "../src/lib/pairing.ts";
import { decryptScan, encryptScan, exportKeyToBase64, generateSessionKey, importKeyFromBase64, type EncryptedEnvelope } from "../src/lib/crypto.ts";
import { buildJoinUrl, parseJoinUrl, type ConnectSessionOptions, type SyncMessage } from "../src/lib/sync.ts";
import { parseQrContent } from "../src/lib/parse-qr.ts";

const ORIGIN = "https://sweep.muniee.com";
const tick = () => new Promise((r) => setTimeout(r, 20));

function setup() {
  const conns: { id: string; opts: ConnectSessionOptions; sent: unknown[]; closed: boolean }[] = [];
  const scans: { raw: string; type: string; t: number }[] = [];
  let view!: PairView;
  const pairing = createPairing({
    origin: ORIGIN,
    onView: (v) => (view = v),
    onScan: (p, t) => scans.push({ raw: p.raw, type: p.type, t }),
    connect: (id, opts) => {
      const c = { id, opts, sent: [] as unknown[], closed: false };
      conns.push(c);
      return { sessionId: id, peerId: "me", send: (m) => void c.sent.push(m), close: () => { c.closed = true; } };
    },
  });
  return { pairing, conns, scans, get view() { return view; } };
}
const scan = async (key: CryptoKey, payload: unknown) => (await encryptScan(key, payload)) as unknown as SyncMessage;

test("host shows a join link that carries the session and its key", async () => {
  const s = setup();
  await s.pairing.host();
  assert.equal(s.view.state, "waiting");
  const url = parseJoinUrl(s.view.url, ORIGIN);
  assert.equal(url?.sessionId, s.conns[0].id);
  await importKeyFromBase64(url!.extra.k);
});

test("a peer joining, leaving, or the socket closing changes the state", async () => {
  for (const type of ["hello", "peer-joined"]) {
    const s = setup();
    await s.pairing.host();
    s.conns[0].opts.onStatus("connected");
    s.conns[0].opts.onMessage({ type, peerId: "abcdefghij" });
    assert.equal(s.view.state, "paired");
    s.conns[0].opts.onMessage({ type: "peer-left" });
    assert.equal(s.view.state, "ended");
  }
  const s = setup();
  await s.pairing.host();
  s.conns[0].opts.onStatus("closed");
  assert.deepEqual([s.view.status, s.view.state], ["closed", "ended"]);
});

test("scans go out encrypted and come back decrypted", async () => {
  const s = setup();
  await s.pairing.host();
  const key = await importKeyFromBase64(parseJoinUrl(s.view.url, ORIGIN)!.extra.k);
  await s.pairing.send(parseQrContent("top secret"), 5);
  const sent = s.conns[0].sent[0] as EncryptedEnvelope;
  assert.ok(!JSON.stringify(sent).includes("secret"));
  assert.equal((await decryptScan<{ parsed: { raw: string } }>(key, sent.ct, sent.iv)).parsed.raw, "top secret");
  s.conns[0].opts.onMessage(await scan(key, { parsed: parseQrContent("tel:1"), timestamp: 7 }));
  await tick();
  assert.deepEqual(s.scans, [{ raw: "tel:1", type: "phone", t: 7 }]);
  assert.equal(s.conns[0].sent.length, 1, "a received scan is not sent back");
});

test("a scan under another key, or a malformed one, is logged and dropped", async () => {
  const s = setup();
  await s.pairing.host();
  const { onMessage } = s.conns[0].opts;
  const key = await importKeyFromBase64(parseJoinUrl(s.view.url, ORIGIN)!.extra.k);
  onMessage(await scan(await generateSessionKey(), { parsed: parseQrContent("x") }));
  onMessage({ type: "scan", ct: 1, iv: {} });
  for (const bad of [null, {}, { parsed: {} }, { parsed: { raw: 3 } }, "x"]) onMessage(await scan(key, bad));
  await tick();
  assert.equal(s.scans.length, 0);
  assert.equal(s.view.log.filter((l) => l.startsWith("bad scan from peer:")).length, 7);
});

test("a peer's type, fields and timestamp are not trusted", () => {
  const r = readPayload({ parsed: { raw: "tel:5", type: "__proto__", fields: { phone: { x: 1 } } }, timestamp: Infinity }, 42);
  assert.deepEqual(r, { parsed: parseQrContent("tel:5"), timestamp: 42 });
  assert.equal(readPayload({ parsed: { raw: "a" }, timestamp: 9e15 }, 42).timestamp, 42);
});

test("a replaced session cannot change the new one", async () => {
  const s = setup();
  await s.pairing.host();
  const oldKey = await importKeyFromBase64(parseJoinUrl(s.view.url, ORIGIN)!.extra.k);
  const late = await scan(oldKey, { parsed: parseQrContent("late") });
  await s.pairing.host();
  assert.equal(s.conns[0].closed, true);
  const before = s.view;
  s.conns[0].opts.onStatus("closed");
  s.conns[0].opts.onMessage({ type: "peer-left" });
  s.conns[0].opts.onMessage(late);
  s.conns[0].opts.onRejected?.(4001, "session full");
  await tick();
  assert.equal(s.view, before);
  assert.equal(s.scans.length, 0);
});

test("a scanned join link pairs, and one without a usable key does not connect", async () => {
  const s = setup();
  assert.equal(s.pairing.joinFromScan("https://example.com/?s=a&k=b"), false);
  assert.equal(s.pairing.joinFromScan(`${ORIGIN}/?s=abc`), false);
  assert.equal(s.pairing.joinFromScan(`${ORIGIN}/?s=abc&k=AAAA`), true);
  await tick();
  assert.equal(s.conns.length, 0);
  assert.match(s.view.log.at(-1)!, /invalid/);
  const key = await exportKeyToBase64(await generateSessionKey());
  assert.equal(s.pairing.joinFromScan(buildJoinUrl(ORIGIN, "abc", { k: key })), true);
  await tick();
  assert.equal(s.conns[0].id, "abc");
});

test("opening a link pairs with the key in its fragment", async () => {
  const host = setup(), phone = setup();
  await host.pairing.host();
  assert.equal(phone.pairing.joinFromUrl(host.view.url), true);
  await tick();
  assert.equal(phone.conns[0].id, host.conns[0].id);
  await phone.pairing.send(parseQrContent("hello"), 1);
  host.conns[0].opts.onMessage(phone.conns[0].sent[0] as SyncMessage);
  await tick();
  assert.equal(host.scans[0].raw, "hello");
});

test("an old link, whose key reached the server, still pairs when scanned but not when opened", async () => {
  const key = await exportKeyToBase64(await generateSessionKey()), old = `${ORIGIN}/?s=abc&k=${encodeURIComponent(key)}`;
  const opened = setup();
  opened.pairing.joinFromUrl(old);
  await opened.pairing.send(parseQrContent("x"), 1);
  assert.deepEqual([opened.conns[0].id, opened.conns[0].sent.length], ["abc", 0]);
  const scanned = setup();
  scanned.pairing.joinFromScan(old);
  await tick();
  await scanned.pairing.send(parseQrContent("x"), 1);
  assert.equal(scanned.conns[0].sent.length, 1);
});

test("a link with a broken key, or none of ours, does not connect", async () => {
  const s = setup();
  assert.equal(s.pairing.joinFromUrl(`${ORIGIN}/`), false);
  assert.equal(s.pairing.joinFromUrl(`${ORIGIN}/#k=AAAA`), false);
  assert.equal(s.pairing.joinFromUrl(`${ORIGIN}/?s=abc#k=AAAA`), true);
  await tick();
  assert.equal(s.conns.length, 0);
});

test("a third device is told the session is full", async () => {
  const s = setup();
  s.pairing.joinFromUrl(`${ORIGIN}/?s=abc`);
  s.conns[0].opts.onRejected?.(4001, "session full");
  assert.equal(s.view.state, "ended");
  assert.match(s.view.log.at(-1)!, /4001.*session full/);
});
