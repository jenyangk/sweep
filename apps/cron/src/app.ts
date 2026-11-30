import { clear, el, icon, on } from "@muniee/ui/dom";
import {
  applyFieldPreset,
  detectFieldPreset,
  explainField,
  getFieldsForMode,
  joinExpressionFields,
  splitExpressionFields,
  type FieldSpec,
  type PresetKind,
} from "./lib/builder.ts";
import {
  computeCalendar,
  CRON_EXAMPLES,
  CRON_FIELD_DESCRIPTIONS,
  CRON_SPECIAL_CHARS,
  NCRON_EXAMPLES,
  parseCronExpression,
  type CalendarDay,
  type CalendarResult,
  type CronInfo,
  type CronMode,
} from "./lib/cronHelpers.ts";
import { buildHash, parseHash } from "./lib/hash.ts";
import { evaluatePlatforms } from "./lib/platforms.ts";
import {
  formatLocalRun,
  formatOffset,
  formatOffsetDelta,
  formatRelativeTime,
  formatShortDate,
  formatUtcRun,
  getLocalParts,
  getSupportedTimeZones,
  getTimeZoneOffsetMinutes,
  getVisitorTimeZone,
  resolveTimeZoneInput,
} from "./lib/timezone.ts";
import { STRINGS } from "./strings.ts";

const MONTH_SHORT = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
] as const;

const DAY_DETAIL_INITIAL_LIMIT = 100;

async function copyWithFeedback(
  btn: HTMLButtonElement,
  text: string,
  defaultLabel: string,
  includeIcon: boolean,
): Promise<void> {
  const restore = () => {
    delete btn.dataset.state;
    clear(btn);
    if (includeIcon) btn.appendChild(icon("copy"));
    btn.appendChild(document.createTextNode(defaultLabel));
  };

  try {
    if (!navigator.clipboard || typeof navigator.clipboard.writeText !== "function") {
      throw new Error("clipboard unavailable");
    }
    await navigator.clipboard.writeText(text);
    btn.dataset.state = "copied";
    clear(btn);
    btn.appendChild(icon("check"));
    btn.appendChild(document.createTextNode(STRINGS.copied));
    window.setTimeout(restore, 1500);
  } catch {
    btn.dataset.state = "error";
    clear(btn);
    btn.appendChild(document.createTextNode(STRINGS.copyFailed));
    window.setTimeout(restore, 1800);
  }
}

