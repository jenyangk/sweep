// Shared dark/light theme management across all muniee subdomains.
// Resolution order:
//   1. cookie `muniee-theme`
//   2. legacy per-app localStorage key (passed in by caller)
//   3. prefers-color-scheme

export type Theme = "dark" | "light";

export const THEME_COOKIE_NAME = "muniee-theme";
const COOKIE_MAX_AGE = 31536000;

const PAPER_DARK = "#111110";
const PAPER_LIGHT = "#ffffff";

function isTheme(value: unknown): value is Theme {
  return value === "dark" || value === "light";
}

export function readThemeCookie(cookieString?: string): Theme | null {
  const source =
    cookieString !== undefined
      ? cookieString
      : typeof document !== "undefined"
        ? document.cookie
        : "";
  if (!source) return null;
  const parts = source.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(`${THEME_COOKIE_NAME}=`)) continue;
    const raw = trimmed.slice(THEME_COOKIE_NAME.length + 1).trim();
    if (isTheme(raw)) return raw;
  }
  return null;
}

export function isMunieeHost(hostname: string): boolean {
  const host = hostname.toLowerCase().split(":")[0];
  return host === "muniee.com" || host.endsWith(".muniee.com");
}

export function formatThemeCookie(theme: Theme, hostname: string): string {
  if (isMunieeHost(hostname)) {
    return `${THEME_COOKIE_NAME}=${theme}; Domain=muniee.com; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax; Secure`;
  }
  return `${THEME_COOKIE_NAME}=${theme}; Path=/; Max-Age=${COOKIE_MAX_AGE}; SameSite=Lax`;
}

export interface ResolveThemeOptions {
  cookie?: string;
  legacyStorageKey?: string;
  storage?: Pick<Storage, "getItem"> | null;
  prefersDark?: boolean;
}

export function resolveTheme(options: ResolveThemeOptions = {}): Theme {
  const fromCookie = readThemeCookie(options.cookie);
  if (fromCookie) return fromCookie;

  if (options.legacyStorageKey) {
    try {
      const store =
        options.storage !== undefined
          ? options.storage
          : typeof localStorage !== "undefined"
            ? localStorage
            : null;
      const stored = store?.getItem(options.legacyStorageKey);
      if (isTheme(stored)) return stored;
    } catch {
      // storage may be unavailable or blocked
    }
  }

  if (options.prefersDark !== undefined) {
    return options.prefersDark ? "dark" : "light";
  }

  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  return "light";
}

export function applyThemeToDocument(theme: Theme): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  const paper = theme === "dark" ? PAPER_DARK : PAPER_LIGHT;
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  metas.forEach((meta) => meta.setAttribute("content", paper));
}

export function getTheme(legacyStorageKey?: string): Theme {
  if (typeof document !== "undefined") {
    const current = document.documentElement.dataset.theme;
    if (isTheme(current)) return current;
  }
  return resolveTheme({ legacyStorageKey });
}

export function setTheme(next: Theme, options?: { hostname?: string }): void {
  if (typeof document !== "undefined") {
    const host =
      options?.hostname ??
      (typeof window !== "undefined" ? window.location.hostname : "localhost");
    document.cookie = formatThemeCookie(next, host);
  }
  applyThemeToDocument(next);
}

export function toggleTheme(legacyStorageKey?: string): Theme {
  const next: Theme = getTheme(legacyStorageKey) === "dark" ? "light" : "dark";
  setTheme(next);
  return next;
}

// Single source of truth for the inline pre-paint bootstrap script injected by vite-plugin.ts.
export function getThemeBootstrapScript(legacyStorageKey?: string): string {
  const legacyExpr = legacyStorageKey
    ? `if(!t){try{var s=localStorage.getItem(${JSON.stringify(legacyStorageKey)});if(s==="dark"||s==="light")t=s;}catch(e){}}`
    : "";
  return `(()=>{var t;var m=document.cookie.match(/(?:^|;\\s*)${THEME_COOKIE_NAME}=(dark|light)(?:;|$)/);if(m)t=m[1];${legacyExpr}if(!t){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;})();`;
}

export const THEME_BOOTSTRAP_SCRIPT = getThemeBootstrapScript();
