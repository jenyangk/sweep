import { clear, el, icon, on } from "./dom.ts";
import { DEFAULT_UI_STRINGS, type UiStrings } from "./strings.ts";
import { applyThemeToDocument, getTheme, toggleTheme, type Theme } from "./theme.ts";
import { TOOLS, type ToolId } from "./tools.ts";

export const SEARCH_EVENT = "muniee:search";
export const SEARCH_REGISTER_EVENT = "muniee:search-register";

export interface MountShellOptions {
  current: ToolId | "landing";
  strings?: Partial<UiStrings>;
  legacyThemeKey?: string;
  headerTarget?: HTMLElement | null;
  footerTarget?: HTMLElement | null;
  mainId?: string;
}

export interface ShellHandle {
  header: HTMLElement;
  footer: HTMLElement;
  setSearchEnabled: (enabled: boolean) => void;
  destroy: () => void;
}

const searchListeners = new Set<EventListener>();
const searchTriggers = new Set<(enabled: boolean) => void>();

export function onSearch(handler: () => void): () => void {
  const listener: EventListener = () => handler();
  searchListeners.add(listener);
  window.addEventListener(SEARCH_EVENT, listener);
  for (const toggle of searchTriggers) toggle(true);
  window.dispatchEvent(new CustomEvent(SEARCH_REGISTER_EVENT));

  return () => {
    window.removeEventListener(SEARCH_EVENT, listener);
    searchListeners.delete(listener);
    if (searchListeners.size === 0) {
      for (const toggle of searchTriggers) toggle(false);
    }
  };
}

