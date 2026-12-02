import { test } from "node:test";
import assert from "node:assert/strict";
import { base32Decode, base32Encode, hashBackupCode, hotp, looksLikeBackupCode, newBackupCodes, newTotpSecret, otpauthUri, totpStep, verifyTotp } from "../lib/totp.ts";

// RFC 6238 test secret: ASCII "12345678901234567890"
const rfcSecret = Buffer.from("12345678901234567890");

test("HOTP matches RFC 4226 test values", () => {
  const expected = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
  expected.forEach((code, counter) => assert.equal(hotp(rfcSecret, counter), code));
});

test("TOTP matches RFC 6238 (SHA-1, last 6 digits)", () => {
  const secret = base32Encode(rfcSecret);
  for (const [seconds, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [2000000000, "279037"]]) {
    assert.equal(verifyTotp(secret, code, { now: seconds * 1000, window: 0 }), Math.floor(seconds / 30));
  }
});

test("base32 round trip and secrets are 32 characters", () => {
  const secret = newTotpSecret();
  assert.match(secret, /^[A-Z2-7]{32}$/);
  assert.equal(base32Encode(base32Decode(secret)), secret);
});

test("accepts one step of clock drift, refuses older ones and reuse", () => {
  const secret = newTotpSecret();
  const now = 1_700_000_000_000;
  const step = totpStep(now);
  const previous = hotp(base32Decode(secret), step - 1);
  assert.equal(verifyTotp(secret, previous, { now }), step - 1);
  assert.equal(verifyTotp(secret, hotp(base32Decode(secret), step - 3), { now }), null);
  assert.equal(verifyTotp(secret, previous, { now, afterStep: step - 1 }), null, "same code twice is refused");
  assert.equal(verifyTotp(secret, "12a456", { now }), null);
});

test("backup codes are unique, readable and hash the same with or without the dash", () => {
  const codes = newBackupCodes();
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const code of codes) assert.match(code, /^[a-z2-9]{4}-[a-z2-9]{4}$/);
  assert.equal(hashBackupCode(codes[0]), hashBackupCode(codes[0].replace("-", "").toUpperCase()));
  assert.ok(looksLikeBackupCode(codes[0]));
  assert.ok(!looksLikeBackupCode("123456"));
});

test("otpauth link has issuer, account and secret", () => {
  assert.equal(otpauthUri("FleetPulse", "a@b.com", "ABC"), "otpauth://totp/FleetPulse%3Aa%40b.com?secret=ABC&issuer=FleetPulse&algorithm=SHA1&digits=6&period=30");
});
