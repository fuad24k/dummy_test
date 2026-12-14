// Change the brain viewer's password without touching Vercel. The key stays; only the password hash changes.
//   node tools/brain-pass.mjs <keys.json> [--out brain/pass.bin] < password-file
// It writes the new scrypt hash into keys.json (key kept) and seals the same hash with the key into brain/pass.bin,
// which ships with the site. The server prefers the sealed hash over the one in BRAIN_SECRET, so the new password
// works as soon as the site is deployed, every open session ends, and BRAIN_SECRET never has to be copied anywhere.
// Without the key pass.bin is noise. Nothing secret is printed.
import { createCipheriv, hkdfSync, randomBytes, scryptSync } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const argv = process.argv.slice(2);
const KEYS = argv[0];
const outAt = argv.indexOf("--out");
const OUT = outAt > 0 ? argv[outAt + 1] : "brain/pass.bin";
if (!KEYS) {
  console.error("usage: node tools/brain-pass.mjs <keys.json> [--out brain/pass.bin] < password-file");
  process.exit(2);
}
const password = readFileSync(0, "utf8").replace(/\r?\n$/, "").normalize("NFC");
if (!password) {
  console.error("no password on standard input");
  process.exit(2);
}
const keys = JSON.parse(readFileSync(KEYS, "utf8"));
const master = Buffer.from(keys.key || "", "base64");
if (master.length !== 32) throw new Error("keys.json: key is not 32 bytes");

const N = 1 << 15, r = 8, p = 1;
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 32, { N, r, p, maxmem: 256 * 1024 * 1024 });
const passHash = ["scrypt", N, r, p, salt.toString("base64"), hash.toString("base64")].join("$");

const MAGIC = Buffer.from("FBP1");
const key = Buffer.from(hkdfSync("sha256", master, Buffer.alloc(0), "fuad24k-brain/pass", 32));
const iv = randomBytes(12);
const c = createCipheriv("aes-256-gcm", key, iv);
c.setAAD(MAGIC);
const ct = Buffer.concat([c.update(passHash, "utf8"), c.final()]);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.concat([MAGIC, iv, c.getAuthTag(), ct]));

keys.passHash = passHash;
keys.passMade = new Date().toISOString();
writeFileSync(KEYS, JSON.stringify(keys, null, 2) + "\n", { mode: 0o600 });
console.log(`written ${OUT} and the new hash in ${KEYS} (key kept)`);
