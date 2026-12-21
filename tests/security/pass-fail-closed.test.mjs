// A brain/pass.bin that is present but cannot be opened must lock the brain every time. It must never fall back to
// the older password hash inside BRAIN_SECRET (that would quietly bring back a password Fuad had changed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { HERE, req, res, setCookies, testSecret } from "./helpers.mjs";

const OLD = "old-password-still-in-BRAIN_SECRET";
process.chdir(join(HERE, "fixtures", "unopenable-pass")); // holds brain/pass.bin in the right format, sealed by no key
process.env.BRAIN_SECRET = testSecret(OLD);

const { checkPassword } = await import("../../api/_brain.js");
const { default: login } = await import("../../api/brain-login.js");

const attempt = (pw) => {
  try {
    return checkPassword(pw);
  } catch {
    return "refused";
  }
};

test("the old password in BRAIN_SECRET is refused on every call while pass.bin cannot be opened", () => {
  const results = [attempt(OLD), attempt(OLD), attempt(OLD)];
  assert.deepEqual(results, ["refused", "refused", "refused"]);
});

test("the login answers 503 every time and never sets a session", async () => {
  for (let i = 0; i < 3; i++) {
    const r = res();
    await login(req({ password: OLD, ip: `203.0.113.${i + 1}` }), r);
    assert.equal(r.statusCode, 503, `call ${i + 1}`);
    assert.deepEqual(setCookies(r), [], `call ${i + 1} must not set a cookie`);
  }
});
