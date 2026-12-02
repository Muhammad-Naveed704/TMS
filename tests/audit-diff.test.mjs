import { test } from "node:test";
import assert from "node:assert/strict";
import { auditSnapshot, changedFields } from "../lib/audit-diff.ts";

test("lists only the fields that really changed, with old and new values", () => {
  const before = { id: "1", name: "Ali Traders", credit_limit: 500000, active: true };
  const after = { id: "1", name: "Ali Traders Pvt", credit_limit: 500000, active: false };
  assert.deepEqual(changedFields(before, after), {
    name: { from: "Ali Traders", to: "Ali Traders Pvt" },
    active: { from: true, to: false },
  });
});

test("no changes gives an empty object", () => {
  const row = { id: "1", amount: 1200, tags: ["a"] };
  assert.deepEqual(changedFields(row, { ...row, tags: ["a"] }), {});
});

test("never records secrets, files or timestamps", () => {
  const before = { password_hash: "x", proof_data: "a", updated_at: "2026-01-01", status: "sent" };
  const after = { password_hash: "y", proof_data: "b", updated_at: "2026-02-02", status: "paid" };
  assert.deepEqual(Object.keys(changedFields(before, after)), ["status"]);
});

test("dates are compared and stored as ISO text", () => {
  const changes = changedFields({ due_on: new Date("2026-01-01T00:00:00Z") }, { due_on: new Date("2026-02-01T00:00:00Z") });
  assert.deepEqual(changes.due_on, { from: "2026-01-01T00:00:00.000Z", to: "2026-02-01T00:00:00.000Z" });
});

test("missing rows give no changes instead of crashing", () => {
  assert.deepEqual(changedFields(null, { a: 1 }), {});
  assert.deepEqual(changedFields({ a: 1 }, undefined), {});
});

test("snapshot drops secrets and very long text", () => {
  const snapshot = auditSnapshot({ id: "1", name: "Truck", password_hash: "x", notes: "n".repeat(600), organization_id: "o" });
  assert.deepEqual(snapshot, { id: "1", name: "Truck" });
  assert.deepEqual(auditSnapshot(null), {});
});
