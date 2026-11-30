// Safe URL hash encoding and decoding for #c=<expr>&tz=<IANA> and #n=<expr>&tz=<IANA>.
// Preserves backward compatibility with #c=<expr> and #n=<expr> links without &tz=.
// Never throws on malformed percent-encoding or untrusted input.

import { isValidTimeZone } from "@muniee/ui/time";

export type HashMode = "standard" | "ncron";

export interface ParsedHash {
  mode: HashMode;
  expr: string;
  timeZone: string;
  invalidTimeZone?: string;
}

function safeDecode(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function parseHash(hash: string, visitorTimeZone: string): ParsedHash | null {
  if (!hash || typeof hash !== "string") return null;

  let mode: HashMode;
  let body: string;

  if (hash.startsWith("#c=")) {
    mode = "standard";
    body = hash.slice(3);
  } else if (hash.startsWith("#n=")) {
    mode = "ncron";
    body = hash.slice(3);
  } else {
    return null;
  }

  const segments = body.split("&");
  const rawExpr = segments[0] ?? "";
  const decodedExpr = safeDecode(rawExpr).replace(/_/g, " ").trim();

  let rawTz: string | undefined;
  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i];
    if (seg.startsWith("tz=")) {
      rawTz = safeDecode(seg.slice(3)).trim();
      break;
    }
  }

  if (rawTz === undefined || rawTz === "") {
    return {
      mode,
      expr: decodedExpr,
      timeZone: visitorTimeZone,
    };
  }

  if (isValidTimeZone(rawTz)) {
    return {
      mode,
      expr: decodedExpr,
      timeZone: rawTz,
    };
  }

  return {
    mode,
    expr: decodedExpr,
    timeZone: visitorTimeZone,
    invalidTimeZone: rawTz,
  };
}

export function buildHash(mode: HashMode, expr: string, timeZone?: string): string {
  const normalized = expr.trim().replace(/\s+/g, " ");
  if (!normalized) return "";
  const prefix = mode === "standard" ? "#c=" : "#n=";
  const encodedExpr = normalized.replace(/ /g, "_");
  if (timeZone && isValidTimeZone(timeZone)) {
    return `${prefix}${encodedExpr}&tz=${timeZone}`;
  }
  return `${prefix}${encodedExpr}`;
}