export function mountShell(options: MountShellOptions): ShellHandle {
  const strings: UiStrings = { ...DEFAULT_UI_STRINGS, ...options.strings };
  const cleanups: Array<() => void> = [];
  const mainId = options.mainId ?? "main";

  const initialTheme = getTheme(options.legacyThemeKey);
  applyThemeToDocument(initialTheme);

  const brandHref = options.current === "landing" ? "/" : "https://muniee.com/";
  const brandLink = el(
    "a",
    {
      class: "m-header__brand",
      href: brandHref,
      ariaLabel: strings.homeLabel,
      ariaCurrent: options.current === "landing" ? "page" : undefined,
    },
    [
      el("span", { class: "m-header__mu", ariaHidden: "true" }, strings.mu),
      el("span", { class: "m-header__name" }, strings.brand),
    ],
  );

  const desktopNav = el(
    "nav",
    { class: "m-header__nav", ariaLabel: strings.navLabel },
    el(
      "ul",
      { class: "m-header__list" },
      TOOLS.map((tool) =>
        el(
          "li",
          { class: "m-header__item" },
          el(
            "a",
            {
              class: "m-header__tool",
              href: tool.url,
              ariaCurrent: options.current === tool.id ? "page" : undefined,
            },
            tool.name,
          ),
        ),
      ),
    ),
  );

  let searchEnabled = searchListeners.size > 0;
  const searchBtn = el(
    "button",
    {
      class: "m-header__action m-header__search",
      type: "button",
      ariaLabel: strings.searchLabel,
      hidden: !searchEnabled,
      dataset: { munieeSearch: "" },
      onClick: () => {
        window.dispatchEvent(new CustomEvent(SEARCH_EVENT, { bubbles: true }));
      },
    },
    [
      icon("search"),
      el("span", { class: "m-header__search-label" }, strings.searchText),
      el("kbd", { class: "m-header__kbd", ariaHidden: "true" }, strings.searchShortcut),
    ],
  );

  const setSearchEnabled = (enabled: boolean): void => {
    searchEnabled = enabled;
    searchBtn.hidden = !enabled;
  };
  searchTriggers.add(setSearchEnabled);
  cleanups.push(() => searchTriggers.delete(setSearchEnabled));

  cleanups.push(
    on(window, SEARCH_REGISTER_EVENT, () => {
      setSearchEnabled(true);
    }),
  );

  cleanups.push(
    on(window, "keydown", (e: Event) => {
      const ke = e as KeyboardEvent;
      if (!searchEnabled) return;
      if ((ke.metaKey || ke.ctrlKey) && ke.key.toLowerCase() === "k") {
        ke.preventDefault();
        window.dispatchEvent(new CustomEvent(SEARCH_EVENT, { bubbles: true }));
      }
    }),
  );

  let drawerOpen = false;
  const drawerId = "m-mobile-nav";
  const drawer = el(
    "nav",
    {
      id: drawerId,
      class: "m-header__drawer",
      ariaLabel: strings.mobileNavLabel,
      hidden: true,
    },
    el(
      "ul",
      { class: "m-header__drawer-list" },
      TOOLS.map((tool) =>
        el(
          "li",
          { class: "m-header__drawer-item" },
          el(
            "a",
            {
              class: "m-header__drawer-link",
              href: tool.url,
              ariaCurrent: options.current === tool.id ? "page" : undefined,
            },
            [el("span", undefined, tool.name), icon("arrow-right")],
          ),
        ),
      ),
    ),
  );

  const menuBtn = el(
    "button",
    {
      class: "m-header__action m-header__menu-btn",
      type: "button",
      ariaExpanded: "false",
      ariaControls: drawerId,
      ariaLabel: strings.menuOpenLabel,
    },
    [icon("menu"), el("span", undefined, strings.menuText)],
  );

  const updateMenuButton = (): void => {
    clear(menuBtn);
    menuBtn.appendChild(icon(drawerOpen ? "close" : "menu"));
    menuBtn.appendChild(el("span", undefined, strings.menuText));
    menuBtn.setAttribute("aria-expanded", drawerOpen ? "true" : "false");
    menuBtn.setAttribute(
      "aria-label",
      drawerOpen ? strings.menuCloseLabel : strings.menuOpenLabel,
    );
    drawer.hidden = !drawerOpen;
  };

  cleanups.push(
    on(menuBtn, "click", () => {
      drawerOpen = !drawerOpen;
      updateMenuButton();
    }),
  );

  cleanups.push(
    on(document, "keydown", (e) => {
      if (drawerOpen && e.key === "Escape") {
        drawerOpen = false;
        updateMenuButton();
        menuBtn.focus();
      }
    }),
  );

  const themeBtn = el("button", {
    class: "m-header__action m-header__theme",
    type: "button",
    dataset: { themeToggle: "" },
  });

  const renderThemeBtn = (theme: Theme): void => {
    clear(themeBtn);
    const switchingToLight = theme === "dark";
    themeBtn.setAttribute(
      "aria-label",
      switchingToLight ? strings.themeToLightLabel : strings.themeToDarkLabel,
    );
    themeBtn.appendChild(icon(switchingToLight ? "sun" : "moon"));
    themeBtn.appendChild(
      el(
        "span",
        { class: "m-header__theme-label" },
        switchingToLight ? strings.themeLightText : strings.themeDarkText,
      ),
    );
  };

  renderThemeBtn(initialTheme);

  cleanups.push(
    on(themeBtn, "click", () => {
      const next = toggleTheme(options.legacyThemeKey);
      renderThemeBtn(next);
    }),
  );

  const actions = el("div", { class: "m-header__actions" }, [
    searchBtn,
    menuBtn,
    themeBtn,
  ]);

  const headerInner = el("div", { class: "m-header__inner" }, [
    brandLink,
    desktopNav,
    actions,
  ]);

  const skipLink = el(
    "a",
    { class: "m-skip-link", href: `#${mainId}` },
    strings.skipToContent,
  );

  const header = el("header", { class: "m-header" }, [skipLink, headerInner, drawer]);

  const footer = el(
    "footer",
    { class: "m-footer" },
    el("div", { class: "m-footer__inner" }, [
      el("p", { class: "m-footer__privacy" }, strings.privacyLine),
      el(
        "a",
        {
          class: "m-footer__source",
          href: strings.sourceUrl,
          rel: "noopener noreferrer",
        },
        strings.sourceText,
      ),
    ]),
  );

  const headerTarget =
    options.headerTarget !== undefined
      ? options.headerTarget
      : document.querySelector<HTMLElement>("[data-muniee-header]");
  if (headerTarget) {
    headerTarget.replaceWith(header);
  } else {
    document.body.prepend(header);
  }

  const footerTarget =
    options.footerTarget !== undefined
      ? options.footerTarget
      : document.querySelector<HTMLElement>("[data-muniee-footer]");
  if (footerTarget) {
    footerTarget.replaceWith(footer);
  } else {
    document.body.append(footer);
  }

  return {
    header,
    footer,
    setSearchEnabled,
    destroy: () => {
      for (const fn of cleanups) fn();
    },
  };
}