export function initApp(): void {
  const root = document.getElementById("root");
  if (!root) return;
  clear(root);

  const visitorTimeZone = getVisitorTimeZone();
  let mode: CronMode = "standard";
  let timeZone: string = visitorTimeZone;
  let hasInvalidTzFallback = false;
  let activeFieldIndex = 0;
  let selectedDayKey: string | null = null;
  let focusedDayIndex = 0;
  let showAllDayRuns = false;
  let lastValidResult: CronInfo | null = null;
  let lastCalendar: CalendarResult | null = null;
  let parseTimer: number | undefined;

  // --- Band 1: Hero ---
  const heroBand = el(
    "div",
    { class: "m-band" },
    el("div", { class: "m-frame m-frame--ruled cron-hero" }, [
      el("div", { class: "cron-hero__title" }, el("h1", undefined, STRINGS.title)),
      el(
        "div",
        { class: "cron-hero__copy" },
        el("p", { class: "cron-hero__lede" }, STRINGS.lede),
      ),
    ]),
  );

  // --- Band 2: Primary Controls (Mode, Timezone, Expression, Description) ---
  const standardBtn = el(
    "button",
    {
      class: "m-segmented__item",
      type: "button",
      ariaPressed: "true",
      onClick: () => setMode("standard", true),
    },
    STRINGS.modeStandard,
  );
  const ncronBtn = el(
    "button",
    {
      class: "m-segmented__item",
      type: "button",
      ariaPressed: "false",
      onClick: () => setMode("ncron", true),
    },
    STRINGS.modeNcron,
  );
  const modeCell = el("div", { class: "cron-controls__mode" }, [
    el("span", { class: "m-label", id: "cron-mode-label" }, STRINGS.modeLabel),
    el(
      "div",
      {
        class: "m-segmented",
        role: "group",
        ariaLabelledby: "cron-mode-label",
      },
      [standardBtn, ncronBtn],
    ),
  ]);

  const tzListId = "cron-tz-list";
  const tzDatalist = el(
    "datalist",
    { id: tzListId },
    getSupportedTimeZones().map((z) => el("option", { value: z })),
  );

  const tzInput = el("input", {
    id: "cron-tz-input",
    class: "m-input cron-tz-row__input",
    type: "text",
    value: timeZone,
    placeholder: STRINGS.timezonePlaceholder,
    attrs: {
      list: tzListId,
      autocomplete: "off",
      spellcheck: "false",
    },
  });

  const tzOffsetBadge = el("span", { class: "cron-tz-row__offset m-mono" }, "");
  const tzLocalBtn = el(
    "button",
    {
      class: "m-btn",
      type: "button",
      onClick: () => applyTimeZone(visitorTimeZone),
    },
    STRINGS.timezoneLocalBtn,
  );
  const tzUtcBtn = el(
    "button",
    {
      class: "m-btn",
      type: "button",
      onClick: () => applyTimeZone("UTC"),
    },
    STRINGS.timezoneUtcBtn,
  );

  const tzNoteLive = el("div", {
    class: "cron-tz-note-slot",
    role: "status",
    ariaLive: "polite",
    attrs: { "aria-atomic": "true" },
  });

  const tzCell = el("div", { class: "cron-controls__tz" }, [
    el("label", { class: "m-label", attrs: { for: "cron-tz-input" } }, STRINGS.timezoneLabel),
    el("div", { class: "cron-tz-row" }, [
      tzInput,
      tzDatalist,
      tzOffsetBadge,
      el("div", { class: "cron-tz-row__quick" }, [tzLocalBtn, tzUtcBtn]),
    ]),
    tzNoteLive,
  ]);

  const exprInput = el("input", {
    id: "cron-expr-input",
    class: "m-input cron-expr-input",
    type: "text",
    placeholder: STRINGS.expressionPlaceholderStandard,
    attrs: {
      autocomplete: "off",
      spellcheck: "false",
    },
  });

  const copyExprBtn = el(
    "button",
    {
      class: "m-btn",
      type: "button",
      disabled: true,
      onClick: () => {
        const value = lastValidResult?.expression ?? exprInput.value.trim();
        if (!value) return;
        void copyWithFeedback(copyExprBtn, value, STRINGS.copyExpression, true);
      },
    },
    [icon("copy"), STRINGS.copyExpression],
  );

  const copyLinkBtn = el(
    "button",
    {
      class: "m-btn m-btn--primary",
      type: "button",
      disabled: true,
      onClick: () => {
        const value = lastValidResult?.expression;
        if (!value) return;
        const hash = buildHash(mode, value, timeZone);
        const url = `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`;
        void copyWithFeedback(copyLinkBtn, url, STRINGS.copyLink, true);
      },
    },
    [icon("copy"), STRINGS.copyLink],
  );

  let examplesOpen = false;
  let referenceOpen = false;

  const examplesToggleBtn = el(
    "button",
    {
      class: "m-btn",
      type: "button",
      ariaExpanded: "false",
      ariaControls: "cron-examples-drawer",
      onClick: () => {
        examplesOpen = !examplesOpen;
        examplesDrawer.hidden = !examplesOpen;
        examplesToggleBtn.setAttribute("aria-expanded", String(examplesOpen));
      },
    },
    STRINGS.examplesBtn,
  );

  const referenceToggleBtn = el(
    "button",
    {
      class: "m-btn",
      type: "button",
      ariaExpanded: "false",
      ariaControls: "cron-reference-drawer",
      onClick: () => {
        referenceOpen = !referenceOpen;
        referenceDrawer.hidden = !referenceOpen;
        referenceToggleBtn.setAttribute("aria-expanded", String(referenceOpen));
      },
    },
    STRINGS.referenceBtn,
  );

  const errorText = el("span", { class: "cron-error-bar__text" }, "");
  const errorActionSlot = el("div");
  const errorBar = el(
    "div",
    {
      id: "cron-expr-error",
      class: "cron-error-bar",
      role: "alert",
      hidden: true,
    },
    [errorText, errorActionSlot],
  );

  const exprCell = el("div", { class: "cron-controls__expr" }, [
    el("label", { class: "m-label", attrs: { for: "cron-expr-input" } }, STRINGS.expressionLabel),
    el("div", { class: "cron-expr-row" }, [
      exprInput,
      el("div", { class: "cron-expr-actions" }, [
        copyExprBtn,
        copyLinkBtn,
        examplesToggleBtn,
        referenceToggleBtn,
      ]),
    ]),
    errorBar,
  ]);

  const descriptionText = el(
    "p",
    { class: "cron-description-bar__text cron-description-bar__text--empty" },
    STRINGS.emptyPrompt,
  );
  const descriptionZone = el("span", { class: "cron-description-bar__zone m-mono" }, "");
  const descriptionBar = el(
    "div",
    {
      class: "cron-description-bar",
      ariaLive: "polite",
      attrs: { "aria-atomic": "true" },
    },
    [descriptionText, descriptionZone],
  );

  const controlsBand = el(
    "section",
    { class: "m-band", ariaLabel: STRINGS.expressionLabel },
    el("div", { class: "m-frame m-frame--ruled cron-controls" }, [
      modeCell,
      tzCell,
      exprCell,
      descriptionBar,
    ]),
  );

  // --- Collapsible Examples Drawer ---
  const examplesGrid = el("div", { class: "cron-examples-grid" });
  const examplesDrawer = el(
    "section",
    {
      id: "cron-examples-drawer",
      class: "m-band cron-drawer",
      ariaLabelledby: "cron-examples-heading",
      hidden: true,
    },
    el("div", { class: "m-frame m-frame--ruled" }, [
      el(
        "div",
        { class: "cron-section-bar" },
        el("h2", { id: "cron-examples-heading" }, STRINGS.examplesHeading),
      ),
      examplesGrid,
    ]),
  );

  // --- Collapsible Reference Drawer ---
  const refTable = el("table", { class: "m-data-grid" }, [
    el(
      "thead",
      undefined,
      el("tr", undefined, [
        el("th", { attrs: { scope: "col" } }, STRINGS.referenceColField),
        el("th", { attrs: { scope: "col" } }, STRINGS.referenceColRange),
        el("th", { attrs: { scope: "col" } }, STRINGS.referenceColSymbols),
      ]),
    ),
    el(
      "tbody",
      undefined,
      CRON_FIELD_DESCRIPTIONS.map((f) =>
        el("tr", undefined, [
          el("th", { attrs: { scope: "row" } }, f.field),
          el("td", undefined, f.range),
          el("td", undefined, f.wildcards),
        ]),
      ),
    ),
  ]);

  const symbolList = el(
    "ul",
    { class: "cron-symbol-list" },
    CRON_SPECIAL_CHARS.map((c) =>
      el("li", { class: "cron-symbol-item" }, [
        el("span", { class: "cron-symbol-item__char m-mono" }, c.char),
        el("span", { class: "cron-symbol-item__meaning" }, c.meaning),
      ]),
    ),
  );

  const referenceDrawer = el(
    "section",
    {
      id: "cron-reference-drawer",
      class: "m-band cron-drawer",
      ariaLabelledby: "cron-reference-heading",
      hidden: true,
    },
    el("div", { class: "m-frame m-frame--ruled" }, [
      el(
        "div",
        { class: "cron-section-bar" },
        el("h2", { id: "cron-reference-heading" }, STRINGS.referenceHeading),
      ),
      el("div", { class: "cron-ref-grid" }, [
        el("div", { class: "cron-ref-grid__fields" }, [
          el("h3", { class: "cron-ref-subbar" }, STRINGS.referenceFieldsHeading),
          el(
            "div",
            {
              class: "m-data-grid-wrap",
              tabIndex: 0,
              role: "group",
              ariaLabel: `${STRINGS.referenceFieldsHeading} table`,
            },
            refTable,
          ),
        ]),
        el("div", { class: "cron-ref-grid__symbols" }, [
          el("h3", { class: "cron-ref-subbar" }, STRINGS.referenceSymbolsHeading),
          symbolList,
        ]),
      ]),
    ]),
  );

  // --- Band 3: Field Builder ---
  const builderCellsWrap = el("div", { class: "cron-builder-cells" });
  const builderExplain = el("p", {
    class: "cron-builder-explain",
    ariaLive: "polite",
  });
  const builderPresetsWrap = el("div", { class: "cron-builder-presets" });

  const builderBand = el(
    "section",
    { class: "m-band", ariaLabelledby: "cron-builder-heading" },
    el("div", { class: "m-frame m-frame--ruled" }, [
      el(
        "div",
        { class: "cron-section-bar" },
        el("h2", { id: "cron-builder-heading" }, STRINGS.builderHeading),
      ),
      builderCellsWrap,
      builderExplain,
      builderPresetsWrap,
    ]),
  );

  // --- Band 4: Next 10 Runs ---
  const nextRunsMeta = el("span", { class: "cron-section-bar__meta m-mono" }, "");
  const nextRunsContent = el("div");
  const nextRunsBand = el(
    "section",
    { class: "m-band", ariaLabelledby: "cron-next-runs-heading" },
    el("div", { class: "m-frame m-frame--ruled" }, [
      el("div", { class: "cron-section-bar" }, [
        el("h2", { id: "cron-next-runs-heading" }, STRINGS.nextRunsHeading),
        nextRunsMeta,
      ]),
      nextRunsContent,
    ]),
  );

  // --- Band 5: 5-Week Calendar + Clock Changes + Day Detail ---
  const calSummaryMeta = el("span", { class: "cron-section-bar__meta m-mono" }, "");
  const calLegend = el("div", { class: "cron-legend" }, [
    el("span", { class: "cron-legend__item" }, [
      el("span", { class: "cron-swatch cron-swatch--orange", ariaHidden: "true" }),
      STRINGS.calendarLegendRun,
    ]),
    el("span", { class: "cron-legend__item" }, [
      el("span", { class: "cron-swatch cron-swatch--blue", ariaHidden: "true" }),
      STRINGS.calendarLegendToday,
    ]),
    el("span", { class: "cron-legend__item" }, [
      el("span", { class: "cron-badge", ariaHidden: "true" }, "dst"),
      STRINGS.calendarLegendClock,
    ]),
    el("span", { class: "cron-legend__item" }, [
      el("span", { class: "cron-swatch cron-swatch--empty", ariaHidden: "true" }),
      STRINGS.calendarLegendEmpty,
    ]),
  ]);

  const calCappedBar = el("div", { class: "cron-notice-bar", hidden: true });
  const calClockBar = el("div", { class: "cron-notice-bar", hidden: true });
  const calTableHost = el("div", {
    class: "cron-cal-wrap",
    tabIndex: 0,
    role: "group",
    ariaLabel: `${STRINGS.calendarHeading} grid`,
  });
  const dayDetailHost = el("div", {
    class: "cron-day-detail",
    ariaLive: "polite",
  });

  const calendarBand = el(
    "section",
    { class: "m-band", ariaLabelledby: "cron-calendar-heading" },
    el("div", { class: "m-frame m-frame--ruled" }, [
      el("div", { class: "cron-section-bar" }, [
        el("h2", { id: "cron-calendar-heading" }, STRINGS.calendarHeading),
        calSummaryMeta,
        calLegend,
      ]),
      calCappedBar,
      calClockBar,
      calTableHost,
      dayDetailHost,
    ]),
  );

  // --- Band 6: Platforms ---
  const platformsHost = el("div", { class: "cron-platforms" });
  const platformsBand = el(
    "section",
    { class: "m-band", ariaLabelledby: "cron-platforms-heading" },
    el("div", { class: "m-frame m-frame--ruled" }, [
      el(
        "div",
        { class: "cron-section-bar" },
        el("h2", { id: "cron-platforms-heading" }, STRINGS.platformsHeading),
      ),
      platformsHost,
    ]),
  );

  const resultsContainer = el(
    "div",
    { class: "cron-results", hidden: true },
    [nextRunsBand, calendarBand, platformsBand],
  );

  root.append(
    heroBand,
    controlsBand,
    examplesDrawer,
    referenceDrawer,
    builderBand,
    resultsContainer,
  );

  // --- State helpers ---
  let fieldInputs: HTMLInputElement[] = [];
  let fieldCells: HTMLElement[] = [];

  function updateOffsetDisplay(): void {
    const offMin = getTimeZoneOffsetMinutes(Date.now(), timeZone);
    tzOffsetBadge.textContent = formatOffset(offMin);
    descriptionZone.textContent = `${timeZone} · ${formatOffset(offMin)}`;
  }

  function showTzNote(message: string | null): void {
    clear(tzNoteLive);
    if (message) {
      tzNoteLive.appendChild(el("p", { class: "cron-tz-note" }, message));
    }
  }

  function applyTimeZone(nextTz: string, silentNote = false): void {
    timeZone = nextTz;
    tzInput.value = nextTz;
    tzInput.removeAttribute("aria-invalid");
    if (!silentNote) {
      hasInvalidTzFallback = false;
      showTzNote(null);
    }
    updateOffsetDisplay();
    parseAndRender(true);
  }

  function renderExamples(): void {
    const list = mode === "standard" ? CRON_EXAMPLES : NCRON_EXAMPLES;
    clear(examplesGrid);
    examplesGrid.className = `cron-examples-grid ${
      list.length % 2 === 0 ? "cron-examples-grid--even" : "cron-examples-grid--odd"
    }`;
    for (const ex of list) {
      examplesGrid.appendChild(
        el(
          "button",
          {
            class: "cron-example-btn",
            type: "button",
            onClick: () => {
              exprInput.value = ex.expression;
              syncBuilderFromExpression();
              examplesOpen = false;
              examplesDrawer.hidden = true;
              examplesToggleBtn.setAttribute("aria-expanded", "false");
              parseAndRender(true);
              exprInput.focus();
            },
          },
          [
            el("span", { class: "cron-example-btn__expr m-mono" }, ex.expression),
            el("span", { class: "cron-example-btn__desc" }, ex.description),
          ],
        ),
      );
    }
  }

  function renderBuilderCells(): void {
    const specs = getFieldsForMode(mode);
    if (activeFieldIndex >= specs.length) activeFieldIndex = 0;

    clear(builderCellsWrap);
    builderCellsWrap.className =
      specs.length === 6 ? "cron-builder-cells cron-builder-cells--6" : "cron-builder-cells";
    fieldInputs = [];
    fieldCells = [];

    const currentTokens = splitExpressionFields(exprInput.value, mode);

    specs.forEach((spec, idx) => {
      const inputId = `cron-field-${spec.id}`;
      const fInput = el("input", {
        id: inputId,
        class: "m-input cron-builder-cell__input",
        type: "text",
        value: currentTokens[idx] ?? "",
        placeholder: "*",
        attrs: {
          autocomplete: "off",
          spellcheck: "false",
        },
        onInput: () => {
          syncExpressionFromBuilder();
          updateActiveFieldExplainAndPresets();
          scheduleParse();
        },
      });

      on(fInput, "focus", () => {
        setActiveField(idx);
      });

      const cell = el(
        "div",
        {
          class:
            idx === activeFieldIndex
              ? "cron-builder-cell cron-builder-cell--active"
              : "cron-builder-cell",
          onClick: (e) => {
            if (e.target !== fInput) fInput.focus();
          },
        },
        [
          el("div", { class: "cron-builder-cell__head" }, [
            el("label", { class: "cron-builder-cell__label", attrs: { for: inputId } }, spec.label),
            el("span", { class: "cron-builder-cell__range m-mono" }, spec.rangeLabel),
          ]),
          fInput,
        ],
      );

      fieldInputs.push(fInput);
      fieldCells.push(cell);
      builderCellsWrap.appendChild(cell);
    });

    updateActiveFieldExplainAndPresets();
  }

  function setActiveField(index: number): void {
    const specs = getFieldsForMode(mode);
    if (index < 0 || index >= specs.length) return;
    activeFieldIndex = index;
    fieldCells.forEach((cell, i) => {
      cell.classList.toggle("cron-builder-cell--active", i === activeFieldIndex);
    });
    updateActiveFieldExplainAndPresets();
  }

  function syncBuilderFromExpression(): void {
    const tokens = splitExpressionFields(exprInput.value, mode);
    fieldInputs.forEach((inp, i) => {
      const nextVal = tokens[i] ?? "";
      if (inp.value !== nextVal) {
        inp.value = nextVal;
      }
    });
    updateActiveFieldExplainAndPresets();
  }

  function syncExpressionFromBuilder(): void {
    const values = fieldInputs.map((inp) => inp.value);
    const hasAny = values.some((v) => v.trim().length > 0);
    exprInput.value = hasAny ? joinExpressionFields(values) : "";
  }

  function applyPresetToActiveField(
    kind: Exclude<PresetKind, "custom">,
    params?: { step?: number; specific?: string; from?: number; to?: number },
  ): void {
    const specs = getFieldsForMode(mode);
    const spec = specs[activeFieldIndex];
    if (!spec) return;

    // If all fields are empty, seed other fields with sensible wildcards first
    const allEmpty = fieldInputs.every((inp) => !inp.value.trim());
    if (allEmpty) {
      fieldInputs.forEach((inp, i) => {
        inp.value = mode === "ncron" && i === 0 ? "0" : "*";
      });
    }

    const token = applyFieldPreset(kind, spec, params);
    const targetInput = fieldInputs[activeFieldIndex];
    if (targetInput) targetInput.value = token;

    syncExpressionFromBuilder();
    updateActiveFieldExplainAndPresets();
    parseAndRender(true);
  }

  function updateActiveFieldExplainAndPresets(): void {
    const specs = getFieldsForMode(mode);
    const spec: FieldSpec | undefined = specs[activeFieldIndex];
    if (!spec) return;

    const currentVal = fieldInputs[activeFieldIndex]?.value ?? "";
    builderExplain.textContent = explainField(spec, currentVal);

    const detected = detectFieldPreset(currentVal, spec);

    clear(builderPresetsWrap);
    const presetLabel = el(
      "span",
      { class: "cron-builder-presets__label", id: "cron-preset-group-label" },
      STRINGS.presetLabel(spec.label),
    );

    const makePresetBtn = (kind: Exclude<PresetKind, "custom">, label: string) =>
      el(
        "button",
        {
          class: "m-segmented__item",
          type: "button",
          ariaPressed: detected.kind === kind ? "true" : "false",
          onClick: () => applyPresetToActiveField(kind),
        },
        label,
      );

    const segmented = el(
      "div",
      {
        class: "m-segmented",
        role: "group",
        ariaLabelledby: "cron-preset-group-label",
      },
      [
        makePresetBtn("every", STRINGS.presetEvery),
        makePresetBtn("every-n", STRINGS.presetEveryN),
        makePresetBtn("specific", STRINGS.presetSpecific),
        makePresetBtn("range", STRINGS.presetRange),
      ],
    );

    const paramsWrap = el("div", { class: "cron-builder-presets__params" });

    if (detected.kind === "every-n") {
      const stepId = "cron-preset-step";
      const stepInput = el("input", {
        id: stepId,
        class: "m-input cron-preset-param__input",
        type: "number",
        value: String(detected.step),
        attrs: { min: "1", max: String(spec.max - spec.min + 1) },
        onInput: () => {
          const n = Number(stepInput.value);
          if (Number.isFinite(n) && n >= 1) {
            applyPresetToActiveField("every-n", { step: n });
          }
        },
      });
      paramsWrap.appendChild(
        el("div", { class: "cron-preset-param" }, [
          el("label", { class: "cron-preset-param__label", attrs: { for: stepId } }, STRINGS.presetStepLabel),
          stepInput,
        ]),
      );
    } else if (detected.kind === "specific") {
      const valId = "cron-preset-specific";
      const valInput = el("input", {
        id: valId,
        class: "m-input cron-preset-param__input cron-preset-param__input--wide",
        type: "text",
        value: detected.specific,
        attrs: { autocomplete: "off", spellcheck: "false" },
        onInput: () => {
          const target = fieldInputs[activeFieldIndex];
          if (target) target.value = valInput.value;
          syncExpressionFromBuilder();
          builderExplain.textContent = explainField(spec, valInput.value);
          scheduleParse();
        },
      });
      paramsWrap.appendChild(
        el("div", { class: "cron-preset-param" }, [
          el("label", { class: "cron-preset-param__label", attrs: { for: valId } }, STRINGS.presetValuesLabel),
          valInput,
        ]),
      );
    } else if (detected.kind === "range") {
      const fromId = "cron-preset-from";
      const toId = "cron-preset-to";
      const fromInput = el("input", {
        id: fromId,
        class: "m-input cron-preset-param__input",
        type: "number",
        value: String(detected.from),
        attrs: { min: String(spec.min), max: String(spec.max) },
        onInput: () => {
          const a = Number(fromInput.value);
          const b = Number(toInput.value);
          if (Number.isFinite(a) && Number.isFinite(b)) {
            applyPresetToActiveField("range", { from: a, to: b });
          }
        },
      });
      const toInput = el("input", {
        id: toId,
        class: "m-input cron-preset-param__input",
        type: "number",
        value: String(detected.to),
        attrs: { min: String(spec.min), max: String(spec.max) },
        onInput: () => {
          const a = Number(fromInput.value);
          const b = Number(toInput.value);
          if (Number.isFinite(a) && Number.isFinite(b)) {
            applyPresetToActiveField("range", { from: a, to: b });
          }
        },
      });
      paramsWrap.append(
        el("div", { class: "cron-preset-param" }, [
          el("label", { class: "cron-preset-param__label", attrs: { for: fromId } }, STRINGS.presetFromLabel),
          fromInput,
        ]),
        el("div", { class: "cron-preset-param" }, [
          el("label", { class: "cron-preset-param__label", attrs: { for: toId } }, STRINGS.presetToLabel),
          toInput,
        ]),
      );
    }

    builderPresetsWrap.append(presetLabel, segmented, paramsWrap);
  }

  function setMode(next: CronMode, adaptExisting: boolean): void {
    if (next === mode) return;
    mode = next;
    standardBtn.setAttribute("aria-pressed", mode === "standard" ? "true" : "false");
    ncronBtn.setAttribute("aria-pressed", mode === "ncron" ? "true" : "false");
    exprInput.placeholder =
      mode === "standard"
        ? STRINGS.expressionPlaceholderStandard
        : STRINGS.expressionPlaceholderNcron;

    if (adaptExisting && exprInput.value.trim()) {
      const parts = exprInput.value.trim().split(/\s+/);
      if (mode === "ncron" && parts.length === 5) {
        exprInput.value = `0 ${parts.join(" ")}`;
      } else if (mode === "standard" && parts.length === 6) {
        exprInput.value = parts.slice(1).join(" ");
      }
    }

    renderExamples();
    renderBuilderCells();
    parseAndRender(true);
  }

  function updateUrlHash(validExpr?: string): void {
    if (validExpr) {
      const nextHash = buildHash(mode, validExpr, timeZone);
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, "", nextHash);
      }
    } else if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }

  function scheduleParse(): void {
    window.clearTimeout(parseTimer);
    parseTimer = window.setTimeout(() => parseAndRender(false), 200);
  }

  function parseAndRender(immediate: boolean, options?: { skipHashUpdate?: boolean }): void {
    if (immediate) window.clearTimeout(parseTimer);

    const raw = exprInput.value.trim();
    if (!raw) {
      lastValidResult = null;
      lastCalendar = null;
      selectedDayKey = null;
      exprInput.removeAttribute("aria-invalid");
      exprInput.removeAttribute("aria-describedby");
      errorBar.hidden = true;
      errorText.textContent = "";
      clear(errorActionSlot);
      copyExprBtn.disabled = true;
      copyLinkBtn.disabled = true;
      descriptionText.textContent = STRINGS.emptyPrompt;
      descriptionText.className = "cron-description-bar__text cron-description-bar__text--empty";
      resultsContainer.hidden = true;
      if (!options?.skipHashUpdate && !hasInvalidTzFallback) {
        updateUrlHash();
      }
      return;
    }

    const now = new Date();
    const result = parseCronExpression(raw, mode, {
      timeZone,
      currentDate: now,
      count: 10,
    });

    if (!result.isValid) {
      lastValidResult = null;
      lastCalendar = null;
      exprInput.setAttribute("aria-invalid", "true");
      exprInput.setAttribute("aria-describedby", "cron-expr-error");
      errorText.textContent = result.error ?? "invalid cron expression";
      clear(errorActionSlot);

      if (result.errorCode === "SIX_FIELDS_IN_STANDARD") {
        errorActionSlot.appendChild(
          el(
            "button",
            {
              class: "m-btn",
              type: "button",
              onClick: () => {
                setMode("ncron", false);
                exprInput.focus();
              },
            },
            STRINGS.switchToNcron,
          ),
        );
      } else if (result.errorCode === "FIVE_FIELDS_IN_NCRON") {
        errorActionSlot.appendChild(
          el(
            "button",
            {
              class: "m-btn",
              type: "button",
              onClick: () => {
                setMode("standard", false);
                exprInput.focus();
              },
            },
            STRINGS.switchToStandard,
          ),
        );
      }

      errorBar.hidden = false;
      copyExprBtn.disabled = true;
      copyLinkBtn.disabled = true;
      descriptionText.textContent = STRINGS.emptyPrompt;
      descriptionText.className = "cron-description-bar__text cron-description-bar__text--empty";
      resultsContainer.hidden = true;
      return;
    }

    lastValidResult = result;
    exprInput.removeAttribute("aria-invalid");
    exprInput.removeAttribute("aria-describedby");
    errorBar.hidden = true;
    errorText.textContent = "";
    clear(errorActionSlot);
    copyExprBtn.disabled = false;
    copyLinkBtn.disabled = false;

    descriptionText.textContent = result.description;
    descriptionText.className = "cron-description-bar__text";
    updateOffsetDisplay();
    if (!options?.skipHashUpdate && !hasInvalidTzFallback) {
      updateUrlHash(result.expression);
    }

    renderNextRuns(result, now);

    const cal = computeCalendar(result.expression, mode, timeZone, now);
    lastCalendar = cal;
    if (cal) {
      if (selectedDayKey && !cal.days.some((d) => d.dateKey === selectedDayKey)) {
        selectedDayKey = null;
      }
      renderCalendar(cal);
    }

    renderPlatforms(result);
    resultsContainer.hidden = false;
  }

  function renderNextRuns(result: CronInfo, now: Date): void {
    const includeSec = result.mode === "ncron";
    nextRunsMeta.textContent = `${STRINGS.nextRunsNowPrefix} ${formatLocalRun(now, result.timeZone, true)}`;

    clear(nextRunsContent);
    if (result.nextRuns.length === 0) {
      nextRunsContent.appendChild(el("p", { class: "cron-runs-empty" }, STRINGS.nextRunsNone));
      return;
    }

    const table = el("table", { class: "m-data-grid" }, [
      el(
        "thead",
        undefined,
        el("tr", undefined, [
          el("th", { attrs: { scope: "col" } }, STRINGS.nextRunsColIndex),
          el("th", { attrs: { scope: "col" } }, STRINGS.nextRunsColLocal(result.timeZone)),
          el("th", { attrs: { scope: "col" } }, STRINGS.nextRunsColUtc),
          el("th", { attrs: { scope: "col" } }, STRINGS.nextRunsColRelative),
        ]),
      ),
      el(
        "tbody",
        undefined,
        result.nextRuns.map((runDate, i) =>
          el("tr", undefined, [
            el("th", { attrs: { scope: "row" } }, String(i + 1)),
            el("td", undefined, formatLocalRun(runDate, result.timeZone, includeSec)),
            el("td", undefined, formatUtcRun(runDate, includeSec)),
            el("td", undefined, formatRelativeTime(runDate, now)),
          ]),
        ),
      ),
    ]);

    nextRunsContent.appendChild(
      el(
        "div",
        {
          class: "m-data-grid-wrap",
          tabIndex: 0,
          role: "group",
          ariaLabel: `${STRINGS.nextRunsHeading} table`,
        },
        table,
      ),
    );
  }

  function renderCalendar(cal: CalendarResult): void {
    const includeSec = mode === "ncron";
    calSummaryMeta.textContent = STRINGS.calendarSummary(cal.totalRuns, cal.capped);

    // Capped notice
    clear(calCappedBar);
    if (cal.capped && cal.cappedAt) {
      calCappedBar.hidden = false;
      calCappedBar.appendChild(
        el("div", { class: "cron-notice-bar__item" }, [
          el("span", { class: "cron-badge cron-badge--orange" }, "capped"),
          el(
            "span",
            undefined,
            STRINGS.calendarCappedNotice(
              cal.maxRuns,
              formatLocalRun(cal.cappedAt, cal.timeZone, includeSec),
            ),
          ),
        ]),
      );
    } else {
      calCappedBar.hidden = true;
    }

    // Clock changes notice
    clear(calClockBar);
    if (cal.transitions.length > 0) {
      calClockBar.hidden = false;
      for (const tr of cal.transitions) {
        const dayWarnings = cal.warnings.filter((w) => w.dayKey === tr.dayKey);
        if (dayWarnings.length > 0) {
          for (const w of dayWarnings) {
            calClockBar.appendChild(
              el("div", { class: "cron-notice-bar__item" }, [
                el("span", { class: "cron-badge cron-badge--orange" }, `${tr.dayKey} ${w.kind}`),
                el("span", undefined, w.summary),
              ]),
            );
          }
        } else {
          const delta = formatOffsetDelta(tr.deltaMinutes);
          const beforeOff = formatOffset(tr.beforeOffsetMinutes);
          const afterOff = formatOffset(tr.afterOffsetMinutes);
          calClockBar.appendChild(
            el("div", { class: "cron-notice-bar__item" }, [
              el("span", { class: "cron-badge" }, `${tr.dayKey} dst ${delta}`),
              el(
                "span",
                undefined,
                `clock changes ${delta} (${beforeOff} to ${afterOff}). ${STRINGS.calendarClockNoEffect}`,
              ),
            ]),
          );
        }
      }
    } else {
      calClockBar.hidden = true;
    }

    // Determine roving focus anchor
    const selectedIdx = selectedDayKey
      ? cal.days.findIndex((d) => d.dateKey === selectedDayKey)
      : -1;
    const todayIdx = cal.days.findIndex((d) => d.isToday);
    focusedDayIndex = selectedIdx >= 0 ? selectedIdx : todayIdx >= 0 ? todayIdx : 0;

    // Build 5x7 grid table
    clear(calTableHost);
    const dayButtons: HTMLButtonElement[] = [];

    const thead = el(
      "thead",
      undefined,
      el(
        "tr",
        { role: "row" },
        STRINGS.calendarWeekdays.map((wd) =>
          el("th", { role: "columnheader", attrs: { scope: "col" } }, wd),
        ),
      ),
    );

    const tbody = el("tbody");
    for (let week = 0; week < 5; week++) {
      const trEl = el("tr", { role: "row" });
      for (let col = 0; col < 7; col++) {
        const idx = week * 7 + col;
        const day = cal.days[idx];
        const isSelected = selectedDayKey === day.dateKey;
        const hasRuns = day.runs.length > 0;
        const isInactive = day.isPast || day.isUncalculated || !hasRuns;

        const classes = ["cron-cal-btn"];
        if (hasRuns) {
          classes.push("cron-cal-btn--run");
        } else {
          classes.push("cron-cal-btn--empty", "m-cell--empty");
          if (day.isPast || day.isUncalculated) classes.push("cron-cal-btn--muted");
        }
        if (day.isToday) classes.push("cron-cal-btn--today");
        if (isSelected) classes.push("cron-cal-btn--selected");

        const showMonthTag = day.day === 1 || idx === 0;
        const topChildren: HTMLElement[] = [
          el("span", { class: "cron-cal-btn__date" }, [
            showMonthTag ? `${MONTH_SHORT[day.month - 1]} ${day.day}` : String(day.day),
            el(
              "span",
              { class: "cron-sr-only" },
              showMonthTag
                ? ` ${day.year}, ${STRINGS.calendarWeekdays[day.weekday]}`
                : ` ${MONTH_SHORT[day.month - 1]} ${day.year}, ${STRINGS.calendarWeekdays[day.weekday]}`,
            ),
          ]),
        ];
        if (day.isToday) {
          topChildren.push(
            el("span", { class: "cron-cal-btn__today-dot", ariaHidden: "true" }, STRINGS.calendarTodayTag),
            el("span", { class: "cron-sr-only" }, `, ${STRINGS.calendarTodayTag}`),
          );
        }

        const bottomChildren: HTMLElement[] = [];
        if (hasRuns) {
          bottomChildren.push(
            el("span", { class: "cron-cal-btn__count" }, [
              el("span", { class: "cron-sr-only" }, ", "),
              String(day.runs.length),
              el("span", { class: "cron-sr-only" }, day.runs.length === 1 ? " run" : " runs"),
            ]),
          );
        } else if (day.isPast) {
          bottomChildren.push(
            el("span", { class: "cron-sr-only" }, `, ${STRINGS.calendarDayPast}`),
          );
        } else if (day.isUncalculated) {
          bottomChildren.push(
            el("span", { class: "cron-cal-btn__count", ariaHidden: "true" }, "..."),
            el("span", { class: "cron-sr-only" }, `, ${STRINGS.calendarUncalculatedTag}`),
          );
        } else if (!isInactive) {
          bottomChildren.push(
            el("span", { class: "cron-cal-btn__count" }, [
              el("span", { class: "cron-sr-only" }, ", "),
              "0",
              el("span", { class: "cron-sr-only" }, " runs"),
            ]),
          );
        } else {
          bottomChildren.push(
            el("span", { class: "cron-sr-only" }, ", 0 runs"),
          );
        }

        if (day.transitions.length > 0) {
          const delta = formatOffsetDelta(day.transitions[0].deltaMinutes);
          bottomChildren.push(
            el("span", { class: "cron-cal-btn__dst", ariaHidden: "true" }, `dst ${delta}`),
            el("span", { class: "cron-sr-only" }, `, clock change ${delta}`),
          );
        }

        const btn = el(
          "button",
          {
            class: classes.join(" "),
            type: "button",
            tabIndex: idx === focusedDayIndex ? 0 : -1,
            ariaPressed: isSelected ? "true" : "false",
            dataset: { dateKey: day.dateKey, dayIndex: String(idx) },
            onClick: () => {
              selectCalendarDay(day.dateKey, idx, cal, dayButtons);
            },
            onKeyDown: (e) => {
              handleCalendarKeyDown(e, idx, dayButtons, cal);
            },
          },
          [
            el("span", { class: "cron-cal-btn__top" }, topChildren),
            el("span", { class: "cron-cal-btn__bottom" }, bottomChildren),
          ],
        );

        dayButtons.push(btn);
        trEl.appendChild(
          el(
            "td",
            {
              role: "gridcell",
              attrs: { "aria-selected": isSelected ? "true" : "false" },
            },
            btn,
          ),
        );
      }
      tbody.appendChild(trEl);
    }

    const table = el(
      "table",
      {
        class: "cron-cal",
        role: "grid",
        ariaLabel: STRINGS.calendarGridLabel,
      },
      [thead, tbody],
    );

    calTableHost.appendChild(table);
    renderDayDetail(cal);
  }

  function moveCalendarFocus(nextIdx: number, dayButtons: HTMLButtonElement[]): void {
    const clamped = Math.max(0, Math.min(dayButtons.length - 1, nextIdx));
    if (dayButtons[focusedDayIndex]) dayButtons[focusedDayIndex].tabIndex = -1;
    focusedDayIndex = clamped;
    const nextBtn = dayButtons[focusedDayIndex];
    if (nextBtn) {
      nextBtn.tabIndex = 0;
      nextBtn.focus();
    }
  }

  function handleCalendarKeyDown(
    e: KeyboardEvent,
    idx: number,
    dayButtons: HTMLButtonElement[],
    cal: CalendarResult,
  ): void {
    let target: number | null = null;
    if (e.key === "ArrowRight") target = idx + 1;
    else if (e.key === "ArrowLeft") target = idx - 1;
    else if (e.key === "ArrowDown") target = idx + 7;
    else if (e.key === "ArrowUp") target = idx - 7;
    else if (e.key === "Home") target = Math.floor(idx / 7) * 7;
    else if (e.key === "End") target = Math.floor(idx / 7) * 7 + 6;
    else if (e.key === "PageUp") target = 0;
    else if (e.key === "PageDown") target = dayButtons.length - 1;
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const day = cal.days[idx];
      if (day) selectCalendarDay(day.dateKey, idx, cal, dayButtons);
      return;
    }

    if (target !== null) {
      e.preventDefault();
      moveCalendarFocus(target, dayButtons);
    }
  }

  function selectCalendarDay(
    dateKey: string,
    idx: number,
    cal: CalendarResult,
    dayButtons: HTMLButtonElement[],
  ): void {
    selectedDayKey = dateKey;
    showAllDayRuns = false;

    dayButtons.forEach((b, i) => {
      const sel = i === idx;
      b.tabIndex = sel ? 0 : -1;
      b.setAttribute("aria-pressed", sel ? "true" : "false");
      b.classList.toggle("cron-cal-btn--selected", sel);
      const td = b.parentElement;
      if (td) td.setAttribute("aria-selected", sel ? "true" : "false");
    });
    focusedDayIndex = idx;
    renderDayDetail(cal);
  }

  function renderDayDetail(cal: CalendarResult): void {
    clear(dayDetailHost);
    if (!selectedDayKey) {
      dayDetailHost.appendChild(
        el("p", { class: "cron-day-detail__empty" }, STRINGS.calendarNoSelection),
      );
      return;
    }

    const day: CalendarDay | undefined = cal.days.find((d) => d.dateKey === selectedDayKey);
    if (!day) return;

    const includeSec = mode === "ncron";
    const title = formatShortDate(day.year, day.month, day.day, day.weekday);
    const meta = day.isPast
      ? STRINGS.calendarDayPast
      : day.isUncalculated
        ? STRINGS.calendarDayUncalculated
        : STRINGS.calendarDayRunsCount(day.runs.length);

    dayDetailHost.appendChild(
      el("div", { class: "cron-day-detail__head" }, [
        el("h3", { class: "cron-day-detail__title" }, title),
        el("span", { class: "cron-day-detail__meta m-mono" }, meta),
      ]),
    );

    if (day.transitions.length > 0) {
      for (const tr of day.transitions) {
        const warns = day.warnings.filter((w) => w.transition.utcMs === tr.utcMs);
        if (warns.length > 0) {
          for (const w of warns) {
            dayDetailHost.appendChild(
              el("div", { class: "cron-day-detail__warn" }, [
                el("span", { class: "cron-badge cron-badge--orange" }, w.kind),
                el("span", undefined, w.summary),
              ]),
            );
          }
        } else {
          const delta = formatOffsetDelta(tr.deltaMinutes);
          const beforeOff = formatOffset(tr.beforeOffsetMinutes);
          const afterOff = formatOffset(tr.afterOffsetMinutes);
          dayDetailHost.appendChild(
            el("div", { class: "cron-day-detail__warn" }, [
              el("span", { class: "cron-badge" }, `dst ${delta}`),
              el(
                "span",
                undefined,
                `clock changes ${delta} (${beforeOff} to ${afterOff}). ${STRINGS.calendarClockNoEffect}`,
              ),
            ]),
          );
        }
      }
    }

    if (day.runs.length === 0) {
      dayDetailHost.appendChild(
        el(
          "p",
          { class: "cron-day-detail__empty" },
          day.isPast
            ? STRINGS.calendarDayPast
            : day.isUncalculated
              ? STRINGS.calendarDayUncalculated
              : STRINGS.calendarDayNoRuns,
        ),
      );
      return;
    }

    const visibleRuns = showAllDayRuns
      ? day.runs
      : day.runs.slice(0, DAY_DETAIL_INITIAL_LIMIT);

    const table = el("table", { class: "m-data-grid" }, [
      el(
        "thead",
        undefined,
        el("tr", undefined, [
          el("th", { attrs: { scope: "col" } }, STRINGS.nextRunsColIndex),
          el("th", { attrs: { scope: "col" } }, STRINGS.nextRunsColLocal(cal.timeZone)),
          el("th", { attrs: { scope: "col" } }, STRINGS.nextRunsColUtc),
        ]),
      ),
      el(
        "tbody",
        undefined,
        visibleRuns.map((d, i) => {
          const lp = getLocalParts(d, cal.timeZone);
          const localTime = includeSec
            ? `${lp.timeKey} ${lp.offsetLabel}`
            : `${lp.timeKey.slice(0, 5)} ${lp.offsetLabel}`;
          return el("tr", undefined, [
            el("th", { attrs: { scope: "row" } }, String(i + 1)),
            el("td", undefined, localTime),
            el("td", undefined, formatUtcRun(d, includeSec)),
          ]);
        }),
      ),
    ]);

    dayDetailHost.appendChild(
      el(
        "div",
        {
          class: "m-data-grid-wrap",
          tabIndex: 0,
          role: "group",
          ariaLabel: `${title} runs table`,
        },
        table,
      ),
    );

    if (!showAllDayRuns && day.runs.length > DAY_DETAIL_INITIAL_LIMIT) {
      dayDetailHost.appendChild(
        el(
          "div",
          { class: "cron-day-detail__more" },
          el(
            "button",
            {
              class: "m-btn",
              type: "button",
              onClick: () => {
                showAllDayRuns = true;
                if (lastCalendar) renderDayDetail(lastCalendar);
              },
            },
            STRINGS.calendarShowAllRuns(day.runs.length),
          ),
        ),
      );
    }
  }

  function renderPlatforms(result: CronInfo): void {
    clear(platformsHost);
    const platforms = evaluatePlatforms(result.fields, result.mode, result.timeZone);

    for (const p of platforms) {
      const statusBadge = p.acceptedAsIs
        ? el("span", { class: "cron-badge cron-badge--green" }, STRINGS.platformAccepted)
        : p.converted !== null
          ? el("span", { class: "cron-badge" }, STRINGS.platformConverted)
          : el("span", { class: "cron-badge" }, STRINGS.platformUnsupported);

      let outChildren: HTMLElement[];
      if (p.converted !== null) {
        const snippet = p.converted;
        const copyBtn = el(
          "button",
          {
            class: "m-btn",
            type: "button",
            ariaLabel: `${STRINGS.copySnippet} ${p.name}`,
            onClick: () => {
              void copyWithFeedback(copyBtn, snippet, STRINGS.copySnippet, true);
            },
          },
          [icon("copy"), STRINGS.copySnippet],
        );
        outChildren = [
          el("div", { class: "cron-platform-row__code-line" }, [
            el("pre", { class: "cron-platform-row__code m-mono" }, snippet),
            copyBtn,
          ]),
          el("p", { class: "cron-platform-row__reason" }, p.reason),
        ];
      } else {
        outChildren = [
          el(
            "div",
            { class: "cron-platform-row__none m-cell--empty" },
            STRINGS.platformNone,
          ),
          el("p", { class: "cron-platform-row__reason" }, p.reason),
        ];
      }

      platformsHost.appendChild(
        el("div", { class: "cron-platform-row" }, [
          el("div", { class: "cron-platform-row__name" }, [
            el("span", { class: "cron-platform-row__title" }, p.name),
            statusBadge,
          ]),
          el("div", { class: "cron-platform-row__zone" }, p.zone),
          el("div", { class: "cron-platform-row__out" }, outChildren),
        ]),
      );
    }
  }

  // --- Wire input events ---
  on(exprInput, "input", () => {
    syncBuilderFromExpression();
    scheduleParse();
  });

  on(exprInput, "keydown", (e) => {
    if ((e as KeyboardEvent).key === "Enter") {
      parseAndRender(true);
    }
  });

  on(tzInput, "input", () => {
    const resolved = resolveTimeZoneInput(tzInput.value);
    if (resolved) {
      timeZone = resolved;
      hasInvalidTzFallback = false;
      tzInput.removeAttribute("aria-invalid");
      showTzNote(null);
      updateOffsetDisplay();
      parseAndRender(true);
    }
  });

  const commitTzInput = (fromBlur = false): void => {
    const raw = tzInput.value.trim();
    if (!raw) {
      applyTimeZone(visitorTimeZone);
      return;
    }
    const resolved = resolveTimeZoneInput(raw);
    if (resolved) {
      if (fromBlur && hasInvalidTzFallback && resolved === timeZone) {
        return;
      }
      applyTimeZone(resolved);
    } else {
      tzInput.setAttribute("aria-invalid", "true");
      showTzNote(STRINGS.timezoneInvalidInput(raw));
    }
  };

  on(tzInput, "change", () => commitTzInput(false));
  on(tzInput, "blur", () => commitTzInput(true));
  on(tzInput, "keydown", (e) => {
    if ((e as KeyboardEvent).key === "Enter") {
      commitTzInput(false);
    }
  });

  function loadFromHash(): void {
    const parsed = parseHash(window.location.hash, visitorTimeZone);
    if (!parsed) return;

    mode = parsed.mode;
    standardBtn.setAttribute("aria-pressed", mode === "standard" ? "true" : "false");
    ncronBtn.setAttribute("aria-pressed", mode === "ncron" ? "true" : "false");
    exprInput.placeholder =
      mode === "standard"
        ? STRINGS.expressionPlaceholderStandard
        : STRINGS.expressionPlaceholderNcron;

    timeZone = parsed.timeZone;
    tzInput.value = parsed.timeZone;
    tzInput.removeAttribute("aria-invalid");
    if (parsed.invalidTimeZone) {
      hasInvalidTzFallback = true;
      showTzNote(STRINGS.timezoneFallbackNote(parsed.invalidTimeZone, parsed.timeZone));
    } else {
      hasInvalidTzFallback = false;
      showTzNote(null);
    }

    exprInput.value = parsed.expr;
    renderExamples();
    renderBuilderCells();
    updateOffsetDisplay();
    parseAndRender(true, { skipHashUpdate: Boolean(parsed.invalidTimeZone) });
  }

  on(window, "hashchange", loadFromHash);

  // --- Initial render ---
  updateOffsetDisplay();
  renderExamples();
  renderBuilderCells();

  if (window.location.hash) {
    loadFromHash();
  }
}
