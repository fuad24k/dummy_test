// The site's icons (no browser).
//   node --test tools/tests/icons.test.mjs
// Fuad, round 5: "more modern and not white but golden color in black".
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ROOT, FILES, GOLD, icon } from "../build-icons.mjs";

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

test("the favicon is the gold mark on a near black tile, with no white and no font", () => {
  const svg = fs.readFileSync(FILES.svg, "utf8").replace(/\r\n/g, "\n"); // as git may check it out on Windows
  assert.equal(svg, icon(true), "public/favicon.svg is not the built icon: run node tools/build-icons.mjs");
  assert.ok(!/<text|font-family/i.test(svg), "the mark is set in a font, which differs from one computer to the next");
  assert.ok(!/#f{3}\b|#f{6}\b|#f4f4f2|white/i.test(svg), "the icon still has white in it");
  for (const g of GOLD) {
    const [r, gg, b] = hex(g);
    assert.ok(r > gg && gg > b && r - b > 60, `${g} is not a gold`);
    assert.ok(svg.includes(g), `the mark lacks the gold ${g}`);
  }
});

test("the PNGs are the right sizes and read as gold on black", async () => {
  for (const [file, size] of [[FILES.png32, 32], [FILES.touch, 180]]) {
    assert.ok(fs.existsSync(file), `${path.relative(ROOT, file)} is missing: run node tools/build-icons.mjs`);
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [size, size], `${path.basename(file)} is ${info.width} x ${info.height}`);
    let gold = 0, dark = 0, light = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
      if (a < 250) continue; // the tile's rounded corners
      n++;
      if (r > 140 && r > g && g > b && r - b > 50) gold++;
      else if (r + g + b < 3 * 40) dark++;
      if (r > 235 && g > 235 && b > 235) light++;
    }
    // the letters cover a fifth of the tile; their anti-aliased edges are part gold, part black
    assert.ok(gold / n > 0.12 && gold / n < 0.4, `${path.basename(file)}: ${((gold / n) * 100).toFixed(0)}% of it is gold`);
    assert.ok(dark / n > 0.45, `${path.basename(file)}: ${((dark / n) * 100).toFixed(0)}% of it is near black`);
    assert.equal(light, 0, `${path.basename(file)} has ${light} white pixels`);
  }
});

test("every page links the three icons", () => {
  for (const [page, pre] of [["index.html", "/"], ["brain.html", "/"], [path.join("public", "credits.html"), ""]]) {
    const html = fs.readFileSync(path.join(ROOT, page), "utf8");
    assert.ok(html.includes(`<link rel="icon" href="${pre}favicon.svg" type="image/svg+xml" />`), `${page} lacks the SVG favicon`);
    assert.ok(html.includes(`<link rel="icon" href="${pre}favicon-32.png" type="image/png" sizes="32x32" />`), `${page} lacks the 32 px favicon`);
    assert.ok(html.includes(`<link rel="apple-touch-icon" href="${pre}apple-touch-icon.png" />`), `${page} lacks the touch icon`);
  }
});
