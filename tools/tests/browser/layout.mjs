// Every frame correct on every screen size (note 8 of round 3), measured on the page itself.
//   npm run dev
//   node tools/tests/browser/layout.mjs [device[,device...]|all] [scene-filter] [--shots out/shots/dir] [--json file]
//
// For each device in lib.mjs (phones, the fold, tablets, both ways up, and two desktops) and each of the 20 scenes:
//   no words leave the screen or touch its side, lie on an aircraft, on other words or under the bar at the top;
//   in the scenes that show the flight, every aircraft on stage is whole inside the frame;
//   the globe is whole and clear of the words beside it; pictures have loaded; the page is no wider than the screen.
// Then, per device: the bar at the top names the section one is in (at every section's first pixels), and the
// browser has logged no error, no warning and no failed request.
import path from "node:path";
import fs from "node:fs";
import { launch, open, go, shot, DEVICES, SCENES, ROOT, device } from "./lib.mjs";
import { audit, OVERLAY, FLOW, NAV } from "./audit.mjs";

const { BEAT_NAMES } = await import(path.resolve(ROOT, "src/content.ts"));

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv.splice(i, 2)[1] : undefined; };
const shots = opt("--shots"), json = opt("--json");
const [which = "all", filter = ""] = argv;
const devices = which === "all" ? DEVICES : which.split(",").map(device);
const scenes = SCENES.filter((s) => !filter || filter.split(",").some((f) => s.name.includes(f)));

/** Scenes that are close-ups or exits by design: an aircraft may leave the frame there. Everywhere else in the
 *  story every aircraft on stage is whole inside the picture. */
const MAY_LEAVE = new Set(["08-mission-build", "13-network-break", "14-network-handover"]);
const WHOLE = 0.985;
/** The labels each scene carries: their kind, how many a roomy screen (1024 x 640 or more) shows, and the fewest
 *  any screen shows. The specs show all four notes beside the lead, or one at a time under it. */
const LABELS = {
  "03-specs": ["callout", 4, 1],
  "04-formation": ["tag", 2, 1],
  "05-formation-break": ["tag", 5, 0],
  "08-mission-build": ["panel", 2, 0],
  "11-network-partners": ["zone", 5, 2],
  "12-network-industries": ["zone", 10, 3],
};

const tally = {};
const fails = [];
const check = (dev, scene, what, ok, detail) => {
  const t = (tally[what] ||= { pass: 0, fail: 0 });
  if (ok) t.pass++; else { t.fail++; fails.push(`${dev} ${scene} ${what}: ${detail}`); console.log(`FAIL ${dev} ${scene} ${what}: ${detail}`); }
};

