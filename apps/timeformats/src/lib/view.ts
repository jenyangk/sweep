// #v=<view> picks a tool on this page. Any other link is the converter's own.
export const VIEWS = ["convert", "batch", "duration", "changes"] as const;
export type View = (typeof VIEWS)[number];
export function viewFromHash(hash: string): View {
  const v = /^#v=([a-z]+)$/.exec(hash)?.[1];
  return VIEWS.find((x) => x === v) ?? "convert";
}
export const hashOf = (v: View): string => (v === "convert" ? "" : `#v=${v}`);
