// Safe DOM helpers for muniee apps.
// String children are always created as text nodes so untrusted text can never execute as markup.
// Vector markup comes exclusively from icon(name) or svgEl() via createElementNS.

const SVG_NS = "http://www.w3.org/2000/svg";

export type Props = {
  class?: string;
  id?: string;
  text?: string;
  type?: string;
  href?: string;
  rel?: string;
  target?: string;
  title?: string;
  value?: string;
  placeholder?: string;
  name?: string;
  ariaLabel?: string;
  ariaLabelledby?: string;
  ariaLive?: string;
  ariaCurrent?: string;
  ariaExpanded?: string;
  ariaControls?: string;
  ariaHidden?: string;
  ariaPressed?: string;
  ariaInvalid?: string;
  role?: string;
  tabIndex?: number;
  hidden?: boolean;
  disabled?: boolean;
  dataset?: Record<string, string>;
  attrs?: Record<string, string>;
  onClick?: (e: MouseEvent) => void;
  onChange?: (e: Event) => void;
  onInput?: (e: Event) => void;
  onKeyDown?: (e: KeyboardEvent) => void;
  style?: Partial<CSSStyleDeclaration>;
};

export type Child = Node | string | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props,
  children?: Child | Child[],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props) {
    if (props.class) node.className = props.class;
    if (props.id) node.id = props.id;
    if (props.text !== undefined) node.textContent = props.text;
    if (props.type) node.setAttribute("type", props.type);
    if (props.href) node.setAttribute("href", props.href);
    if (props.rel) node.setAttribute("rel", props.rel);
    if (props.target) node.setAttribute("target", props.target);
    if (props.title) node.title = props.title;
    if (props.value !== undefined) (node as HTMLInputElement).value = props.value;
    if (props.placeholder) node.setAttribute("placeholder", props.placeholder);
    if (props.name) node.setAttribute("name", props.name);
    if (props.ariaLabel) node.setAttribute("aria-label", props.ariaLabel);
    if (props.ariaLabelledby) node.setAttribute("aria-labelledby", props.ariaLabelledby);
    if (props.ariaLive) node.setAttribute("aria-live", props.ariaLive);
    if (props.ariaCurrent) node.setAttribute("aria-current", props.ariaCurrent);
    if (props.ariaExpanded) node.setAttribute("aria-expanded", props.ariaExpanded);
    if (props.ariaControls) node.setAttribute("aria-controls", props.ariaControls);
    if (props.ariaHidden) node.setAttribute("aria-hidden", props.ariaHidden);
    if (props.ariaPressed) node.setAttribute("aria-pressed", props.ariaPressed);
    if (props.ariaInvalid) node.setAttribute("aria-invalid", props.ariaInvalid);
    if (props.role) node.setAttribute("role", props.role);
    if (props.tabIndex !== undefined) node.tabIndex = props.tabIndex;
    if (props.hidden) node.hidden = true;
    if (props.disabled) (node as HTMLButtonElement).disabled = true;
    if (props.dataset) {
      for (const [k, v] of Object.entries(props.dataset)) {
        node.dataset[k] = v;
      }
    }
    if (props.attrs) {
      for (const [k, v] of Object.entries(props.attrs)) {
        node.setAttribute(k, v);
      }
    }
    if (props.onClick) node.addEventListener("click", props.onClick as EventListener);
    if (props.onChange) node.addEventListener("change", props.onChange);
    if (props.onInput) node.addEventListener("input", props.onInput);
    if (props.onKeyDown) node.addEventListener("keydown", props.onKeyDown as EventListener);
    if (props.style) Object.assign(node.style, props.style);
  }
  if (children != null) {
    const list = Array.isArray(children) ? children : [children];
    for (const child of list) {
      if (child == null || child === false) continue;
      if (typeof child === "string") {
        node.appendChild(document.createTextNode(child));
      } else {
        node.appendChild(child);
      }
    }
  }
  return node;
}

