// Shared helpers for the on-screen checks: launch Chromium on the real GPU, open the site at a device size, jump to
// a scene by scroll, take screenshots.
//
// Playwright is not a dependency of the site. Install it once into the ignored scratch folder:
//   npm install --prefix out/tmp playwright
// and start the site (npm run dev) before running a check. SITE overrides the address, CHROME the browser binary.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const BASE = process.env.SITE || "http://127.0.0.1:5180/";

let chromium;
try {
  ({ chromium } = createRequire(path.join(ROOT, "out", "tmp", "package.json"))("playwright"));
} catch {
  console.error("Playwright is missing. Install it into the scratch folder first:\n  npm install --prefix out/tmp playwright");
  process.exit(2);
}

/** The newest Chromium in Playwright's cache, whatever revision this Playwright expects. */
function cachedChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), "Library", "Caches", "ms-playwright");
  if (!fs.existsSync(cache)) return undefined;
  const revs = fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  for (const rev of revs) {
    for (const rel of [
      ["chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"],
      ["chrome-mac", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"],
      ["chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"],
      ["chrome-linux", "chrome"],
    ]) {
      const p = path.join(cache, rev, ...rel);
      if (fs.existsSync(p)) return p;
    }
  }
  return undefined;
}

export async function launch(extra = []) {
  return chromium.launch({
    headless: true,
    executablePath: cachedChrome(),
    args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-webgl", "--hide-scrollbars", ...extra],
  });
}

const PHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const PAD_UA = PHONE_UA.replace("iPhone; CPU iPhone OS", "iPad; CPU OS");
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

/** Every screen the site is checked on. `touch` devices emulate a coarse pointer, so the site's touch rules apply. */
export const DEVICES = [
  { name: "iphone-390x844", w: 390, h: 844, dpr: 3, touch: true, ua: PHONE_UA },
  { name: "iphone-430x932", w: 430, h: 932, dpr: 3, touch: true, ua: PHONE_UA },
  { name: "pixel-412x915", w: 412, h: 915, dpr: 2.625, touch: true, ua: ANDROID_UA },
  { name: "small-360x780", w: 360, h: 780, dpr: 3, touch: true, ua: ANDROID_UA },
  { name: "small-320x640", w: 320, h: 640, dpr: 2, touch: true, ua: ANDROID_UA },
  { name: "fold-outer-344x882", w: 344, h: 882, dpr: 3, touch: true, ua: ANDROID_UA },
  { name: "fold-inner-673x841", w: 673, h: 841, dpr: 2.625, touch: true, ua: ANDROID_UA },
  { name: "iphone-land-844x390", w: 844, h: 390, dpr: 3, touch: true, ua: PHONE_UA },
  { name: "iphone-land-932x430", w: 932, h: 430, dpr: 3, touch: true, ua: PHONE_UA },
  { name: "pixel-land-915x412", w: 915, h: 412, dpr: 2.625, touch: true, ua: ANDROID_UA },
  { name: "small-land-780x360", w: 780, h: 360, dpr: 3, touch: true, ua: ANDROID_UA },
  { name: "small-land-640x320", w: 640, h: 320, dpr: 2, touch: true, ua: ANDROID_UA },
  { name: "fold-outer-land-882x344", w: 882, h: 344, dpr: 3, touch: true, ua: ANDROID_UA },
  { name: "fold-inner-land-841x673", w: 841, h: 673, dpr: 2.625, touch: true, ua: ANDROID_UA },
  { name: "tablet-768x1024", w: 768, h: 1024, dpr: 2, touch: true, ua: PAD_UA },
  { name: "tablet-820x1180", w: 820, h: 1180, dpr: 2, touch: true, ua: PAD_UA },
  { name: "tablet-1024x1366", w: 1024, h: 1366, dpr: 2, touch: true, ua: PAD_UA },
  { name: "tablet-land-1024x768", w: 1024, h: 768, dpr: 2, touch: true, ua: PAD_UA },
  { name: "tablet-land-1180x820", w: 1180, h: 820, dpr: 2, touch: true, ua: PAD_UA },
  { name: "tablet-land-1366x1024", w: 1366, h: 1024, dpr: 2, touch: true, ua: PAD_UA },
  { name: "desktop-1280x800", w: 1280, h: 800, dpr: 1, touch: false },
  { name: "desktop-1920x1080", w: 1920, h: 1080, dpr: 1, touch: false },
];
export const device = (name) => {
  const d = DEVICES.find((x) => x.name === name || x.name.startsWith(name));
  if (!d) throw new Error(`no device ${name}`);
  return d;
};

