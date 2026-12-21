// Makes the portrait for the contact card from Al Fuad's own photo.
//   node tools/build-portrait.mjs [--preview out/tmp/portrait.png]
//
// In:  tools/source/al-fuad-2026.png (500 x 500: him in the Tigotek shirt, arms crossed, on a pale blue studio wall)
// Out: public/images/al-fuad-500.webp, -750.webp, -1000.webp (4:5, for the card's srcset)
//
// Fuad, round 5: "use this photo, use whatever effect you want, but ensure it looks good". The site is dark, so the
// pale studio wall is taken away and he stands in the page's own dark, lit from behind by a soft gold glow (the
// favicon's gold), the light falling away toward his arms. He keeps the photograph's own colours with a touch more
// contrast; nothing is retouched, mirrored or generated.
//
// How the wall comes off. The wall is a smooth gradient, so a smooth surface is fitted to it (for each channel a
// quadratic in x and y, through the pale blue pixels along the top and the sides). Whatever joins the photo's border
// and lies close to that surface is wall. At his outline each pixel's cover is read off the line between the wall's
// colour there and his own colour beside it, and the wall's colour is taken back out of the pixel, so no pale
// fringe is left round his hair or shoulders.
//
// tools/tests/portrait.test.mjs holds the result to this. sharp is not a dependency of the site; it is installed
// with @gltf-transform/cli (devDependencies).
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SOURCE = path.join(ROOT, "tools", "source", "al-fuad-2026.png");
export const WIDTHS = [500, 750, 1000];
export const outFile = (w) => path.join(ROOT, "public", "images", `al-fuad-${w}.webp`);
/** The card is 4 wide to 5 tall; it is made at the largest width and scaled down for the others. */
export const OUT_W = WIDTHS[WIDTHS.length - 1], OUT_H = Math.round((OUT_W * 5) / 4);
/** How much larger than the photo he stands in the card (the photo is square, the card taller: he is set at its
 *  foot, a little larger, so his head sits a fifth of the way down rather than a third). */
const ZOOM = 1.12;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Solves the normal equations of a least-squares fit (Gauss-Jordan with partial pivoting). */
function solve(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}
const terms = (u, v) => [1, u, v, u * u, u * v, v * v];
function fitSurface(samples) {
  const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), b = new Array(6).fill(0);
  for (const [u, v, val] of samples) {
    const f = terms(u, v);
    for (let i = 0; i < 6; i++) {
      b[i] += f[i] * val;
      for (let j = 0; j < 6; j++) A[i][j] += f[i] * f[j];
    }
  }
  const c = solve(A, b);
  return (u, v) => terms(u, v).reduce((s, f, i) => s + f * c[i], 0);
}

