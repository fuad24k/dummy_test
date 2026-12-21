// The portrait in the contact card, checked against Al Fuad's own photo (no browser).
//   node --test tools/tests/portrait.test.mjs
// Round 5 (Fuad: "use this photo, use whatever effect you want, but ensure it looks good"): his studio photo, the
// pale wall taken off cleanly, set in the page's dark with a soft gold glow behind him, his own colours kept.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ROOT, SOURCE, WIDTHS, OUT_W, OUT_H, outFile, cutOut, compose } from "../build-portrait.mjs";

const src = await sharp(SOURCE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = src.info.width, H = src.info.height;
const at = (x, y) => { const i = (y * W + x) * 3; return [src.data[i], src.data[i + 1], src.data[i + 2]]; };
const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const cut = await cutOut();
const card = await compose();
/** Boxes in the photo's pixels: inside his face (brow to beard, clear of the outline), and inside the shirt's print. */
const FACE = { x0: 250, x1: 330, y0: 130, y1: 240 };
const PRINT = { x0: 185, x1: 290, y0: 360, y1: 430 };
/** Pixels of the photo near the wall, worked out once: 2 within 3 px of it (the outline), 1 within 12 px. */
const nearWall = (() => {
  const r = 12, out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!cut.isWall[y * W + x]) continue;
    for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++)
      for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++) {
        const v = Math.abs(xx - x) <= 3 && Math.abs(yy - y) <= 3 ? 2 : 1;
        if (v > out[yy * W + xx]) out[yy * W + xx] = v;
      }
  }
  return out;
})();

test("the wall comes off: none of it is left, and none of him goes with it", () => {
  // the wall along the top and the upper sides of the photo, where he never reaches
  let wall = 0, kept = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const border = y < 3 || ((x < 3 || x >= W - 3) && y < H * 0.4);
    if (!border) continue;
    wall++;
    if (cut.alpha[y * W + x] > 0) kept++;
  }
  assert.ok(wall > 2500 && kept === 0, `${kept} of ${wall} pixels of the wall at the photo's border are kept`);
  // his face and the shirt's white print are wholly his (the print is pale, but not joined to the wall)
  for (const [name, b] of [["face", FACE], ["print", PRINT]]) {
    let n = 0, lost = 0;
    for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) { n++; if (cut.alpha[y * W + x] < 1) lost++; }
    assert.equal(lost, 0, `${lost} of ${n} pixels of his ${name} are cut into`);
  }
  // the wall seen between strands of hair: no pale blue pixel near the outline is kept as solid
  let pale = 0;
  for (let i = 0; i < W * H; i++) {
    if (!nearWall[i] || cut.alpha[i] < 0.5) continue;
    const c = [cut.fg[i * 3], cut.fg[i * 3 + 1], cut.fg[i * 3 + 2]];
    if (c[2] - c[0] > 8 && luma(c) > 140) pale++;
  }
  assert.ok(pale < 10, `${pale} pale blue pixels near his outline are kept (the wall between his hair)`);
  // bright skin is skin: the lit side of his face is not taken for the wall
  let bright = 0, thinned = 0;
  for (let i = 0; i < W * H; i++) {
    const c = at(i % W, (i / W) | 0);
    if (cut.isWall[i] || nearWall[i] === 2 || !(c[0] > c[1] && c[1] >= c[2] && c[0] - c[2] > 25 && luma(c) > 190)) continue;
    bright++;
    if (cut.alpha[i] < 1) thinned++;
  }
  assert.ok(bright > 300 && thinned === 0, `${thinned} of ${bright} pixels of brightly lit skin are made part transparent`);
});

test("he keeps the photograph's own colours, a breath darker, nothing brightened", () => {
  // his face's mean colour in the card against the photo's: the card places him at ox, oy, scaled sw / W
  const k = card.sw / W, mean = (get, b) => {
    const s = [0, 0, 0];
    let n = 0;
    for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) { const c = get(x, y); for (let j = 0; j < 3; j++) s[j] += c[j]; n++; }
    return s.map((v) => v / n);
  };
  const was = mean(at, FACE);
  const now = mean((x, y) => {
    const X = Math.round(card.ox + (x + 0.5) * k - 0.5), Y = Math.round(card.oy + (y + 0.5) * k - 0.5), o = (Y * OUT_W + X) * 3;
    return [card.out[o], card.out[o + 1], card.out[o + 2]];
  }, FACE);
  const kL = luma(now) / luma(was);
  assert.ok(kL > 0.88 && kL < 1, `his face keeps ${(kL * 100).toFixed(1)}% of its light`);
  for (const [a, b, name] of [[0, 2, "red over blue"], [1, 2, "green over blue"], [0, 1, "red over green"]]) {
    const d = now[a] - now[b] - (was[a] - was[b]);
    assert.ok(Math.abs(d) < 6, `his skin's ${name} moved by ${d.toFixed(1)} of 255 (photo ${was.map(Math.round)}, card ${now.map(Math.round)})`);
  }
});

