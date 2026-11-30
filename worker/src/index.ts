// muniee — Cloudflare Worker: host-based routing for a multi-site static-assets deployment.
//
// Assets layout (single assets dir, per Cloudflare's one-dir-per-Worker limit):
//   public/
//     landing/       ← muniee.com landing page
//     sweep/         ← sweep.muniee.com QR scanner app
//     timeformats/   ← timeformats.muniee.com time format converter
//     timezones/     ← timezones.muniee.com timezone converter
//     cron/          ← cron.muniee.com cron expression visualizer
//
// Routing: the Worker runs first on every request (run_worker_first: true),
// inspects the hostname, and prefixes the pathname with the matching subdir
// before handing the request to the ASSETS binding. The ASSETS binding
// ignores the hostname — only the pathname matters.
//
//   sweep.muniee.com/*         → /sweep/*
//   timeformats.muniee.com/*    → /timeformats/*
//   timezones.muniee.com/*      → /timezones/*
//   cron.muniee.com/*           → /cron/*
//   everything else             → /landing/*
//
// Response headers: Cloudflare Assets only reads a single _headers file at the
// root of the assets directory (public/_headers), not per-site subdirectories,
// and matches rules against the rewritten pathname (/landing/assets/*). Setting
// security and immutable cache headers here covers every site reliably.
//
// WebSocket upgrades: /ws?s=<session-id> is routed to the SessionDO for that
// session-id (see session.ts). The Upgrade header is validated first so
// non-WebSocket requests never reach the Durable Object (every DO request
// is billed, even invalid ones).

import { SessionDO } from "./session";
import type { Env } from "./env";

export { SessionDO };

export const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

export function resolveHostPrefix(rawHost: string): string {
  const host = rawHost.toLowerCase().split(":")[0];
  if (host === "sweep.muniee.com" || host.endsWith(".sweep.muniee.com")) {
    return "/sweep";
  }
  if (host === "timeformats.muniee.com" || host.endsWith(".timeformats.muniee.com")) {
    return "/timeformats";
  }
  if (host === "timezones.muniee.com" || host.endsWith(".timezones.muniee.com")) {
    return "/timezones";
  }
  if (host === "cron.muniee.com" || host.endsWith(".cron.muniee.com")) {
    return "/cron";
  }
  return "/landing";
}

export function withAssetHeaders(response: Response, originalPathname: string): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  if (originalPathname.startsWith("/assets/") && response.status === 200) {
    headers.set("Cache-Control", IMMUTABLE_CACHE_CONTROL);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // WebSocket upgrades are host-agnostic (the sweep app connects to its
    // own origin), so route them before host-based static routing.
    if (url.pathname === "/ws") {
      return handleWebSocket(request, env);
    }

    // Prefer the Host header (authoritative in production, and the only way
    // to get the requested hostname in local dev where request.url points
    // at 127.0.0.1). Fall back to the URL hostname if absent.
    const host = request.headers.get("host") ?? url.hostname;
    const prefix = resolveHostPrefix(host);

    const rewritten = new URL(prefix + url.pathname + url.search, url.origin);
    const assetResponse = await env.ASSETS.fetch(new Request(rewritten, request));
    return withAssetHeaders(assetResponse, url.pathname);
  },
};

// Route a WebSocket upgrade to the SessionDO for the session-id in the
// query string. Returns 426 Upgrade Required for non-WebSocket requests so
// they never reach (and are never billed against) the Durable Object.
async function handleWebSocket(request: Request, env: Env): Promise<Response> {
  const upgrade = request.headers.get("upgrade");
  if (upgrade === null || upgrade.toLowerCase() !== "websocket") {
    return new Response("Expected Upgrade: websocket", { status: 426 });
  }

  const sessionId = new URL(request.url).searchParams.get("s");
  if (!sessionId) {
    return new Response("Missing session id (?s=<session-id>)", {
      status: 400,
    });
  }

  const stub = env.SWEEP_SESSION.getByName(sessionId);
  return stub.fetch(request);
}
