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
// security and immutable cache headers in router.ts covers every site reliably.
//
// WebSocket upgrades: /ws?s=<session-id> is routed to the SessionDO for that
// session-id (see session.ts). The Upgrade header is validated first so
// non-WebSocket requests never reach the Durable Object (every DO request
// is billed, even invalid ones).

import { SessionDO } from "./session";
import type { Env } from "./env";
import {
  IMMUTABLE_CACHE_CONTROL,
  handleWebSocket,
  resolveHostPrefix,
  routeRequest,
  withAssetHeaders,
} from "./router";

export {
  SessionDO,
  IMMUTABLE_CACHE_CONTROL,
  handleWebSocket,
  resolveHostPrefix,
  routeRequest,
  withAssetHeaders,
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return routeRequest(request, env);
  },
};
