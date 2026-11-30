import { createEffect, createMemo, createSignal, flush, For, onSettled, Show } from "solid-js";
import { Band, Bar, Button, CopyButton, Field, Hero, INPUT, Segmented, Shell } from "@muniee/ui/solid";
import { formatLocalRun, formatOffset, formatRelativeTime, formatUtcRun, getSupportedTimeZones, getTimeZoneOffsetMinutes, getVisitorTimeZone, resolveTimeZoneInput } from "@muniee/ui/time";
import { Builder } from "./builder.tsx";
import { Calendar } from "./calendar.tsx";
import { joinExpressionFields, splitExpressionFields } from "./lib/builder.ts";
import { computeCalendar, CRON_EXAMPLES, CRON_FIELD_DESCRIPTIONS, CRON_SPECIAL_CHARS, NCRON_EXAMPLES, parseCronExpression, type CronMode } from "./lib/cronHelpers.ts";
import { buildHash, parseHash } from "./lib/hash.ts";
import { evaluatePlatforms } from "./lib/platforms.ts";
import { STRINGS as S } from "./strings.ts";
import { Badge, DataTable } from "./table.tsx";

const CELL = "px-4 py-2 md:px-5 md:py-3.5";
const COPY = { copied: S.copied, failed: S.copyFailed };

/** Everything the schedule depends on, changed together so that no half-edited state is parsed. */
interface Schedule { mode: CronMode; text: string; zone: string }

