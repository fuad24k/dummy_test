// Make the brain viewer's two secrets. The password comes on standard input and is never printed or stored;
// only its scrypt hash is kept.
//   node tools/brain-keys.mjs <keys.json> [--force] < password-file
// keys.json gets { key, passHash, made }. Keep it outside this repo (the brain's vault). The Vercel project's
// environment gets one variable, BRAIN_SECRET = "<key> <passHash>" (one space between).
import { randomBytes, scryptSync } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const [out, flag] = process.argv.slice(2);
if (!out) {
  console.error("usage: node tools/brain-keys.mjs <keys.json> [--force] < password-file");
  process.exit(2);
}
if (existsSync(out) && flag !== "--force") {
  console.error(`${out} exists; pass --force to replace it (this ends every open session and needs a new bundle)`);
  process.exit(2);
}
const password = readFileSync(0, "utf8").replace(/\r?\n$/, "").normalize("NFC");
if (!password) {
  console.error("no password on standard input");
  process.exit(2);
}
const N = 1 << 15, r = 8, p = 1;
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 32, { N, r, p, maxmem: 256 * 1024 * 1024 });
const keys = {
  key: randomBytes(32).toString("base64"),
  passHash: ["scrypt", N, r, p, salt.toString("base64"), hash.toString("base64")].join("$"),
  made: new Date().toISOString(),
};
writeFileSync(out, JSON.stringify(keys, null, 2) + "\n", { mode: 0o600 });
console.log(`written ${out}`);
