import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";

// Every Urdu dictionary file (lib/i18n/ur/*.ts exports one object).
const dir = new URL("../lib/i18n/ur/", import.meta.url);
const files = readdirSync(dir).filter((name) => name.endsWith(".ts"));
const dictionaries = await Promise.all(files.map(async (name) => {
  const loaded = await import(new URL(name, dir));
  return [name, Object.values(loaded).find((value) => value && typeof value === "object")];
}));
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

test("every dictionary file loads", () => {
  assert.ok(files.length >= 5);
  for (const [name, dict] of dictionaries) assert.ok(dict, name);
});

test("no empty Urdu text", () => {
  for (const [name, dict] of dictionaries) {
    for (const [key, value] of Object.entries(dict)) assert.ok(String(value).trim(), `${name}: "${key}"`);
  }
});

test("Urdu text keeps every {placeholder} of the English text", () => {
  for (const [name, dict] of dictionaries) {
    for (const [key, value] of Object.entries(dict)) {
      assert.deepEqual(placeholders(value), placeholders(key), `${name}: "${key}"`);
    }
  }
});

test("the same English text is not translated two different ways", () => {
  const seen = new Map();
  for (const [name, dict] of dictionaries) {
    for (const [key, value] of Object.entries(dict)) {
      const earlier = seen.get(key);
      if (earlier) assert.equal(value, earlier.value, `"${key}" differs in ${earlier.name} and ${name}`);
      else seen.set(key, { name, value });
    }
  }
});
