// Makes the pictures on the six ecosystem cards.
//   npm run dev                                   (the scenes are drawn by a page of the dev server)
//   node tools/build-cards.mjs [--preview out/tmp/cards] [--only papers,events]
//
// In:  tools/cards/scenes.js, six small still lifes built in three.js (nothing photographed, bought or copied)
// Out: public/images/cards/<card>-tall-440.webp, -tall-880.webp   for a card that is taller than wide
//      public/images/cards/<card>-wide-820.webp, -wide-1640.webp  for a card that is wider than tall
//
// Each picture is drawn at twice its largest size and scaled down, so edges are clean. The drawing is seeded:
// the same scenes give the same pictures. tools/tests/cards.test.mjs holds the files to their sizes and palette.
//
// Playwright and sharp are not dependencies of the site: see tools/tests/browser/lib.mjs and build-portrait.mjs.
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DIR = path.join(ROOT, "public", "images", "cards");
/** The cards in the order the page shows them (src/content.ts names the same files). */
export const NAMES = ["papers", "events", "goodies", "partners", "ventures", "stars"];
/** Two shapes of each picture. `centre` is where the subject sits across it: a wide card has its words on the left. */
export const SHAPES = {
  tall: { w: 880, h: 1000, widths: [440, 880], centre: 0.5 },
  wide: { w: 1640, h: 920, widths: [820, 1640], centre: 0.6 },
};
export const outFile = (name, shape, width) => path.join(DIR, `${name}-${shape}-${width}.webp`);

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (flag) => { const i = process.argv.indexOf(flag); return i > 0 ? process.argv[i + 1] : undefined; };
  const preview = arg("--preview");
  const only = arg("--only")?.split(",") ?? NAMES;
  const unknown = only.filter((n) => !NAMES.includes(n));
  if (unknown.length) { console.error(`no such card: ${unknown.join(", ")} (cards: ${NAMES.join(", ")})`); process.exit(2); }
  const { launch, BASE } = await import("./tests/browser/lib.mjs");
  const out = preview ? path.resolve(ROOT, preview) : DIR;
  fs.mkdirSync(out, { recursive: true });
  const browser = await launch();
  let made = 0, bytes = 0;
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.goto(new URL("tools/cards/cards.html", BASE).href, { waitUntil: "load" });
    await page.waitForFunction(() => document.documentElement.dataset.ready === "1", null, { timeout: 60000 });
    for (const name of only) {
      for (const [shape, s] of Object.entries(SHAPES)) {
        const url = await page.evaluate(([n, w, h, c]) => window.renderCard(n, w, h, c), [name, s.w * 2, s.h * 2, s.centre]);
        const png = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
        if (preview) {
          const file = path.join(out, `${name}-${shape}.png`);
          await sharp(png).resize({ width: s.w, kernel: "lanczos3" }).png().toFile(file);
          console.log(`preview: ${path.relative(ROOT, file)}`);
          made++;
          continue;
        }
        for (const width of s.widths) {
          const file = outFile(name, shape, width);
          const info = await sharp(png).resize({ width, kernel: "lanczos3" }).webp({ quality: 84, effort: 6, smartSubsample: true }).toFile(file);
          console.log(`${path.relative(ROOT, file)}: ${info.width} x ${info.height}, ${(info.size / 1024).toFixed(1)} KB`);
          made++; bytes += info.size;
        }
      }
    }
    if (errors.length) { console.error(`the page reported errors:\n  ${errors.join("\n  ")}`); process.exitCode = 1; }
  } finally {
    await browser.close();
  }
  console.log(`cards: ${made} ${preview ? "previews" : "files"} written${preview ? "" : `, ${(bytes / 1024).toFixed(0)} KB in all`}`);
}
