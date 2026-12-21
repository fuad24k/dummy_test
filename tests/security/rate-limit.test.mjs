// The login rate limit: per address (an IPv6 /64 is one address), and a ceiling for the whole instance.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { HERE, req, res, setCookies, testSecret } from "./helpers.mjs";

const RIGHT = "right-test-password";
process.chdir(HERE); // no brain/pass.bin here: the test hash in BRAIN_SECRET is the one in force
process.env.BRAIN_SECRET = testSecret(RIGHT);

const { bucket } = await import("../../api/_brain.js");
let n = 0;
/** A fresh login handler with empty counters (one instance after a cold start). */
const fresh = async () => (await import(`../../api/brain-login.js?instance=${++n}`)).default;
const wrong = async (login, ip) => {
  const r = res();
  await login(req({ ip, password: randomBytes(12).toString("base64url") }), r);
  return r.statusCode;
};
const right = async (login, ip) => {
  const r = res();
  await login(req({ ip, password: RIGHT }), r);
  return r;
};
// Requests started together still count one by one: the check, the scrypt test and the record run without a break.
const together = (login, ips) => Promise.all(ips.map((ip) => wrong(login, ip)));

test("bucket: IPv4 as is, IPv6 by its /64, IPv4-mapped IPv6 as IPv4", () => {
  assert.equal(bucket("198.51.100.7"), "198.51.100.7");
  assert.equal(bucket(" 198.51.100.7 "), "198.51.100.7");
  assert.equal(bucket("2001:db8:a:b::1"), "2001:db8:a:b::/64");
  assert.equal(bucket("2001:DB8:A:B:ffff:ffff:ffff:ffff"), "2001:db8:a:b::/64");
  assert.equal(bucket("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(bucket("[2001:db8:a:b::9]"), "2001:db8:a:b::/64");
  assert.equal(bucket("fe80::1%en0"), "fe80:0:0:0::/64");
  assert.equal(bucket("::ffff:203.0.113.5"), "203.0.113.5");
  assert.equal(bucket("2001:db8:a:b:0:0:198.51.100.1"), "2001:db8:a:b::/64");
  assert.equal(bucket(""), "unknown");
});

test("one address: the 9th wrong try within 15 minutes waits", async () => {
  const login = await fresh();
  const codes = await together(login, Array(8).fill("198.51.100.20"));
  assert.deepEqual(codes, Array(8).fill(401));
  assert.equal(await wrong(login, "198.51.100.20"), 429);
  assert.equal(await wrong(login, "198.51.100.21"), 401, "another address is not held up");
});

test("IPv6: rotating addresses inside one /64 does not reset the count", async () => {
  const login = await fresh();
  const ips = Array.from({ length: 8 }, (_, i) => `2001:db8:a:b::${(i + 1).toString(16)}`);
  assert.deepEqual(await together(login, ips), Array(8).fill(401));
  assert.equal(await wrong(login, "2001:db8:a:b:dead:beef:1:2"), 429);
  assert.equal(await wrong(login, "2001:db8:a:c::1"), 401, "the next /64 is another subscriber");
});

test("global: 30 wrong tries from 30 addresses make every login on the instance wait, then it lifts", async (t) => {
  const login = await fresh();
  const ips = Array.from({ length: 30 }, (_, i) => `192.0.2.${i + 1}`);
  assert.deepEqual(await together(login, ips), Array(30).fill(401));
  assert.equal(await wrong(login, "192.0.2.200"), 429, "a fresh address waits too");
  assert.equal((await right(login, "192.0.2.201")).statusCode, 429, "even the right password waits while locked");

  const later = Date.now() + 15 * 60 * 1000 + 1000;
  t.mock.method(Date, "now", () => later);
  const r = await right(login, "192.0.2.202");
  assert.equal(r.statusCode, 200, "the lock lifts after the window");
  assert.ok(setCookies(r).length > 0);
});

test("the right password opens below the limits and clears that address's count", async () => {
  const login = await fresh();
  assert.deepEqual(await together(login, Array(7).fill("198.51.100.30")), Array(7).fill(401));
  assert.equal((await right(login, "198.51.100.30")).statusCode, 200);
  assert.deepEqual(await together(login, Array(7).fill("198.51.100.30")), Array(7).fill(401), "count started again");
});
