// Every path Vercel answers with the brain viewer must carry the brain's security headers.
// Vercel compiles a header "source" with path-to-regexp (strict, case-sensitive, anchored). This test reads that
// grammar for the only forms vercel.json uses (plain text and "(.*)") and refuses anything else rather than guess.
// Checked against Vercel's own router (@vercel/routing-utils getTransformedRoutes) on 21 Dec 2026: same answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./helpers.mjs";

const cfg = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8"));

function compile(source) {
  if (/[:{}*+?()]/.test(source.replace(/\(\.\*\)/g, ""))) throw new Error(`source form not understood: ${source}`);
  const parts = source.split("(.*)").map((s) => s.replace(/[.\\^$|[\]]/g, "\\$&"));
  return new RegExp(`^${parts.join("(.*)")}$`);
}

function headersFor(path) {
  const got = {};
  for (const rule of cfg.headers || []) if (compile(rule.source).test(path)) for (const h of rule.headers) got[h.key.toLowerCase()] = h.value;
  return got;
}

// Paths that serve dist/brain.html on Vercel (the rewrite, the file, and the trailing-slash forms seen live).
const VIEWER = ["/brain", "/brain/", "/brain.html", "/brain.html/"];

test("every viewer path gets CSP with frame-ancestors none, X-Frame-Options, no-store, noindex and no-referrer", () => {
  for (const p of VIEWER) {
    const h = headersFor(p);
    assert.match(h["content-security-policy"] || "", /frame-ancestors 'none'/, p);
    assert.match(h["content-security-policy"] || "", /script-src 'self'(;|$)/, p);
    assert.match(h["content-security-policy"] || "", /object-src 'none'/, p);
    assert.match(h["content-security-policy"] || "", /base-uri 'none'/, p);
    assert.equal(h["x-frame-options"], "DENY", p);
    assert.match(h["cache-control"] || "", /no-store/, p);
    assert.match(h["x-robots-tag"] || "", /noindex/, p);
    assert.equal(h["referrer-policy"], "no-referrer", p);
  }
});

test("the brain rules do not spill onto the main site", () => {
  for (const p of ["/", "/index.html", "/credits.html"]) assert.equal(headersFor(p)["content-security-policy"], undefined, p);
});

test("the brain functions bundle only the sealed files", () => {
  assert.equal(cfg.functions["api/brain.js"].includeFiles, "brain/*.bin");
  assert.equal(cfg.functions["api/brain-login.js"].includeFiles, "brain/pass.bin");
  const dests = (cfg.rewrites || []).filter((r) => /brain/.test(r.source)).map((r) => r.destination);
  assert.deepEqual(dests, ["/brain.html"], "no rewrite sends a brain path anywhere else");
});
