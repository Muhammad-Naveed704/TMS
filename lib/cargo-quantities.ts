import { z } from "zod";

export const cargoUnits = ["ton", "kg", "bell", "ltr", "nag", "carton", "bag", "pallet"] as const;
export type CargoUnit = (typeof cargoUnits)[number];
export type CargoQuantity = { unit: CargoUnit; quantity: number };

export const cargoQuantitiesSchema = z.array(z.object({
  unit: z.enum(cargoUnits),
  quantity: z.number().positive().max(1000000),
})).max(cargoUnits.length).refine(
  (rows) => new Set(rows.map((row) => row.unit)).size === rows.length,
  "Each quantity unit can be selected only once",
);

export function weightInTons(rows: CargoQuantity[]) {
  const total = rows.reduce((sum, row) =>
    sum + (row.unit === "ton" ? row.quantity : row.unit === "kg" ? row.quantity / 1000 : 0), 0);
  return Math.round(total * 1000000) / 1000000;
}
