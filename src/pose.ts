/**
 * A Pose is everything the stage needs for one frame. The story is a list of
 * poses per chapter, keyed by the chapter's local scroll progress (0..1);
 * the stage shows the eased blend of the two keys around the current point.
 */
export type V3 = [number, number, number];
export type JetPose = { p: V3; r: V3; v: number };
export type Pose = {
  cam: V3; look: V3; up: V3; fov: number;
  jets: JetPose[];
  burn: number; blueprint: number; scan: number; speed: number; life: number;
  /** how fast the ground slides by, as a share of flying speed (the network chapter nearly holds still) */
  drift: number;
  cloud: number; rings: number; rays: number; fade: number;
  /** how much of the frame's words show: titles, captions, labels on the land, the flight log */
  copy: number;
  grid: number; gcam: V3; glook: V3; zones0: number; zones1: number; arcs0: number; arcs1: number;
  /** 1: every aircraft of the flight stays whole inside the picture on any screen (the camera pulls back as far as
   *  that takes, src/frame.ts); 0: a close-up or an exit, where aircraft may leave the frame */
  fit: number;
  /** 1: the lead is shown alone from straight above, and is placed between the words on the screen */
  solo: number;
  /** how wide the picture has to be, in heights of this shot's own picture: a screen narrower than that gets a
   *  wider lens (0: never; a single aircraft seen nose up fits a tall screen as it is) */
  lens: number;
  /** 0..1: the lead's shine held under a soft ceiling (it rolls close to the camera in the network's break) */
  glare: number;
};

const D = Math.PI / 180;
const UP_TOP: V3 = [0, 0, -1];
const UP_Y: V3 = [0, 1, 0];

/** Formation slots in metres, before the formation's yaw: SR-71 centre, F-22 either side, F-35 outboard left. */
export function formation(yaw = 0, spread = 1, at: V3 = [0, 0, 0], pitch = 0, roll = 0, stagger = 1): JetPose[] {
  const slots: V3[] = [
    [0, 0, 0],
    [-24 * spread, 0, 12 * stagger],
    [24 * spread, 0, 12 * stagger],
    [-46 * spread, 0, 24 * stagger],
    [46 * spread, 0, 24 * stagger],
  ];
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return slots.map(([x, y, z]) => ({
    p: [at[0] + x * c + z * s, at[1] + y, at[2] - x * s + z * c] as V3,
    r: [pitch, yaw, roll] as V3,
    v: 1,
  }));
}

const base: Pose = {
  cam: [0, 120, 0.01], look: [0, 0, 0], up: UP_TOP, fov: 30,
  jets: formation(),
  burn: 0.6, blueprint: 0, scan: 0, speed: 0.3, life: 1, drift: 1,
  cloud: 0.55, rings: 0, rays: 1, fade: 0, copy: 1,
  grid: 0, gcam: [0, 160, 150], glook: [0, 0, 0], zones0: 0, zones1: 0, arcs0: 0, arcs1: 0,
  fit: 1, solo: 0, lens: 1.05, glare: 0,
};
const P = (o: Partial<Pose>): Pose => ({ ...base, ...o });

/* --- the keys ------------------------------------------------------ */

// Hero: the formation comes in heading up and to the left, then banks hard right into the turn the story follows.
// Negative roll is right wing down (a right turn); the ground slides along each heading, so the turn reads as flight.
// On a wide screen the headline fills the upper left of the opening frame; the flight is composed into what is left:
// the lead and its right wing in the strip beside the headline, the left wing trailing down under it. All five are
// whole in the picture from the first frame (the camera stands back far enough for the right-hand escort).
const heroYaw = -34 * D;
const hero0 = P({
  cam: [-24.5, 253, 98], look: [-51, 0, 22], up: UP_TOP, fov: 30,
  jets: formation(24 * D, 1, [0, 0, 0], 6 * D, 10 * D),
  burn: 1, cloud: 0.42, rings: 0.55, rays: 1, speed: 0.9, lens: 0.8,
});
const heroTurn = P({ ...hero0, cam: [-2, 196, 76], look: [-22, 0, 17], jets: formation(-8 * D, 1.02, [0, 0, 0], 7 * D, -34 * D), speed: 1 });
const heroOut = P({ ...hero0, cam: [-4, 170, 62], look: [-24, 0, 13], jets: formation(heroYaw, 1, [0, 0, 0], 8 * D, -8 * D), speed: 0.8 });
// the camera closes on the lead here and the escorts fly out of the picture: the frame lets them go
const hero1 = P({ ...hero0, cam: [-18, 134, 40], look: [-30, 0, 6], jets: formation(heroYaw * 0.6, 1.05, [0, 0, 0], 5 * D, -4 * D), speed: 0.6, fit: 0 });

