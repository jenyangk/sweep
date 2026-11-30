import { createSignal, For, onSettled, type ParentProps } from "solid-js";
import { Band, Hero, Shell } from "@muniee/ui/solid";
import { TOOLS, type ToolId } from "@muniee/ui/tools";
import { qrPath } from "./qr.ts";
import { C, S } from "./strings.ts";

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function useNow() {
  const [now, setNow] = createSignal(new Date());
  onSettled(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  });
  return now;
}
function Key(props: ParentProps<{ color: string }>) {
  return <span class="inline-flex items-center gap-1.5 text-ink-2"><span aria-hidden="true" class={["size-2.5 border border-ink", props.color]} />{props.children}</span>;
}
function Unix() {
  const now = useNow();
  return <><span class="mb-1 flex items-center justify-between"><span class="bg-blue px-2 py-0.5 font-bold text-on-blue">{S.now}</span><span class="text-ink-2">{S.unit}</span></span><span class="text-2xl font-bold tabular-nums">{Math.floor(now().getTime() / 1000)}</span></>;
}
function Day() {
  const now = useNow();
  const hour = () => now().getHours();
  return (
    <>
      <span role="img" aria-label={S.dayAria} class="mb-2 grid h-7 grid-cols-24 border border-rule">
        <For each={range(24)}>{(h) => <span class={["tz-cell border-r last:border-r-0", { "border-rule-soft": h < 9 || h >= 17, "border-on-fill bg-yellow": h >= 9 && h < 17 && h !== hour(), "border-on-fill bg-blue": h === hour() }]} />}</For>
      </span>
      <span class="flex justify-between"><Key color="bg-yellow">{S.work}</Key><Key color="bg-blue">{S.nowAt(hour())}</Key></span>
    </>
  );
}
function Minutes() {
  return (
    <>
      <span role="img" aria-label={S.cronAria} class="mb-2 grid h-7 grid-cols-[repeat(60,minmax(0,1fr))] border border-rule">
        <For each={range(60)}>{(m) => <span class={["border-r border-rule-soft last:border-r-0", { "bg-orange": m % 15 === 0 }]} />}</For>
      </span>
      <span class="flex justify-between"><span class="text-sm font-bold">{S.cronExpr}</span><Key color="bg-orange">{S.cronText}</Key></span>
    </>
  );
}
function Qr() {
  return <span class="flex items-center gap-4"><svg role="img" aria-label={S.qrAria} viewBox="-1 -1 23 23" class="size-16 shrink-0 border" shape-rendering="crispEdges"><path fill="currentColor" d={qrPath()} /></svg><span><span class="block text-sm font-bold">{S.qr}</span><span class="text-ink-2">{S.qrNote}</span></span></span>;
}
const LIVE: Record<ToolId, () => ReturnType<typeof Unix>> = { timeformats: Unix, timezones: Day, cron: Minutes, sweep: Qr };

export function App() {
  return (
    <Shell current="landing" legacyThemeKey="muniee-theme">
      <Band><Hero title={S.title} lede={S.lede} /></Band>
      <Band>
        <div class={C.bar}><h2>{S.tools}</h2></div>
        <ul><For each={TOOLS}>{(t) => {
          const Live = LIVE[t.id];
          return <li class={C.item}><a class={C.row} href={t.url}><span class={C.name}><span class={C.nameText}>{t.name}</span><span class={C.host}>{t.host}</span></span><span class={C.desc}>{t.description}</span><span class={C.live}><Live /></span></a></li>;
        }}</For></ul>
      </Band>
      <Band><div class={C.why}><h2 class={C.whyHead}>{S.why}</h2><div class={C.whyText}><p>{S.whyText}</p></div></div></Band>
      <Band>
        <div class={C.bar}><h2>{S.questions}</h2></div>
        <dl class={C.faq}><For each={S.faq}>{(f) => <div class={C.faqItem}><dt class={C.q}>{f[0]}</dt><dd class={C.a}>{f[1]}</dd></div>}</For></dl>
      </Band>
    </Shell>
  );
}
