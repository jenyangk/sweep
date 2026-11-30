import type { Env } from "./env";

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

function stripPathPrefix(pathname: string, prefix: string): string {
  if (pathname === prefix) return "/";
  if (pathname.startsWith(`${prefix}/`)) {
    return pathname.slice(prefix.length) || "/";
  }
  return pathname;
}

export function stripPrefixFromLocation(location: string, prefix: string): string {
  if (location.startsWith("/")) {
    const match = /^([^?#]*)(.*)$/.exec(location);
    if (!match) return location;
    const stripped = stripPathPrefix(match[1], prefix);
    return stripped + match[2];
  }
  try {
    const url = new URL(location);
    const stripped = stripPathPrefix(url.pathname, prefix);
    if (stripped === url.pathname) return location;
    url.pathname = stripped;
    return url.toString();
  } catch {
    return location;
  }
}

export function withAssetHeaders(
  response: Response,
  originalPathname: string,
  prefix?: string,
): Response {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  if (originalPathname.startsWith("/assets/") && response.status === 200) {
    headers.set("Cache-Control", IMMUTABLE_CACHE_CONTROL);
  }
  if (prefix && response.status >= 300 && response.status < 400) {
    const location = headers.get("Location");
    if (location) {
      headers.set("Location", stripPrefixFromLocation(location, prefix));
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// Route a WebSocket upgrade to the SessionDO for the session-id in the
// query string. Returns 426 Upgrade Required for non-WebSocket requests so
// they never reach (and are never billed against) the Durable Object.
export async function handleWebSocket(
  request: Request,
  env: Pick<Env, "SWEEP_SESSION">,
): Promise<Response> {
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

export async function routeRequest(
  request: Request,
  env: Pick<Env, "ASSETS" | "SWEEP_SESSION">,
): Promise<Response> {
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
  return withAssetHeaders(assetResponse, url.pathname, prefix);
}