const specsLead = (roll = 0): JetPose[] => {
  const f = formation(0, 1);
  f[0] = { p: [0, 0, 0], r: [0, 0, roll], v: 1 };
  f[1] = { p: [-110, 0, 40], r: [0, 18 * D, -30 * D], v: 0 };
  f[2] = { p: [110, 0, 40], r: [0, -18 * D, 30 * D], v: 0 };
  f[3] = { p: [-170, 0, 60], r: [0, 20 * D, -30 * D], v: 0 };
  f[4] = { p: [170, 0, 60], r: [0, -20 * D, 30 * D], v: 0 };
  return f;
};
const specs0 = P({ cam: [0, 84, 0.01], look: [0, 0, 0], up: UP_TOP, jets: specsLead(0), burn: 0.55, rings: 0.75, cloud: 0.3, rays: 0.8, solo: 1, lens: 0 });
const specs1 = P({ ...specs0, cam: [0, 80, 0.01], jets: specsLead(-4 * D) });

const form0 = P({ cam: [0, 190, 30], look: [0, 0, 27], up: UP_TOP, jets: formation(0, 1), burn: 0.7, rings: 0.3, cloud: 0.4 });
const form1 = P({ ...form0, cam: [0, 180, 28], look: [0, 0, 26], jets: formation(0, 0.96, [0, 0, 0], 0, 0, 0.9) });

// The break: the lead holds the centre, each pair peels outward, banking away, and settles wide on its own side.
const split = (outward: number, bankDeg: number, wide: number): JetPose[] => {
  const slot = (x: number, z: number, side: number, k: number): JetPose => ({
    p: [x * wide, 0, z],
    r: [0, side * outward * k * D, side * bankDeg * k * D],
    v: 1,
  });
  return [
    { p: [0, 0, 24], r: [0, 0, 0], v: 1 },
    slot(-46, 15, 1, 1), slot(46, 15, -1, 1),
    slot(-86, 21, 1, 1.25), slot(86, 21, -1, 1.25),
  ];
};
const formBreak = P({ ...form1, cam: [0, 196, 24], look: [0, 0, 22], jets: split(9, 24, 0.82), speed: 0.7 });
const formSplit = P({ ...form1, cam: [0, 206, 22], look: [0, 0, 20], jets: split(2, 5, 1), rings: 0, speed: 0.6 });

// Mission: five beats across the chapter (0, .2, .4, .6, .8)
// (the chase shots ask for a wide picture: all five abreast, seen from behind)
const m0 = P({ cam: [0, 52, 150], look: [0, -8, -10], up: UP_Y, fov: 32, jets: formation(0, 0.9), burn: 0.6, cloud: 0.9, speed: 0.6, rays: 0.7, lens: 1.5 });
const m0b = P({ ...m0, cam: [-4, 44, 134] });
const m1 = P({ cam: [0, 82, 0.01], look: [0, 0, 0], up: UP_TOP, fov: 30, jets: specsLead(0), blueprint: 1, burn: 0.3, cloud: 0.25, rings: 0.8, rays: 0.5, speed: 0.4, solo: 1, lens: 0 });
const m1b = P({ ...m1, cam: [0, 74, 0.01] });
// Build is a close-up from the lead's side: the escorts nearest the camera reach out of the picture on purpose
const m2 = P({ cam: [58, 9, -16], look: [0, 0, 2], up: UP_Y, fov: 28, jets: formation(0, 0.9), burn: 1, cloud: 0.8, speed: 1, rays: 0.6, fit: 0, lens: 1.5 });
const m2b = P({ ...m2, cam: [50, 6, 4] });
const m3 = P({ cam: [0, 70, 0.01], look: [0, 0, 0], up: UP_TOP, jets: specsLead(0), scan: 0, burn: 0.5, cloud: 0.3, rings: 0.6, rays: 0.6, solo: 1, lens: 0 });
const m3b = P({ ...m3, scan: 1 });
// Governance: the flight climbs away, seen from high on its six. From there the tops of the aircraft show and every
// flame trails toward the bottom of the picture, so nobody can take the tails for noses. (Seen from straight
// behind, a lit engine is a bare orange disc, and the flight reads as if it were coming at the camera.)
const m4 = P({ cam: [0, 36, 120], look: [0, 4, -30], up: UP_Y, fov: 34, jets: formation(0, 0.82, [0, 0, 0], 9 * D), burn: 1, cloud: 0.7, speed: 1, rays: 1, lens: 1.5 });
const m4mid = P({ ...m4, jets: formation(0, 0.82, [0, 7, -28], 7 * D) });
const m4b = P({ ...m4, cam: [0, 58, 150], look: [0, -40, -40], jets: formation(0, 0.92, [0, 4, -20], 2 * D), cloud: 0.4, speed: 0.6 });