/** The photo, its wall taken off: straight (not premultiplied) colour and cover, at the photo's own size. */
export async function cutOut() {
  const { data, info } = await sharp(SOURCE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, N = W * H;
  const px = (i, c) => data[i * 3 + c];

  // the wall's colour everywhere: a surface through pale blue pixels along the top and down both sides
  let samples = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const nearEdge = y < 40 || x < 30 || x >= W - 30;
    if (!nearEdge) continue;
    const i = y * W + x, r = px(i, 0), g = px(i, 1), b = px(i, 2);
    if ((r + g + b) / 3 > 165 && b - r > 4) samples.push([x / W, y / H, i]);
  }
  let wall;
  for (let pass = 0; pass < 2; pass++) {
    const fits = [0, 1, 2].map((c) => fitSurface(samples.map(([u, v, i]) => [u, v, px(i, c)])));
    wall = (u, v) => fits.map((f) => f(u, v));
    // drop the samples that sit off the surface (a stray hair, a shadow) and fit again
    const res = samples.map(([u, v, i]) => Math.hypot(...wall(u, v).map((w, c) => px(i, c) - w)));
    const sd = Math.sqrt(res.reduce((s, r) => s + r * r, 0) / res.length);
    samples = samples.filter((_, k) => res[k] < 3 * sd + 1);
  }
  const B = new Float32Array(N * 3), d = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, w = wall(x / W, y / H);
    let s = 0;
    for (let c = 0; c < 3; c++) {
      B[i * 3 + c] = w[c];
      s += (px(i, c) - w[c]) ** 2;
    }
    d[i] = Math.sqrt(s);
  }

  // the wall proper: close to the surface and joined to the photo's border (the shirt's white print is not)
  const WALL = 34, GAPS = 12, GAP_D = 230;
  const isWall = new Uint8Array(N), queue = [];
  for (let x = 0; x < W; x++) for (const y of [0, H - 1]) queue.push(y * W + x);
  for (let y = 0; y < H; y++) for (const x of [0, W - 1]) queue.push(y * W + x);
  for (const i of queue) if (d[i] < WALL) isWall[i] = 1;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    if (!isWall[i]) continue;
    const x = i % W, y = (i / W) | 0;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (!isWall[j] && d[j] < WALL) {
        isWall[j] = 1;
        queue.push(j);
      }
    }
  }

  // Which pixels have their cover read off their colour: both sides of the outline; and, near it, bluish pixels not
  // far from the wall's colour (the wall seen between strands of hair, pale or half and half). Skin is warm, so it
  // is never taken for the wall, however bright the light on it (his lit cheek).
  const within = (x, y, r, test) => {
    for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++)
      for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++) if (test(yy * W + xx)) return true;
    return false;
  };
  const est = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (isWall[i]) est[i] = +within(x, y, 2, (j) => !isWall[j]);
    else {
      const bluish = px(i, 2) - px(i, 0) > 8;
      est[i] = +(within(x, y, 3, (j) => isWall[j]) || (bluish && d[i] < GAP_D && within(x, y, GAPS, (j) => isWall[j])));
    }
  }

  // Cover and colour: wall 0, him 1; where read, off the line from the wall's colour to his own beside the pixel.
  // The line is drawn in an opponent space in which lightness counts for less than colour: the wall differs from
  // his skin mostly in hue and from his hair mostly in lightness, and so a bright patch of skin is not read as
  // part wall, nor a dark strand of hair as part skin.
  const opp = (r, g, b) => [(0.35 * (r + g + b)) / 3, b - r, g - (r + b) / 2];
  const alpha = new Float32Array(N), fg = new Float32Array(N * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    // his colour beside this pixel: the mean of the pixels of him near it that are not themselves read
    let F = [0, 0, 0], n = 0;
    if (est[i])
      for (const r of [4, 6, 8, 12, 16]) {
        for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++)
          for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++) {
            const j = yy * W + xx;
            if (isWall[j] || est[j]) continue;
            for (let c = 0; c < 3; c++) F[c] += px(j, c);
            n++;
          }
        if (n) break;
      }
    if (!est[i] || n === 0) {
      alpha[i] = isWall[i] ? 0 : 1;
      for (let c = 0; c < 3; c++) fg[i * 3 + c] = px(i, c);
      continue;
    }
    F = F.map((v) => v / n);
    const Bp = [B[i * 3], B[i * 3 + 1], B[i * 3 + 2]];
    const P = opp(px(i, 0), px(i, 1), px(i, 2)), Bo = opp(...Bp), Fo = opp(...F);
    let num = 0, den = 0;
    for (let c = 0; c < 3; c++) {
      num += (P[c] - Bo[c]) * (Fo[c] - Bo[c]);
      den += (Fo[c] - Bo[c]) ** 2;
    }
    // a touch firmer than the straight reading, so the last wisp of wall does not show as a pale rim
    const a = smooth(0.06, 0.94, clamp(num / Math.max(den, 1)));
    alpha[i] = a;
    for (let c = 0; c < 3; c++) {
      const own = a > 0.02 ? Bp[c] + (px(i, c) - Bp[c]) / Math.max(a, 0.02) : F[c];
      fg[i * 3 + c] = clamp(own + (F[c] - own) * (1 - smooth(0.15, 0.55, a)), 0, 255);
    }
  }
  return { W, H, alpha, fg, isWall };
}

