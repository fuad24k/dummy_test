// Makes the portrait for the contact card from Al Fuad's own photo.
//   node tools/build-portrait.mjs [--preview out/tmp/portrait]
//
// In:  public/images/al-fuad-original.png (1920 x 2345, the photo from the old portfolio)
// Out: public/images/al-fuad-640.webp, -960.webp, -1280.webp (4:5, for the card's srcset)
//
// What it does, and what it must not do:
// - The room behind him (warm walls, a bright blue screen) is taken down to the site's dark palette: the blue is
//   drained, the walls go to dark mercury grey, the corners fall into the page's ink.
// - His face keeps its own colours and only comes down a shade, its highlights most (Fuad, round 4: the face read
//   too bright, the shine too strong). Inside FACE (an outline traced on the photo: forehead, eyes, nose, beard,
//   ear and neck, in the photo's own pixels) each pixel is the photo's own times one factor, so hue and the
//   balance of the colours stay; the factor falls as the pixel gets brighter (faceTone). Nothing else is done
//   there: even the blue the screen throws into his eye and beard stays, as part of the photograph of his face.
// - No retouching, no sharpening, no mirroring, nothing generated.
// tools/tests/portrait.test.mjs holds the result to this.
//
// sharp is not a dependency of the site; it is installed with @gltf-transform/cli (devDependencies).
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SOURCE = path.join(ROOT, "public", "images", "al-fuad-original.png");
export const WIDTHS = [640, 960, 1280];
export const outFile = (w) => path.join(ROOT, "public", "images", `al-fuad-${w}.webp`);

/** The part of the photo the card shows, in the photo's pixels: 4 wide to 5 tall, his head in the upper middle. */
export const CROP = { left: 150, top: 215, width: 1640, height: 2050 };
/** His face in the photo's pixels. The first run of points follows his profile closely, from the hairline down the
 *  brow, the far lashes, the nose, the moustache and round the beard to the collar: there the screen is right
 *  beside the skin. The rest runs loosely through the shirt under the collar, the hair behind the ear and the hair
 *  over the forehead, where nothing bright lies next to it. */
export const FACE = [
  [560, 825], [553, 850], [547, 870], [544, 888], [545, 905], [548, 925], [556, 950], [568, 975], [582, 998], [592, 1012],
  [589, 1030], [580, 1060], [567, 1083], [563, 1103], [565, 1127], [571, 1155], [582, 1175], [581, 1200], [583, 1233],
  [595, 1260], [603, 1280], [603, 1305], [610, 1335], [613, 1367], [620, 1397], [620, 1417], [633, 1440], [647, 1460],
  [673, 1483], [700, 1498], [727, 1497], [740, 1483], [767, 1470], [793, 1457], [833, 1440], [850, 1437],
  [960, 1375], [1040, 1295], [1100, 1250], [1180, 1215], [1234, 1197], [1232, 1150], [1232, 1100], [1228, 1050],
  [1215, 980], [1205, 900], [1150, 800], [1050, 740], [950, 700], [850, 690], [750, 705], [660, 745], [600, 790],
];
/** The grade comes on over FEATHER pixels outside the outline. The outline's own last EDGE pixels are where skin
 *  and screen blend into each other in the photo: there, and only there, blue is drained inside the outline too
 *  (a colour that is not blue is left exactly as it is). */
