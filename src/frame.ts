/**
 * Framing: what makes one frame of the story right on the screen it is shown on.
 *
 * The poses in src/pose.ts are composed for a wide screen. This file fits each of them to any screen with plain
 * geometry, nothing from the page and nothing from three.js, so tools/tests/frame.test.mjs runs the very same code
 * for every screen size:
 *   framePose    the shot for this screen: a wider lens on tall screens, the lead placed between the words in the
 *                frames that show it alone, and the camera pulled back until every aircraft of the flight is whole
 *                inside the picture;
 *   soloPlace    where one aircraft seen from above goes, given the boxes of the words around it;
 *   placeLabels  which of its candidate places a label takes, so that labels lie on no aircraft and on no words.
 */
import type { JetPose, Pose, V3 } from "./pose";

/** A box on screen, CSS px. */
export type Box = { l: number; t: number; r: number; b: number };
/** The stage's size in CSS px, where the bar at the top ends, and where the opening frame's headline ends. */
export type Screen = { w: number; h: number; nav: number; hero?: number };
/** The picture moved on the screen without turning the camera: CSS px to the right and down. */
export type Lens = { x: number; y: number };
/** An aircraft as two boxes, nose first (JetSpec.boxes). */
export type Hull = [number, number, number, number, number][];
/** Where an aircraft shown alone sits (its centre, CSS px) and how large it may be drawn (px per metre). */
export type Solo = { x: number; y: number; ppm: number };
export type Shot = { pose: Pose; lens: Lens };

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };

/** The corners of an aircraft's boxes in the world for one pose of it. The stage turns an aircraft by its yaw,
 *  then its pitch, then its roll (three's Euler order YXZ). */
export function hullPoints(hull: Hull, jp: JetPose): V3[] {
  const [rx, ry, rz] = jp.r;
  const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz);
  const m = [c * e + d * f * b, d * e * b - c * f, a * d, a * f, a * e, -b, c * f * b - d * e, d * f + c * e * b, a * c];
  const out: V3[] = [];
  for (const [hw, z0, z1, y0, y1] of hull) for (const x of [-hw, hw]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
    out.push([jp.p[0] + m[0] * x + m[1] * y + m[2] * z, jp.p[1] + m[3] * x + m[4] * y + m[5] * z, jp.p[2] + m[6] * x + m[7] * y + m[8] * z]);
  }
  return out;
}

type Cam = Pick<Pose, "cam" | "look" | "up" | "fov">;
/** The camera's own axes (ahead, right, up), its distance from the point it looks at, and px per unit of slope. */
function axes(pose: Cam, h: number) {
  const f = unit(sub(pose.look, pose.cam));
  const r = unit(cross(f, pose.up));
  return { f, r, u: cross(r, f), D: Math.hypot(...sub(pose.look, pose.cam)), half: h / 2 / Math.tan((pose.fov * Math.PI) / 360) };
}

/** Where a point of the world lands on the screen (CSS px), and how far ahead of the camera it is. */
export function project(pose: Cam, screen: { w: number; h: number }, p: V3, lens: Lens = { x: 0, y: 0 }) {
  const c = axes(pose, screen.h);
  const v = sub(p, pose.cam), z = dot(v, c.f);
  return { x: screen.w / 2 + (dot(v, c.r) / z) * c.half + lens.x, y: screen.h / 2 - (dot(v, c.u) / z) * c.half + lens.y, z };
}

/**
 * How far the camera has to pull back along its line of sight (1: not at all) for every point to lie inside `safe`.
 * It keeps looking the same way at the same point; only its distance grows. Each point pulls with its weight
 * (0..1), so an aircraft that is leaving the flight lets go of the frame little by little, never at once.
 */
export function pullBack(pose: Cam, screen: { w: number; h: number }, pts: { p: V3; w: number }[], safe: Box, lens: Lens = { x: 0, y: 0 }, most = 4): number {
  const c = axes(pose, screen.h);
  // the safe frame's sides, in px from the point the camera looks at
  const R = safe.r - screen.w / 2 - lens.x, L = screen.w / 2 + lens.x - safe.l;
  const U = screen.h / 2 + lens.y - safe.t, B = safe.b - screen.h / 2 - lens.y;
  let s = 1;
  for (const { p, w } of pts) {
    if (w <= 0) continue;
    const q = sub(p, pose.look);
    // pulled back by s, the point sits x / (z + D s) px right of the centre and y / (z + D s) px above it
    const x = dot(q, c.r) * c.half, y = dot(q, c.u) * c.half, z = dot(q, c.f);
    let need = 1;
    if (x > 0 && R > 0) need = Math.max(need, (x / R - z) / c.D);
    if (x < 0 && L > 0) need = Math.max(need, (-x / L - z) / c.D);
    if (y > 0 && U > 0) need = Math.max(need, (y / U - z) / c.D);
    if (y < 0 && B > 0) need = Math.max(need, (-y / B - z) / c.D);
    s = Math.max(s, 1 + (Math.min(need, most) - 1) * w);
  }
  return s;
}

