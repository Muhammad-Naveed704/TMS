import { test } from "node:test";
import assert from "node:assert/strict";
import { strongPassword } from "../lib/server/password-policy.ts";

test("accepts a strong password", () => {
  assert.equal(strongPassword.safeParse("Karachi2026x").success, true);
});

test("rejects weak passwords with a clear reason", () => {
  const cases = {
    "Short1A": "at least 10",
    "alllowercase123": "uppercase",
    "ALLUPPERCASE123": "lowercase",
    "NoNumbersHere": "number",
  };
  for (const [password, reason] of Object.entries(cases)) {
    const result = strongPassword.safeParse(password);
    assert.equal(result.success, false, password);
    assert.match(result.error.issues.map((issue) => issue.message).join(" "), new RegExp(reason, "i"), password);
  }
});