export function clear(node: Node): void {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function on<K extends keyof DocumentEventMap>(
  target: EventTarget,
  event: K,
  handler: (e: DocumentEventMap[K]) => void,
  options?: AddEventListenerOptions | boolean,
): () => void;
export function on(
  target: EventTarget,
  event: string,
  handler: EventListener,
  options?: AddEventListenerOptions | boolean,
): () => void;
export function on(
  target: EventTarget,
  event: string,
  handler: EventListener,
  options?: AddEventListenerOptions | boolean,
): () => void {
  target.addEventListener(event, handler, options);
  return () => target.removeEventListener(event, handler, options);
}

export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number>,
  children?: SVGElement[],
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
  }
  if (children) {
    for (const child of children) {
      node.appendChild(child);
    }
  }
  return node;
}

export type IconName =
  | "sun"
  | "moon"
  | "menu"
  | "close"
  | "search"
  | "arrow-right"
  | "check"
  | "copy";

type ShapeSpec =
  | { tag: "path"; d: string }
  | { tag: "circle"; cx: number; cy: number; r: number }
  | { tag: "line"; x1: number; y1: number; x2: number; y2: number }
  | { tag: "rect"; x: number; y: number; width: number; height: number };

const ICON_SHAPES: Record<IconName, ShapeSpec[]> = {
  sun: [
    { tag: "circle", cx: 8, cy: 8, r: 3 },
    { tag: "line", x1: 8, y1: 1.5, x2: 8, y2: 3 },
    { tag: "line", x1: 8, y1: 13, x2: 8, y2: 14.5 },
    { tag: "line", x1: 1.5, y1: 8, x2: 3, y2: 8 },
    { tag: "line", x1: 13, y1: 8, x2: 14.5, y2: 8 },
    { tag: "line", x1: 3.4, y1: 3.4, x2: 4.5, y2: 4.5 },
    { tag: "line", x1: 11.5, y1: 11.5, x2: 12.6, y2: 12.6 },
    { tag: "line", x1: 12.6, y1: 3.4, x2: 11.5, y2: 4.5 },
    { tag: "line", x1: 4.5, y1: 11.5, x2: 3.4, y2: 12.6 },
  ],
  moon: [
    { tag: "path", d: "M13.5 9.8A5.5 5.5 0 0 1 6.2 2.5a5.5 5.5 0 1 0 7.3 7.3Z" },
  ],
  menu: [
    { tag: "line", x1: 2, y1: 4, x2: 14, y2: 4 },
    { tag: "line", x1: 2, y1: 8, x2: 14, y2: 8 },
    { tag: "line", x1: 2, y1: 12, x2: 14, y2: 12 },
  ],
  close: [
    { tag: "line", x1: 3, y1: 3, x2: 13, y2: 13 },
    { tag: "line", x1: 13, y1: 3, x2: 3, y2: 13 },
  ],
  search: [
    { tag: "circle", cx: 7, cy: 7, r: 4.5 },
    { tag: "line", x1: 10.5, y1: 10.5, x2: 14, y2: 14 },
  ],
  "arrow-right": [
    { tag: "line", x1: 2.5, y1: 8, x2: 13.5, y2: 8 },
    { tag: "path", d: "M9 3.5 13.5 8 9 12.5" },
  ],
  check: [
    { tag: "path", d: "M2.5 8.5 6 12 13.5 4" },
  ],
  copy: [
    { tag: "rect", x: 5.5, y: 5.5, width: 8, height: 8 },
    { tag: "path", d: "M10.5 5.5V2.5h-8v8h3" },
  ],
};

export function icon(name: IconName, className = "m-icon"): SVGElement {
  const shapes = ICON_SHAPES[name];
  const children = shapes.map((spec) => {
    const { tag, ...attrs } = spec;
    return svgEl(tag, attrs);
  });
  return svgEl(
    "svg",
    {
      viewBox: "0 0 16 16",
      width: 16,
      height: 16,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.5,
      "stroke-linecap": "square",
      "stroke-linejoin": "miter",
      "aria-hidden": "true",
      focusable: "false",
      class: className,
    },
    children,
  );
}