/** The part of the screen aircraft stay inside: under the bar at the top, a little in from the other sides. */
export function safeFrame(screen: Screen): Box {
  const m = Math.max(10, Math.round(Math.min(screen.w, screen.h) * 0.025));
  return { l: m, t: screen.nav + 6, r: screen.w - m, b: screen.h - m };
}

const meets = (a: Box, b: Box, gap = 0) => a.l < b.r + gap && a.r + gap > b.l && a.t < b.b + gap && a.b + gap > b.t;

/**
 * Where a single aircraft goes when it is seen from straight above, nose up, and how large it may be.
 * `words` are the boxes it must stay clear of: the title (top left), the caption (bottom left) and the flight log
 * (bottom right). Two ways are tried and the one that shows the aircraft larger wins: beside the words (the
 * aircraft keeps the screen's height and moves right, clear of the title and the caption), or between them (it
 * takes the band under the title and above the caption). `ppm` is the size the story asks for; the answer is
 * never larger.
 */
export function soloPlace(screen: Screen, hull: Hull, ppm: number, words: { title?: Box | null; caption?: Box | null; side?: Box | null }, gap = 16): Solo {
  const { w, h } = screen;
  const safe = safeFrame(screen);
  const [fore, wing] = hull;
  const len = wing[2] - fore[1];
  const boxesAt = (x: number, y: number, k: number): Box[] =>
    [fore, wing].map(([hw, z0, z1]) => ({ l: x - hw * k, r: x + hw * k, t: y + z0 * k, b: y + z1 * k }));
  const { title, caption, side } = words;

  // between the words
  const top = Math.max(safe.t, title ? title.b + gap : 0), bottom = Math.min(safe.b, caption ? caption.t - gap : h);
  const kBand = Math.max(0, Math.min(ppm, (bottom - top) / len, (safe.r - safe.l) / (2 * wing[0])));
  const band: Solo = { x: w / 2, y: (top + bottom) / 2 - ((fore[1] + wing[2]) / 2) * kBand, ppm: kBand };

  // beside the words: as large as the height allows, as near the middle as the words allow
  let best: Solo | null = null;
  const kTop = Math.min(ppm, (safe.b - safe.t) / len);
  for (let k = kTop; k > kTop * 0.5 && !best; k -= kTop * 0.02) {
    const y = clamp(h / 2, safe.t - fore[1] * k, safe.b - wing[2] * k);
    let x = w / 2;
    // push right, one step at a time, until neither box of the aircraft meets the title or the caption
    const push = () => {
      for (const word of [title, caption]) if (word) for (const b of boxesAt(x, y, k)) {
        if (meets(b, word, gap)) { x += word.r + gap - b.l; return true; }
      }
      return false;
    };
    for (let n = 0; n < 6 && push(); n++);
    const bs = boxesAt(x, y, k);
    const ok = bs.every((b) => b.r <= safe.r && !(side && meets(b, side, gap)) && !(title && meets(b, title, gap - 0.5)) && !(caption && meets(b, caption, gap - 0.5)));
    if (ok) best = { x, y, ppm: k };
  }
  return best && best.ppm >= band.ppm * 0.98 ? best : band;
}

/**
 * Give each label one of its candidate boxes: one that lies inside the frame and clear of every obstacle and of
 * the other labels; -1 when it has none, and the label is left out. `last` is what each label had a frame ago.
 * First every label that can stay where it was stays, so no label hops between two places that both work. Then
 * the others are placed, the one with the fewest free places first (so a label with one way out is not boxed in
 * by a neighbour that had several), each on the first free place of its list.
 */
export function placeLabels(cands: Box[][], obstacles: Box[], frame: Box, last: number[] = [], gap = 6): number[] {
  const taken: Box[] = [];
  const free = (b: Box) =>
    b.l >= frame.l && b.r <= frame.r && b.t >= frame.t && b.b <= frame.b && !obstacles.some((o) => meets(b, o, gap)) && !taken.some((o) => meets(b, o, gap));
  const pick = cands.map(() => -1);
  cands.forEach((list, i) => {
    const k = last[i] ?? -1;
    if (k >= 0 && k < list.length && free(list[k])) { pick[i] = k; taken.push(list[k]); }
  });
  const open = cands.map((_, i) => i).filter((i) => pick[i] < 0 && cands[i].length);
  while (open.length) {
    let at = 0, fewest = Infinity, first = -1;
    open.forEach((i, n) => {
      let count = 0, k0 = -1;
      cands[i].forEach((b, k) => { if (free(b)) { count++; if (k0 < 0) k0 = k; } });
      if (count < fewest) { fewest = count; at = n; first = k0; }
    });
    const [i] = open.splice(at, 1);
    if (first >= 0) { pick[i] = first; taken.push(cands[i][first]); }
  }
  return pick;
}

