import { createSignal, For, onSettled, Show, type ParentProps } from "solid-js";
import { DEFAULT_UI_STRINGS as S } from "../strings.ts";
import { applyThemeToDocument, getTheme, toggleTheme, type Theme } from "../theme.ts";
import { Palette } from "./palette.tsx";
import { TOOLS, type ToolId } from "../tools.ts";

const PATHS = {
  sun: "M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM8 1.5V3M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1",
  moon: "M13.5 9.8A5.5 5.5 0 0 1 6.2 2.5a5.5 5.5 0 1 0 7.3 7.3Z",
  search: "M7 2a5 5 0 1 0 0 10A5 5 0 0 0 7 2ZM10.7 10.7 14 14",
  menu: "M2 4h12M2 8h12M2 12h12", close: "M3 3l10 10M13 3 3 13", arrow: "M2.5 8h11M9 3.5 13.5 8 9 12.5",
};
export function Icon(props: { name: keyof typeof PATHS }) {
  return <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" class="shrink-0"><path d={PATHS[props.name]} /></svg>;
}
const ACTION = "inline-flex min-h-[52px] min-w-[52px] items-center justify-center gap-2 border-l px-4 text-sm font-medium transition-[color,background-color,border-color] duration-100 hover:bg-ink hover:text-paper focus-visible:z-1";

/** Page frame shared by every tool: skip link, header, main, footer. */
export function Shell(props: ParentProps<{ current: ToolId | "landing"; legacyThemeKey?: string }>) {
  const [theme, setTheme] = createSignal<Theme>(() => getTheme(props.legacyThemeKey));
  const [open, setOpen] = createSignal(false);
  let menu: HTMLButtonElement | undefined, search = () => {};
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const flip = () => { setTheme(toggleTheme(props.legacyThemeKey)); };
  onSettled(() => {
    applyThemeToDocument(theme());
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && open() && !document.querySelector("dialog[open]")) { setOpen(false); menu?.focus(); } };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  });
  const here = (id: string) => (props.current === id ? "page" as const : undefined);
  return (
    <div class="flex min-h-dvh w-full flex-col">
      <a href="#main" class="absolute top-0 -left-[9999px] z-10 bg-ink px-4 py-3 text-sm font-bold text-paper focus:left-0">{S.skipToContent}</a>
      <header class="border-b bg-paper">
        <div class="mx-auto flex min-h-[52px] max-w-[1280px] xl:border-x">
          <a href={props.current === "landing" ? "/" : "https://muniee.com/"} aria-current={here("landing")} class="group flex shrink-0 focus-visible:z-1">
            <span class="grid w-[52px] place-items-center border-r bg-blue text-2xl leading-none font-bold text-on-blue">{S.mu}</span>
            <span class="flex items-center border-r px-4.5 font-bold tracking-tight transition-[color,background-color,border-color] duration-100 group-hover:bg-ink group-hover:text-paper">{S.brand}</span>
          </a>
          <nav aria-label={S.navLabel} class="hidden md:block">
            <ul class="flex h-full">
              <For each={TOOLS}>{(t) => <li class="flex"><a href={t.url} aria-current={here(t.id)} class="flex items-center border-r px-4.5 text-sm font-medium transition-[color,background-color,border-color] duration-100 hover:bg-ink hover:text-paper focus-visible:z-1 aria-[current=page]:border-b-[3px] aria-[current=page]:border-b-ink aria-[current=page]:pt-[3px] aria-[current=page]:font-bold">{t.name}</a></li>}</For>
            </ul>
          </nav>
          <div class="ml-auto flex">
            <button type="button" class={ACTION} aria-label={S.searchLabel} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={() => search()}><Icon name="search" /><span class="hidden md:inline">{S.searchText}</span><kbd class="hidden border border-current px-1.5 font-mono text-xs lg:inline">{mac ? S.searchShortcutMac : S.searchShortcut}</kbd></button>
            <button ref={(e) => (menu = e)} type="button" class={[ACTION, "md:hidden"]} aria-expanded={open() ? "true" : "false"} aria-controls="m-nav" aria-label={open() ? S.menuCloseLabel : S.menuOpenLabel} onClick={() => setOpen(!open())}><Icon name={open() ? "close" : "menu"} /><span class="hidden min-[400px]:inline">{S.menuText}</span></button>
            <button type="button" class={ACTION} aria-label={theme() === "dark" ? S.themeToLightLabel : S.themeToDarkLabel} onClick={flip}>
              <Icon name={theme() === "dark" ? "sun" : "moon"} /><span class="hidden md:inline">{theme() === "dark" ? S.themeLightText : S.themeDarkText}</span>
            </button>
          </div>
        </div>
        <nav id="m-nav" aria-label={S.mobileNavLabel} class="border-t md:hidden" hidden={!open()}>
          <Show when={open()}><ul><For each={TOOLS}>{(t) => <li class="border-b last:border-b-0"><a href={t.url} aria-current={here(t.id)} class="flex min-h-12 items-center justify-between px-4 font-medium hover:bg-ink hover:text-paper aria-[current=page]:font-bold aria-[current=page]:underline">{t.name}<Icon name="arrow" /></a></li>}</For></ul></Show>
        </nav>
      </header>
      <main id="main" class="w-full flex-1">{props.children}</main>
      <Palette current={props.current} onTheme={flip} ref={(fn) => (search = fn)} />
      <footer class="-mt-px border-t">
        <div class="mx-auto flex max-w-[1280px] flex-col justify-between sm:flex-row xl:border-x">
          <p class="px-4 py-3 text-sm text-ink-2 md:px-5">{S.privacyLine}</p>
          <a href={S.sourceUrl} rel="noopener noreferrer" class="flex min-h-12 items-center border-t px-4 text-sm font-medium hover:bg-ink hover:text-paper sm:border-t-0 sm:border-l md:px-5">{S.sourceText}</a>
        </div>
      </footer>
    </div>
  );
}