export function App() {
  const visitor = getVisitorTimeZone(), first = parseHash(location.hash, visitor);
  const start: Schedule = { mode: first?.mode ?? "standard", text: first?.expr ?? "", zone: first?.timeZone ?? visitor };
  const badZone = (p: ReturnType<typeof parseHash>) => (p?.invalidTimeZone ? S.timezoneFallbackNote(p.invalidTimeZone, p.timeZone) : "");
  const [mode, setMode] = createSignal<CronMode>(start.mode);
  const [text, setText] = createSignal(start.text);
  const [fields, setFields] = createSignal<string[]>(splitExpressionFields(start.text, start.mode));
  const [sched, setSched] = createSignal<Schedule>(start);
  const [zoneText, setZoneText] = createSignal(start.zone);
  const [zoneBad, setZoneBad] = createSignal(false);
  // The link named an unknown zone. Keep the note, and the link, until the visitor changes something about the zone.
  const [fallback, setFallback] = createSignal(badZone(first));
  const [zoneNote, setZoneNote] = createSignal(badZone(first));
  const [panel, setPanel] = createSignal({ examples: false, reference: false });
  let input: HTMLInputElement | undefined, timer: ReturnType<typeof setTimeout> | undefined;

  const commit = (change: Partial<Schedule> = {}) => { clearTimeout(timer); setSched({ mode: mode(), text: text(), zone: sched().zone, ...change }); };
  const later = () => { clearTimeout(timer); timer = setTimeout(() => commit(), 200); };
  const load = (m: CronMode, t: string, zone = sched().zone) => { setMode(m); setText(t); setFields(splitExpressionFields(t, m)); commit({ mode: m, text: t, zone }); };

  const typeText = (t: string) => { setText(t); setFields(splitExpressionFields(t, mode())); later(); };
  const typeFields = (f: string[], now: boolean) => {
    const t = f.some((x) => x.trim()) ? joinExpressionFields(f) : "";
    setFields(f); setText(t);
    if (now) commit({ text: t }); else later();
  };
  const switchMode = (m: CronMode, adapt: boolean) => {
    const parts = text().trim().split(/\s+/);
    load(m, adapt && m === "ncron" && parts.length === 5 ? `0 ${parts.join(" ")}` : adapt && m === "standard" && parts.length === 6 ? parts.slice(1).join(" ") : text());
  };
  const pickZone = (zone: string) => { setZoneText(zone); setZoneBad(false); setZoneNote(""); setFallback(""); commit({ zone }); };
  const typeZone = (raw: string) => {
    setZoneText(raw);
    const zone = resolveTimeZoneInput(raw);
    if (zone) { setZoneBad(false); setZoneNote(""); setFallback(""); commit({ zone }); }
  };
  const leaveZone = () => {
    const raw = zoneText().trim();
    if (!raw) { pickZone(visitor); return; }
    const zone = resolveTimeZoneInput(raw);
    if (!zone) { setZoneBad(true); setZoneNote(S.timezoneInvalidInput(raw)); } else if (zone !== sched().zone) pickZone(zone); else if (!fallback()) { setZoneText(zone); setZoneBad(false); setZoneNote(""); }
  };

  const parsed = createMemo(() => {
    const s = sched(), raw = s.text.trim(), now = new Date();
    return raw ? { now, info: parseCronExpression(raw, s.mode, { timeZone: s.zone, currentDate: now, count: 10 }) } : null;
  });
  const info = createMemo(() => { const p = parsed(); return p?.info.isValid ? p.info : null; });
  const error = () => { const i = parsed()?.info; return i && !i.isValid ? i : null; };
  const cal = createMemo(() => { const i = info(); return i ? computeCalendar(i.expression, i.mode, i.timeZone, parsed()!.now) : null; });
  const platforms = createMemo(() => { const i = info(); return i ? evaluatePlatforms(i.fields, i.mode, i.timeZone) : []; });
  const seconds = () => info()?.mode === "ncron";
  const offset = () => formatOffset(getTimeZoneOffsetMinutes(Date.now(), sched().zone));
  const hash = () => { const i = info(); return i ? buildHash(i.mode, i.expression, i.timeZone) : ""; };
  const examples = () => (mode() === "standard" ? CRON_EXAMPLES : NCRON_EXAMPLES);

  createEffect(() => ({ hash: hash(), empty: !parsed(), keep: !!fallback() }), ({ hash: h, empty, keep }) => {
    if (keep) return;
    if (h) { if (location.hash !== h) history.replaceState(null, "", h); } else if (empty && location.hash) history.replaceState(null, "", location.pathname + location.search);
  });
  onSettled(() => {
    const follow = () => {
      const p = parseHash(location.hash, visitor);
      if (!p) return;
      setZoneText(p.timeZone); setZoneBad(false); setZoneNote(badZone(p)); setFallback(badZone(p));
      load(p.mode, p.expr, p.timeZone);
    };
    window.addEventListener("hashchange", follow);
    return () => { window.removeEventListener("hashchange", follow); clearTimeout(timer); };
  });
  const swap = (): [CronMode, string] | null => { const c = error()?.errorCode; return c === "SIX_FIELDS_IN_STANDARD" ? ["ncron", S.switchToNcron] : c === "FIVE_FIELDS_IN_NCRON" ? ["standard", S.switchToStandard] : null; };

  return (
    <Shell current="cron" legacyThemeKey="cron-theme">
      <Band><Hero title={S.title} lede={S.lede} /></Band>
      <Band>
        <div class="md:grid md:grid-cols-[auto_minmax(0,1fr)]">
          <div class={["flex items-center gap-4 md:flex-col md:items-start md:gap-1.5", CELL]}>
            <span class="text-sm font-medium">{S.modeLabel}</span>
            <Segmented label={S.modeGroupLabel} items={[["standard", S.modeStandard], ["ncron", S.modeNcron]]} value={mode()} onChange={(m) => switchMode(m, true)} />
          </div>
          <div class={["flex min-w-0 flex-col gap-1.5 border-t md:border-t-0 md:border-l", CELL]}>
            <label for="cron-tz-input" class="text-sm font-medium">{S.timezoneLabel}</label>
            <div class="flex gap-2">
              <input id="cron-tz-input" class={INPUT} type="text" list="cron-tz-list" autocomplete="off" spellcheck="false" placeholder={S.timezonePlaceholder} aria-invalid={zoneBad() ? "true" : "false"} aria-describedby="cron-tz-note" value={zoneText()} onInput={(e) => typeZone(e.currentTarget.value)} onChange={leaveZone} onBlur={leaveZone} />
              <span class="hidden shrink-0 items-center border whitespace-nowrap border-rule-soft px-3 font-mono text-sm text-ink-2 sm:flex">{offset()}</span>
              <Button class="self-center px-3" onClick={() => pickZone(visitor)}>{S.timezoneLocalBtn}</Button><Button class="self-center px-3" onClick={() => pickZone("UTC")}>{S.timezoneUtcBtn}</Button>
            </div>
            <datalist id="cron-tz-list"><For each={getSupportedTimeZones()}>{(z) => <option value={z} />}</For></datalist>
            <p id="cron-tz-note" role="status" class="text-sm break-words empty:hidden">{zoneNote()}</p>
          </div>
        </div>
        <Field id="cron-expr-input" label={S.expressionLabel} class={["border-t", CELL].join(" ")}>
          <div class="flex flex-col gap-2 lg:flex-row lg:items-center">
            <input ref={(e) => (input = e)} id="cron-expr-input" class={[INPUT, "text-lg font-bold"]} type="text" autocomplete="off" spellcheck="false" placeholder={mode() === "standard" ? S.expressionPlaceholderStandard : S.expressionPlaceholderNcron} aria-invalid={error() ? "true" : "false"} aria-describedby="cron-expr-error" value={text()} onInput={(e) => typeText(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
            <div class="flex flex-wrap gap-2 lg:shrink-0 lg:flex-nowrap">
              <CopyButton label={S.copyExpression} text={() => info()?.expression ?? ""} disabled={!info()} {...COPY} />
              <CopyButton label={S.copyLink} text={() => `${location.origin}${location.pathname}${location.search}${hash()}`} tone="primary" disabled={!info()} {...COPY} />
              <Button aria-expanded={panel().examples ? "true" : "false"} aria-controls="cron-examples" onClick={() => setPanel({ ...panel(), examples: !panel().examples })}>{S.examplesBtn}</Button>
              <Button aria-expanded={panel().reference ? "true" : "false"} aria-controls="cron-reference" onClick={() => setPanel({ ...panel(), reference: !panel().reference })}>{S.referenceBtn}</Button>
            </div>
          </div>
          <div id="cron-expr-error" role="alert" class="cron-error flex flex-wrap items-center justify-between gap-2 border border-red px-4 py-2 text-sm break-words text-red empty:hidden">
            <Show when={error()}>{(e) => <><span class="min-w-0">{e().error ?? "invalid cron expression"}</span><Show when={swap()}>{(s) => <Button onClick={() => { switchMode(s()[0], false); flush(); input?.focus(); }}>{s()[1]}</Button>}</Show></>}</Show>
          </div>
        </Field>
        <div aria-live="polite" aria-atomic="true" class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t px-4 py-3 md:px-5">
          <p class={{ "text-ink-2": !info(), "text-lg": !!info() }}>{info()?.description ?? S.emptyPrompt}</p><span class="font-mono text-sm text-ink-2">{sched().zone} · {offset()}</span>
        </div>
      </Band>
      <div id="cron-examples" hidden={!panel().examples}><Band>
        <Bar title={S.examplesHeading} />
        <ul class="grid md:grid-cols-2"><For each={examples()} keyed={(x) => `${x.expression} ${x.description}`}>{(x) => <li class="border-b border-rule-soft md:odd:border-r"><button type="button" class="group flex min-h-11 w-full flex-wrap items-baseline justify-between gap-x-4 px-4 py-2 text-left hover:bg-ink hover:text-paper focus-visible:-outline-offset-2 md:px-5" onClick={() => { load(mode(), x().expression); setPanel({ ...panel(), examples: false }); flush(); input?.focus(); }}><span class="font-mono font-bold">{x().expression}</span><span class="text-sm text-ink-2 group-hover:text-paper">{x().description}</span></button></li>}</For></ul>
      </Band></div>
      <div id="cron-reference" hidden={!panel().reference}><Band>
        <Bar title={S.referenceHeading} />
        <div class="md:grid md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <div class="md:border-r"><h3 class="border-b px-4 py-2 md:px-5">{S.referenceFieldsHeading}</h3><DataTable label={`${S.referenceFieldsHeading} table`} heads={[S.referenceColField, S.referenceColRange, S.referenceColSymbols]}><For each={CRON_FIELD_DESCRIPTIONS}>{(f) => <tr><th scope="row">{f.field}</th><td>{f.range}</td><td>{f.wildcards}</td></tr>}</For></DataTable></div>
          <div><h3 class="border-y px-4 py-2 md:border-t-0 md:px-5">{S.referenceSymbolsHeading}</h3><ul><For each={CRON_SPECIAL_CHARS}>{(c) => <li class="flex gap-4 border-b border-rule-soft px-4 py-2 text-sm last:border-b-0 md:px-5"><span class="w-6 font-mono font-bold">{c.char}</span><span class="text-ink-2">{c.meaning}</span></li>}</For></ul></div>
        </div>
      </Band></div>
      <Band><Builder mode={mode()} fields={fields()} onFields={typeFields} /></Band>
      <Show when={info()}>{(i) => (
        <>
          <Band>
            <Bar title={S.nextRunsHeading}><span class="font-mono text-sm text-ink-2">{S.nextRunsNowPrefix} {formatLocalRun(parsed()!.now, i().timeZone, true)}</span></Bar>
            <Show when={i().nextRuns.length} fallback={<p class="px-4 py-4 md:px-5">{S.nextRunsNone}</p>}>
              <div class="cron-runs"><DataTable label={`${S.nextRunsHeading} table`} heads={[S.nextRunsColIndex, S.nextRunsColLocal(i().timeZone), S.nextRunsColUtc, S.nextRunsColRelative]}>
                <For each={i().nextRuns} keyed={false}>{(d, n) => <tr><th scope="row">{n + 1}</th><td>{formatLocalRun(d(), i().timeZone, seconds())}</td><td>{formatUtcRun(d(), seconds())}</td><td>{formatRelativeTime(d(), parsed()?.now ?? d())}</td></tr>}</For>
              </DataTable></div>
            </Show>
          </Band>
          <Show when={cal()}>{(c) => <Band><Calendar cal={c()} seconds={seconds()} /></Band>}</Show>
          <Band>
            <Bar title={S.platformsHeading} />
            <ul><For each={platforms()} keyed={(p) => p.id}>{(p) => (
              <li class="cron-platform border-b last:border-b-0 md:grid md:grid-cols-[minmax(0,3fr)_minmax(0,3fr)_minmax(0,6fr)]">
                <div class="px-4 pt-3 md:border-r md:px-5 md:py-4"><span class="mr-2 block font-bold">{p().name}</span><Badge tone={p().acceptedAsIs ? "ok" : "plain"}>{p().acceptedAsIs ? S.platformAccepted : p().converted !== null ? S.platformConverted : S.platformUnsupported}</Badge></div>
                <div class="px-4 py-2 text-sm break-words text-ink-2 md:border-r md:px-5 md:py-4">{p().zone}</div>
                <div class="px-4 pb-3 md:px-5 md:py-4">
                  <Show when={p().converted !== null}><div class="mb-2 flex items-center gap-2"><pre class="min-w-0 flex-1 border border-rule-soft px-3 py-2 text-sm break-words whitespace-pre-wrap">{p().converted}</pre><CopyButton label={S.copySnippet} aria={`${S.copySnippet} ${p().name}`} text={() => p().converted ?? ""} {...COPY} /></div></Show>
                  <p class="text-sm text-ink-2">{p().reason}</p>
                </div>
              </li>
            )}</For></ul>
          </Band>
        </>
      )}</Show>
    </Shell>
  );
}
