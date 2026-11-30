import type { ParsedQr } from "./parse-qr.ts";

/** One-line text for a result row. */
export function summarize(p: ParsedQr): string {
  const f = p.fields;
  switch (p.type) {
    case "url": return f.url ?? p.raw;
    case "wifi": return f.S ?? p.raw;
    case "vcard": return f.name ?? p.raw.slice(0, 60);
    case "email": return f.email ?? p.raw;
    case "phone":
    case "sms": return f.phone ?? p.raw;
    case "base64": return f.decoded ?? p.raw;
    default: return p.raw.slice(0, 80);
  }
}
