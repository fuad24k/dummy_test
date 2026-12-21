// Makes the site's icons: the favicon (SVG), a 32 px PNG for browsers that want one, and the 180 px touch icon.
//   node tools/build-icons.mjs [--preview <dir>]
//
// Fuad, round 5: "the fav icon needs to be more modern and not white but golden color in black". The mark is his
// initials drawn as shapes (no font, so it is the same everywhere): a pointed A with a low crossbar and a square F,
// one stroke weight, in a gold that runs from pale to deep across it, on a near black tile. The touch icon is the
// same mark on a square tile: the phone rounds its corners itself.
//
// sharp is not a dependency of the site; it is installed with @gltf-transform/cli (devDependencies).
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const FILES = {
  svg: path.join(ROOT, "public", "favicon.svg"),
  png32: path.join(ROOT, "public", "favicon-32.png"),
  touch: path.join(ROOT, "public", "apple-touch-icon.png"),
};
/** The gold, pale to deep, and the tile's near black. */
export const GOLD = ["#F8E9B0", "#DDB65A", "#9E7426"];
export const INK = "#0a0a0b";

/** The initials, in the 64 unit box: A from x 9 to 33 (its apex a unit above the F, so the two look the same
 *  height), F from 37 to 55, both from y 14 to 50; every stroke 6 units wide, the crossbar a shade less. */
export const MARK =
  "M21 13L33 50H26.8L21 32.1L15.2 50H9Z" + // A: the two legs, pointed at the top
  "M16.3 43.5L18.1 38H23.9L25.7 43.5Z" + // its crossbar, into both legs
  "M37 14H55V20H43V29H51V35H43V50H37Z"; // F

/** The icon as SVG: on a rounded tile with a faint gold hairline (`tile`), or full bleed for the phone. */
export function icon(tile = true) {
  const ground = tile
    ? `<rect width="64" height="64" rx="15" fill="url(#t)"/><rect x="1.25" y="1.25" width="61.5" height="61.5" rx="13.9" fill="none" stroke="${GOLD[1]}" stroke-opacity="0.3" stroke-width="1"/>`
    : `<rect width="64" height="64" fill="url(#t)"/>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
    `<defs><linearGradient id="g" x1="0.1" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="${GOLD[0]}"/><stop offset="0.45" stop-color="${GOLD[1]}"/><stop offset="1" stop-color="${GOLD[2]}"/></linearGradient>` +
    `<radialGradient id="t" cx="0.5" cy="0.28" r="0.85"><stop offset="0" stop-color="#17140e"/><stop offset="1" stop-color="#060606"/></radialGradient></defs>` +
    ground +
    `<path fill="url(#g)" d="${MARK}"/></svg>\n`
  );
}

/** Renders an SVG string to a square PNG of `size` pixels. */
export const render = (svg, size) => sharp(Buffer.from(svg), { density: Math.ceil((72 * size) / 64) * 2 }).resize(size, size, { kernel: "lanczos3" }).png({ compressionLevel: 9 });

async function main() {
  fs.writeFileSync(FILES.svg, icon(true));
  await render(icon(true), 32).toFile(FILES.png32);
  await render(icon(false), 180).toFile(FILES.touch);
  for (const f of Object.values(FILES)) console.log(`${path.relative(ROOT, f)}: ${(fs.statSync(f).size / 1024).toFixed(1)} KB`);
  const at = process.argv.indexOf("--preview");
  if (at > 0) {
    const dir = path.resolve(process.argv[at + 1]);
    fs.mkdirSync(dir, { recursive: true });
    // how it reads at each size, side by side on a dark and a light tab bar, each blown up 4 times without smoothing
    for (const s of [16, 32, 64, 180]) {
      const png = await render(icon(s !== 180), s).toBuffer();
      await sharp(png).resize(s * (s > 64 ? 2 : 6), null, { kernel: "nearest" }).toFile(path.join(dir, `icon-${s}.png`));
    }
    console.log(`previews: ${dir}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
