/**
 * The five aircraft of the formation. Order matters: story poses index them.
 *   0 SR-71 Blackbird (lead, centre)
 *   1 F-22 Raptor (left of lead)    2 F-22 Raptor (right of lead)
 *   3 F-35 Lightning II (outboard left)    4 F-35 Lightning II (outboard right)
 *
 * Models: CC BY 4.0 printable models from Thingiverse, converted by tools/stl2glb.mjs; credited on /credits.html.
 * `fix` turns each file so its nose points to -Z and its top faces +Y.
 * Lengths are the real aircraft lengths in metres, so the formation is to scale.
 *
 * Every position below is in the jet frame in metres (x across, y up, z along the body with the nose at -z) and
 * was measured on the model itself; tools/tests/models.test.mjs holds each one to the mesh.
 */
import type { BigNumber, IntakeOpts } from "./detail";

export type JetSpec = {
  key: string;
  name: string;
  url: string;
  length: number;
  fix: [number, number, number];
  color: number;
  metalness: number;
  roughness: number;
  /** engine exit centres in metres, x across, y up: on each engine's own axis, measured from the model */
  nozzles: [number, number][];
  /** where the exit plane (the nozzle's lip) sits along the body, as a fraction of half-length behind centre */
  nozzleZ: number;
  /** the duct's half width and half height in metres, 0.3 m in from the lip */
  nozzleR: [number, number];
  /**
   * how far the duct's own wall reaches from the axis where it flares toward the lip, in duct half sizes. Measured
   * on the mesh: it lies in the clear ring between the duct's wall and the nearest other skin that faces the
   * engine (a fin root, a wing fairing, a tail boom), so only the duct glows.
   */
  nozzleWall: number;
  /** how far the open duct runs forward from the exit plane to its back wall, in metres */
  nozzleDepth: number;
  /** the nozzle's outer shell: half width and half height at the lip, then at the forward end of its petals */
  nozzleOut: [number, number, number, number];
  /** how far the petals run forward of the lip, in metres */
  nozzlePetal: number;
  /** petals around a round nozzle; 0 for a flat, two-dimensional nozzle (the F-22's) */
  nozzlePetals: number;
  plume: number;
  plumeWidth: number;
  /** the mouth of the right intake (the left one mirrors it): a box or a ring seen from the front, from lip to back wall */
  intake: IntakeOpts;
  /** tail code painted in the left wing's walkway; its last two characters are the number on the fins */
  code: string;
  /** a number of its own, painted large on the upper surface and on the fins instead of the code's */
  number?: BigNumber;
  /** the clear area on the outer face of each fin, in the side view: z0, y0, size along z, size along y */
  fin: [number, number, number, number];
  /**
   * the cockpit glass in plan view: centre z, half length, half width, and the height of its top. The panes
   * themselves are drawn from src/livery.ts; this box is what a tap on the cockpit is measured against.
   * tint is the glass colour, linear rgb.
   */
  canopy: { z: number; len: number; half: number; y: number; tint: [number, number, number] };
  /** panel size in metres: across, along */
  seam: [number, number];
  /**
   * the whole aircraft in two boxes, nose first: the forebody, then the part that carries the wings and fins. Each
   * is its half width, where it starts and ends along the body, and its lowest and highest point. The framing
   * (src/frame.ts) keeps these inside the picture and clear of the words.
   */
  boxes: [number, number, number, number, number][];
};

// Model files live in public/models. A preview host that stores them elsewhere passes their urls at build time:
// VITE_MODELS='{"sr71":"…","f22":"…","f35":"…"}' npm run build
// (`?.`: the model tests load this file in plain Node, where there is no build environment.)
const MODEL_URLS: Record<string, string> = JSON.parse(import.meta.env?.VITE_MODELS || "{}");
const model = (key: string) => MODEL_URLS[key] ?? `models/${key}.glb`;

/**
 * Where the four callouts of the specs chapter touch the lead aircraft: points on its skin, read off the model in
 * the jet frame (metres), so every dot sits on the aircraft from any camera.
 */
export const LEAD_CALLOUTS: [number, number, number][] = [
  [0, -1.17, -14.5], // nose
  [-3.88, -1.85, -1.5], // left inlet spike, at its tip
  [4.1, -0.19, 6.5], // right nacelle, on top
  [-8.0, -1.45, 11.6], // left wing tip
];

