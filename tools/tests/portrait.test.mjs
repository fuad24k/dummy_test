// The portrait in the contact card, checked against Al Fuad's own photo (no browser).
//   node --test tools/tests/
// Note 5 of round 3: his real photo, sized for the web, graded to the dark palette. Round 4: the face a shade down,
// its highlights most, its own colours kept.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { ROOT, SOURCE, CROP, FACE, EDGE, FEATHER, WIDTHS, outFile, outsideBy, gradedCrop } from "../build-portrait.mjs";

const src = await sharp(SOURCE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const srcAt = (x, y) => { const i = (y * src.info.width + x) * src.info.channels; return [src.data[i], src.data[i + 1], src.data[i + 2]]; };
const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** Skin, by its colour alone: red over green over blue, clearly warm. */
const warm = ([r, g, b]) => r > g && g >= b && r - b > 25;
/** How far each pixel of the crop is from the face's outline (negative inside), worked out once. */
const dist = new Float32Array(CROP.width * CROP.height);
for (let y = 0; y < CROP.height; y++) for (let x = 0; x < CROP.width; x++) dist[y * CROP.width + x] = outsideBy(x + CROP.left, y + CROP.top);

test("the outline holds his face: skin fills it, and no skin of the head lies outside it", () => {
  assert.ok(FACE.length >= 40, `the outline has ${FACE.length} points`);
  let inside = 0, skinInside = 0, skinNear = 0;
  for (let y = 0; y < CROP.height; y++) for (let x = 0; x < CROP.width; x++) {
    const d = dist[y * CROP.width + x], c = srcAt(x + CROP.left, y + CROP.top);
    if (d < 0) { inside++; if (warm(c)) skinInside++; }
    // just outside the outline (3 to 30 px): the room, hair and shirt, never his skin. The lit wall is warm too,
    // but pale; skin is the saturated warm colour.
    else if (d >= 3 && d <= 30 && warm(c) && c[0] - c[2] > 70 && luma(c) > 90) skinNear++;
  }
  assert.ok(inside > 350000, `the outline holds ${inside} pixels of the photo`);
  assert.ok(skinInside / inside > 0.38, `${((skinInside / inside) * 100).toFixed(0)}% of the outline is skin-coloured`);
  assert.ok(skinNear < 400, `${skinNear} skin-coloured pixels lie just outside the outline`);
});

test("the face is the photograph's own, a shade down: its colours kept, its highlights taken down most", async () => {
  // Fuad, round 4: the face read too bright and its shine too strong. Inside the outline each pixel must still be
  // the photo's own colour, only darker: all three channels scaled by one factor (hue and balance kept, within
  // rounding), between 5% and 35% down, and the brighter the pixel the more it comes down.
  const g = await gradedCrop();
  let deep = 0, off = 0, worst = 0, was = 0, now = 0;
  const band = (lo, hi) => ({ lo, hi, k: 0, n: 0 }), mids = band(70, 110), highs = band(150, 256);
  let lowK = 1, highK = 0;
  for (let y = 0; y < CROP.height; y++) for (let x = 0; x < CROP.width; x++) {
    const d = dist[y * CROP.width + x];
    if (d > -EDGE) continue;
    const c = srcAt(x + CROP.left, y + CROP.top), o = (y * CROP.width + x) * 3, q = [g.data[o], g.data[o + 1], g.data[o + 2]];
    deep++; was += luma(c); now += luma(q);
    if (luma(c) < 24) continue; // too dark for its factor to be read from 8-bit values
    const k = luma(q) / luma(c), miss = Math.max(...[0, 1, 2].map((i) => Math.abs(q[i] - c[i] * k)));
    if (miss > 1.5) { off++; worst = Math.max(worst, miss); }
    lowK = Math.min(lowK, k); highK = Math.max(highK, k);
    for (const b of [mids, highs]) if (luma(c) >= b.lo && luma(c) < b.hi) { b.k += k; b.n++; }
  }
  assert.ok(deep > 340000, `${deep} pixels lie deeper than ${EDGE} px inside the outline`);
  assert.ok(off < deep * 0.001, `${off} face pixels are not the photo's colour scaled (worst ${worst.toFixed(1)} of 255 off)`);
  assert.ok(lowK > 0.65 && highK < 0.95, `the face's pixels come down by ${((1 - highK) * 100).toFixed(0)}% to ${((1 - lowK) * 100).toFixed(0)}%`);
  assert.ok(mids.n > 1000 && highs.n > 500, `${mids.n} mid-tone and ${highs.n} highlight pixels in the face`);
  const kMid = mids.k / mids.n, kHigh = highs.k / highs.n;
  assert.ok(kHigh < kMid - 0.05, `highlights keep ${(kHigh * 100).toFixed(0)}% of their light, mid-tones ${(kMid * 100).toFixed(0)}%`);
  assert.ok(now / was > 0.78 && now / was < 0.92, `the face as a whole keeps ${((now / was) * 100).toFixed(0)}% of its light`);
});

test("the room is graded to the dark palette: dark, nearly colourless, no blue left, his face the brightest thing", async () => {
  const g = await gradedCrop();
  let n = 0, sum = 0, coloured = 0, blue = 0, faceSum = 0, faceN = 0, rim = 0, rimN = 0;
  for (let y = 0; y < CROP.height; y++) for (let x = 0; x < CROP.width; x++) {
    const d = dist[y * CROP.width + x], o = (y * CROP.width + x) * 3;
    const c = [g.data[o], g.data[o + 1], g.data[o + 2]], l = luma(c);
    if (d <= -EDGE) { faceSum += l; faceN++; continue; }
    if (d < FEATHER) continue; // the feather: on its way from the photo to the grade
    n++; sum += l;
    if (Math.max(...c) - Math.min(...c) > 24) coloured++;
    if (c[2] > c[0] + 14 && c[2] > c[1] + 14) blue++;
    const border = Math.min(x, y, CROP.width - 1 - x, CROP.height - 1 - y) < CROP.width * 0.05;
    if (border) { rim += l; rimN++; }
  }
  const room = sum / n, face = faceSum / faceN;
  assert.ok(room < 36, `the room's mean brightness is ${room.toFixed(1)} of 255`);
  assert.ok(rim / rimN < 30, `the picture's edge has a mean brightness of ${(rim / rimN).toFixed(1)} of 255`);
  assert.ok(face > 2 * room, `his face has a mean brightness of ${face.toFixed(1)}, the room ${room.toFixed(1)}`);
  assert.ok(coloured / n < 0.002, `${((coloured / n) * 100).toFixed(2)}% of the room still has colour`);
  assert.ok(blue / n < 0.0005, `${blue} pixels of the room are still blue`);
  // and it was not like that before: the photo's room is bright and its screen is blue
  let was = 0, wasBlue = 0;
  for (let y = 0; y < CROP.height; y += 2) for (let x = 0; x < CROP.width; x += 2) {
    if (dist[y * CROP.width + x] < FEATHER) continue;
    const c = srcAt(x + CROP.left, y + CROP.top);
    was += luma(c);
    if (c[2] > c[0] + 14 && c[2] > c[1] + 14) wasBlue++;
  }
  assert.ok(was / (n / 4) > 3 * room && wasBlue > 100000, `the photo's room: mean brightness ${(was / (n / 4)).toFixed(1)}, ${wasBlue} blue pixels in every fourth`);
});

test("the card's files are sized for the web and carry that face", async () => {
  const sourceBytes = fs.statSync(SOURCE).size, graded = await gradedCrop();
  const budget = { 640: 30, 960: 50, 1280: 70 }; // KB
  for (const w of WIDTHS) {
    const file = outFile(w);
    assert.ok(fs.existsSync(file), `${path.relative(ROOT, file)} is missing: run node tools/build-portrait.mjs`);
    const bytes = fs.statSync(file).size;
    const img = sharp(file), meta = await img.metadata();
    assert.equal(meta.format, "webp");
    assert.deepEqual([meta.width, meta.height], [w, w * 1.25], `${path.basename(file)} is ${meta.width} x ${meta.height}`);
    assert.ok(bytes <= budget[w] * 1024, `${path.basename(file)} is ${(bytes / 1024).toFixed(1)} KB (budget ${budget[w]} KB; the photo is ${(sourceBytes / 1024).toFixed(0)} KB)`);
    // his face in the file against the graded face, resized the same way: only the encoder's rounding apart
    const got = await img.removeAlpha().raw().toBuffer();
    const want = await sharp(graded.data, { raw: { width: graded.width, height: graded.height, channels: 3 } }).resize({ width: w, kernel: "lanczos3" }).raw().toBuffer();
    const k = CROP.width / w, diffs = [];
    for (let y = 0; y < w * 1.25; y++) for (let x = 0; x < w; x++) {
      // well inside the outline, so the resize's own footprint never reaches a graded pixel
      if (dist[Math.min(CROP.height - 1, Math.round((y + 0.5) * k)) * CROP.width + Math.min(CROP.width - 1, Math.round((x + 0.5) * k))] > -(EDGE + 4 * k)) continue;
      const o = (y * w + x) * 3;
      diffs.push((Math.abs(got[o] - want[o]) + Math.abs(got[o + 1] - want[o + 1]) + Math.abs(got[o + 2] - want[o + 2])) / 3);
    }
    diffs.sort((a, b) => a - b);
    const mean = diffs.reduce((a, b) => a + b, 0) / diffs.length, p999 = diffs[Math.floor(diffs.length * 0.999)];
    assert.ok(diffs.length > 40000 * (w / 640) ** 2, `${diffs.length} face pixels compared at ${w} px`);
    assert.ok(mean < 2 && p999 < 14, `${path.basename(file)}: his face differs from the graded face by ${mean.toFixed(2)} of 255 on average, ${p999.toFixed(1)} at the 99.9th percentile`);
  }
});

test("the contact card shows the portrait, not a render", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const img = /<img[^>]*id="cta-img"[^>]*>/.exec(html)?.[0] ?? "";
  for (const w of WIDTHS) assert.ok(img.includes(`/images/al-fuad-${w}.webp ${w}w`), `the card's srcset lacks the ${w} px file`);
  assert.match(img, /\ssrc="\/images\/al-fuad-960\.webp"/, "the card's src is not the portrait");
  assert.match(img, /\salt="Al Fuad[^"]*"/, "the portrait has no alt text naming him");
  assert.match(img, /\swidth="960"\s+height="1200"/, "the portrait has no intrinsic size (the card would jump as it loads)");
  const main = fs.readFileSync(path.join(ROOT, "src", "main.ts"), "utf8");
  assert.ok(!/#cta-img/.test(main), "main.ts still writes a render into the contact card");
  assert.ok(!html.includes("al-fuad-original"), "the page links the 2.6 MB original");
});
