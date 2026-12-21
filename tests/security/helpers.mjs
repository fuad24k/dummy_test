// Shared by the security tests. Nothing here is a real secret: every key and password is made up for the test run.
import { randomBytes, scryptSync } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, "..", "..");
export const HOST = "www.fuad24k.com";
export const ORIGIN = `https://${HOST}`;

/** A BRAIN_SECRET value for the test: a random key and a cheap scrypt hash (N=1024) of `password`. */
export function testSecret(password) {
  const N = 1024, r = 8, p = 1;
  const salt = randomBytes(16);
  const hash = scryptSync(password.normalize("NFC"), salt, 32, { N, r, p });
  return `${randomBytes(32).toString("base64")} ${["scrypt", N, r, p, salt.toString("base64"), hash.toString("base64")].join("$")}`;
}

/** A Vercel-style request. */
export function req({ method = "POST", ip = "198.51.100.1", password, origin = ORIGIN, headers = {} } = {}) {
  const h = { host: HOST, "content-type": "application/json", "x-real-ip": ip, "x-forwarded-for": ip, ...headers };
  if (origin !== null) h.origin = origin;
  return { method, headers: h, body: password === undefined ? undefined : { password }, query: {} };
}

/** A Vercel-style response that records what the handler did. */
export function res() {
  return {
    statusCode: 0,
    headers: {},
    body: undefined,
    setHeader(k, v) {
      this.headers[k.toLowerCase()] = v;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  };
}

/** Set-Cookie as an array, whether the handler set one value or several. */
export const setCookies = (r) => [].concat(r.headers["set-cookie"] || []);
