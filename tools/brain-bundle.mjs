// Build brain/brain.bin: the brain's clean pages (what its private GitHub copy holds), gzipped and sealed with
// AES-256-GCM. Only the Vercel function that holds BRAIN_KEY can open it.
//   node tools/brain-bundle.mjs --brain <Brain Data folder> --keys <keys.json> [--out brain/brain.bin]
// It refuses to build unless the brain's own gates pass (scan, known secrets) and the included files are committed.
import { createCipheriv, hkdfSync, randomBytes } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { gzipSync } from "node:zlib";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), [])
);
const BRAIN = args.brain;
const KEYS = args.keys;
const OUT = args.out || "brain/brain.bin";
if (!BRAIN || !KEYS) {
  console.error("usage: node tools/brain-bundle.mjs --brain <Brain Data folder> --keys <keys.json> [--out brain/brain.bin]");
  process.exit(2);
}

const TOP = new Set(["NOW.md", "START-HERE.md", "system/STATUS.md"]);
const PREFIXES = ["wiki/", "plans/", "timeline/", "sources/", "system/docs/", "Archieve/"];
const included = (p) => p.endsWith(".md") && (TOP.has(p) || PREFIXES.some((x) => p.startsWith(x)));

function gate(label, cmd, cmdArgs) {
  const r = spawnSync(cmd, cmdArgs, { cwd: BRAIN, encoding: "utf8" });
  const last = (r.stdout || r.stderr || "").trim().split(/\r?\n/).pop();
  if (r.status !== 0) {
    console.error(`gate failed: ${label} (exit ${r.status}): ${last}`);
    process.exit(1);
  }
  console.log(`gate ok: ${label}: ${last}`);
}

gate("scan", "python", ["system/tools/brain.py", "scan"]);
gate("known secrets", "python", ["system/tools/known_secrets.py", "check", "--tracked"]);

const git = (...a) => execFileSync("git", ["-C", BRAIN, ...a], { encoding: "utf8", maxBuffer: 64 << 20 });
const files = git("ls-files", "-z").split("\0").filter(included).sort();
const dirty = git("status", "--porcelain", "--", ...PREFIXES, ...TOP).trim();
if (dirty) {
  console.error("refused: these brain files are not committed yet:\n" + dirty);
  process.exit(1);
}
const head = git("rev-parse", "--short", "HEAD").trim();

const bundle = { built: new Date().toISOString(), head, files: {} };
for (const p of files) bundle.files[p] = readFileSync(join(BRAIN, p), "utf8").replace(/^﻿/, "").replace(/\r\n/g, "\n");

const keys = JSON.parse(readFileSync(KEYS, "utf8"));
const master = Buffer.from(keys.key, "base64");
if (master.length !== 32) throw new Error("keys.json: key is not 32 bytes");
const key = Buffer.from(hkdfSync("sha256", master, Buffer.alloc(0), "fuad24k-brain/data", 32));
const MAGIC = Buffer.from("FBR1");
const iv = randomBytes(12);
const c = createCipheriv("aes-256-gcm", key, iv);
c.setAAD(MAGIC);
const plain = gzipSync(Buffer.from(JSON.stringify(bundle), "utf8"), { level: 9 });
const ct = Buffer.concat([c.update(plain), c.final()]);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.concat([MAGIC, iv, c.getAuthTag(), ct]));
console.log(`${OUT}: ${files.length} pages from brain ${head}, ${(plain.length / 1048576).toFixed(2)} MB sealed`);
