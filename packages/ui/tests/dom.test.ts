import { test } from "node:test";
import assert from "node:assert/strict";
import { el, clear, on, icon } from "../src/dom.ts";

// Minimal DOM implementation for verifying node creation behavior in node:test.
class FakeNode {
  nodeType: number;
  childNodes: FakeNode[] = [];
  parentNode: FakeNode | null = null;
  constructor(nodeType: number) {
    this.nodeType = nodeType;
  }
  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }
  appendChild<T extends FakeNode>(child: T): T {
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  removeChild<T extends FakeNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) this.childNodes.splice(idx, 1);
    child.parentNode = null;
    return child;
  }
}

class FakeText extends FakeNode {
  data: string;
  constructor(data: string) {
    super(3);
    this.data = data;
  }
  get textContent(): string {
    return this.data;
  }
  set textContent(v: string) {
    this.data = v;
  }
}

class FakeElement extends FakeNode {
  tagName: string;
  namespaceURI: string | null;
  attributes = new Map<string, string>();
  dataset: Record<string, string> = {};
  style: Record<string, string> = {};
  className = "";
  id = "";
  hidden = false;
  listeners = new Map<string, Set<EventListener>>();

  constructor(tagName: string, namespaceURI: string | null = null) {
    super(1);
    this.tagName = tagName;
    this.namespaceURI = namespaceURI;
  }

  get textContent(): string {
    return this.childNodes.map((n) => (n instanceof FakeText ? n.data : (n as FakeElement).textContent)).join("");
  }

  set textContent(v: string) {
    this.childNodes = v ? [new FakeText(v)] : [];
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  addEventListener(type: string, listener: EventListener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatchEvent(event: Event): boolean {
    for (const listener of this.listeners.get(event.type) ?? []) {
      listener(event);
    }
    return true;
  }
}

function withFakeDocument<T>(fn: () => T): T {
  const prev = (globalThis as Record<string, unknown>).document;
  (globalThis as Record<string, unknown>).document = {
    createElement: (tag: string) => new FakeElement(tag.toUpperCase()),
    createElementNS: (ns: string, tag: string) => new FakeElement(tag, ns),
    createTextNode: (data: string) => new FakeText(data),
  };
  try {
    return fn();
  } finally {
    if (prev === undefined) {
      delete (globalThis as Record<string, unknown>).document;
    } else {
      (globalThis as Record<string, unknown>).document = prev;
    }
  }
}

test("el renders untrusted string children as text nodes only", () => {
  withFakeDocument(() => {
    const payloads = ["<img src=x onerror=alert(1)>", "<svg>", "&amp;"];
    const container = el("div", undefined, payloads) as unknown as FakeElement;

    assert.equal(container.childNodes.length, 3);
    for (let i = 0; i < payloads.length; i++) {
      const child = container.childNodes[i];
      assert.equal(child.nodeType, 3, `child ${i} must be a Text node (nodeType 3)`);
      assert.ok(child instanceof FakeText);
      assert.equal(child.data, payloads[i]);
    }
    assert.equal(container.textContent, payloads.join(""));
  });
});

test("el ignores null, undefined, and false children while preserving element nodes", () => {
  withFakeDocument(() => {
    const span = el("span", undefined, "safe");
    const box = el("div", { class: "box" }, [null, false, undefined, span, "tail"]) as unknown as FakeElement;

    assert.equal(box.className, "box");
    assert.equal(box.childNodes.length, 2);
    assert.equal(box.childNodes[0].nodeType, 1);
    assert.equal(box.childNodes[1].nodeType, 3);
    assert.equal((box.childNodes[1] as FakeText).data, "tail");
  });
});

test("icon creates SVGElement in the SVG namespace without markup parsing", () => {
  withFakeDocument(() => {
    const svg = icon("search") as unknown as FakeElement;
    assert.equal(svg.nodeType, 1);
    assert.equal(svg.namespaceURI, "http://www.w3.org/2000/svg");
    assert.equal(svg.tagName, "svg");
    assert.equal(svg.getAttribute("aria-hidden"), "true");
    assert.ok(svg.childNodes.length > 0);
    for (const child of svg.childNodes) {
      assert.equal((child as FakeElement).namespaceURI, "http://www.w3.org/2000/svg");
    }
  });
});

test("clear removes all child nodes", () => {
  withFakeDocument(() => {
    const container = el("div", undefined, ["one", "two", el("span", undefined, "three")]) as unknown as FakeElement;
    assert.equal(container.childNodes.length, 3);
    clear(container as unknown as Node);
    assert.equal(container.childNodes.length, 0);
  });
});

test("on attaches a listener and returns an unsubscribe function", () => {
  const target = new EventTarget();
  let count = 0;
  const off = on(target, "ping", () => {
    count += 1;
  });

  target.dispatchEvent(new Event("ping"));
  assert.equal(count, 1);

  off();
  target.dispatchEvent(new Event("ping"));
  assert.equal(count, 1);
});
