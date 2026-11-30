import { test } from "node:test";
import assert from "node:assert/strict";
import {
  IMMUTABLE_CACHE_CONTROL,
  resolveHostPrefix,
  routeRequest,
  stripPrefixFromLocation,
  withAssetHeaders,
} from "../src/router.ts";

test("resolveHostPrefix maps each muniee subdomain to its directory", () => {
  assert.equal(resolveHostPrefix("muniee.com"), "/landing");
  assert.equal(resolveHostPrefix("sweep.muniee.com"), "/sweep");
  assert.equal(resolveHostPrefix("timeformats.muniee.com"), "/timeformats");
  assert.equal(resolveHostPrefix("timezones.muniee.com"), "/timezones");
  assert.equal(resolveHostPrefix("cron.muniee.com"), "/cron");
  assert.equal(resolveHostPrefix("SWEEP.MUNIEE.COM:443"), "/sweep");
  assert.equal(resolveHostPrefix("preview.cron.muniee.com"), "/cron");
});

test("resolveHostPrefix maps unknown hosts to landing", () => {
  assert.equal(resolveHostPrefix("localhost"), "/landing");
  assert.equal(resolveHostPrefix("127.0.0.1:8787"), "/landing");
  assert.equal(resolveHostPrefix("muniee.workers.dev"), "/landing");
  assert.equal(resolveHostPrefix("unknown.example.com"), "/landing");
});

test("/ws without Upgrade: websocket returns 426 and never touches SWEEP_SESSION", async () => {
  let doTouched = false;
  const env = {
    ASSETS: {
      fetch: async () => new Response("unexpected"),
    },
    SWEEP_SESSION: {
      getByName: () => {
        doTouched = true;
        throw new Error("should not reach Durable Object");
      },
    },
  } as unknown as Parameters<typeof routeRequest>[1];

  const req = new Request("https://sweep.muniee.com/ws?s=abc123");
  const res = await routeRequest(req, env);
  assert.equal(res.status, 426);
  assert.equal(doTouched, false);
});

test("/ws with Upgrade: websocket but no ?s returns 400", async () => {
  const env = {
    ASSETS: { fetch: async () => new Response("unexpected") },
    SWEEP_SESSION: {
      getByName: () => {
        throw new Error("should not reach Durable Object");
      },
    },
  } as unknown as Parameters<typeof routeRequest>[1];

  const req = new Request("https://sweep.muniee.com/ws", {
    headers: { Upgrade: "websocket" },
  });
  const res = await routeRequest(req, env);
  assert.equal(res.status, 400);
});

test("routeRequest rewrites path by Host header and attaches security and immutable asset headers", async () => {
  const fetchedUrls: string[] = [];
  const env = {
    ASSETS: {
      fetch: async (input: RequestInfo | URL) => {
        const url = input instanceof Request ? input.url : String(input);
        fetchedUrls.push(url);
        return new Response("ok", { status: 200 });
      },
    },
    SWEEP_SESSION: {
      getByName: () => {
        throw new Error("unexpected DO call");
      },
    },
  } as unknown as Parameters<typeof routeRequest>[1];

  const htmlRes = await routeRequest(
    new Request("https://muniee.com/", { headers: { host: "cron.muniee.com" } }),
    env,
  );
  assert.equal(new URL(fetchedUrls[0]).pathname, "/cron/");
  assert.equal(htmlRes.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(htmlRes.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(htmlRes.headers.get("Cache-Control"), null);

  const assetRes = await routeRequest(
    new Request("https://muniee.com/assets/index-abc.js", {
      headers: { host: "muniee.com" },
    }),
    env,
  );
  assert.equal(new URL(fetchedUrls[1]).pathname, "/landing/assets/index-abc.js");
  assert.equal(assetRes.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(assetRes.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(assetRes.headers.get("Cache-Control"), IMMUTABLE_CACHE_CONTROL);
});

test("withAssetHeaders does not mark 404 under /assets/ as immutable", () => {
  const res = withAssetHeaders(new Response("missing", { status: 404 }), "/assets/missing.js");
  assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(res.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(res.headers.get("Cache-Control"), null);
});

test("stripPrefixFromLocation strips internal site prefix from relative and absolute redirect URLs", () => {
  assert.equal(stripPrefixFromLocation("/landing/", "/landing"), "/");
  assert.equal(stripPrefixFromLocation("/landing", "/landing"), "/");
  assert.equal(stripPrefixFromLocation("/cron/", "/cron"), "/");
  assert.equal(stripPrefixFromLocation("/cron/sub/?a=1#h", "/cron"), "/sub/?a=1#h");
  assert.equal(stripPrefixFromLocation("/landing?q=1", "/landing"), "/?q=1");
  assert.equal(stripPrefixFromLocation("/landing-page/", "/landing"), "/landing-page/");
  assert.equal(stripPrefixFromLocation("https://cron.muniee.com/cron/", "/cron"), "https://cron.muniee.com/");
  assert.equal(stripPrefixFromLocation("https://example.com/other", "/cron"), "https://example.com/other");
});

test("routeRequest strips internal prefix from asset redirect Location headers (/index.html)", async () => {
  const env = {
    ASSETS: {
      fetch: async (input: RequestInfo | URL) => {
        const u = new URL(input instanceof Request ? input.url : String(input));
        if (u.pathname === "/landing/index.html") {
          return new Response(null, { status: 307, headers: { Location: "/landing/" } });
        }
        if (u.pathname === "/cron/index.html") {
          return new Response(null, { status: 307, headers: { Location: "/cron/" } });
        }
        return new Response("not found", { status: 404 });
      },
    },
    SWEEP_SESSION: {
      getByName: () => {
        throw new Error("unexpected DO call");
      },
    },
  } as unknown as Parameters<typeof routeRequest>[1];

  const landingRedir = await routeRequest(
    new Request("https://muniee.com/index.html", { headers: { host: "muniee.com" } }),
    env,
  );
  assert.equal(landingRedir.status, 307);
  assert.equal(landingRedir.headers.get("Location"), "/");

  const cronRedir = await routeRequest(
    new Request("https://cron.muniee.com/index.html", { headers: { host: "cron.muniee.com" } }),
    env,
  );
  assert.equal(cronRedir.status, 307);
  assert.equal(cronRedir.headers.get("Location"), "/");
});
