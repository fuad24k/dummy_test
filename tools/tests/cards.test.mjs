// The pictures on the six ecosystem cards (no browser).
//   node --test tools/tests/
// Note 6 of round 3: a picture made for each card's own subject, in the site's palette, with the card's words
// readable on it. The pictures are drawn by tools/build-cards.mjs; this file holds what it wrote to the page.
import { pathToFileURL } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ROOT, DIR, NAMES, SHAPES, outFile } from "../build-cards.mjs";

const { CARDS } = await import(pathToFileURL(path.resolve(ROOT, "src/content.ts")).href);
const css = fs.readFileSync(path.join(ROOT, "src", "style.css"), "utf8");
const main = fs.readFileSync(path.join(ROOT, "src", "main.ts"), "utf8");

/** Every file the page can ask for: card, shape, width. */
const FILES = NAMES.flatMap((name) => Object.entries(SHAPES).flatMap(([shape, s]) => s.widths.map((width) => ({ name, shape, width, height: Math.round((width * s.h) / s.w), file: outFile(name, shape, width) }))));
const missing = FILES.filter((f) => !fs.existsSync(f.file));
const pixels = async (file) => {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
};
const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
/** Relative luminance, as the contrast rule of WCAG 2 defines it. */
const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** The card's own veil, read from the stylesheet: clear down to `from` of the card's height, then the page's ink
 *  coming in to `alpha` at the bottom edge. */
const veil = (() => {
  const m = /\.card::after\s*\{[^}]*linear-gradient\(180deg,\s*transparent\s+([\d.]+)%,\s*rgba\(10,\s*10,\s*11,\s*([\d.]+)\)\)/.exec(css);
  assert.ok(m, "the card's veil is no longer the gradient this test knows (.card::after in src/style.css)");
  return { from: Number(m[1]) / 100, alpha: Number(m[2]) };
})();
const INK = [10, 10, 11];
/** A pixel of the picture as the card shows it at height y (0 top, 1 bottom). */
const veiled = (c, y) => {
  const a = veil.alpha * Math.max(0, (y - veil.from) / (1 - veil.from));
  return c.map((v, k) => v * (1 - a) + INK[k] * a);
};
/** Where the card's words lie on its picture: title and text sit at the bottom left, inside the card's padding. */
const WORDS = { tall: { x: [0.06, 0.94], y: [0.64, 0.95] }, wide: { x: [0.03, 0.58], y: [0.68, 0.95] } };
/** The text's own colours: the title is the page's paper white, the lines under it are that white at 62%. */
const PAPER = [244, 244, 242];
const DIM = 0.62;

test("every card names its own picture, and every size of it is on disk", () => {
  assert.deepEqual(CARDS.map((c) => c.img), NAMES, "src/content.ts and tools/build-cards.mjs name different pictures");
  assert.equal(missing.length, 0, `missing: ${missing.map((f) => path.relative(ROOT, f.file)).join(", ")} (run node tools/build-cards.mjs)`);
  const extra = fs.readdirSync(DIR).filter((f) => !FILES.some((x) => path.basename(x.file) === f));
  assert.deepEqual(extra, [], "files in public/images/cards that no card uses");
});

test("the files are sized for the web", { skip: missing.length > 0 }, async () => {
  const budget = { "tall-440": 16, "tall-880": 40, "wide-820": 20, "wide-1640": 44 }; // KB
  let total = 0;
  for (const f of FILES) {
    const meta = await sharp(f.file).metadata(), bytes = fs.statSync(f.file).size;
    total += bytes;
    assert.equal(meta.format, "webp");
    assert.deepEqual([meta.width, meta.height], [f.width, f.height], `${path.basename(f.file)} is ${meta.width} x ${meta.height}`);
    assert.ok(bytes <= budget[`${f.shape}-${f.width}`] * 1024, `${path.basename(f.file)} is ${(bytes / 1024).toFixed(1)} KB (budget ${budget[`${f.shape}-${f.width}`]} KB)`);
  }
  assert.ok(total <= 480 * 1024, `the 24 files weigh ${(total / 1024).toFixed(0)} KB together (budget 480 KB)`);
});

test("the pictures keep to the palette: dark ground, silver and white, no warm colour, a cold accent at most", { skip: missing.length > 0 }, async () => {
  for (const f of FILES.filter((x) => x.width === Math.max(...SHAPES[x.shape].widths))) {
    const { data, w, h } = await pixels(f.file);
    let dark = 0, coloured = 0, warm = 0, edge = 0, edgeN = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3, r = data[o], g = data[o + 1], b = data[o + 2];
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (l < 64) dark++;
      if (Math.max(r, g, b) - Math.min(r, g, b) > 36) coloured++;
      if (r > b + 24 && r > g + 8) warm++;
      // the card's rounded corners and its top edge meet the page: the picture is dark there
      if (y < h * 0.03 && (x < w * 0.05 || x > w * 0.95)) { edge += l; edgeN++; }
    }
    const n = w * h, name = path.basename(f.file);
    // (the lit floor round a subject is mid grey; the least dark picture, the chain, is 41% dark)
    assert.ok(dark / n > 0.35, `${name}: ${((dark / n) * 100).toFixed(0)}% of it is dark`);
    assert.ok(coloured / n < 0.012, `${name}: ${((coloured / n) * 100).toFixed(2)}% of it is coloured`);
    assert.ok(warm / n < 0.0005, `${name}: ${warm} warm pixels`);
    assert.ok(edge / edgeN < 110, `${name}: its top corners have a mean brightness of ${(edge / edgeN).toFixed(0)} of 255`);
  }
});

