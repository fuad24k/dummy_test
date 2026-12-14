// Shared by the brain endpoints. Files whose name starts with "_" are not routes.
//
// One secret lives only in the Vercel project's environment, never in this repo:
//   BRAIN_SECRET = "<key> <passHash>"
//     key       32 random bytes (base64). Unlocks brain/brain.bin and signs the session cookie.
//     passHash  scrypt$N$r$p$salt$hash of the password. Changing it ends every open session.
// brain/brain.bin is AES-256-GCM ciphertext; without the key it is noise.
import { createDecipheriv, createHmac, hkdfSync, scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

const COOKIE = "fb_session";
const DAYS = 7;
const MAGIC = Buffer.from("FBR1");

function secret() {
  const [key = "", passHash = ""] = (process.env.BRAIN_SECRET || "").trim().split(/\s+/);
  return { key, passHash };
}

// The password hash. brain/pass.bin (made by tools/brain-pass.mjs) holds the current one, sealed with the key, so the
// password can change with a deploy alone; the hash inside BRAIN_SECRET is used only when that file is absent.
const PASS_MAGIC = Buffer.from("FBP1");
let sealedHash = null;
function passHash() {
  if (sealedHash === null) {
    sealedHash = "";
    let buf = null;
    try {
      buf = readFileSync(join(process.cwd(), "brain", "pass.bin"));
    } catch {
      buf = null;
    }
    if (buf) {
      if (!buf.subarray(0, 4).equals(PASS_MAGIC)) throw new Error("pass.bin: wrong format");
      const d = createDecipheriv("aes-256-gcm", subkey("fuad24k-brain/pass"), buf.subarray(4, 16));
      d.setAAD(PASS_MAGIC);
      d.setAuthTag(buf.subarray(16, 32));
      sealedHash = Buffer.concat([d.update(buf.subarray(32)), d.final()]).toString("utf8");
    }
  }
  return sealedHash || secret().passHash;
}

function master() {
  const key = Buffer.from(secret().key, "base64");
  if (key.length !== 32) throw new Error("brain is not configured");
  return key;
}

function subkey(label) {
  return Buffer.from(hkdfSync("sha256", master(), Buffer.alloc(0), label, 32));
}

function sessionKey() {
  return createHmac("sha256", subkey("fuad24k-brain/session")).update(passHash()).digest();
}

export function checkPassword(pw) {
  const [alg, N, r, p, salt, hash] = passHash().split("$");
  if (alg !== "scrypt" || !hash || typeof pw !== "string" || pw.length === 0 || pw.length > 256) return false;
  const want = Buffer.from(hash, "base64");
  const got = scryptSync(pw.normalize("NFC"), Buffer.from(salt, "base64"), want.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
    maxmem: 256 * 1024 * 1024,
  });
  return got.length === want.length && timingSafeEqual(got, want);
}

export function sessionCookie() {
  const exp = Math.floor(Date.now() / 1000) + DAYS * 86400;
  const mac = createHmac("sha256", sessionKey()).update(String(exp)).digest("base64url");
  return `${COOKIE}=${exp}.${mac}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DAYS * 86400}`;
}

export function clearCookie() {
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

export function signedIn(req) {
  const header = req.headers.cookie || "";
  const m = header.match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([A-Za-z0-9_-]+)`));
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(exp > Date.now() / 1000)) return false;
  try {
    const want = createHmac("sha256", sessionKey()).update(m[1]).digest();
    const got = Buffer.from(m[2], "base64url");
    return got.length === want.length && timingSafeEqual(got, want);
  } catch {
    return false;
  }
}

/** Same-site requests only: a page on another site cannot drive these endpoints. */
export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return req.headers["sec-fetch-site"] ? req.headers["sec-fetch-site"] === "same-origin" : true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

export function noStore(res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
}

let cached = null;

/** The decrypted brain: { built, files: { path: text } }. Read once per instance. */
export function brain() {
  if (cached) return cached;
  const buf = readFileSync(join(process.cwd(), "brain", "brain.bin"));
  if (!buf.subarray(0, 4).equals(MAGIC)) throw new Error("brain.bin: wrong format");
  const iv = buf.subarray(4, 16);
  const tag = buf.subarray(16, 32);
  const d = createDecipheriv("aes-256-gcm", subkey("fuad24k-brain/data"), iv);
  d.setAAD(MAGIC);
  d.setAuthTag(tag);
  const plain = Buffer.concat([d.update(buf.subarray(32)), d.final()]);
  cached = JSON.parse(gunzipSync(plain).toString("utf8"));
  return cached;
}
