// All user-facing copy for apps/landing, and the data the static page is generated from.
export const S = {
  title: "muniee", lede: "small client-side web tools. μ means small.", tools: "tools", why: "why", questions: "questions",
  whyText: "everyday utilities shouldn't need an account, a server, or a megabyte of trackers. each muniee tool does one job in your browser, keeps your inputs on your device, and stays out of your way.",
  faq: [
    ["what is muniee?", "muniee is a collection of small client-side web tools. the name comes from mu (μ), the scientific notation for micro. all tools run entirely in your browser: no signup, no servers, no tracking."],
    ["is muniee free to use?", "yes. every muniee tool is free to use with no account required."],
    ["do muniee tools work offline?", "most tools run entirely in your browser. once loaded, many work without a network connection."],
    ["what tools are in muniee?", "timeformats (27-format time converter), timezones (timezone comparison), cron (cron expression visualizer), and sweep (batch qr scanner)."],
  ],
  now: "now", unit: "unix s", work: "09–17 work", nowAt: (h: number) => `now ${String(h).padStart(2, "0")}:00`,
  dayAria: "24 hours of your local day, with working hours and the current hour marked", cronExpr: "*/15 * * * *", cronText: "every 15 min", cronAria: "60 minutes of an hour, marked at 0, 15, 30 and 45",
  qr: "21×21 qr", qrNote: "client-side", qrAria: "qr code pattern",
  fallback: { timeformats: "unix · iso · julian · tai", timezones: "24h day · 09–17 work", cron: "*/15 * * * * · every 15 min", sweep: "21×21 qr · client-side" },
} as const;

/** Classes shared by the Solid page and the generated static page, so loading does not shift the layout. */
export const C = {
  item: "border-b last:border-b-0",
  row: "group block hover:bg-ink hover:text-paper focus-visible:relative focus-visible:z-1 md:grid md:grid-cols-[3fr_4fr] lg:grid-cols-[3fr_4fr_5fr]",
  name: "block border-b border-rule-soft px-4 py-3 md:border-r md:border-b-0 md:border-r-rule md:px-5 md:py-6",
  nameText: "block text-xl font-bold", host: "block font-mono text-[0.8125rem] text-ink-2 group-hover:text-paper",
  desc: "block border-b border-rule-soft px-4 py-3 text-ink-2 group-hover:text-paper md:flex md:items-center md:border-b-0 md:px-5 lg:border-r lg:border-r-rule",
  live: "flex min-h-[86px] flex-col justify-center bg-paper px-4 py-3 font-mono text-xs text-ink md:col-span-2 md:border-t md:px-5 lg:col-span-1 lg:border-t-0",
  why: "md:grid md:grid-cols-[3fr_9fr]", whyHead: "px-4 pt-4 md:border-r md:px-5 md:py-6", whyText: "px-4 py-4 text-ink-2 md:px-5 md:py-6 [&>p]:max-w-[46rem]",
  faq: "grid md:grid-cols-2", faqItem: "border-t px-4 py-4 first:border-t-0 md:px-5 md:odd:border-r md:[&:nth-child(2)]:border-t-0", q: "font-bold", a: "text-ink-2",
  bar: "flex min-h-12 items-center border-b px-4 py-2 md:px-5",
} as const;