/** Scenes: a pinned chapter at a local progress t, or a flow section by selector. */
export const SCENES = [
  { name: "01-hero", id: "hero", t: 0 },
  { name: "02-hero-turn", id: "hero", t: 0.5 },
  { name: "03-specs", id: "specs", t: 0.7 },
  { name: "04-formation", id: "formation", t: 0.45 },
  { name: "05-formation-break", id: "formation", t: 0.75 },
  { name: "06-mission-requirements", id: "mission", t: 0.11 },
  { name: "07-mission-architect", id: "mission", t: 0.28 },
  { name: "08-mission-build", id: "mission", t: 0.48 },
  { name: "09-mission-prove", id: "mission", t: 0.67 },
  { name: "10-mission-governance", id: "mission", t: 0.9 },
  { name: "11-network-partners", id: "network", t: 0.3 },
  { name: "12-network-industries", id: "network", t: 0.72 },
  // past 1 the pinned frame is leaving and the bench is coming up over the scene
  { name: "13-network-break", id: "network", t: 0.92 },
  { name: "14-network-handover", id: "network", t: 1.1 },
  { name: "15-bench", sel: "#bench", at: 0 },
  { name: "16-ecosystem", sel: "#ecosystem", at: 0 },
  { name: "17-ecosystem-cards", sel: "#cards", at: 0, pad: 70 },
  { name: "18-reach", id: "reach", t: 0.5 },
  { name: "19-contact-cta", sel: "#contact", at: 0 },
  { name: "20-contact-footer", sel: "#footer", at: 0 },
];
export const scene = (name) => {
  const s = SCENES.find((x) => x.name === name || x.name.includes(name));
  if (!s) throw new Error(`no scene ${name}`);
  return s;
};

export async function open(browser, d, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width: d.w, height: d.h },
    deviceScaleFactor: opts.dpr ?? d.dpr ?? 1,
    hasTouch: !!d.touch,
    isMobile: !!d.touch,
    userAgent: d.ua,
    reducedMotion: opts.reducedMotion ?? "no-preference",
  });
  const page = await ctx.newPage();
  // everything the browser complains about from the first request on: errors, warnings, requests that fail
  const errors = [], warnings = [], failed = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); else if (m.type() === "warning") warnings.push(`warning: ${m.text()}`); });
  page.on("requestfailed", (r) => failed.push(`request failed: ${r.url()} (${r.failure()?.errorText ?? "no reason given"})`));
  page.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()}: ${r.url()}`); });
  // The dev server reloads the page once when a source file changed since it last served it; the requests of the
  // load it cut short are reported as aborted. Only the load that stays counts.
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) errors.length = warnings.length = failed.length = 0; });
  page.errors = errors;
  page.warnings = warnings;
  page.failed = failed;
  await page.goto(opts.url ?? BASE, { waitUntil: "load" });
  await page.waitForSelector("#boot.done", { timeout: 90000, state: "attached" });
  await page.waitForTimeout(1400); // the boot curtain's own fade
  return page;
}

/** Scroll so a pinned chapter sits at local progress t (0..1), or a flow section's top sits `pad` px under the top. */
export async function go(page, s, settle = 1500) {
  const y = await page.evaluate((s) => {
    const vh = document.querySelector("#stage").clientHeight || innerHeight;
    let y;
    if (s.id) {
      const el = document.querySelector(`[data-chapter="${s.id}"]`);
      const top = el.getBoundingClientRect().top + scrollY;
      y = top + s.t * Math.max(el.offsetHeight - vh, 1);
    } else {
      const el = document.querySelector(s.sel);
      y = el.getBoundingClientRect().top + scrollY - (s.pad || 0) + (s.at || 0) * el.offsetHeight;
    }
    y = Math.max(0, Math.min(y, document.documentElement.scrollHeight - innerHeight));
    window.scrollTo(0, y);
    return y;
  }, s);
  await page.waitForTimeout(settle);
  return y;
}

export function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

export async function shot(page, file, clip) {
  ensureDir(path.dirname(file));
  await page.screenshot({ path: file, clip, animations: "allow", caret: "hide" });
}

/** A tiny check recorder: `check(name, ok, detail)` prints one line; `done()` prints the count and sets the exit code. */
export function recorder(title) {
  let pass = 0, fail = 0;
  return {
    check(name, ok, detail = "") {
      if (ok) pass++; else fail++;
      console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`);
      return ok;
    },
    done() {
      console.log(`${title}: ${pass} passed, ${fail} failed`);
      if (fail) process.exitCode = 1;
      return fail === 0;
    },
  };
}