// Network: the same world from high above. The formation keeps flying; the partner map lights up on the land below.
const nJets = (z: number) => formation(0, 0.9, [0, 0, z], 0, 0, 1);
const nIn = P({ ...m4b, grid: 0, zones0: 0, arcs0: 0, drift: 0.6 });
// (the map is about 270 m across with the partners on it and 430 m with the industries: on a tall screen the lens
// opens just that far, so the map is as large as the screen's width allows)
const n0 = P({ cam: [0, 330, 330], look: [0, -300, -20], up: UP_Y, fov: 34, jets: nJets(195), burn: 0.6, cloud: 0.12, rays: 0.3, speed: 0.4, drift: 0.06,
  grid: 1, zones0: 1, arcs0: 1, glook: [0, 0, 0], lens: 0.62 });
const n1 = P({ ...n0, cam: [0, 470, 470], look: [0, -300, -40], jets: nJets(245), zones1: 1, arcs1: 1, glook: [0, 0, -10], lens: 0.8 });

// The break, between the Industries frame and the bench (Fuad's notes of 21 Dec 2026 on his sketch of that frame).
// The flight first comes up toward the camera, slowly, until the aircraft are large. Then the four wingmen roll into
// turns away from the lead and fly banked arcs out of the picture to their own sides, the outer pair first and further
// round. The lead keeps coming and flies on up the picture, twisting as it goes: one whole roll, and it is larger;
// then a second that carries it up and in toward the camera, its underside passing close, until its nose is out of
// the top of the picture. The screen goes black with that roll some 70% done and still turning, and the bench comes
// up over the black. (Fuad, round 5: four rolls felt endless; one, and seventy percent of another.) The camera holds still throughout: the map stays where it was and only the aircraft move.
//
// The break is paced in screens of scroll, not in the chapter's progress, so it keeps its pace whatever the
// chapter's length. NETWORK_LEN is the chapter's --len in index.html (tools/tests/pose.test.mjs holds them equal).
export const NETWORK_LEN = 590;
/** The chapter's progress at which the break starts, and the last one it is keyed to. The keys run past 1: from
 *  there the pinned frame is on its way out and the next section is coming up over it (see `exitOf` in main.ts). */
// (it starts where it always did: 0.78 of the way through the chapter when its --len was 460, the same scroll from
// the chapter's top)
export const BREAK = { from: (0.78 * (460 - 100)) / (NETWORK_LEN - 100), to: NETWORK_LEN / (NETWORK_LEN - 100) + 0.015 };
/** Screens of scroll since the break started, at the chapter's progress t. */
export const breakScreens = (t: number) => ((t - BREAK.from) * (NETWORK_LEN - 100)) / 100;

/** A wingman's way out: metres flown straight before the turn, degrees of turn, metres the turn takes and its
 *  steepest bank in degrees; then the bank it keeps and the degrees per metre it goes on turning. It never rolls
 *  out level: a level wing out on the right of this frame mirrors the sun into the camera and burns out to white. */
type Peel = { wait: number; turn: number; over: number; bank: number; keep: number; creep: number };
// The turns are tight and go past square: seen from above and behind, a wide turn would carry a wingman up the
// picture (forward is up) before it went out to the side; a snap turn past 90 degrees sends it out sideways and a
// little back toward the camera, so it swells as it leaves the frame, a fly-by on either side of the lead.
const INNER: Peel = { wait: 0, turn: 112, over: 42, bank: 72, keep: 55, creep: 0.04 };
const OUTER: Peel = { wait: 0, turn: 124, over: 38, bank: 76, keep: 58, creep: 0.05 };
/** When the wingmen start their turns (screens into the break), how fast they fly (metres per screen of scroll),
 *  and how far they have flown when they start to go (they are gone 60 m on: by then out of a 21:9 picture). */
