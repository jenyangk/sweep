import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyFieldPreset,
  detectFieldPreset,
  explainField,
  FIELD_SPECS,
  getFieldsForMode,
  joinExpressionFields,
  splitExpressionFields,
} from "../src/lib/builder.ts";

describe("field builder", () => {
  it("exposes 5 fields for standard mode and 6 fields for ncron mode", () => {
    assert.deepEqual(
      getFieldsForMode("standard").map((f) => f.id),
      ["minute", "hour", "dayOfMonth", "month", "dayOfWeek"],
    );
    assert.deepEqual(
      getFieldsForMode("ncron").map((f) => f.id),
      ["second", "minute", "hour", "dayOfMonth", "month", "dayOfWeek"],
    );
  });

  it("syncs expression text to field cells and back", () => {
    const fields = splitExpressionFields("*/15 9-17 * * 1-5", "standard");
    assert.deepEqual(fields, ["*/15", "9-17", "*", "*", "1-5"]);
    assert.equal(joinExpressionFields(fields), "*/15 9-17 * * 1-5");

    const ncronFields = splitExpressionFields("30 0 9 * * MON", "ncron");
    assert.deepEqual(ncronFields, ["30", "0", "9", "*", "*", "MON"]);
    assert.equal(joinExpressionFields(ncronFields), "30 0 9 * * MON");
  });

  it("detects and applies every, every-n, specific, and range presets", () => {
    const min = FIELD_SPECS.minute;
    const hr = FIELD_SPECS.hour;

    assert.equal(applyFieldPreset("every", min), "*");
    assert.equal(detectFieldPreset("*", min).kind, "every");

    assert.equal(applyFieldPreset("every-n", min, { step: 10 }), "*/10");
    assert.equal(detectFieldPreset("*/10", min).kind, "every-n");
    assert.equal(detectFieldPreset("*/10", min).step, 10);

    assert.equal(applyFieldPreset("specific", hr, { specific: "9,17" }), "9,17");
    assert.equal(detectFieldPreset("9,17", hr).kind, "specific");
    assert.equal(detectFieldPreset("9,17", hr).specific, "9,17");

    assert.equal(applyFieldPreset("range", hr, { from: 9, to: 17 }), "9-17");
    assert.equal(detectFieldPreset("9-17", hr).kind, "range");
    assert.equal(detectFieldPreset("9-17", hr).from, 9);
    assert.equal(detectFieldPreset("9-17", hr).to, 17);

    // Reversed range normalizes cleanly
    assert.equal(applyFieldPreset("range", hr, { from: 17, to: 9 }), "9-17");
  });

  it("explains focused field in one plain line", () => {
    const line1 = explainField(FIELD_SPECS.minute, "*/15");
    assert.match(line1, /minute \(0-59\)/);
    assert.match(line1, /every 15 minutes/);
    assert.ok(!line1.includes("\n"));

    const line2 = explainField(FIELD_SPECS.dayOfWeek, "5#3");
    assert.match(line2, /occurrence #3/);
    assert.ok(!line2.includes("\n"));
  });
});