/**
 * The shot for this screen. `id` and `t` are the chapter and its progress; `solo` is where the lead goes in the
 * frames that show it alone (soloPlace, from the words as the page laid them out), or null.
 */
export function framePose(pose: Pose, id: string, t: number, screen: Screen, hulls: Hull[], solo: Solo | null): Shot {
  const aspect = screen.w / screen.h;
  let p = pose;
  const lens: Lens = { x: 0, y: 0 };
  let safe = safeFrame(screen);

  // Tall screens: a wider lens for the shots that show the whole flight. `pose.lens` is how wide the picture has to
  // be, in picture heights of the wide-screen shot; a screen narrower than that gets the difference from its lens.
  const widen = Math.max(1, p.lens / aspect);
  if (widen > 1) p = { ...p, fov: Math.min(70, (Math.atan(Math.tan((p.fov * Math.PI) / 360) * widen) * 360) / Math.PI) };
  if (aspect < 1.2) {
    // the formation's break to both sides is wider than a phone: draw the wings in on tall screens
    const sq = id === "formation" ? clamp((t - 0.5) / 0.4) : id === "mission" ? 1 - clamp(t / 0.06) : 0;
    if (sq > 0) {
      const k = 1 - 0.5 * sq * sq * (3 - 2 * sq);
      p = { ...p, jets: p.jets.map((j) => ({ ...j, p: [j.p[0] * k, j.p[1], j.p[2]] as V3 })) };
    }
    // The hero's headline stands above the flight there, not beside it. The camera looks at the middle of the
    // flight instead of the story's point beside it, and while the headline shows, the flight keeps to the part
    // of the screen under it (and over the flight log in the corner). Both are undone by the end of the chapter,
    // where the next one takes over.
    if (id === "hero") {
      const k = 1 - smooth(0.6, 1, t);
      const xs = p.jets.map((j) => j.p[0]), zs = p.jets.map((j) => j.p[2]);
      const d: V3 = [((Math.min(...xs) + Math.max(...xs)) / 2 - p.look[0]) * k, 0, ((Math.min(...zs) + Math.max(...zs)) / 2 - p.look[2]) * k];
      p = { ...p, cam: [p.cam[0] + d[0], p.cam[1], p.cam[2] + d[2]], look: [p.look[0] + d[0], p.look[1], p.look[2] + d[2]] };
      const headline = 1 - smooth(0.36, 0.6, t);
      if (screen.hero && headline > 0) {
        safe = { ...safe, t: safe.t + (screen.hero + 14 - safe.t) * headline, b: safe.b - 96 * headline };
        lens.y = ((safe.t + safe.b) / 2 - screen.h / 2) * headline;
      }
    }
  }

  // The lead alone, seen from above: moved to its place between the words, and no larger than fits there.
  if (solo && p.solo > 0.001) {
    const now = screen.h / 2 / Math.tan((p.fov * Math.PI) / 360) / Math.max(1, Math.hypot(...sub(p.look, p.cam)));
    const back = 1 + (Math.max(1, now / Math.max(solo.ppm, 1e-3)) - 1) * p.solo;
    lens.x = (solo.x - screen.w / 2) * p.solo;
    lens.y = (solo.y - screen.h / 2) * p.solo;
    if (back > 1) p = { ...p, cam: [0, 1, 2].map((i) => p.look[i] + (p.cam[i] - p.look[i]) * back) as V3 };
  }

  // Every aircraft of the flight whole inside the picture: the camera pulls back as far as that takes.
  if (p.fit > 0.001) {
    const pts: { p: V3; w: number }[] = [];
    p.jets.forEach((j, i) => {
      const w = p.fit * smooth(0.85, 1, j.v);
      if (w > 0 && hulls[i]) for (const q of hullPoints(hulls[i], j)) pts.push({ p: q, w });
    });
    const s = pullBack(p, screen, pts, safe, lens);
    if (s > 1) p = { ...p, cam: [0, 1, 2].map((i) => p.look[i] + (p.cam[i] - p.look[i]) * s) as V3 };
  }
  return { pose: p, lens };
}

/** How far the globe's marker stems reach from its centre, in radii (its glow reaches 1.06). */
export const GLOBE_REACH = 1.07;
/**
 * How far from the globe's centre its camera has to stand for all of the globe to show in a picture of this shape,
 * with 4% of the picture's shorter side to spare. Never nearer than `near`, where it stands on a wide screen.
 */
export function globeDistance(fov: number, aspect: number, near: number): number {
  const half = Math.tan((fov * Math.PI) / 360) * Math.min(1, aspect) * 0.96;
  return Math.max(near, (GLOBE_REACH * Math.sqrt(1 + half * half)) / half);
}
