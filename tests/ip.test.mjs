import { test } from "node:test";
import assert from "node:assert/strict";
import { ipFromHeaders, validIp } from "../lib/ip.ts";

const headers = (values) => new Headers(values);

test("accepts normal IPv4 addresses (regression: the old check rejected every IPv4)", () => {
  assert.equal(validIp("203.0.113.7"), "203.0.113.7");
  assert.equal(validIp(" 10.0.0.1 "), "10.0.0.1");
  assert.equal(validIp("255.255.255.255"), "255.255.255.255");
});

test("rejects values that are not IP addresses", () => {
  for (const bad of ["", "unknown", "999.1.1.1", "1.2.3", "abc.def.ghi.jkl", "1.2.3.4; DROP TABLE users", null, undefined]) {
    assert.equal(validIp(bad), null, String(bad));
  }
});

test("accepts IPv6 and unwraps IPv4-mapped IPv6", () => {
  assert.equal(validIp("2001:db8::1"), "2001:db8::1");
  assert.equal(validIp("::1"), "::1");
  assert.equal(validIp("::ffff:192.168.1.20"), "192.168.1.20");
  assert.equal(validIp("fe80::1%eth0"), "fe80::1");
});

test("takes the first address of x-forwarded-for", () => {
  assert.equal(ipFromHeaders(headers({ "x-forwarded-for": "39.40.1.2, 10.0.0.1" })), "39.40.1.2");
});

test("falls back to x-real-ip and returns null when nothing usable", () => {
  assert.equal(ipFromHeaders(headers({ "x-real-ip": "39.40.1.3" })), "39.40.1.3");
  assert.equal(ipFromHeaders(headers({ "x-forwarded-for": "garbage", "x-real-ip": "39.40.1.4" })), "39.40.1.4");
  assert.equal(ipFromHeaders(headers({})), null);
});
