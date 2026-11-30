import { test } from "node:test";
import assert from "node:assert/strict";
import {
  formatThemeCookie,
  getThemeBootstrapScript,
  readThemeCookie,
  resolveTheme,
} from "../src/theme.ts";

function fakeStorage(entries: Record<string, string>): Pick<Storage, "getItem"> {
  return {
    getItem(key: string): string | null {
      return Object.prototype.hasOwnProperty.call(entries, key) ? entries[key] : null;
    },
  };
}

test("theme resolution order: cookie beats localStorage and prefers-color-scheme", () => {
  const theme = resolveTheme({
    cookie: "other=1; muniee-theme=light; trailing=yes",
    legacyStorageKey: "sweep-theme",
    storage: fakeStorage({ "sweep-theme": "dark" }),
    prefersDark: true,
  });
  assert.equal(theme, "light");
});

test("theme resolution order: legacy localStorage key beats prefers-color-scheme when cookie absent", () => {
  const theme = resolveTheme({
    cookie: "",
    legacyStorageKey: "sweep-theme",
    storage: fakeStorage({ "sweep-theme": "dark" }),
    prefersDark: false,
  });
  assert.equal(theme, "dark");
});

test("theme resolution order: invalid cookie falls through to legacy localStorage", () => {
  const theme = resolveTheme({
    cookie: "muniee-theme=purple",
    legacyStorageKey: "cron-theme",
    storage: fakeStorage({ "cron-theme": "light" }),
    prefersDark: true,
  });
  assert.equal(theme, "light");
});

test("theme resolution order: prefers-color-scheme is used when cookie and storage absent", () => {
  assert.equal(
    resolveTheme({
      cookie: "",
      legacyStorageKey: "muniee-theme",
      storage: fakeStorage({}),
      prefersDark: true,
    }),
    "dark",
  );
  assert.equal(
    resolveTheme({
      cookie: "",
      legacyStorageKey: "muniee-theme",
      storage: fakeStorage({}),
      prefersDark: false,
    }),
    "light",
  );
});

test("readThemeCookie ignores unrelated cookies and invalid values", () => {
  assert.equal(readThemeCookie("session=abc; muniee-theme=dark"), "dark");
  assert.equal(readThemeCookie("muniee-theme=light"), "light");
  assert.equal(readThemeCookie("muniee-theme=sepia"), null);
  assert.equal(readThemeCookie("not-muniee-theme=dark"), null);
  assert.equal(readThemeCookie(""), null);
});

test("formatThemeCookie includes Domain and Secure for muniee.com and subdomains", () => {
  assert.equal(
    formatThemeCookie("dark", "muniee.com"),
    "muniee-theme=dark; Domain=muniee.com; Path=/; Max-Age=31536000; SameSite=Lax; Secure",
  );
  assert.equal(
    formatThemeCookie("light", "sweep.muniee.com"),
    "muniee-theme=light; Domain=muniee.com; Path=/; Max-Age=31536000; SameSite=Lax; Secure",
  );
});

test("formatThemeCookie omits Domain and Secure for localhost and non-muniee hosts", () => {
  assert.equal(
    formatThemeCookie("dark", "localhost"),
    "muniee-theme=dark; Path=/; Max-Age=31536000; SameSite=Lax",
  );
  assert.equal(
    formatThemeCookie("light", "127.0.0.1"),
    "muniee-theme=light; Path=/; Max-Age=31536000; SameSite=Lax",
  );
  assert.equal(
    formatThemeCookie("dark", "notmuniee.com"),
    "muniee-theme=dark; Path=/; Max-Age=31536000; SameSite=Lax",
  );
});

test("getThemeBootstrapScript includes cookie check and optional legacy key", () => {
  const script = getThemeBootstrapScript("muniee-theme");
  assert.ok(script.includes("muniee-theme=(dark|light)"));
  assert.ok(script.includes('localStorage.getItem("muniee-theme")'));
  assert.ok(script.includes("prefers-color-scheme: dark"));
});
