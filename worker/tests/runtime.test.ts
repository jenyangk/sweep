import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Prevent Wrangler from attempting to write logs under a read-only $HOME/.config in sandboxes/CI.
process.env.WRANGLER_LOG = "none";
if (!process.env.XDG_CONFIG_HOME) {
  process.env.XDG_CONFIG_HOME = path.join(os.tmpdir(), "muniee-xdg-config");
}

const { unstable_startWorker } = await import("wrangler");

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const configPath = path.join(repoRoot, "wrangler.toml");
const publicDir = path.join(repoRoot, "public");

type StartedWorker = Awaited<ReturnType<typeof unstable_startWorker>>;
let worker: StartedWorker | undefined;

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function setHost(hostname: string): Promise<void> {
  assert.ok(worker, "worker not started");
  await withTimeout(
    worker.patchConfig({
      dev: {
        ...worker.config.dev,
        origin: { hostname },
      },
    }),
    5000,
    `patchConfig(${hostname})`,
  );
  await withTimeout(worker.ready, 5000, `worker.ready(${hostname})`);
}

async function fetchAs(
  hostname: string,
  pathname: string,
  init?: RequestInit,
): Promise<Awaited<ReturnType<StartedWorker["fetch"]>>> {
  assert.ok(worker, "worker not started");
  await setHost(hostname);
  return withTimeout(
    worker.fetch(`http://${hostname}${pathname}`, {
      redirect: "manual",
      ...init,
    }),
    5000,
    `fetch(${hostname}${pathname})`,
  );
}

function extractTitle(html: string): string {
  const match = /<title>([^<]+)<\/title>/i.exec(html);
  return match ? match[1].trim() : "";
}

before(async () => {
  const port = Number(process.env.PORT || 3480);
  worker = await withTimeout(
    unstable_startWorker({
      config: configPath,
      dev: {
        server: { hostname: "127.0.0.1", port },
        inspector: false,
        liveReload: false,
        logLevel: "error",
      },
    }),
    8000,
    "unstable_startWorker",
  );
  try {
    await withTimeout(worker.ready, 8000, "worker.ready");
    // Probe the booted Worker immediately so workerd startup crashes fail before() fast.
    const probe = await withTimeout(
      worker.fetch("http://muniee.com/", { redirect: "manual" }),
      5000,
      "worker boot probe",
    );
    const body = await probe.text();
    assert.equal(
      probe.status,
      200,
      `Worker failed boot probe with HTTP ${probe.status}: ${body.slice(0, 300)}`,
    );
  } catch (err) {
    await withTimeout(worker.dispose(), 3000, "worker.dispose").catch(() => {});
    worker = undefined;
    throw err;
  }
});

after(async () => {
  if (worker) {
    await withTimeout(worker.dispose(), 3000, "worker.dispose").catch(() => {});
    worker = undefined;
  }
});

test("each muniee hostname and an unknown host serve their own <title> in workerd", async () => {
  const cases: Array<{ host: string; expectedTitleContains: string }> = [
    { host: "muniee.com", expectedTitleContains: "muniee" },
    { host: "sweep.muniee.com", expectedTitleContains: "sweep" },
    { host: "timeformats.muniee.com", expectedTitleContains: "timeformats" },
    { host: "timezones.muniee.com", expectedTitleContains: "timezones" },
    { host: "cron.muniee.com", expectedTitleContains: "cron" },
    { host: "unknown.example.com", expectedTitleContains: "muniee" },
  ];

  const titles = new Map<string, string>();
  for (const { host, expectedTitleContains } of cases) {
    const res = await fetchAs(host, "/");
    assert.equal(res.status, 200, `${host} should return 200`);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    const html = await res.text();
    const title = extractTitle(html);
    assert.ok(
      title.toLowerCase().includes(expectedTitleContains),
      `${host} title "${title}" should include "${expectedTitleContains}"`,
    );
    titles.set(host, title);
  }

  const distinctFive = new Set([
    titles.get("muniee.com"),
    titles.get("sweep.muniee.com"),
    titles.get("timeformats.muniee.com"),
    titles.get("timezones.muniee.com"),
    titles.get("cron.muniee.com"),
  ]);
  assert.equal(distinctFive.size, 5, "all five muniee sites must have distinct titles");
  assert.equal(titles.get("unknown.example.com"), titles.get("muniee.com"));
});

test("hashed asset under /assets/* returns 200 with immutable Cache-Control and security headers", async () => {
  const landingAssets = await readdir(path.join(publicDir, "landing", "assets"));
  const hashedFile = landingAssets.find((f) => f.endsWith(".js") || f.endsWith(".css"));
  assert.ok(hashedFile, "expected at least one hashed asset in public/landing/assets/");

  const res = await fetchAs("muniee.com", `/assets/${hashedFile}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  await res.arrayBuffer();
});

test("missing /assets/x.js returns 404 without immutable Cache-Control", async () => {
  const res = await fetchAs("muniee.com", "/assets/x.js");
  assert.equal(res.status, 404);
  assert.notEqual(res.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  await res.arrayBuffer();
});

test("/ws without Upgrade header returns 426", async () => {
  const res = await fetchAs("sweep.muniee.com", "/ws?s=test-session");
  assert.equal(res.status, 426);
  await res.arrayBuffer();
});

test("/nope returns 404", async () => {
  const res = await fetchAs("muniee.com", "/nope");
  assert.equal(res.status, 404);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  await res.arrayBuffer();
});

test("/index.html redirects to / without leaking internal site prefixes", async () => {
  for (const host of ["muniee.com", "cron.muniee.com", "sweep.muniee.com"]) {
    const res = await fetchAs(host, "/index.html");
    assert.equal(res.status, 307, `${host}/index.html should return 307`);
    assert.equal(res.headers.get("location"), "/", `${host}/index.html Location must be /`);
    await res.arrayBuffer();
  }
});