export const PEEL = { from: 0.8, speed: 175, gone: 55 };
/** The lead's rolls, to the right: where each starts and ends (screens into the break) and how far it turns
 *  (turns). One whole roll; then a second whole one that the dark cuts off at CUT of the way round (DARK.to falls
 *  inside it), so the lead is still turning as the screen goes black. */
export const ROLLS: [number, number, number][] = [[1.05, 1.55, 1], [1.62, 2.3424, 1]];
export const CUT = 0.7;

const unit = (x: number) => Math.min(1, Math.max(0, x));
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm3 = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
/** The network camera's view direction, and the picture's up (world up, square to the view: the stage builds the
 *  camera with lookAt and up Y). */
const FWD = norm3(sub3(n1.look, n1.cam));
const SUP = norm3([-FWD[1] * FWD[0], 1 - FWD[1] * FWD[1], -FWD[1] * FWD[2]]);
const TAN = Math.tan((n1.fov * D) / 2);
/** The point `dist` metres ahead of the network's camera and `y` up the picture from its middle, in half heights of
 *  a wide screen's picture (a tall screen's wider lens shows it a little nearer the middle). */
const inView = (dist: number, y: number): V3 => [0, 1, 2].map((i) => n1.cam[i] + FWD[i] * dist + SUP[i] * y * dist * TAN) as V3;
const leadFrom = sub3(n1.jets[0].p, n1.cam);
const dist0 = dot3(leadFrom, FWD), y0 = dot3(leadFrom, SUP) / (dist0 * TAN);

/** A smooth curve through keyed values that never overshoots between them and starts and ends at rest (monotone
 *  cubic, Fritsch and Carlson). */
