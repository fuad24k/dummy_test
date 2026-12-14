/**
 * The five aircraft of the formation. Order matters: story poses index them.
 *   0 SR-71 Blackbird (lead, centre)
 *   1 F-22 Raptor (left of lead)    2 F-22 Raptor (right of lead)
 *   3 F-35 Lightning II (outboard left)    4 F-35 Lightning II (outboard right)
 *
 * Models: CC BY 4.0 printable models from Thingiverse, converted by tools/stl2glb.mjs; credited on /credits.html.
 * `fix` turns each file so its nose points to -Z and its top faces +Y.
 * Lengths are the real aircraft lengths in metres, so the formation is to scale.
 */
import type { Canopy } from "./detail";

export type JetSpec = {
  key: string;
  name: string;
  url: string;
  length: number;
  fix: [number, number, number];
  color: number;
  metalness: number;
  roughness: number;
  /** nozzle centres in metres, x across, y up */
  nozzles: [number, number][];
  /** where the nozzles sit along the body, as a fraction of half-length behind centre */
  nozzleZ: number;
  plume: number;
  plumeWidth: number;
  /** tail code painted on the left wing */
  code: string;
  /** canopy in plan view, jet frame metres: centre z, half length, half width, lowest y; tint is linear rgb */
  canopy: Canopy;
  /** panel size in metres: across, along */
  seam: [number, number];
};

// Model files live in public/models. A preview host that stores them elsewhere passes their urls at build time:
// VITE_MODELS='{"sr71":"…","f22":"…","f35":"…"}' npm run build
const MODEL_URLS: Record<string, string> = JSON.parse(import.meta.env.VITE_MODELS || "{}");
const model = (key: string) => MODEL_URLS[key] ?? `models/${key}.glb`;

export const JETS: JetSpec[] = [
  {
    key: "sr71",
    name: "SR-71 Blackbird",
    url: model("sr71"),
    length: 32.74,
    fix: [-Math.PI / 2, 0, Math.PI],
    color: 0x34373c,
    metalness: 0.62,
    roughness: 0.36,
    nozzles: [[-5.3, 0.6], [5.3, 0.6]],
    nozzleZ: 0.86,
    plume: 11,
    plumeWidth: 1.5,
    code: "TGK 01",
    canopy: { z: -9.4, len: 2.3, half: 0.6, y: -99, tint: [0.012, 0.013, 0.016] },
    seam: [2.2, 3.2],
  },
  {
    key: "f22",
    name: "F-22 Raptor",
    url: model("f22"),
    length: 18.92,
    fix: [-Math.PI / 2, 0, Math.PI],
    color: 0x5a5f66,
    metalness: 0.5,
    roughness: 0.42,
    nozzles: [[-0.85, 0.1], [0.85, 0.1]],
    nozzleZ: 0.92,
    plume: 7,
    plumeWidth: 1.0,
    code: "TGK 02",
    canopy: { z: -5.0, len: 1.7, half: 0.55, y: -99, tint: [0.035, 0.028, 0.014] },
    seam: [1.5, 2.1],
  },
  {
    key: "f22",
    name: "F-22 Raptor",
    url: model("f22"),
    length: 18.92,
    fix: [-Math.PI / 2, 0, Math.PI],
    color: 0x5a5f66,
    metalness: 0.5,
    roughness: 0.42,
    nozzles: [[-0.85, 0.1], [0.85, 0.1]],
    nozzleZ: 0.92,
    plume: 7,
    plumeWidth: 1.0,
    code: "TGK 03",
    canopy: { z: -5.0, len: 1.7, half: 0.55, y: -99, tint: [0.035, 0.028, 0.014] },
    seam: [1.5, 2.1],
  },
  {
    key: "f35",
    name: "F-35 Lightning II",
    url: model("f35"),
    length: 15.67,
    fix: [0, Math.PI, Math.PI / 2],
    color: 0x50555c,
    metalness: 0.48,
    roughness: 0.46,
    nozzles: [[0, 0.2]],
    nozzleZ: 0.95,
    plume: 7,
    plumeWidth: 1.2,
    code: "TGK 04",
    canopy: { z: -3.9, len: 1.55, half: 0.5, y: -99, tint: [0.03, 0.026, 0.016] },
    seam: [1.4, 2.0],
  },
  {
    key: "f35",
    name: "F-35 Lightning II",
    url: model("f35"),
    length: 15.67,
    fix: [0, Math.PI, Math.PI / 2],
    color: 0x50555c,
    metalness: 0.48,
    roughness: 0.46,
    nozzles: [[0, 0.2]],
    nozzleZ: 0.95,
    plume: 7,
    plumeWidth: 1.2,
    code: "TGK 05",
    canopy: { z: -3.9, len: 1.55, half: 0.5, y: -99, tint: [0.03, 0.026, 0.016] },
    seam: [1.4, 2.0],
  },
];