export const FEATHER = 70, EDGE = 4;
const BOX = { x0: Math.min(...FACE.map((p) => p[0])), x1: Math.max(...FACE.map((p) => p[0])), y0: Math.min(...FACE.map((p) => p[1])), y1: Math.max(...FACE.map((p) => p[1])) };

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** True for a point of the photo inside the face's outline (even-odd rule). */
export function inFace(x, y) {
  if (x < BOX.x0 || x > BOX.x1 || y < BOX.y0 || y > BOX.y1) return false;
  let inside = false;
  for (let i = 0, j = FACE.length - 1; i < FACE.length; j = i++) {
    const [xi, yi] = FACE[i], [xj, yj] = FACE[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Pixels from a point of the photo to the face's outline: positive outside it (capped at FEATHER), negative inside. */
export function outsideBy(x, y) {
  if (x < BOX.x0 - FEATHER || x > BOX.x1 + FEATHER || y < BOX.y0 - FEATHER || y > BOX.y1 + FEATHER) return FEATHER;
  let best = Infinity;
  for (let i = 0, j = FACE.length - 1; i < FACE.length; j = i++) {
    const [ax, ay] = FACE[j], [bx, by] = FACE[i];
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
    const px = ax + t * dx - x, py = ay + t * dy - y;
    best = Math.min(best, px * px + py * py);
  }
  return inFace(x, y) ? -Math.sqrt(best) : Math.min(FEATHER, Math.sqrt(best));
}

/** How blue a colour is, 0..1: the screen behind him and its light on walls and hair. Skin scores 0. */
function blueness(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 6) return 0;
  let h;
  if (max === r) h = ((g - b) / (max - min)) % 6;
  else if (max === g) h = (b - r) / (max - min) + 2;
  else h = (r - g) / (max - min) + 4;
  h = (h * 60 + 360) % 360;
  const sat = (max - min) / Math.max(max, 1);
  // hues from cyan-blue through violet, and saturated enough to be the screen's colour rather than a grey
  return smooth(185, 215, h) * (1 - smooth(290, 320, h)) * smooth(0.12, 0.3, sat);
}

/** His face's tone: all three channels times one factor, so the hue holds; 9% down in the shadows, 14% at the
 *  middle, 28% off the brightest shine. */
export function faceTone(r, g, b) {
  const x = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, k = 0.92 / (1 + 0.3 * x * x);
  return [r * k, g * k, b * k];
}

/** The grade for one pixel of the photo (sRGB 0..255 in, 0..255 out). `out` is outsideBy at that pixel: deeper
 *  inside the face than EDGE the pixel only takes the face's tone. */
export function grade(r, g, b, out, vignette) {
  // the face's tone, whole inside the outline and gone where the room's grade is whole
  const t = 1 - smooth(0, FEATHER, out);
  if (t > 0) { const [fr, fg, fb] = faceTone(r, g, b); r += (fr - r) * t; g += (fg - g) * t; b += (fb - b) * t; }
  if (out <= -EDGE) return [r, g, b];
  const blue = blueness(r, g, b) * smooth(-EDGE, 0, out);
  if (blue === 0 && out <= 0) return [r, g, b];
  const w = smooth(0, FEATHER, out);
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // 1. drain the blue wherever it shows outside his face, right up to his profile
  const keepBlue = 1 - 0.92 * blue;
  let R = luma + (r - luma) * keepBlue, G = luma + (g - luma) * keepBlue, B = luma + (b - luma) * keepBlue;
  const dimBlue = 1 - 0.5 * blue;
  R *= dimBlue; G *= dimBlue; B *= dimBlue;
  // 2. outside the face: nearly all colour out, the room down to dark grey, bright walls held lowest, a cool cast
  if (w > 0) {
    const l2 = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    const sat = 0.16;
    let r2 = l2 + (R - l2) * sat, g2 = l2 + (G - l2) * sat, b2 = l2 + (B - l2) * sat;
    // tone: shadows keep their depth, highlights are rolled off hard (the lit wall must not outshine his face)
    const x = l2 / 255;
    const y = 0.42 * x / (1 + 0.9 * x * x);
    const k = (l2 > 0.5 ? (y * 255) / l2 : 0.42) * vignette;
    r2 *= k * 0.97; g2 *= k * 1.0; b2 *= k * 1.06;
    // where the screen was, a breath of its blue stays in the dark, so the cool light on his brow and beard
    // (which is his face, and is left alone) still has a source in the room
    const tint = blue * vignette * Math.min(1, luma / 60);
    r2 -= 1.5 * tint; b2 += 9 * tint;
    R += (r2 - R) * w; G += (g2 - G) * w; B += (b2 - B) * w;
  }
  return [clamp(R, 0, 255), clamp(G, 0, 255), clamp(B, 0, 255)];
}

/** The graded crop at the photo's own resolution, as raw RGB. */
export async function gradedCrop() {
  const { data, info } = await sharp(SOURCE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(CROP.width * CROP.height * 3);
  // the corners fall away toward the page's ink; the fall-off is centred on his face
  const fx = (BOX.x0 + BOX.x1) / 2 - CROP.left, fy = (BOX.y0 + BOX.y1) / 2 - CROP.top;
  const far = Math.hypot(Math.max(fx, CROP.width - fx), Math.max(fy, CROP.height - fy));
  for (let y = 0; y < CROP.height; y++) {
    for (let x = 0; x < CROP.width; x++) {
      const sx = x + CROP.left, sy = y + CROP.top;
      const i = (sy * info.width + sx) * info.channels, o = (y * CROP.width + x) * 3;
      const v = 1 - 0.55 * smooth(0.45, 1.0, Math.hypot(x - fx, y - fy) / far);
      const [r, g, b] = grade(data[i], data[i + 1], data[i + 2], outsideBy(sx, sy), v);
      out[o] = Math.round(r); out[o + 1] = Math.round(g); out[o + 2] = Math.round(b);
    }
  }
  return { data: out, width: CROP.width, height: CROP.height };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const g = await gradedCrop();
  const img = () => sharp(g.data, { raw: { width: g.width, height: g.height, channels: 3 } });
  const preview = process.argv.indexOf("--preview");
  if (preview > 0) {
    const dir = path.resolve(ROOT, process.argv[preview + 1]);
    fs.mkdirSync(dir, { recursive: true });
    await img().resize({ width: 960 }).png().toFile(path.join(dir, "portrait-960.png"));
    console.log(`preview: ${path.join(dir, "portrait-960.png")}`);
  } else {
    for (const w of WIDTHS) {
      // the lowest quality at which his face in the file stays within 2 of 255 of the photo on average (measured:
      // 1.8 at each size; a smaller picture packs more detail into a pixel and needs the higher setting)
      const quality = { 640: 92, 960: 90, 1280: 88 }[w];
      const info = await img().resize({ width: w, kernel: "lanczos3" }).webp({ quality, effort: 6, smartSubsample: true }).toFile(outFile(w));
      console.log(`${path.relative(ROOT, outFile(w))}: ${info.width} x ${info.height}, ${(info.size / 1024).toFixed(1)} KB`);
    }
  }
}
