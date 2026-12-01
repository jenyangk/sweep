import { createSignal, For, onSettled, Show } from "solid-js";
import { Band, Hero, Segmented, Shell } from "@muniee/ui/solid";
import { getVisitorTimeZone } from "@muniee/ui/time";
import { Batch } from "./batch.tsx";
import { Changes } from "./changes.tsx";
import { Convert } from "./convert.tsx";
import { DurationTool } from "./duration.tsx";
import { hashOf, VIEWS, viewFromHash, type View } from "./lib/view.ts";
import { S } from "./strings.ts";

const TOOLS = { convert: () => <Convert />, batch: (p: { zone: string }) => <Batch zone={p.zone} />, duration: (p: { zone: string }) => <DurationTool zone={p.zone} />, changes: (p: { zone: string }) => <Changes zone={p.zone} /> };

export function App() {
  const zone = getVisitorTimeZone();
  const [view, setView] = createSignal<View>(viewFromHash(location.hash));
  const [seen, setSeen] = createSignal<View[]>([viewFromHash(location.hash)]);
  const show = (v: View) => { setSeen((l) => (l.includes(v) ? l : [...l, v])); setView(v); };
  const pick = (v: View) => { if (v !== view()) { history.pushState(null, "", location.pathname + location.search + hashOf(v)); show(v); } };
  onSettled(() => {
    const follow = () => show(viewFromHash(location.hash));
    window.addEventListener("popstate", follow);
    window.addEventListener("hashchange", follow);
    return () => { window.removeEventListener("popstate", follow); window.removeEventListener("hashchange", follow); };
  });
  return (
    <Shell current="timeformats" legacyThemeKey="timeformats-theme">
      <Band><Hero title={S.title} lede={S.lede} /></Band>
      <Band><div class="px-4 py-2 md:px-5"><Segmented label={S.views} items={VIEWS.map((v) => [v, S.view[v]] as const)} value={view()} onChange={pick} /></div></Band>
      {/* A tool mounts when first opened and then stays, so switching keeps what was typed. */}
      <For each={VIEWS}>{(v) => <div hidden={view() !== v}><Show when={seen().includes(v)}>{TOOLS[v]({ zone })}</Show></div>}</For>
    </Shell>
  );
}