const SR71: JetSpec = {
  key: "sr71",
  name: "SR-71 Blackbird",
  url: model("sr71"),
  length: 32.74,
  fix: [-Math.PI / 2, 0, Math.PI],
  color: 0x34373c,
  metalness: 0.62,
  roughness: 0.36,
  nozzles: [[-4.12, -1.04], [4.12, -1.04]],
  nozzleZ: 0.8027,
  nozzleR: [0.79, 0.79],
  nozzleWall: 1.1,
  nozzleDepth: 0.8,
  nozzleOut: [0.83, 0.83, 0.98, 0.98],
  nozzlePetal: 1.3,
  nozzlePetals: 24,
  plume: 11,
  plumeWidth: 1.5,
  intake: { kind: "ring", c: [4.05, -1.52], r: 0.9, z: [0.7, 2.1] },
  // the lead is number 24: on its fins, in its tail code, and large on the inner wings, one numeral either side of
  // the fuselage (each inner wing is 2.3 m of flat skin between the fuselage tube and the nacelle)
  code: "TGK 24",
  number: { text: "24", z: 7.4, height: 2.7, gap: 2.1 },
  fin: [10.4, 0.5, 2.5, 1.5],
  canopy: { z: -11.47, len: 1.36, half: 0.49, y: -0.4, tint: [0.012, 0.013, 0.016] },
  seam: [2.2, 3.2],
  boxes: [[1.75, -16.37, -2.4, -2.3, -0.3], [8.35, -2.4, 16.37, -2.45, 2.45]],
};

const F22: JetSpec = {
  key: "f22",
  name: "F-22 Raptor",
  url: model("f22"),
  length: 18.92,
  fix: [-Math.PI / 2, 0, Math.PI],
  color: 0x5a5f66,
  metalness: 0.5,
  roughness: 0.42,
  nozzles: [[-0.49, -0.97], [0.49, -0.97]],
  nozzleZ: 0.8023,
  nozzleR: [0.37, 0.25],
  nozzleWall: 1.25,
  nozzleDepth: 1.15,
  nozzleOut: [0.67, 0.31, 0.7, 0.48],
  nozzlePetal: 0.9,
  nozzlePetals: 0,
  plume: 7,
  plumeWidth: 1.0,
  intake: { kind: "box", c: [0.925, -1.35], half: [0.36, 0.42], shear: 0.714, z: [-3.0, -0.3] },
  code: "TGK 02",
  fin: [5.45, 0.25, 1.25, 1.2],
  canopy: { z: -3.3, len: 1.33, half: 0.4, y: 0.2, tint: [0.035, 0.028, 0.014] },
  seam: [1.5, 2.1],
  boxes: [[2.1, -9.46, 0.5, -1.85, 0.3], [6.1, 0.5, 9.46, -1.85, 1.85]],
};

const F35: JetSpec = {
  key: "f35",
  name: "F-35 Lightning II",
  url: model("f35"),
  length: 15.67,
  fix: [0, Math.PI, Math.PI / 2],
  color: 0x50555c,
  metalness: 0.48,
  roughness: 0.46,
  nozzles: [[0, -0.63]],
  nozzleZ: 0.7824,
  nozzleR: [0.44, 0.44],
  nozzleWall: 1.3,
  nozzleDepth: 0.53,
  nozzleOut: [0.53, 0.53, 0.76, 0.76],
  nozzlePetal: 0.75,
  nozzlePetals: 16,
  plume: 7,
  plumeWidth: 1.2,
  intake: { kind: "box", c: [1.15, -0.9], half: [0.3, 0.42], shear: 0.5, z: [-3.6, -2.1] },
  code: "TGK 04",
  fin: [5.65, 0.4, 0.9, 0.95],
  canopy: { z: -4.89, len: 1.27, half: 0.57, y: 0.45, tint: [0.03, 0.026, 0.016] },
  seam: [1.4, 2.0],
  boxes: [[2.4, -7.83, 0.2, -1.85, 0.55], [5.68, 0.2, 7.83, -1.85, 1.85]],
};

export const JETS: JetSpec[] = [
  SR71,
  F22,
  { ...F22, code: "TGK 03" },
  F35,
  { ...F35, code: "TGK 05" },
];