test("the backdrop is the page's dark, with a soft warm glow behind him and no blue anywhere", () => {
  const px = (x, y) => { const o = (y * OUT_W + x) * 3; return [card.out[o], card.out[o + 1], card.out[o + 2]]; };
  const box = (x0, y0, s) => {
    const c = [0, 0, 0];
    for (let y = y0; y < y0 + s; y++) for (let x = x0; x < x0 + s; x++) px(x, y).forEach((v, j) => (c[j] += v / (s * s)));
    return c;
  };
  const s = 40;
  const corners = [box(0, 0, s), box(OUT_W - s, 0, s), box(0, OUT_H - s, s), box(OUT_W - s, OUT_H - s, s)];
  for (const c of corners) assert.ok(luma(c) < 18, `a corner of the card is ${luma(c).toFixed(1)} of 255 bright`);
  // beside his head, in the glow and clear of him: warm, and lighter than the corners
  const glow = box(Math.round(OUT_W * 0.3) - s / 2, Math.round(OUT_H * 0.3) - s / 2, s);
  assert.ok(glow[0] > glow[1] && glow[1] > glow[2] && glow[0] - glow[2] > 8, `the glow beside his head is ${glow.map(Math.round)}`);
  assert.ok(luma(glow) > Math.max(...corners.map(luma)) + 12 && luma(glow) < 80, `the glow is ${luma(glow).toFixed(1)} of 255 bright`);
  // the backdrop, wherever he is not: never blue
  let n = 0, blue = 0;
  for (let i = 0; i < OUT_W * OUT_H; i++) {
    if (card.cover[i] > 0) continue;
    n++;
    if (card.out[i * 3 + 2] > card.out[i * 3] + 4) blue++;
  }
  assert.ok(n > OUT_W * OUT_H * 0.4 && blue === 0, `${blue} of ${n} pixels of the backdrop are blue`);
});

test("the card's files are sized for the web and carry that picture", async () => {
  const budget = { 500: 30, 750: 50, 1000: 75 }; // KB
  for (const w of WIDTHS) {
    const file = outFile(w), h = Math.round(w * 1.25);
    assert.ok(fs.existsSync(file), `${path.relative(ROOT, file)} is missing: run node tools/build-portrait.mjs`);
    const img = sharp(file), meta = await img.metadata(), bytes = fs.statSync(file).size;
    assert.equal(meta.format, "webp");
    assert.deepEqual([meta.width, meta.height], [w, h], `${path.basename(file)} is ${meta.width} x ${meta.height}`);
    assert.ok(bytes <= budget[w] * 1024, `${path.basename(file)} is ${(bytes / 1024).toFixed(1)} KB (budget ${budget[w]} KB)`);
    const got = await img.removeAlpha().raw().toBuffer();
    const want = await sharp(card.out, { raw: { width: OUT_W, height: OUT_H, channels: 3 } }).resize(w, h, { kernel: "lanczos3" }).raw().toBuffer();
    let sum = 0;
    for (let i = 0; i < got.length; i++) sum += Math.abs(got[i] - want[i]);
    const mean = sum / got.length;
    assert.ok(mean < 2.5, `${path.basename(file)} differs from the card by ${mean.toFixed(2)} of 255 on average`);
  }
});

test("the contact card shows the portrait, sized and named", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const img = /<img[^>]*id="cta-img"[^>]*>/.exec(html)?.[0] ?? "";
  for (const w of WIDTHS) assert.ok(img.includes(`/images/al-fuad-${w}.webp ${w}w`), `the card's srcset lacks the ${w} px file`);
  assert.match(img, /\ssrc="\/images\/al-fuad-750\.webp"/, "the card's src is not the portrait");
  assert.match(img, /\salt="Al Fuad[^"]*"/, "the portrait has no alt text naming him");
  assert.match(img, /\swidth="1000"\s+height="1250"/, "the portrait has no intrinsic size (the card would jump as it loads)");
  const main = fs.readFileSync(path.join(ROOT, "src", "main.ts"), "utf8");
  assert.ok(!/#cta-img/.test(main), "main.ts writes into the contact card");
  for (const old of ["al-fuad-original", "al-fuad-640", "al-fuad-960", "al-fuad-1280"]) assert.ok(!html.includes(old), `the page still links ${old}`);
  assert.ok(!fs.existsSync(path.join(ROOT, "public", "images", "al-fuad-original.png")), "the old 2.6 MB photo is still served from public/");
});