function curve(keys: [number, number][]): (x: number) => number {
  const n = keys.length, xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
  const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
  const m = ys.map((_, i) => (i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], u = (x - xs[i]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * ys[i] + (u3 - 2 * u2 + u) * h * m[i] + (-2 * u3 + 3 * u2) * ys[i + 1] + (u3 - u2) * h * m[i + 1];
  };
}
/** The lead's way in: at s screens into the break, its distance from the camera (metres) and its height in the
 *  picture (half heights up from the middle). Large through the first roll and a little up the picture; then in
 *  the second it comes in close and on up (forward is up), until its nose is out of the top as the screen goes
 *  black. */
const LEAD_WAY: [number, number, number][] = [
  [0, dist0, y0], [0.95, 100, -0.1], [1.55, 80, 0.02], [2.08, 30, 0.85], [2.7, 18, 1.2],
];
export const leadDist = curve(LEAD_WAY.map(([s, d]) => [s, d]));
const leadY = curve(LEAD_WAY.map(([s, , y]) => [s, y]));
/** The second roll ends in the dark: the screen goes to black quickly, just after the lead's underside has passed
 *  close and with the roll CUT of the way round, before the bench's words come up. */
export const DARK = { from: 1.95, to: 2.08 };
const step01 = (x: number) => { const u = unit(x); return u * u * (3 - 2 * u); };
const rollAt = (s: number) => -2 * Math.PI * ROLLS.reduce((a, [s0, s1, n]) => a + n * step01((s - s0) / (s1 - s0)), 0);
/** Metres a wingman has flown since the turns began: a short run-up, then the steady pace. */
const wingFlown = (s: number) => {
  const run = Math.max(0, s - PEEL.from), ramp = 0.1;
  return PEEL.speed * (run - ramp * (1 - Math.exp(-run / ramp)));
};
/** Where a wingman is after d metres of its way out. Its heading swings through a smooth step over the turn, then
 *  creeps on; its path is that heading followed metre by metre; the bank comes on with the turn and eases to the
 *  little it keeps. */
function peel(from: JetPose, k: Peel, d: number): JetPose {
  const side = Math.sign(from.p[0]); // left of the lead turns left, right of it turns right
  const heading = (s: number) => {
    const u = unit((s - k.wait) / k.over);
    return (k.turn * u * u * (3 - 2 * u) + k.creep * Math.max(0, s - k.wait - k.over)) * D;
  };
  let x = from.p[0], z = from.p[2];
  for (let s = 0; s < d; s += 2) {
    const ds = Math.min(2, d - s), h = heading(s + ds / 2);
    x += side * Math.sin(h) * ds;
    z -= Math.cos(h) * ds;
  }
  const u = unit((d - k.wait) / k.over);
  const bank = Math.max(k.bank * (1 - (2 * u - 1) ** 4), u > 0.5 ? k.keep : 0);
  // positive yaw is a left turn, positive roll is left wing down
  return { p: [x, from.p[1], z], r: [0, -side * heading(d), -side * bank * D], v: 1 };
}
/** Each wingman's place in the flight, from the lead, as the network frame holds it. */
const SLOTS: V3[] = n1.jets.slice(1).map((j) => sub3(j.p, n1.jets[0].p));
function nBreak(t: number): Pose {
  const s = breakScreens(t);
  // the flight comes up as one, and the wingmen keep coming with the lead as they turn out
  const flight = inView(leadDist(s), leadY(s));
  const d = wingFlown(s);
  const wing = SLOTS.map((o, i): JetPose => {
    const w = peel({ p: [flight[0] + o[0], flight[1] + o[1], flight[2] + o[2]], r: [0, 0, 0], v: 1 }, i < 2 ? INNER : OUTER, d);
    return { ...w, v: 1 - unit((d - PEEL.gone) / 60) };
  });
  return P({
    ...n1,
    jets: [{ p: inView(leadDist(s), leadY(s)), r: [0, 0, rollAt(s)], v: 1 }, ...wing],
    burn: 0.6 + 0.4 * unit(s / 0.3),
    copy: 1 - unit(s / 0.15),
    // the wingmen fly out of the picture and the lead comes nearer than any frame holds: the frame lets them go
    fit: 1 - unit(s / 0.12),
    // close to the camera the lead flies steady: the idle sway that reads as life far off would read as a wobble
    life: 1 - 0.75 * unit((s - 0.9) / 0.4),
    glare: unit((s - 0.8) / 0.3),
    fade: step01((s - DARK.from) / (DARK.to - DARK.from)),
  });
}
export type Keys = [number, Pose][];
const nBreakKeys: Keys = [];
const BREAK_STEP = 0.01;
for (let i = 1; BREAK.from + i * BREAK_STEP < BREAK.to + 1e-9; i++) nBreakKeys.push([BREAK.from + i * BREAK_STEP, nBreak(BREAK.from + i * BREAK_STEP)]);
// a key exactly where the dark starts and one where it is whole: the quick fade is 0 up to the first, 1 from the second
for (const s of [DARK.from, DARK.to]) {
  const t = BREAK.from + (s * 100) / (NETWORK_LEN - 100);
  for (let i = nBreakKeys.length - 1; i >= 0; i--) if (Math.abs(nBreakKeys[i][0] - t) < BREAK_STEP / 3) nBreakKeys.splice(i, 1);
  nBreakKeys.push([t, nBreak(t)]);
}
nBreakKeys.sort((a, b) => a[0] - b[0]);
/** The network's own beats keep the scroll they had before the break was lengthened (the chapter's --len was 460):
 *  a progress of that chapter, as a progress of this one. */
const NET = (t: number) => (t * (460 - 100)) / (NETWORK_LEN - 100);
/** Where each of the network's two beats (the partners, the industries) begins and the last one ends. */
export const NETWORK_BEATS = [0, NET(0.5), 1];

export const STORY: Record<string, Keys> = {
  hero: [[0, hero0], [0.45, heroTurn], [0.75, heroOut], [1, hero1]],
  specs: [[0, P({ ...hero1, rings: 0.6 })], [0.18, specs0], [0.85, specs1], [1, specs1]],
  formation: [[0, specs1], [0.2, form0], [0.48, form1], [0.7, formBreak], [0.9, formSplit], [1, formSplit]],
  mission: [
    [0, formSplit], [0.06, m0], [0.15, m0b],
    [0.2, m1], [0.33, m1b],
    [0.4, m2], [0.53, m2b],
    [0.6, m3], [0.73, m3b],
    [0.8, m4], [0.9, m4mid], [1, m4b],
  ],
  network: [[0, nIn], [NET(0.11), n0], [NET(0.42), n0], [NET(0.58), n1], [BREAK.from, n1], ...nBreakKeys],
};

/** The frames that show the lead alone from above, each at its closest: what the page measures its words against
 *  to place the aircraft between them (src/frame.ts, soloPlace). */
export const SOLO: Record<string, Pose> = { specs: specs1, "mission-1": m1b, "mission-3": m3 };

/* --- blending ------------------------------------------------------ */

const ease = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lv = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function mix(a: Pose, b: Pose, t: number): Pose {
  const o = {} as Pose;
  for (const k of Object.keys(a) as (keyof Pose)[]) {
    const va = a[k] as unknown, vb = b[k] as unknown;
    if (k === "jets") {
      o.jets = a.jets.map((j, i) => ({ p: lv(j.p, b.jets[i].p, t), r: lv(j.r, b.jets[i].r, t), v: lerp(j.v, b.jets[i].v, t) }));
    } else if (Array.isArray(va)) {
      (o as Record<string, unknown>)[k] = lv(va as V3, vb as V3, t);
    } else {
      (o as Record<string, unknown>)[k] = lerp(va as number, vb as number, t);
    }
  }
  return o;
}

/** Hermite step between b and c with tangents from their neighbours, scaled for uneven key spacing. */
function herm(a: number, b: number, c: number, d: number, ta: number, tb: number, tc: number, td: number, u: number, clampIt: boolean) {
  const span = tc - tb;
  let m1 = ((c - a) / Math.max(tc - ta, 1e-6)) * span;
  let m2 = ((d - b) / Math.max(td - tb, 1e-6)) * span;
  if (clampIt) {
    // a level (a fade, a glow) runs one way between two keys: a tangent against the step, or steeper than three
    // times it, is cut back (Fritsch and Carlson), so a quick fade to black neither dips before it starts nor bulges
    const step = c - b;
    if (step === 0) return b;
    if (m1 * step < 0) m1 = 0; else if (Math.abs(m1) > 3 * Math.abs(step)) m1 = 3 * step;
    if (m2 * step < 0) m2 = 0; else if (Math.abs(m2) > 3 * Math.abs(step)) m2 = 3 * step;
  }
  const u2 = u * u, u3 = u2 * u;
  const v = (2 * u3 - 3 * u2 + 1) * b + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * c + (u3 - u2) * m2;
  return clampIt ? Math.min(Math.max(v, Math.min(b, c)), Math.max(b, c)) : v;
}

function smoothAt(keys: Keys, i: number, u: number): Pose {
  const k = (j: number) => keys[Math.max(0, Math.min(keys.length - 1, j))];
  const [ta, A] = k(i - 2), [tb, B] = k(i - 1), [tc, C] = k(i), [td, Dk] = k(i + 1);
  const TA = i - 2 < 0 ? tb - (tc - tb) : ta, TD = i + 1 >= keys.length ? tc + (tc - tb) : td;
  const o = {} as Pose;
  for (const key of Object.keys(B) as (keyof Pose)[]) {
    if (key === "jets") {
      o.jets = B.jets.map((_, n) => {
        const f = (sel: (j: JetPose) => V3, x: number): number => herm(sel(A.jets[n])[x], sel(B.jets[n])[x], sel(C.jets[n])[x], sel(Dk.jets[n])[x], TA, tb, tc, TD, u, false);
        return {
          p: [f((j) => j.p, 0), f((j) => j.p, 1), f((j) => j.p, 2)] as V3,
          r: [f((j) => j.r, 0), f((j) => j.r, 1), f((j) => j.r, 2)] as V3,
          v: lerp(B.jets[n].v, C.jets[n].v, ease(u)),
        };
      });
    } else if (Array.isArray(B[key])) {
      const g = (P0: Pose) => P0[key] as V3;
      (o as Record<string, unknown>)[key] = [0, 1, 2].map((x) => herm(g(A)[x], g(B)[x], g(C)[x], g(Dk)[x], TA, tb, tc, TD, u, false));
    } else {
      const g = (P0: Pose) => P0[key] as number;
      (o as Record<string, unknown>)[key] = herm(g(A), g(B), g(C), g(Dk), TA, tb, tc, TD, u, true);
    }
  }
  return o;
}

/** Chapters that flow as one continuous move; the others hold on each beat. */
const SMOOTH = new Set(["hero", "specs", "formation", "network"]);

export function sample(keys: Keys, t: number, chapter = ""): Pose {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, p1] = keys[i];
    if (t <= t1) {
      const [t0, p0] = keys[i - 1];
      const u = (t - t0) / Math.max(t1 - t0, 1e-6);
      return SMOOTH.has(chapter) ? smoothAt(keys, i, u) : mix(p0, p1, ease(u));
    }
  }
  return keys[keys.length - 1][1];
}
