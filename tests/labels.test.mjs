import { test } from "node:test";
import assert from "node:assert/strict";
import { label, labelOptions } from "../lib/labels.ts";

test("known codes get their plain-English words", () => {
  assert.equal(label("invoice", "partial"), "Part paid");
  assert.equal(label("payMethod", "online"), "Online (Easypaisa / JazzCash)");
});

test("unknown or empty codes never crash the screen", () => {
  assert.equal(typeof label("invoice", "something_new"), "string");
  assert.equal(typeof label("invoice", null), "string");
});

test("options list has a value and a label for every code", () => {
  for (const option of labelOptions("payMethod")) {
    assert.ok(option.value && option.label, JSON.stringify(option));
  }
});