test("the card's words read on every picture: text contrast 4.5 to 1 or better under the card's own veil", { skip: missing.length > 0 }, async () => {
  for (const f of FILES) {
    const { data, w, h } = await pixels(f.file);
    const box = WORDS[f.shape];
    const ratios = [], title = [];
    for (let y = Math.floor(box.y[0] * h); y < box.y[1] * h; y++) for (let x = Math.floor(box.x[0] * w); x < box.x[1] * w; x++) {
      const o = (y * w + x) * 3;
      const bg = veiled([data[o], data[o + 1], data[o + 2]], (y + 0.5) / h);
      const L = lum(...bg);
      // the lines of text are the paper white at 62% over what is behind them
      ratios.push(contrast(lum(...PAPER.map((v, k) => v * DIM + bg[k] * (1 - DIM))), L));
      title.push(contrast(lum(...PAPER), L));
    }
    ratios.sort((a, b) => a - b); title.sort((a, b) => a - b);
    const p1 = ratios[Math.floor(ratios.length * 0.01)], t1 = title[Math.floor(title.length * 0.01)];
    assert.ok(p1 >= 4.5, `${path.basename(f.file)}: the text's contrast is ${p1.toFixed(2)} to 1 at its worst 1% (lowest ${ratios[0].toFixed(2)})`);
    assert.ok(t1 >= 7, `${path.basename(f.file)}: the title's contrast is ${t1.toFixed(2)} to 1 at its worst 1%`);
  }
});

test("the card's arrow reads on every picture: 3 to 1 or better on its own dark ground", { skip: missing.length > 0 }, async () => {
  // the round button at the card's top right, and the dark ground the stylesheet gives it
  const go = /\.card \.go\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
  const ground = Number(/background:\s*rgba\(10,\s*10,\s*11,\s*([\d.]+)\)/.exec(go)?.[1] ?? 0);
  const AT = { tall: { x: [0.8, 0.97], y: [0.03, 0.14] }, wide: { x: [0.92, 0.985], y: [0.03, 0.14] } };
  for (const f of FILES) {
    const { data, w, h } = await pixels(f.file);
    const box = AT[f.shape], ratios = [];
    for (let y = Math.floor(box.y[0] * h); y < box.y[1] * h; y++) for (let x = Math.floor(box.x[0] * w); x < box.x[1] * w; x++) {
      const o = (y * w + x) * 3;
      ratios.push(contrast(lum(...PAPER), lum(...[data[o], data[o + 1], data[o + 2]].map((v, k) => v * (1 - ground) + INK[k] * ground))));
    }
    ratios.sort((a, b) => a - b);
    assert.ok(ratios[0] >= 3, `${path.basename(f.file)}: the arrow's contrast is ${ratios[0].toFixed(2)} to 1 at its worst (the button's ground is ${ground})`);
  }
});

test("each picture shows its subject above the veil, and no two cards share a picture", { skip: missing.length > 0 }, async () => {
  const thumbs = [];
  for (const f of FILES.filter((x) => x.shape === "tall" && x.width === 880)) {
    const { data, w, h } = await pixels(f.file);
    // what the card shows in its upper part, where the veil is thin: the subject must be there, lit
    let lit = 0, n = 0;
    for (let y = 0; y < h * 0.62; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 3, c = veiled([data[o], data[o + 1], data[o + 2]], (y + 0.5) / h);
      if (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 96) lit++;
      n++;
    }
    // (the darkest picture, the runway at night, has 4.4% of its upper part lit)
    assert.ok(lit / n > 0.01, `${f.name}: ${((lit / n) * 100).toFixed(2)}% of its upper part is lit`);
    thumbs.push({ name: f.name, t: await sharp(f.file).resize(32, 36, { fit: "fill" }).greyscale().raw().toBuffer() });
  }
  for (let i = 0; i < thumbs.length; i++) for (let j = i + 1; j < thumbs.length; j++) {
    let d = 0;
    for (let k = 0; k < thumbs[i].t.length; k++) d += Math.abs(thumbs[i].t[k] - thumbs[j].t[k]);
    d /= thumbs[i].t.length;
    assert.ok(d > 8, `${thumbs[i].name} and ${thumbs[j].name} are nearly the same picture (mean difference ${d.toFixed(1)} of 255)`);
  }
});

test("the page shows these pictures and renders no aircraft into the cards", () => {
  assert.match(main, /images\/cards\/\$\{[^}]+\}-\$\{[^}]+\}-\$\{[^}]+\}\.webp/, "main.ts does not build the cards' picture sets");
  assert.match(main, /<picture>/, "the cards have no <picture>: one shape cannot fit both a column card and a wide one");
  assert.equal((main.match(/stage\.still\(/g) ?? []).length, 1, "main.ts renders stills other than the footer's");
  assert.ok(!/formation\(/.test(main), "main.ts still poses a formation for a card");
});
