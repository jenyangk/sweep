// Scanned content must never become markup. sweep once rendered it as HTML, so a QR code could run script.
// This compiles the real app, replaces only the image decoder, and drives it in a DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { build } from "vite";
import solid from "@solidjs/vite-plugin";

const root = fileURLToPath(new URL("..", import.meta.url));
const PAYLOADS = [
  '<img src=x onerror="window.__hit=1">',
  "<svg onload=window.__hit=1>",
  "<script>window.__hit=1</script>",
  '"><iframe srcdoc="<b>x</b>"></iframe>',
  '<svg viewBox="0 0 24 24" class="icon"><script>window.__hit=1</script></svg>',
  "javascript:window.__hit=1",
];

async function compile(): Promise<string> {
  const out = await build({
    root, configFile: false, logLevel: "silent", publicDir: false,
    plugins: [solid(), {
      name: "stub-decoder", enforce: "pre",
      load: (id) => (id.split("?")[0].endsWith("/src/lib/scan.ts")
        ? `import { parseQrContent } from "./parse-qr";
           const text = async (f) => parseQrContent(window.__qr);
           export const decodeImageFile = text, decodeBase64Image = text, decodeImageUrl = text;
           export const startCamera = async () => ({ stop() {} }), enumerateCameras = async () => [];`
        : id.endsWith(".css") ? "" : null),
    }],
    build: { write: false, minify: false, modulePreload: false, lib: { entry: `${root}src/entry-client.tsx`, formats: ["iife"], name: "app", cssFileName: "app" } },
  });
  const result = Array.isArray(out) ? out[0] : out;
  const chunk = "output" in result ? result.output.find((o) => o.type === "chunk") : undefined;
  assert.ok(chunk && chunk.type === "chunk");
  return chunk.code;
}

test("scanned markup is shown as text", async () => {
  const code = await compile();
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: "https://sweep.muniee.com/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window as unknown as Window & typeof globalThis & { __qr: string; __hit?: number };
  w.matchMedia = (() => ({ matches: false })) as unknown as typeof w.matchMedia;
  dom.window.eval(code);
  const doc = w.document;
  const settle = () => new Promise((r) => setTimeout(r, 20));
  await settle();
  const clean = doc.querySelectorAll("img,script,iframe,svg").length;
  const input = doc.querySelector<HTMLInputElement>("#image-upload")!;
  for (const payload of PAYLOADS) {
    w.__qr = payload;
    Object.defineProperty(input, "files", { configurable: true, value: [new w.File(["x"], "q.png")] });
    input.dispatchEvent(new w.Event("change", { bubbles: true }));
    await settle();
    const cell = doc.querySelector("tbody tr")!.querySelectorAll("td")[2];
    assert.equal(cell.firstElementChild!.textContent, payload.slice(0, 80));
    assert.equal(cell.firstElementChild!.children.length, 0);
    assert.equal(doc.querySelectorAll("img,script,iframe,svg").length, clean, `markup was created by ${payload}`);
  }
  assert.equal(doc.querySelectorAll("tbody tr").length, PAYLOADS.length);
  assert.equal(w.__hit, undefined);
  dom.window.close();
});

// Same rule for the source, so a new sink fails here even where the test above does not reach.
test("no HTML sinks in the app or the shared components", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  for (const dir of ["src", "../../packages/ui/src"]) {
    for (const f of await readdir(`${root}${dir}`, { recursive: true })) {
      if (!/\.tsx?$/.test(f)) continue;
      const text = await readFile(`${root}${dir}/${f}`, "utf8");
      assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment/.test(text), `${dir}/${f} has an HTML sink`);
    }
  }
});
