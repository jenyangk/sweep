import type { CronMode } from "./cronHelpers.ts";

export type FieldId = "second" | "minute" | "hour" | "dayOfMonth" | "month" | "dayOfWeek";

export type PresetKind = "every" | "every-n" | "specific" | "range" | "custom";

export interface FieldSpec {
  id: FieldId;
  label: string;
  rangeLabel: string;
  symbols: string;
  min: number;
  max: number;
  defaultStep: number;
  defaultSpecific: string;
  defaultRange: readonly [number, number];
}

export const FIELD_SPECS: Record<FieldId, FieldSpec> = {
  second: {
    id: "second",
    label: "second",
    rangeLabel: "0-59",
    symbols: "* , - / ?",
    min: 0,
    max: 59,
    defaultStep: 15,
    defaultSpecific: "0",
    defaultRange: [0, 30],
  },
  minute: {
    id: "minute",
    label: "minute",
    rangeLabel: "0-59",
    symbols: "* , - / ?",
    min: 0,
    max: 59,
    defaultStep: 15,
    defaultSpecific: "0",
    defaultRange: [0, 30],
  },
  hour: {
    id: "hour",
    label: "hour",
    rangeLabel: "0-23",
    symbols: "* , - / ?",
    min: 0,
    max: 23,
    defaultStep: 2,
    defaultSpecific: "9",
    defaultRange: [9, 17],
  },
  dayOfMonth: {
    id: "dayOfMonth",
    label: "day of month",
    rangeLabel: "1-31",
    symbols: "* , - / ? L",
    min: 1,
    max: 31,
    defaultStep: 2,
    defaultSpecific: "1",
    defaultRange: [1, 15],
  },
  month: {
    id: "month",
    label: "month",
    rangeLabel: "1-12, jan-dec",
    symbols: "* , - / ?",
    min: 1,
    max: 12,
    defaultStep: 2,
    defaultSpecific: "1",
    defaultRange: [1, 6],
  },
  dayOfWeek: {
    id: "dayOfWeek",
    label: "day of week",
    rangeLabel: "0-6, sun-sat",
    symbols: "* , - / ? L #",
    min: 0,
    max: 6,
    defaultStep: 2,
    defaultSpecific: "1",
    defaultRange: [1, 5],
  },
};

const STANDARD_FIELDS: readonly FieldSpec[] = [
  FIELD_SPECS.minute,
  FIELD_SPECS.hour,
  FIELD_SPECS.dayOfMonth,
  FIELD_SPECS.month,
  FIELD_SPECS.dayOfWeek,
];

const NCRON_FIELDS: readonly FieldSpec[] = [
  FIELD_SPECS.second,
  FIELD_SPECS.minute,
  FIELD_SPECS.hour,
  FIELD_SPECS.dayOfMonth,
  FIELD_SPECS.month,
  FIELD_SPECS.dayOfWeek,
];

export function getFieldsForMode(mode: CronMode): readonly FieldSpec[] {
  return mode === "standard" ? STANDARD_FIELDS : NCRON_FIELDS;
}

export function defaultFieldsForMode(mode: CronMode): string[] {
  return mode === "standard" ? ["*", "*", "*", "*", "*"] : ["0", "*", "*", "*", "*", "*"];
}

export function splitExpressionFields(expression: string, mode: CronMode): string[] {
  const expected = mode === "standard" ? 5 : 6;
  const trimmed = expression.trim();
  if (!trimmed) {
    return Array.from({ length: expected }, () => "");
  }
  const parts = trimmed.split(/\s+/);
  const out: string[] = [];
  for (let i = 0; i < expected; i++) {
    out.push(parts[i] ?? "");
  }
  return out;
}

export function joinExpressionFields(fields: readonly string[]): string {
  return fields.map((f) => f.trim() || "*").join(" ");
}

export interface DetectedPreset {
  kind: PresetKind;
  step: number;
  specific: string;
  from: number;
  to: number;
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function detectFieldPreset(raw: string, spec: FieldSpec): DetectedPreset {
  const val = raw.trim();
  const base: DetectedPreset = {
    kind: "custom",
    step: spec.defaultStep,
    specific: spec.defaultSpecific,
    from: spec.defaultRange[0],
    to: spec.defaultRange[1],
  };

  if (!val || val === "*" || val === "?") {
    return { ...base, kind: "every" };
  }

  const stepMatch = /^\*\/(\d+)$/.exec(val);
  if (stepMatch) {
    return {
      ...base,
      kind: "every-n",
      step: Math.max(1, Number(stepMatch[1])),
    };
  }

  const rangeMatch = /^(\d+)-(\d+)$/.exec(val);
  if (rangeMatch) {
    return {
      ...base,
      kind: "range",
      from: Number(rangeMatch[1]),
      to: Number(rangeMatch[2]),
    };
  }

  if (/^\d+(,\d+)*$/.test(val)) {
    return {
      ...base,
      kind: "specific",
      specific: val,
    };
  }

  return base;
}

export function applyFieldPreset(
  kind: Exclude<PresetKind, "custom">,
  spec: FieldSpec,
  params?: { step?: number; specific?: string; from?: number; to?: number },
): string {
  switch (kind) {
    case "every":
      return "*";
    case "every-n": {
      const maxStep = Math.max(1, spec.max - spec.min + 1);
      const step = clamp(params?.step ?? spec.defaultStep, 1, maxStep);
      return `*/${step}`;
    }
    case "specific": {
      const cleaned = (params?.specific ?? spec.defaultSpecific).trim();
      return cleaned || spec.defaultSpecific;
    }
    case "range": {
      const from = clamp(params?.from ?? spec.defaultRange[0], spec.min, spec.max);
      const to = clamp(params?.to ?? spec.defaultRange[1], spec.min, spec.max);
      return from <= to ? `${from}-${to}` : `${to}-${from}`;
    }
  }
}

/**
 * One-line plain explanation of the focused field and its current value.
 */
export function explainField(spec: FieldSpec, rawValue: string): string {
  const val = rawValue.trim();
  const head = `${spec.label} (${spec.rangeLabel})`;
  const tail = `symbols: ${spec.symbols}`;

  if (!val) {
    return `${head}: empty. ${tail}`;
  }
  if (val === "*" || val === "?") {
    return `${head}: every ${spec.label}. ${tail}`;
  }
  const stepMatch = /^\*\/(\d+)$/.exec(val);
  if (stepMatch) {
    return `${head}: every ${stepMatch[1]} ${spec.label}s. ${tail}`;
  }
  const rangeMatch = /^([A-Za-z0-9]+)-([A-Za-z0-9]+)$/.exec(val);
  if (rangeMatch) {
    return `${head}: range from ${rangeMatch[1]} through ${rangeMatch[2]}. ${tail}`;
  }
  if (val.toUpperCase() === "L" && spec.id === "dayOfMonth") {
    return `${head}: last day of the month. ${tail}`;
  }
  if (/^[0-7a-zA-Z]+L$/i.test(val) && spec.id === "dayOfWeek") {
    return `${head}: last occurrence of weekday ${val.slice(0, -1)} in the month. ${tail}`;
  }
  if (/^[0-7a-zA-Z]+#[1-5]$/i.test(val) && spec.id === "dayOfWeek") {
    const [day, nth] = val.split("#");
    return `${head}: occurrence #${nth} of weekday ${day} in the month. ${tail}`;
  }
  if (val.includes(",")) {
    return `${head}: list of values (${val}). ${tail}`;
  }
  if (val.includes("/")) {
    return `${head}: stepped values (${val}). ${tail}`;
  }
  return `${head}: only at ${val}. ${tail}`;
}
