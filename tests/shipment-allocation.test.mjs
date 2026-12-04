import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

// Node 20 in the local Docker host cannot load .ts directly.
const source = readFileSync(new URL("../lib/shipment-allocation.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const localModule = { exports: {} };
new Function("require", "module", "exports", compiled)(createRequire(import.meta.url), localModule, localModule.exports);
const { takeCargo, suggestCargoForTruck } = localModule.exports;

const manifest = [
  { id: "a", station_id: "karachi", description: "Steel", weight_tons: 120, quantity: 60, unit: "pallet" },
  { id: "b", station_id: "hyderabad", description: "Tiles", weight_tons: 80, quantity: 400, unit: "carton" },
];

test("a booking can be split across vehicles without losing item or station weights", () => {
  const first = takeCargo(manifest, 100, [{ item_id: "a", weight_tons: 60 }, { item_id: "b", weight_tons: 40 }]);
  const second = takeCargo(first.pending, 100);
  assert.deepEqual(first.assigned.map((item) => [item.station_id, item.weight_tons]), [["karachi", 60], ["hyderabad", 40]]);
  assert.equal(first.pending.reduce((sum, item) => sum + item.weight_tons, 0), 100);
  assert.equal(second.assigned.reduce((sum, item) => sum + item.weight_tons, 0), 100);
  assert.deepEqual(second.pending, []);
  assert.equal(first.assigned[0].quantity + second.assigned[0].quantity, 60);
});

test("item allocation cannot exceed remaining cargo", () => {
  assert.throws(() => takeCargo(manifest, 121, [{ item_id: "a", weight_tons: 121 }]), /only 120/);
  assert.throws(() => takeCargo(manifest, 20, [{ item_id: "missing", weight_tons: 20 }]), /Item allocations/);
});

test("truck suggestion uses only remaining cargo and respects its capacity", () => {
  const first = suggestCargoForTruck(manifest, [], 100);
  assert.deepEqual(first, { a: "100" });
  const second = suggestCargoForTruck(manifest, [{ item_weights: first }], 70);
  assert.deepEqual(second, { a: "20", b: "50" });
  assert.equal(Object.values(second).reduce((sum, value) => sum + Number(value), 0), 70);
});
