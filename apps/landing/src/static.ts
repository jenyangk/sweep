// Static page for visitors without JavaScript, crawlers and first paint. Generated at build time from the same strings.
import { DEFAULT_UI_STRINGS as U } from "@muniee/ui/strings";
import { TOOLS } from "@muniee/ui/tools";
import { C, S } from "./strings.ts";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const band = (html: string) => `<section class="border-b"><div class="mx-auto max-w-[1280px] xl:border-x">${html}</div></section>`;
const bar = (t: string) => `<div class="${C.bar}"><h2>${esc(t)}</h2></div>`;

export function staticPage(): string {
  const nav = TOOLS.map((t) => `<li class="flex"><a class="flex items-center border-r px-4.5 text-sm font-medium" href="${t.url}">${t.name}</a></li>`).join("");
  const rows = TOOLS.map((t) => `<li class="${C.item}"><a class="${C.row}" href="${t.url}"><span class="${C.name}"><span class="${C.nameText}">${t.name}</span><span class="${C.host}">${t.host}</span></span><span class="${C.desc}">${esc(t.description)}</span><span class="${C.live}">${esc(S.fallback[t.id])}</span></a></li>`).join("");
  return `<div class="flex min-h-dvh w-full flex-col">
<header class="border-b"><div class="mx-auto flex min-h-[52px] max-w-[1280px] xl:border-x"><a class="flex shrink-0" href="/" aria-current="page"><span class="grid w-[52px] place-items-center border-r bg-blue text-2xl leading-none font-bold text-on-blue">${U.mu}</span><span class="flex items-center border-r px-4.5 font-bold tracking-tight">${U.brand}</span></a><nav aria-label="${U.navLabel}" class="hidden md:block"><ul class="flex h-full">${nav}</ul></nav></div></header>
<main id="main" class="w-full flex-1">
${band(`<div class="md:grid md:grid-cols-[5fr_7fr]"><h1 class="px-4 pt-2.5 pb-1 md:flex md:items-end md:border-r md:px-5 md:py-4">${S.title}</h1><p class="px-4 pb-2.5 text-sm text-ink-2 md:flex md:items-end md:px-5 md:py-4 md:text-base">${S.lede}</p></div>`)}
${band(`${bar(S.tools)}<ul>${rows}</ul>`)}
${band(`<div class="${C.why}"><h2 class="${C.whyHead}">${S.why}</h2><div class="${C.whyText}"><p>${esc(S.whyText)}</p></div></div>`)}
${band(`${bar(S.questions)}<dl class="${C.faq}">${S.faq.map(([q, a]) => `<div class="${C.faqItem}"><dt class="${C.q}">${esc(q)}</dt><dd class="${C.a}">${esc(a)}</dd></div>`).join("")}</dl>`)}
</main>
<footer class="-mt-px border-t"><div class="mx-auto flex max-w-[1280px] flex-col justify-between sm:flex-row xl:border-x"><p class="px-4 py-3 text-sm text-ink-2 md:px-5">${U.privacyLine}</p><a class="flex min-h-12 items-center border-t px-4 text-sm font-medium sm:border-t-0 sm:border-l md:px-5" href="${U.sourceUrl}" rel="noopener noreferrer">${U.sourceText}</a></div></footer>
</div>`;
}
