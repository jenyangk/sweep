import { clear, el, type Child } from "@muniee/ui/dom";
import { formatOffset, formatOffsetDelta, getLocalParts, getSupportedTimeZones, getTimeZoneOffsetMinutes, resolveTimeZoneInput } from "@muniee/ui/time";
import { CITY_ALIASES } from "./lib/city-aliases.ts";
import { buildIcs } from "./lib/ics.ts";
import { formatLink, MAX_ZONES, parseLink } from "./lib/link.ts";
import { createMap } from "./lib/map.ts";
import { browserStore, loadSettings, saveSettings } from "./lib/persistence.ts";
import * as P from "./lib/planner.ts";
import { S } from "./strings.ts";

const LENGTHS = [30, 60, 90] as const;
const today = (zone: string) => getLocalParts(new Date(), zone).dateKey;

export function initApp(): void {
  const root = document.getElementById("root");
  if (!root) return;
  const store = browserStore();
  const saved = loadSettings(store);
  const link = parseLink(location.hash);
  const fromLink = !!link?.plan.zones.length;
  let zones = fromLink ? link!.plan.zones : saved.zones;
  let hours: P.HoursByZone = fromLink ? link!.plan.hours : saved.hours;
  let h24 = saved.h24;
  let range: P.Range | null = link?.plan.range ?? null;
  let date = link?.plan.date ?? (range ? getLocalParts(new Date(range.start), zones[0]).dateKey : today(zones[0]));
  let length: number = 60;
  let cols: P.Column[] = [];
  let anchor = -1, focusCol = -1, focusRow = 0, dragging = false;
  const home = () => zones[0];
  const names = (list: readonly string[]) => list.map(P.cityOf).join(", ");

  const status = el("p", { class: "tz-sr", role: "status", ariaLive: "polite" });
  const say = (t: string) => { status.textContent = t; };
  const button = (label: string, onClick: () => void, extra: { class?: string; ariaLabel?: string } = {}) =>
    el("button", { type: "button", class: `m-btn ${extra.class ?? ""}`.trim(), ariaLabel: extra.ariaLabel, onClick }, label);
  const bar = (title: string, right?: Child) => el("div", { class: "tz-bar" }, [el("h2", {}, title), right]);
  const band = (...c: Child[]) => el("section", { class: "m-band" }, el("div", { class: "m-frame m-frame--ruled" }, c));

  /** Any edit makes the plan the visitor's own: store it and drop the shared link from the address. */
  function commit(): void {
    saveSettings(store, { zones, h24, hours });
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    note.hidden = true;
  }

  /* ---- controls ---- */
  const input = el("input", { id: "tz-add", class: "m-input", type: "text", placeholder: S.addPlaceholder, role: "combobox", ariaExpanded: "false", ariaControls: "tz-matches", attrs: { autocomplete: "off", spellcheck: "false", "aria-autocomplete": "list" } });
  const list = el("ul", { id: "tz-matches", class: "tz-matches", role: "listbox", ariaLabel: S.matches, hidden: true });
  const addMsg = el("p", { class: "m-field__error", hidden: true, ariaLive: "polite" });
  let matches: string[] = [], active = -1;

  function search(q: string): string[] {
    const t = q.trim().toLowerCase().replaceAll("_", " ");
    if (!t) return [];
    const hits: string[] = [];
    const push = (z: string) => { if (!hits.includes(z)) hits.push(z); };
    if (Object.hasOwn(CITY_ALIASES, t)) push(CITY_ALIASES[t]);
    const all = getSupportedTimeZones();
    all.filter((z) => P.cityOf(z).startsWith(t)).forEach(push);
    for (const [a, z] of Object.entries(CITY_ALIASES)) if (a.startsWith(t)) push(z);
    all.filter((z) => z.toLowerCase().replaceAll("_", " ").includes(t)).forEach(push);
    const exact = resolveTimeZoneInput(q);
    if (exact) push(exact);
    return hits.slice(0, 6);
  }
  function renderMatches(): void {
    clear(list);
    matches.forEach((z, i) => list.appendChild(el("li", { id: `tz-m${i}`, role: "option", class: "tz-match", attrs: { "aria-selected": String(i === active) }, onClick: () => addZone(z) }, [el("span", {}, P.cityOf(z)), el("span", { class: "tz-dim m-mono" }, z)])));
    list.hidden = !matches.length;
    input.setAttribute("aria-expanded", String(!list.hidden));
    if (active >= 0) input.setAttribute("aria-activedescendant", `tz-m${active}`); else input.removeAttribute("aria-activedescendant");
  }
  const closeMatches = () => { matches = []; active = -1; renderMatches(); };
  const fail = (t: string) => { addMsg.textContent = t; addMsg.hidden = false; input.setAttribute("aria-invalid", "true"); };
  function addZone(z: string): void {
    closeMatches();
    if (zones.includes(z)) return fail(S.addDup(P.cityOf(z)));
    if (zones.length >= MAX_ZONES) return fail(S.addFull);
    addMsg.hidden = true; input.removeAttribute("aria-invalid"); input.value = "";
    zones = [...zones, z];
    commit(); render(); say(S.added(P.cityOf(z)));
  }
  const submit = () => { const z = matches[active] ?? matches[0] ?? search(input.value)[0]; if (z) addZone(z); else fail(S.addNone(input.value)); };
  input.addEventListener("input", () => { addMsg.hidden = true; input.removeAttribute("aria-invalid"); active = -1; matches = search(input.value); renderMatches(); });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (!matches.length) return; e.preventDefault(); active = e.key === "ArrowDown" ? (active + 1) % matches.length : (active <= 0 ? matches.length : active) - 1; renderMatches(); }
    else if (e.key === "Enter") { e.preventDefault(); if (input.value.trim()) submit(); }
    else if (e.key === "Escape") closeMatches();
  });
  document.addEventListener("click", (e) => { if (!list.hidden && !list.contains(e.target as Node) && e.target !== input) closeMatches(); });

  const dateIn = el("input", { id: "tz-date", class: "m-input", type: "date", attrs: { min: "1970-01-02", max: "2099-12-30" }, onChange: () => { if (P.isDateKey(dateIn.value)) setDate(dateIn.value); else dateIn.value = date; } });
  function setDate(key: string): void { if (!P.isDateKey(key) || key < "1970-01-02" || key > "2099-12-30") return; date = key; range = null; anchor = -1; focusCol = -1; render(); }
  const seg = (label: string, items: Array<[string, () => boolean, () => void]>) => {
    const btns = items.map(([t, , go]) => el("button", { type: "button", class: "m-segmented__item", onClick: () => { go(); sync(); } }, t));
    const sync = () => btns.forEach((b, i) => b.setAttribute("aria-pressed", String(items[i][1]())));
    sync();
    return el("div", { class: "m-segmented", role: "group", ariaLabel: label }, btns);
  };
  const setClock = (v: boolean) => { h24 = v; commit(); render(); };

  /* ---- sections ---- */
  const note = el("p", { class: "tz-note", role: "status", hidden: true });
  const noteText = [link?.ignored.length ? S.ignored(link.ignored.map((p) => S.parts[p]).join(", ")) : "", fromLink ? S.fromLink : ""].filter(Boolean).join(" ");
  if (noteText) { note.textContent = noteText; note.hidden = false; }
  const gridHost = el("div", { class: "tz-scroll" });
  const dayNote = el("p", { class: "tz-note", hidden: true });
  const rangeHost = el("div"), findHost = el("div"), zonesHost = el("div"), changesHost = el("div", { class: "tz-pad" });
  const mapMsg = el("p", { class: "tz-dim" }, S.mapNote);
  const map = createMap(S.mapLabel, (z) => addZone(z), () => { mapMsg.textContent = S.mapFail; });
  const key = (c: string, t: string) => el("span", { class: "tz-key" }, [el("span", { class: `tz-swatch tz-swatch--${c}`, ariaHidden: "true" }), t]);

  clear(root);
  root.appendChild(el("main", { id: "main", class: "tz-main" }, [
    band(el("div", { class: "tz-hero" }, [el("h1", {}, S.title), el("p", { class: "tz-dim" }, S.lede)])),
    band(el("div", { class: "tz-controls" }, [
      el("div", { class: "m-field tz-add" }, [el("label", { class: "m-label", attrs: { for: "tz-add" } }, S.addLabel), el("div", { class: "tz-row" }, [el("div", { class: "tz-combo" }, [input, list]), button(S.addBtn, () => { if (input.value.trim()) submit(); else input.focus(); }, { class: "m-btn--primary" })]), addMsg]),
      el("div", { class: "m-field" }, [el("label", { class: "m-label", attrs: { for: "tz-date" } }, S.dateLabel), el("div", { class: "tz-row" }, [button("‹", () => setDate(P.shiftDate(date, -1)), { ariaLabel: S.prev }), dateIn, button("›", () => setDate(P.shiftDate(date, 1)), { ariaLabel: S.next }), button(S.now, () => setDate(today(home())))])]),
      el("div", { class: "m-field" }, [el("span", { class: "m-label" }, S.clockLabel), seg(S.clockLabel, [[S.h12, () => !h24, () => setClock(false)], [S.h24, () => h24, () => setClock(true)]])]),
    ]), note),
    band(bar(S.planHeading, el("div", { class: "tz-keys" }, [key("work", S.legendWork), key("all", S.legendAll), key("now", S.legendNow)])), gridHost, dayNote),
    band(bar(S.rangeHeading), rangeHost),
    band(bar(S.findHeading, seg(S.lengthLabel, LENGTHS.map((n) => [S.minutes(n), () => length === n, () => { length = n; renderFind(); }]))), findHost),
    band(bar(S.zonesHeading), zonesHost),
    band(bar(S.changesHeading), changesHost),
    band(bar(S.mapHeading), el("div", { class: "tz-pad" }, [map.svg, mapMsg])),
    status,
  ]));

  /* ---- grid ---- */
  const inRange = (c: P.Column) => !!range && c.start < range.end && c.end > range.start;
  const isNow = (c: P.Column) => { const n = Date.now(); return n >= c.start && n < c.end; };

  function renderGrid(): void {
    cols = P.dayColumns(date, home());
    const from = cols[0].start, to = cols[cols.length - 1].end;
    const clocks = P.clocksFor(zones, from, to);
    const left = gridHost.scrollLeft;
    const nowCol = cols.findIndex(isNow);
    if (focusCol < 0 || focusCol >= cols.length) { const r = cols.findIndex(inRange); focusCol = r >= 0 ? r : nowCol >= 0 ? nowCol : Math.min(9, cols.length - 1); }
    focusRow = Math.min(focusRow, zones.length - 1);
    const shares = zones.map((z) => cols.map((c) => P.workingShare(c.start, c.end, clocks.get(z)!, P.hoursFor(hours, z))));

    const rows = zones.map((z, r) => el("tr", { role: "row" }, [
      el("th", { role: "rowheader", class: "tz-head", attrs: { scope: "row" } }, [
        el("span", { class: "tz-city" }, P.cityOf(z)),
        el("span", { class: "tz-dim m-mono tz-small" }, `${formatOffset(clocks.get(z)!.offsetAt(from))}${r ? "" : `, ${S.home}`}`),
      ]),
      ...cols.map((c, i) => {
        const p = getLocalParts(new Date(c.start), z);
        const prev = i ? getLocalParts(new Date(cols[i - 1].start), z) : null;
        const day = !prev || prev.dateKey !== p.dateKey;
        const share = shares[r][i];
        const cls = ["tz-cell", share === 1 && "tz-cell--work", share > 0 && share < 1 && "tz-cell--part", i === nowCol && "tz-cell--now", inRange(c) && "tz-cell--in", day && i > 0 && "tz-cell--day"].filter(Boolean).join(" ");
        const label = `${P.cityOf(z)}, ${P.dateText(c.start, z)}, ${P.clockText(c.start, z, h24)}, ${share === 1 ? S.working : share ? S.partly : S.off}${i === nowCol ? `, ${S.nowTag}` : ""}`;
        return el("td", { role: "gridcell", class: cls, tabIndex: r === focusRow && i === focusCol ? 0 : -1, ariaLabel: label, dataset: { r: String(r), c: String(i) }, attrs: { "aria-selected": String(inRange(c)) } }, [
          el("span", { class: "tz-cell__day", ariaHidden: "true" }, day ? `${P.WEEKDAYS[p.weekday]} ${p.day}` : i === nowCol && !r ? S.nowTag : ""),
          el("span", { class: "tz-cell__hour", ariaHidden: "true" }, h24 ? String(p.hour).padStart(2, "0") : `${p.hour % 12 || 12}${p.hour < 12 ? "a" : "p"}`),
          el("span", { class: "tz-cell__min", ariaHidden: "true" }, p.minute ? `:${String(p.minute).padStart(2, "0")}` : ""),
        ]);
      }),
    ]));
    const overlap = el("tr", { role: "row", class: "tz-overlap" }, [
      el("th", { role: "rowheader", class: "tz-head", attrs: { scope: "row" } }, el("span", { class: "tz-city" }, S.overlapRow)),
      ...cols.map((c, i) => {
        const all = shares.every((s) => s[i] === 1);
        return el("td", { role: "gridcell", class: `tz-cell ${all ? "tz-cell--all" : "m-cell--empty"}`, ariaLabel: `${P.clockText(c.start, home(), h24)}, ${all ? S.allWorking : S.notAll}` }, all ? el("span", { ariaHidden: "true" }, "✓") : null);
      }),
    ]);
    clear(gridHost);
    gridHost.appendChild(el("table", { class: "tz-grid", role: "grid", ariaLabel: S.gridLabel, attrs: { "aria-multiselectable": "true" } }, el("tbody", { role: "rowgroup" }, [...rows, overlap])));
    if (left) gridHost.scrollLeft = left;
    const total = (to - from) / P.HOUR;
    dayNote.hidden = total === 24;
    dayNote.textContent = total === 24 ? "" : S.shortDay(String(total));
  }

  const cellAt = (r: number, c: number) => gridHost.querySelector<HTMLElement>(`td[data-r="${r}"][data-c="${c}"]`);
  function paint(): void {
    gridHost.querySelectorAll<HTMLElement>("td[data-c]").forEach((td) => {
      const on = inRange(cols[Number(td.dataset.c)]);
      td.classList.toggle("tz-cell--in", on); td.setAttribute("aria-selected", String(on));
      td.tabIndex = Number(td.dataset.r) === focusRow && Number(td.dataset.c) === focusCol ? 0 : -1;
    });
  }
  function select(a: number, b: number): void {
    const [x, y] = a <= b ? [a, b] : [b, a];
    range = { start: cols[x].start, end: cols[y].end };
    paint();
  }
  const pos = (t: EventTarget | null) => { const td = (t as Element | null)?.closest?.<HTMLElement>("td[data-c]"); return td ? { r: Number(td.dataset.r), c: Number(td.dataset.c) } : null; };
  gridHost.addEventListener("pointerdown", (e) => {
    const p = pos(e.target);
    if (!p || e.button !== 0 || e.pointerType === "touch") return;
    focusRow = p.r; focusCol = p.c;
    if (e.shiftKey && anchor >= 0) { dragging = true; select(anchor, p.c); }
    else { anchor = p.c; dragging = true; select(p.c, p.c); }
    cellAt(p.r, p.c)?.focus({ preventScroll: true });
    e.preventDefault();
  });
  // Touch: a swipe scrolls. A tap starts a range and the next tap ends it.
  let tapped = false;
  gridHost.addEventListener("click", (e) => {
    const p = pos(e.target);
    if (!p || (e as PointerEvent).pointerType !== "touch") return;
    focusRow = p.r; focusCol = p.c;
    if (tapped && anchor >= 0 && range) { select(anchor, p.c); tapped = false; } else { anchor = p.c; select(p.c, p.c); tapped = true; }
    renderRange();
  });
  gridHost.addEventListener("pointerover", (e) => { const p = dragging ? pos(e.target) : null; if (p) { focusCol = p.c; select(anchor, p.c); } });
  window.addEventListener("pointerup", () => { if (dragging) { dragging = false; renderRange(); } });
  gridHost.addEventListener("keydown", (e) => {
    const p = pos(e.target);
    if (!p) return;
    const d: Record<string, [number, number]> = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0], Home: [0, -99], End: [0, 99] };
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); anchor = p.c; select(p.c, p.c); renderRange(); return; }
    if (e.key === "Escape" && range) { clearRange(); return; }
    const m = d[e.key];
    if (!m) return;
    e.preventDefault();
    focusRow = Math.max(0, Math.min(zones.length - 1, p.r + m[0]));
    focusCol = Math.max(0, Math.min(cols.length - 1, p.c + m[1]));
    if (e.shiftKey && m[1]) { if (anchor < 0 || !range) anchor = p.c; select(anchor, focusCol); renderRange(); } else paint();
    cellAt(focusRow, focusCol)?.focus();
  });
  function clearRange(): void { range = null; anchor = -1; tapped = false; paint(); renderRange(); }

  /* ---- selected time ---- */
  const planLink = () => `${location.origin}${location.pathname}${formatLink({ zones, date, range, hours })}`;
  const asText = (r: P.Range) => zones.map((z) => `${P.cityOf(z)}: ${P.rangeText(r, z, h24)} (${formatOffset(getTimeZoneOffsetMinutes(r.start, z))})`).join("\n");
  function flash(b: HTMLButtonElement, ok: boolean, good: string): void {
    const label = b.dataset.label ?? (b.dataset.label = b.textContent ?? "");
    b.textContent = ok ? good : S.failed; b.dataset.state = ok ? "copied" : "error"; say(ok ? good : S.failed);
    setTimeout(() => { b.textContent = label; delete b.dataset.state; }, 1600);
  }
  const copyBtn = (label: string, text: () => string, cls = "") => {
    const b = button(label, () => { void (async () => { try { await navigator.clipboard.writeText(text()); flash(b, true, S.copied); } catch { flash(b, false, S.copied); } })(); }, { class: cls });
    return b;
  };
  function renderRange(): void {
    clear(rangeHost);
    if (!range) {
      rangeHost.appendChild(el("div", { class: "tz-pad tz-split" }, [el("p", { class: "tz-dim" }, S.rangeEmpty), copyBtn(S.copyLink, planLink)]));
      return;
    }
    const r = range, out = P.outsideHours(r, zones, hours);
    const verdict = out.length ? S.rangeOutside(names(out)) : S.rangeAll;
    const table = el("table", { class: "m-data-grid" }, [
      el("thead", {}, el("tr", {}, [S.colZone, S.colTime, S.colHours].map((t) => el("th", { attrs: { scope: "col" } }, t)))),
      el("tbody", {}, zones.map((z) => el("tr", {}, [el("th", { attrs: { scope: "row" } }, P.cityOf(z)), el("td", {}, P.rangeText(r, z, h24)), el("td", {}, out.includes(z) ? S.outside : S.inside)]))),
    ]);
    const ics = button(S.ics, () => {
      const text = buildIcs({ range: r, title: S.eventTitle, description: asText(r), uid: `${crypto.randomUUID()}@muniee.com`, now: Date.now() });
      const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
      const a = el("a", { href: url, attrs: { download: S.fileName } });
      a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); flash(ics, true, S.saved);
    });
    rangeHost.append(
      el("p", { class: `tz-pad tz-verdict${out.length ? "" : " tz-verdict--ok"}` }, verdict),
      el("div", { class: "m-data-grid-wrap", tabIndex: 0, role: "region", ariaLabel: S.rangeHeading }, table),
      el("div", { class: "tz-pad tz-actions" }, [copyBtn(S.copyLink, planLink, "m-btn--primary"), copyBtn(S.copyText, () => asText(r)), ics, button(S.clear, clearRange)]),
    );
    say(`${P.rangeText(r, home(), h24)}. ${verdict}`);
  }

  /* ---- find a time ---- */
  function renderFind(): void {
    clear(findHost);
    const { exact, slots } = P.findSlots(Date.now(), length, zones, hours);
    const n = slots[0]?.outside.length ?? 0;
    if (!exact && n === zones.length) { findHost.appendChild(el("p", { class: "tz-pad" }, S.findNobody)); return; }
    findHost.append(
      el("p", { class: "tz-pad" }, exact ? S.findExact : S.findNone(n, zones.length)),
      el("ul", { class: "tz-slots" }, slots.map((s) => {
        const t = P.rangeText(s, home(), h24);
        return el("li", { class: "tz-slot" }, [
          el("span", { class: "m-mono" }, t),
          el("span", { class: s.outside.length ? "tz-dim" : "tz-tag" }, s.outside.length ? S.without(names(s.outside)) : S.all),
          button(S.use, () => { range = { start: s.start, end: s.end }; date = getLocalParts(new Date(s.start), home()).dateKey; focusCol = -1; anchor = -1; render(); rangeHost.scrollIntoView({ block: "nearest" }); }, { ariaLabel: S.useLabel(t) }),
        ]);
      })),
    );
  }

  /* ---- zones ---- */
  function move(from: number, to: number, focus?: "up" | "down"): void {
    if (to < 0 || to >= zones.length || from === to) return;
    const z = zones[from], rest = zones.filter((_, i) => i !== from);
    zones = [...rest.slice(0, to), z, ...rest.slice(to)];
    afterOrder(z, focus);
    say(S.moved(P.cityOf(z), to + 1));
  }
  function afterOrder(z: string, focus?: string): void {
    focusCol = -1; anchor = -1;
    commit(); render();
    const row = [...zonesHost.querySelectorAll<HTMLElement>("li")].find((li) => li.dataset.zone === z);
    const want = focus ? row?.querySelector<HTMLButtonElement>(`button[data-act="${focus}"]:not(:disabled)`) : null;
    if (focus) (want ?? row?.querySelector<HTMLButtonElement>("button:not(:disabled)") ?? input).focus();
  }
  let dragged = -1;
  function renderZones(): void {
    clear(zonesHost);
    zonesHost.append(el("ul", { class: "tz-zones" }, zones.map((z, i) => {
      const name = P.cityOf(z), h = P.hoursFor(hours, z);
      const err = el("p", { class: "m-field__error", hidden: true, role: "alert" }, S.sameHours);
      const time = (which: "start" | "end", label: string) => {
        const t = el("input", { class: "m-input tz-time", type: "time", value: P.minutesToText(h[which]), ariaLabel: label, attrs: { step: "900" }, onChange: () => {
          const v = P.textToMinutes(t.value);
          if (v === null) { t.value = P.minutesToText(P.hoursFor(hours, z)[which]); return; }
          const next = { ...P.hoursFor(hours, z), [which]: v };
          if (next.start === next.end) { err.hidden = false; t.value = P.minutesToText(P.hoursFor(hours, z)[which]); return; }
          err.hidden = true;
          const copy: P.HoursByZone = Object.assign(Object.create(null) as P.HoursByZone, hours);
          copy[z] = next; hours = copy;
          commit(); renderGrid(); renderRange(); renderFind();
        } });
        return t;
      };
      const act = (b: HTMLButtonElement, name_: string, off: boolean) => { b.dataset.act = name_; b.disabled = off; return b; };
      const row = el("li", { class: "tz-zone", dataset: { zone: z }, attrs: { draggable: "true" } }, [
        el("div", { class: "tz-zone__name" }, [el("span", { class: "tz-city" }, name), el("span", { class: "tz-dim m-mono tz-small" }, i ? z : `${z}, ${S.home}`)]),
        el("div", { class: "tz-row" }, [el("span", { class: "tz-dim", ariaHidden: "true" }, S.from), time("start", S.fromLabel(name)), el("span", { class: "tz-dim", ariaHidden: "true" }, S.to), time("end", S.toLabel(name))]),
        el("div", { class: "tz-actions" }, [
          act(button(S.up, () => move(i, i - 1, "up"), { ariaLabel: S.upLabel(name) }), "up", i === 0),
          act(button(S.down, () => move(i, i + 1, "down"), { ariaLabel: S.downLabel(name) }), "down", i === zones.length - 1),
          act(button(S.makeHome, () => { zones = [z, ...zones.filter((x) => x !== z)]; afterOrder(z, "home"); say(S.homeSet(name)); }, { ariaLabel: S.makeHomeLabel(name) }), "home", i === 0),
          act(button(S.remove, () => { zones = zones.filter((x) => x !== z); afterOrder(zones[Math.min(i, zones.length - 1)], "remove"); say(S.removed(name)); }, { ariaLabel: S.removeLabel(name) }), "remove", zones.length === 1),
        ]),
        err,
      ]);
      row.addEventListener("dragstart", (e) => { if ((e.target as Element).closest?.("input")) { e.preventDefault(); return; } dragged = i; e.dataTransfer?.setData("text/plain", z); });
      row.addEventListener("dragover", (e) => { if (dragged >= 0) e.preventDefault(); });
      row.addEventListener("drop", (e) => { e.preventDefault(); const f = dragged; dragged = -1; if (f >= 0) move(f, i); });
      row.addEventListener("dragend", () => { dragged = -1; });
      return row;
    })), el("p", { class: "tz-pad tz-dim" }, S.hoursNote));
  }

  function renderChanges(): void {
    clear(changesHost);
    const list_ = P.upcomingChanges(Date.now(), zones);
    if (!list_.length) { changesHost.appendChild(el("p", { class: "tz-dim" }, S.changesNone)); return; }
    changesHost.appendChild(el("ul", { class: "tz-changes" }, list_.map(({ zone, change: c }) => el("li", {}, [el("span", { class: "tz-swatch tz-swatch--event", ariaHidden: "true" }), S.change(P.cityOf(zone), P.dateText(c.utcMs, zone), c.deltaMinutes > 0 ? S.forward : S.back, formatOffsetDelta(Math.abs(c.deltaMinutes)).slice(1), formatOffset(c.beforeOffsetMinutes), formatOffset(c.afterOffsetMinutes))]))));
  }

  function render(): void {
    dateIn.value = date;
    renderGrid(); renderRange(); renderFind(); renderZones(); renderChanges();
    map.update(zones, range?.start ?? Date.now());
  }
  render();
  // On a narrow screen start at the hour that matters instead of at midnight.
  const focusTd = cellAt(0, focusCol);
  if (focusTd && gridHost.scrollWidth > gridHost.clientWidth) gridHost.scrollLeft = Math.max(0, focusTd.offsetLeft - gridHost.clientWidth / 2);

  let lastHour = Math.floor(Date.now() / (15 * P.MIN));
  setInterval(() => {
    const h = Math.floor(Date.now() / (15 * P.MIN));
    if (h === lastHour || dragging) return;
    lastHour = h;
    const had = gridHost.contains(document.activeElement);
    renderGrid(); renderFind(); map.update(zones, range?.start ?? Date.now());
    if (had) cellAt(focusRow, focusCol)?.focus({ preventScroll: true });
  }, 20_000);
}
