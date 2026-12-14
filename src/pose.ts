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
  grid: number; gcam: V3; glook: V3; zones0: number; zones1: number; arcs0: number; arcs1: number;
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
  cloud: 0.55, rings: 0, rays: 1, fade: 0,
  grid: 0, gcam: [0, 160, 150], glook: [0, 0, 0], zones0: 0, zones1: 0, arcs0: 0, arcs1: 0,
};
const P = (o: Partial<Pose>): Pose => ({ ...base, ...o });

/* --- the keys ------------------------------------------------------ */

// Hero: the formation comes in heading up and to the left, then banks hard right into the turn the story follows.
// Negative roll is right wing down (a right turn); the ground slides along each heading, so the turn reads as flight.
const heroYaw = -34 * D;
const hero0 = P({
  cam: [-49, 220, 86], look: [-72, 0, 20], up: UP_TOP, fov: 30,
  jets: formation(24 * D, 1, [0, 0, 0], 6 * D, 10 * D),
  burn: 1, cloud: 0.42, rings: 0.55, rays: 1, speed: 0.9,
});
const heroTurn = P({ ...hero0, cam: [-30, 196, 76], look: [-50, 0, 17], jets: formation(-8 * D, 1.02, [0, 0, 0], 7 * D, -34 * D), speed: 1 });
const heroOut = P({ ...hero0, cam: [-30, 170, 62], look: [-50, 0, 13], jets: formation(heroYaw, 1, [0, 0, 0], 8 * D, -8 * D), speed: 0.8 });
const hero1 = P({ ...hero0, cam: [-18, 134, 40], look: [-30, 0, 6], jets: formation(heroYaw * 0.6, 1.05, [0, 0, 0], 5 * D, -4 * D), speed: 0.6 });

const specsLead = (roll = 0): JetPose[] => {
  const f = formation(0, 1);
  f[0] = { p: [0, 0, 0], r: [0, 0, roll], v: 1 };
  f[1] = { p: [-110, 0, 40], r: [0, 18 * D, -30 * D], v: 0 };
  f[2] = { p: [110, 0, 40], r: [0, -18 * D, 30 * D], v: 0 };
  f[3] = { p: [-170, 0, 60], r: [0, 20 * D, -30 * D], v: 0 };
  f[4] = { p: [170, 0, 60], r: [0, -20 * D, 30 * D], v: 0 };
  return f;
};
const specs0 = P({ cam: [0, 84, 0.01], look: [0, 0, 0], up: UP_TOP, jets: specsLead(0), burn: 0.55, rings: 0.75, cloud: 0.3, rays: 0.8 });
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
const m0 = P({ cam: [0, 46, 118], look: [-8, -8, -10], up: UP_Y, fov: 32, jets: formation(0, 0.9), burn: 0.6, cloud: 0.9, speed: 0.6, rays: 0.7 });
const m0b = P({ ...m0, cam: [-6, 38, 96] });
const m1 = P({ cam: [0, 82, 0.01], look: [0, 0, 0], up: UP_TOP, fov: 30, jets: specsLead(0), blueprint: 1, burn: 0.3, cloud: 0.25, rings: 0.8, rays: 0.5, speed: 0.4 });
const m1b = P({ ...m1, cam: [0, 74, 0.01] });
const m2 = P({ cam: [58, 9, -16], look: [0, 0, 2], up: UP_Y, fov: 28, jets: formation(0, 0.9), burn: 1, cloud: 0.8, speed: 1, rays: 0.6 });
const m2b = P({ ...m2, cam: [50, 6, 4] });
const m3 = P({ cam: [0, 70, 0.01], look: [0, 0, 0], up: UP_TOP, jets: specsLead(0), scan: 0, burn: 0.5, cloud: 0.3, rings: 0.6, rays: 0.6 });
const m3b = P({ ...m3, scan: 1 });
const m4 = P({ cam: [0, -8, 92], look: [0, 6, -40], up: UP_Y, fov: 34, jets: formation(0, 0.9, [0, 0, 0], 9 * D), burn: 1, cloud: 0.7, speed: 1, rays: 1 });
const m4mid = P({ ...m4, jets: formation(0, 0.9, [0, 8, -30], 7 * D) });
const m4b = P({ ...m4, cam: [0, 40, 150], look: [0, -40, -40], jets: formation(0, 0.92, [0, 4, -20], 2 * D), cloud: 0.4, speed: 0.6 });

// Network: the same world from high above. The formation keeps flying; the partner map lights up on the land below.
const nJets = (z: number) => formation(0, 0.9, [0, 0, z], 0, 0, 1);
const nIn = P({ ...m4b, grid: 0, zones0: 0, arcs0: 0, drift: 0.6 });
const n0 = P({ cam: [0, 330, 330], look: [0, -300, -20], up: UP_Y, fov: 34, jets: nJets(195), burn: 0.6, cloud: 0.12, rays: 0.3, speed: 0.4, drift: 0.06,
  grid: 1, zones0: 1, arcs0: 1, glook: [0, 0, 0] });
const n1 = P({ ...n0, cam: [0, 470, 470], look: [0, -300, -40], jets: nJets(245), zones1: 1, arcs1: 1, glook: [0, 0, -10] });
const nOut = P({ ...n1, fade: 1 });

export type Keys = [number, Pose][];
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
  network: [[0, nIn], [0.12, n0], [0.42, n0], [0.6, n1], [0.9, n1], [1, nOut]],
};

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
  const m1 = ((c - a) / Math.max(tc - ta, 1e-6)) * span;
  const m2 = ((d - b) / Math.max(td - tb, 1e-6)) * span;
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
