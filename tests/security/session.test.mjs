// The session cookie, its checks, logout, and the same-origin and method rules of both brain endpoints.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, hkdfSync, randomBytes } from "node:crypto";
import { HERE, ORIGIN, req, res, setCookies, testSecret } from "./helpers.mjs";

const RIGHT = "right-test-password";
process.chdir(HERE); // no brain/ here: the test hash is in force and there is no bundle to open
process.env.BRAIN_SECRET = testSecret(RIGHT);

const { signedIn } = await import("../../api/_brain.js");
const { default: login } = await import("../../api/brain-login.js");
const { default: brainApi } = await import("../../api/brain.js");

async function signIn(ip = "198.51.100.50") {
  const r = res();
  await login(req({ ip, password: RIGHT }), r);
  assert.equal(r.statusCode, 200);
  return setCookies(r);
}
const session = (cookies) => cookies.find((c) => /^fb_brain=\d+\./.test(c));
const pair = (setCookie) => setCookie.split(";")[0];
const withCookie = (cookie) => ({ headers: { cookie } });

test("the session cookie goes to the brain API only, HttpOnly, Secure, SameSite=Strict, 7 days", async () => {
  const c = session(await signIn());
  assert.ok(c, "a fb_brain session cookie is set");
  const attrs = c.split(/;\s*/).slice(1);
  assert.ok(attrs.includes("Path=/api/brain"), c);
  assert.ok(attrs.includes("HttpOnly"), c);
  assert.ok(attrs.includes("Secure"), c);
  assert.ok(attrs.includes("SameSite=Strict"), c);
  assert.ok(attrs.includes(`Max-Age=${7 * 86400}`), c);
  assert.ok(!attrs.some((a) => /^Domain=/i.test(a)), "host-only");
});

test("a login also ends any old site-wide cookie", async () => {
  const cookies = await signIn();
  assert.ok(cookies.some((c) => /^fb_session=;/.test(c) && /Path=\/;/.test(c) && /Max-Age=0/.test(c)), cookies.join(" | "));
});

test("signedIn accepts the issued cookie and refuses tampered, expired, foreign-key and old-name cookies", async (t) => {
  const good = pair(session(await signIn()));
  assert.equal(signedIn(withCookie(good)), true);
  assert.equal(signedIn(withCookie(`other=1; ${good}`)), true);

  const [name, value] = good.split("=");
  const [exp, mac] = value.split(".");
  const flipped = (mac[0] === "A" ? "B" : "A") + mac.slice(1);
  assert.equal(signedIn(withCookie(`${name}=${exp}.${flipped}`)), false, "tampered MAC");
  assert.equal(signedIn(withCookie(`${name}=${Number(exp) + 1}.${mac}`)), false, "moved expiry");
  assert.equal(signedIn(withCookie(`fb_session=${exp}.${mac}`)), false, "old cookie name is not read");
  assert.equal(signedIn(withCookie(`${name}=9999999999.${"A".repeat(43)}`)), false, "forged");

  // A MAC made with another key.
  const key = Buffer.from(hkdfSync("sha256", randomBytes(32), Buffer.alloc(0), "fuad24k-brain/session", 32));
  const foreign = createHmac("sha256", key).update(exp).digest("base64url");
  assert.equal(signedIn(withCookie(`${name}=${exp}.${foreign}`)), false, "foreign key");

  // Expired: issued eight days ago.
  const realNow = Date.now();
  t.mock.method(Date, "now", () => realNow - 8 * 86400 * 1000);
  const old = pair(session(await signIn("198.51.100.51")));
  t.mock.restoreAll();
  assert.equal(signedIn(withCookie(old)), false, "expired");
});

test("logout clears the brain cookie and the old site-wide one", async () => {
  const r = res();
  await login(req({ method: "DELETE" }), r);
  assert.equal(r.statusCode, 200);
  const cookies = setCookies(r);
  assert.ok(cookies.some((c) => /^fb_brain=;/.test(c) && /Path=\/api\/brain;/.test(c) && /Max-Age=0/.test(c)), cookies.join(" | "));
  assert.ok(cookies.some((c) => /^fb_session=;/.test(c) && /Path=\/;/.test(c) && /Max-Age=0/.test(c)), cookies.join(" | "));
});

test("cross-site requests are refused before any password check", async () => {
  for (const [label, r0] of [
    ["other Origin", req({ password: RIGHT, origin: "https://evil.example" })],
    ["Origin null", req({ password: RIGHT, origin: "null" })],
    ["look-alike host", req({ password: RIGHT, origin: "https://www.fuad24k.com.evil.example" })],
    ["no Origin, cross-site fetch", req({ password: RIGHT, origin: null, headers: { "sec-fetch-site": "cross-site" } })],
    ["logout from another site", req({ method: "DELETE", origin: "https://evil.example" })],
  ]) {
    const r = res();
    await login(r0, r);
    assert.equal(r.statusCode, 403, label);
    assert.deepEqual(setCookies(r), [], label);
  }
  const r = res();
  await login(req({ password: RIGHT, origin: ORIGIN }), r);
  assert.equal(r.statusCode, 200, "same origin works");
});

test("methods: login takes POST and DELETE, the brain API takes GET", async () => {
  for (const method of ["GET", "PUT", "PATCH", "OPTIONS"]) {
    const r = res();
    await login(req({ method }), r);
    assert.equal(r.statusCode, 405, `login ${method}`);
  }
  for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) {
    const r = res();
    brainApi({ method, headers: {}, query: { i: "1" } }, r);
    assert.equal(r.statusCode, 405, `brain ${method}`);
  }
});

test("the brain API refuses every request without a valid session, and every answer is no-store and noindex", async () => {
  for (const cookie of [undefined, "fb_brain=9999999999.AAAA", "fb_session=1.x"]) {
    const r = res();
    brainApi({ method: "GET", headers: cookie ? { cookie } : {}, query: { i: "1" } }, r);
    assert.equal(r.statusCode, 401, String(cookie));
    assert.match(r.headers["cache-control"], /no-store/);
    assert.match(r.headers["x-robots-tag"], /noindex/);
    assert.equal(r.headers["access-control-allow-origin"], undefined);
  }
  // With a valid session the request gets past the check (503 here: this folder holds no bundle).
  const good = pair(session(await signIn("198.51.100.52")));
  const r = res();
  brainApi({ method: "GET", headers: { cookie: good }, query: { i: "1" } }, r);
  assert.equal(r.statusCode, 503);
});