const browser = await launch();
const results = {};
for (const d of devices) {
  const t0 = Date.now();
  const page = await open(browser, d);
  const before = fails.length;
  results[d.name] = {};
  for (const s of scenes) {
    await go(page, s);
    const a = await page.evaluate(audit, { OVERLAY, FLOW, NAV });
    results[d.name][s.name] = a;
    check(d.name, s.name, "page width", a.overflowX === 0, `${a.overflowX} px wider than the screen`);
    check(d.name, s.name, "words cut", a.cut.length === 0, a.cut.join("; "));
    check(d.name, s.name, "words on aircraft", a.overJet.length === 0, a.overJet.join("; "));
    check(d.name, s.name, "words on words", a.overText.length === 0, a.overText.join("; "));
    check(d.name, s.name, "words under the bar", a.underNav.length === 0, a.underNav.join("; "));
    check(d.name, s.name, "page words through the bar", a.underBar.length === 0, a.underBar.join("; "));
    check(d.name, s.name, "pictures loaded", a.images.length === 0, a.images.join("; "));
    if (s.id && s.id !== "reach" && !MAY_LEAVE.has(s.name)) {
      const out = a.jets.map((j, i) => (j && j.inside < WHOLE ? `aircraft ${i} ${(j.inside * 100).toFixed(0)}% inside (box ${j.box.join(",")})` : null)).filter(Boolean);
      check(d.name, s.name, "aircraft whole", out.length === 0, out.join("; "));
    }
    if (s.id === "reach") {
      check(d.name, s.name, "globe whole", !!a.globe && a.globe.spill <= 0, a.globe ? `${a.globe.spill} px outside its frame (radius ${a.globe.rad}, centre ${a.globe.cx},${a.globe.cy})` : "no globe on screen");
      check(d.name, s.name, "globe clear of words", !!a.globe && a.globe.words.length === 0, a.globe ? a.globe.words.join("; ") : "no globe on screen");
      check(d.name, s.name, "globe large enough", !!a.globe && a.globe.rad * 2 >= Math.min(a.w, a.h) * 0.42, a.globe ? `${a.globe.rad * 2} px across on a ${a.w} x ${a.h} screen` : "no globe on screen");
    }
    if (s.name === "20-contact-footer") {
      check(d.name, s.name, "footer aircraft whole", !!a.footerJet && a.footerJet.cut === 0, a.footerJet ? `${a.footerJet.cut} px of it outside its frame or under the bar (box ${a.footerJet.box.join(",")})` : "no aircraft in the footer");
    }
    // A label that finds no free place is left out. On a screen with room for all of them, none may be missing.
    if (LABELS[s.name]) {
      const [kind, roomy, tight] = LABELS[s.name];
      const big = d.w >= 1024 && d.h >= 640;
      const want = kind === "callout" ? (a.shown.callout > 1 ? roomy : tight) : big ? roomy : tight;
      check(d.name, s.name, "labels present", a.shown[kind] >= want, `${a.shown[kind]} of ${want} ${kind} labels on screen`);
    }
    if (shots) await shot(page, path.join(ROOT, shots, d.name, `${s.name}.png`));
  }
  // the bar names the section one is in: checked a few pixels into every section, against the page as it is laid
  // out now (a section list measured before the fonts and pictures arrived names the wrong one)
  if (!filter) {
    const sections = await page.evaluate(() => Array.from(document.querySelectorAll("[data-chapter]")).map((el) => ({ id: el.dataset.chapter, name: el.dataset.name })));
    for (const sec of sections) {
      await page.evaluate((id) => {
        const el = document.querySelector(`[data-chapter="${id}"]`);
        window.scrollTo(0, Math.min(el.getBoundingClientRect().top + scrollY + 3, document.documentElement.scrollHeight - innerHeight));
      }, sec.id);
      await page.waitForTimeout(700);
      const got = await page.evaluate(() => ({ label: document.querySelector("#chapter-name").textContent, bottom: Math.round(document.documentElement.scrollHeight - innerHeight - scrollY) }));
      const want = (BEAT_NAMES[sec.id]?.[0] ?? sec.name);
      // the last section can be shorter than the screen: the page ends before its top reaches the top
      if (got.bottom <= 0 && sec.id === "footer") continue;
      check(d.name, `section ${sec.id}`, "bar names the section", got.label.toLowerCase() === want.toLowerCase(), `the bar says "${got.label}", the section is "${want}"`);
    }
  }
  // the headings of the flowing sections, each scrolled to where its first line lies under the bar's name: the bar
  // stands on a ground of its own there, so the two are never read through each other
  if (!filter) {
    for (const sel of ["#bench .section-title", "#ecosystem .section-title", ".cta-copy h2"]) {
      await page.evaluate((sel) => {
        const r = document.createRange();
        r.selectNodeContents(document.querySelector(sel));
        const line = r.getClientRects()[0], bar = document.querySelector("#nav .brand").getBoundingClientRect();
        window.scrollTo(0, scrollY + (line.top + line.bottom) / 2 - (bar.top + bar.bottom) / 2);
      }, sel);
      await page.waitForTimeout(900);
      const a = await page.evaluate(audit, { OVERLAY, FLOW, NAV });
      // the two section titles start at the page's left margin, under the name in the bar, on every screen
      if (sel.endsWith(".section-title")) check(d.name, `${sel} at the bar`, "page words through the bar", a.barWords.length > 0 && a.underBar.length === 0, a.barWords.length ? a.underBar.join("; ") : "the heading did not come under the bar's words: the check measured nothing");
      else check(d.name, `${sel} at the bar`, "page words through the bar", a.underBar.length === 0, a.underBar.join("; "));
    }
  }
  const noise = [...page.errors, ...page.warnings, ...page.failed];
  check(d.name, "session", "browser log clean", noise.length === 0, `${noise.length} entries: ${[...new Set(noise)].slice(0, 6).join(" | ")}`);
  await page.context().close();
  console.log(`${d.name}: ${scenes.length} scenes, ${fails.length - before} failed checks, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
await browser.close();
if (json) { fs.mkdirSync(path.dirname(path.resolve(ROOT, json)), { recursive: true }); fs.writeFileSync(path.resolve(ROOT, json), JSON.stringify(results)); }

let pass = 0, fail = 0;
for (const [what, t] of Object.entries(tally)) { pass += t.pass; fail += t.fail; console.log(`  ${what}: ${t.pass} passed, ${t.fail} failed`); }
console.log(`layout: ${devices.length} devices x ${scenes.length} scenes, ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