/** The card: the cut-out at its size and place, on the page's dark with a gold glow behind him. RGB bytes, and
 *  where he stands in it. */
export async function compose() {
  const { W, H, alpha, fg } = await cutOut();
  // straight colour and cover into one RGBA image; sharp scales it with the cover premultiplied
  const rgba = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] = Math.round(fg[i * 3 + c]);
    rgba[i * 4 + 3] = Math.round(alpha[i] * 255);
  }
  const sw = Math.round(OUT_W * ZOOM), sh = Math.round((sw * H) / W);
  const big = await sharp(rgba, { raw: { width: W, height: H, channels: 4 } }).resize(sw, sh, { kernel: "lanczos3" }).raw().toBuffer();
  const ox = Math.round((OUT_W - sw) / 2), oy = OUT_H - sh; // centred, standing on the card's foot

  const out = Buffer.alloc(OUT_W * OUT_H * 3), cover = new Float32Array(OUT_W * OUT_H);
  let seed = 7;
  const rand = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
  for (let y = 0; y < OUT_H; y++) for (let x = 0; x < OUT_W; x++) {
    const u = x / OUT_W, v = y / OUT_H;
    // the page's ink, a shade lighter round him; a soft gold glow behind his head and shoulders
    const r = Math.hypot((u - 0.5) * 0.8, v - 0.42);
    const base = 9 + 15 * Math.exp(-((r / 0.5) ** 2));
    const glow = 0.24 * Math.exp(-((Math.hypot((u - 0.55) * 0.9, v - 0.37) / 0.3) ** 2));
    const fall = 1 - 0.35 * smooth(0.7, 1, v);
    const bg = [base + 196 * glow, base + 1 + 158 * glow, base + 3 + 92 * glow].map((c) => c * fall);

    // him, where he is
    const sx = x - ox, sy = y - oy;
    let a = 0, f = [0, 0, 0];
    if (sx >= 0 && sy >= 0 && sx < sw && sy < sh) {
      const j = (sy * sw + sx) * 4;
      a = big[j + 3] / 255;
      f = [big[j], big[j + 1], big[j + 2]];
    }
    if (a > 0) {
      // a touch more contrast and a breath less light, the highlights a little warm toward the glow; the light
      // falls away down his arms into the dark
      const lum = (0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]) / 255;
      const drop = 1 - 0.42 * smooth(0.66, 1, v);
      f = f.map((c, k) => {
        let t = c / 255;
        t = 0.47 + (t - 0.47) * 1.05;
        t *= 0.95;
        t += [0.008, 0.004, -0.006][k] * lum * lum;
        return clamp(t) * 255 * drop;
      });
    }
    cover[y * OUT_W + x] = a;
    const grain = (rand() - 0.5) * 5;
    for (let c = 0; c < 3; c++) out[(y * OUT_W + x) * 3 + c] = Math.round(clamp(bg[c] * (1 - a) + f[c] * a + grain, 0, 255));
  }
  return { out, cover, ox, oy, sw, sh };
}

async function main() {
  const { out } = await compose();
  const img = () => sharp(out, { raw: { width: OUT_W, height: OUT_H, channels: 3 } });
  for (const w of WIDTHS) {
    const h = Math.round((w * 5) / 4);
    const info = await img().resize(w, h, { kernel: "lanczos3" }).webp({ quality: 86, effort: 6, smartSubsample: true }).toFile(outFile(w));
    console.log(`${path.relative(ROOT, outFile(w))}: ${info.width} x ${info.height}, ${(info.size / 1024).toFixed(1)} KB`);
  }
  const at = process.argv.indexOf("--preview");
  if (at > 0) {
    const file = path.resolve(process.argv[at + 1] || path.join(ROOT, "out", "tmp", "portrait.png"));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await img().png().toFile(file);
    console.log(`preview: ${file}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
