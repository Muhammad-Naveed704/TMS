import assert from "node:assert/strict";
import test from "node:test";
import { cargoQuantitiesSchema, weightInTons } from "../lib/cargo-quantities.ts";

test("cargo units preserve counts and liquids while converting mass to tons", () => {
  const rows = cargoQuantitiesSchema.parse([
    { unit: "ton", quantity: 2 },
    { unit: "kg", quantity: 250 },
    { unit: "ltr", quantity: 900 },
    { unit: "nag", quantity: 4 },
  ]);
  assert.equal(weightInTons(rows), 2.25);
  assert.equal(weightInTons([{ unit: "kg", quantity: 1 }]), 0.001);
  assert.equal(weightInTons([]), 0);
});

test("cargo units reject duplicate selections and invalid quantities", () => {
  assert.equal(cargoQuantitiesSchema.safeParse([
    { unit: "kg", quantity: 1 },
    { unit: "kg", quantity: 2 },
  ]).success, false);
  assert.equal(cargoQuantitiesSchema.safeParse([{ unit: "ton", quantity: 0 }]).success, false);
  assert.equal(cargoQuantitiesSchema.safeParse([{ unit: "unsupported", quantity: 1 }]).success, false);
});
