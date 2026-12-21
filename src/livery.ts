/**
 * What is drawn on each airframe's skin, in plan view: panel lines, control surfaces, cockpit glass, edge panels.
 * The source models are printable kits: some carry engraved detail of their own (the SR-71's elevon hinges and
 * window frames, the F-35's canopy, flaps and spine doors), the F-22 almost none. These tables are the livery laid
 * over them. Where a kit already has a feature, the table follows it to the centimetre; it never draws a second one.
 *
 * Everything is in the jet frame in metres, [x, z]: x across (right is +), z along the body (the nose is at -z).
 * Each shape is given for the right half and mirrored onto the left, unless it sits in `solo` or `frames`.
 * The numbers were read off plan views of the models themselves; tools/tests/livery.test.mjs holds them to the mesh.
 */
export type P2 = [number, number];

export type Livery = {
  /** panel lines, right half, mirrored */
  lines: P2[][];
  /** panel lines drawn once, as given (centreline, or one side only) */
  solo: P2[][];
  /** closed panels and doors: outlined, right half, mirrored (a panel touching x = 0 becomes one door across the spine) */
  panels: P2[][];
  /** cockpit glass panes, right half, mirrored (a pane touching x = 0 becomes one pane across the centreline) */
  glass: P2[][];
  /** frames that cross the glass (drawn as skin, not glass), as given */
  frames: P2[][];
  /** areas a shade darker than the skin: control surfaces, radomes, dielectric panels. Right half, mirrored. */
  tints: { pts: P2[]; k: number }[];
  /** sawtooth panels along the outer edge of the planform between two stations (the SR-71's edge wedges) */
  saws: { z0: number; z1: number; pitch: number; depth: number }[];
  /**
   * the walkway painted on each wing: the fixed skin between the leading edge flap and the control surfaces, where
   * a person may stand. `pts` is its outline (right half, mirrored); the tail code is written inside it, centred on
   * `at`, in a space `room` metres across and along.
   */
  walk: { pts: P2[]; at: P2; room: P2 };
  /** station of the yellow warning band across the spine, ahead of the canopy */
  band?: number;
  /**
   * The underside, where it is its own (Fuad, round 5: the lead rolls close past the camera and shows its belly, so
   * the detail there must be complete). Where an airframe has none, its underside shows the top's lines.
   */
  under?: Underside;
};

export type Underside = {
  /** doors and access panels, in place of the top's: outlined, right half, mirrored (one across the spine if it
   *  starts on it), with a row of fasteners inside */
  panels: P2[][];
  /** lines of its own, right half, mirrored */
  lines: P2[][];
  /** the landing gear doors among the panels: edged in red */
  gear: P2[][];
  /** corrugated skin: lines along the airflow, `pitch` metres apart, from x[0] to x[1], between the stations z(x) */
  corr: { x: [number, number]; z: (x: number) => [number, number]; pitch: number }[];
  /** blade antennas: x and z of the middle, length along the airflow (mirrored unless on the centreline) */
  blades: { x: number; z: number; len: number }[];
  /** small stencils read from below, centred on `at`, `h` metres tall (mirrored unless on the centreline) */
  stencils: { text: string; at: P2; h: number; red?: boolean }[];
  /** the number underneath, if it must sit elsewhere than the top's: its numerals' height and the gap between
   *  them, in metres (kept on the flat of the wing, clear of the curve into the fuselage) */
  number?: { height: number; gap: number };
};

/** a line across the body at station z, from x0 (the centreline unless given) out to x */
const frame = (z: number, x: number, x0 = 0): P2[] => [[x0, z], [x, z]];
/** a line along the body at x */
const along = (x: number, z0: number, z1: number): P2[] => [[x, z0], [x, z1]];
const rect = (x0: number, x1: number, z0: number, z1: number): P2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];

/* ------------------------------------------------------------------ */
/*  SR-71: fuselage tube 0.8 m either side of the spine, chines out to  */
/*  1.7 m, nacelles on x = 4.1, outer wings to 8.3 m                    */
/* ------------------------------------------------------------------ */

// The kit's own hinges: the inboard elevon is creased along a line from (0.68, 13.27) to (3.04, 12.55), the
// outboard one is grooved from (5.12, 11.75) to (8.28, 11.62). z of each hinge at span station x:
const srIn = (x: number) => 13.175 - 0.3056 * (x - 1.0);
const srOut = (x: number, ahead = 0) => 11.74 - 0.043 * (x - 5.4) - ahead;
// the outer wing's leading edge, from the nacelle out to the tip
const srLE = (x: number) => 6.0 + 1.9 * (x - 5.2);

const sr71: Livery = {
  lines: [
    // the fuselage tube against the chine and the inner wing
    along(0.8, -14.2, 12.6),
    // fuselage frames
    ...[-15.3, -14.2, -13.25, -9.3, -6.5, -4.3, -2.1, 0.1, 2.3, 4.5, 6.7, 11.0].map((z) => frame(z, 0.8)),
    frame(12.9, 0.7),
    frame(14.3, 0.45),
    // chine panels, out to the edge
    ...[-13.25, -11.5, -9.7, -7.9, -6.1, -4.3, -2.5, -0.7].map((z) => frame(z, 2.4, 0.8)),
    // inner wing: three stringers along the body, spars across, down to the elevon hinge
    ...[1.35, 1.9, 2.45].map((x) => along(x, x < 1.5 ? 1.5 : 1.3, srIn(x))),
    ...[3.4, 5.6, 7.8, 10.0].map((z) => frame(z, 3.1, 0.8)),
    [[0.68, srIn(0.68)], [3.04, srIn(3.04)]],
    // nacelle: rings and two stringers
    ...[1.3, 2.4, 3.6, 5.6, 7.6, 9.4].map((z): P2[] => [[3.12, z], [5.14, z]]),
    along(3.62, 1.3, 10.0),
    along(4.62, 1.3, 10.0),
    // outer wing: ribs from the leading edge back to the elevon hinge, two spars parallel to the hinge
    ...[5.9, 6.7, 7.5].map((x) => along(x, srLE(x) + 0.2, srOut(x))),
    [[5.2, srOut(5.2, 1.4)], [7.3, srOut(7.3, 1.4)]],
    [[5.2, srOut(5.2, 2.8)], [6.6, srOut(6.6, 2.8)]],
    [[5.12, srOut(5.12)], [8.28, srOut(8.28)]],
  ],
  solo: [],
  panels: [
    rect(0, 0.42, 8.4, 10.6), // drag chute doors
  ],
  glass: [
    // windscreen, two panes either side of the centre post
    [[0.04, -12.82], [0.35, -12.34], [0.04, -12.41]],
    // front cockpit side window, on the kit's own frame
    [[0.13, -12.22], [0.44, -12.09], [0.485, -11.59], [0.294, -11.58]],
    // rear cockpit side window
    [[0.215, -10.42], [0.4, -10.39], [0.41, -10.11], [0.2, -10.11]],
  ],
  frames: [],
  tints: [
    { pts: [[0.68, srIn(0.68)], [3.04, srIn(3.04)], [2.85, 14.1], [0.45, 14.9]], k: 0.5 }, // inboard elevon
    { pts: [[5.12, srOut(5.12)], [8.28, srOut(8.28)], [8.4, 12.0], [8.2, 12.8], [5.44, 13.55], [5.08, 13.0]], k: 0.5 }, // outboard elevon
    { pts: [[0, -16.5], [0.62, -15.3], [0, -15.3]], k: 0.35 }, // nose section
  ],
  saws: [
    { z0: -14.4, z1: -1.8, pitch: 0.9, depth: 0.42 }, // chine
    { z0: 5.9, z1: 11.1, pitch: 0.9, depth: 0.42 }, // outer wing leading edge
  ],
  // the outer wing between its leading edge wedges, the nacelle and the elevon
  walk: { pts: [[5.45, srLE(5.45) + 0.45], [7.86, 11.5], [5.45, 11.54]], at: [6.35, 10.85], room: [1.7, 0.75] },
  // Underneath: the nose gear doors behind the cockpits, the main gear doors between the fuselage and the nacelles
  // (clear of the number, which the underside carries too), equipment bays along the chines, access panels, three
  // blade antennas on the centreline, and the corrugated skin of the wings.
  under: {
    panels: [
      rect(1.0, 2.9, 1.7, 4.9), // main gear door
      rect(0, 0.42, -9.7, -7.5), // nose gear doors
      rect(1.0, 1.7, -11.2, -9.9), // chine bays
      rect(1.0, 2.0, -9.1, -7.4),
      rect(1.0, 2.15, -6.6, -5.0),
      rect(1.0, 2.2, -4.2, -2.6),
      rect(1.25, 1.75, 10.4, 11.1), // fuel access, inner wing
      rect(2.15, 2.65, 10.4, 11.0),
      rect(5.75, 6.3, 8.6, 9.3), // outer wing access
      rect(0, 0.5, -13.0, -12.3), // avionics, under the nose
      rect(0, 0.55, -5.9, -5.2),
    ],
    lines: [
      along(0, -9.7, -7.5), // the two nose gear doors meet on the centreline
      [[1.0, 3.3], [2.9, 3.3]], // the main gear door is two
    ],
    gear: [rect(1.0, 2.9, 1.7, 4.9), rect(0, 0.42, -9.7, -7.5)],
    corr: [
      { x: [0.95, 3.0], z: () => [-0.4, 1.5], pitch: 0.2 }, // inner wing, ahead of the gear door
      { x: [0.95, 3.0], z: (x) => [5.1, srIn(x) - 0.15], pitch: 0.2 }, // and behind it, to the elevon
      { x: [5.35, 8.0], z: (x) => [srLE(x) + 0.35, srOut(x) - 0.12], pitch: 0.2 }, // outer wing
    ],
    blades: [{ x: 0, z: -6.6, len: 0.55 }, { x: 0, z: 0.4, len: 0.45 }, { x: 0, z: 11.6, len: 0.35 }],
    number: { height: 2.4, gap: 2.6 },
    stencils: [
      { text: "LANDING GEAR", at: [1.95, 1.42], h: 0.14, red: true },
      { text: "NOSE GEAR", at: [0, -9.95], h: 0.12, red: true },
      { text: "TIGOTEK", at: [0, -10.5], h: 0.18 },
      { text: "JACK POINT", at: [2.3, 5.3], h: 0.11 },
      { text: "FUEL", at: [1.5, 10.2], h: 0.1 },
    ],
  },
};

/* ------------------------------------------------------------------ */
/*  F-22: shoulders 1.8 m either side, wing tip at 6.05 m               */
/* ------------------------------------------------------------------ */

// wing trailing edge from (2.7, 6.6) out to (5.35, 5.8); hinge lines sit `d` ahead of it
const f22TE = (x: number, d: number) => 6.6 - 0.302 * (x - 2.7) - d;
// leading edge from (2.0, 0.6) out to (6.05, 4.0); the flap line sits `d` behind it
const f22LE = (x: number, d: number) => 0.6 + 0.84 * (x - 2.0) + d;

const f22: Livery = {
  lines: [
    frame(-5.9, 0.7), // radome
    along(0.55, -1.6, 4.4),
    along(1.2, -2.2, 4.4),
    ...[-0.4, 1.2, 2.8, 4.4].map((z) => frame(z, 1.95)),
    // leading edge flap
    [[2.05, f22LE(2.05, 0.62)], [5.85, f22LE(5.85, 0.62)]],
    // flaperon and aileron
    [[2.75, f22TE(2.75, 0.8)], [5.3, f22TE(5.3, 0.8)]],
    along(2.75, f22TE(2.75, 0.8), 6.7),
    along(4.15, f22TE(4.15, 0.8), f22TE(4.15, 0)),
    along(5.3, f22TE(5.3, 0.8), f22TE(5.3, 0)),
    // spars and ribs
    [[1.95, 2.4], [5.9, 4.6]],
    [[1.95, 3.9], [5.6, 4.95]],
    along(3.1, f22LE(3.1, 0.62), f22TE(3.1, 0.8)),
    along(4.3, f22LE(4.3, 0.62), f22TE(4.3, 0.8)),
    // tailplane: a line behind its leading edge, and the engine bay doors on the aft deck
    [[2.35, 7.25], [3.8, 8.5]],
    along(0.62, 4.4, 6.7),
    frame(5.6, 1.25),
  ],
  solo: [],
  panels: [
    rect(0, 0.22, 1.5, 2.5), // air refuelling door on the spine
    [[0.92, -2.55], [1.5, -1.95], [1.5, -1.3], [0.92, -1.3]], // intake bleed panel on the shoulder
  ],
  glass: [
    // one piece canopy, on the kit's own crease where the bubble meets the body
    [[0, -4.63], [0.283, -4.417], [0.35, -3.97], [0.39, -3.5], [0.4, -2.97], [0.385, -2.6], [0.355, -2.33], [0, -1.973]],
  ],
  frames: [],
  tints: [
    { pts: [[2.75, f22TE(2.75, 0.8)], [5.3, f22TE(5.3, 0.8)], [5.3, f22TE(5.3, -0.1)], [2.75, 6.75]], k: 0.4 },
    { pts: [[2.0, 0.55], [6.1, 4.0], [5.85, f22LE(5.85, 0.62)], [2.05, f22LE(2.05, 0.62)]], k: 0.3 },
    { pts: [[0, -7.0], [0.72, -5.9], [0, -5.9]], k: 0.5 }, // radome
  ],
  saws: [],
  // the wing box between the leading edge flap and the flaperon, 18 cm clear of both
  walk: {
    pts: [[2.95, f22LE(2.95, 0.8)], [4.85, f22LE(4.85, 0.8)], [4.85, f22TE(4.85, 0.98)], [2.95, f22TE(2.95, 0.98)]],
    at: [3.9, 4.5],
    room: [1.7, 0.9],
  },
  band: -5.2,
};

/* ------------------------------------------------------------------ */
/*  F-35: intake cowls 1.65 m either side, wing tip at 5.6 m.           */
/*  The kit already carries its engraved canopy, flaps and spine doors, */
/*  so the table follows those and adds only the structure around them. */
/* ------------------------------------------------------------------ */

// the kit's leading edge flap groove, from (2.48, 0.75) out to (5.5, 2.6)
const f35Flap = (x: number) => 0.88 + 0.6125 * (x - 2.7);
// the kit's flaperon hinge groove, from (1.82, 3.87) out to its end cut at x = 4.975
const f35Hinge = (x: number) => 3.827 - 0.2445 * (x - 2.0);

const f35: Livery = {
  lines: [
    frame(-6.75, 0.62), // radome
    frame(4.25, 1.25),
    // leading edge flap, on the kit's groove
    [[2.44, 0.32], [2.48, f35Flap(2.48)], [5.5, f35Flap(5.5)]],
    // flaperon, on the kit's groove
    [[1.82, f35Hinge(1.82)], [4.975, f35Hinge(4.975)], [4.975, 3.9]],
    // one spar between the two, and two ribs
    [[1.9, 2.1], [5.2, 2.7]],
    along(3.2, f35Flap(3.2), f35Hinge(3.2)),
    along(4.4, f35Flap(4.4), f35Hinge(4.4)),
    // tailplane, a line behind its leading edge
    [[1.9, 5.05], [3.5, 6.65]],
  ],
  solo: [],
  panels: [],
  glass: [
    // the transparency: the forward two thirds of the kit's canopy outline (the rest is the painted fairing)
    [[0, -6.16], [0.13, -6.13], [0.24, -6.05], [0.3, -5.93], [0.38, -5.7], [0.46, -5.37], [0.53, -5.02], [0.57, -4.75], [0.565, -4.47], [0.515, -3.99], [0.49, -3.76], [0, -3.62]],
  ],
  // the bow frame behind the windscreen
  frames: [[[-0.62, -4.98], [0.62, -4.98]]],
  tints: [
    { pts: [[1.82, f35Hinge(1.82)], [4.975, f35Hinge(4.975)], [4.975, 3.95], [2.16, 4.65], [1.82, 4.5]], k: 0.4 },
    { pts: [[2.15, -0.05], [5.65, 2.15], [5.5, f35Flap(5.5)], [2.48, f35Flap(2.48)], [2.44, 0.32]], k: 0.3 },
    { pts: [[0, -8.0], [0.66, -6.75], [0, -6.75]], k: 0.5 }, // radome
  ],
  saws: [],
  // the wing box between the leading edge flap and the flaperon, 18 cm clear of both
  walk: {
    pts: [[2.6, f35Flap(2.6) + 0.18], [4.7, f35Flap(4.7) + 0.18], [4.7, f35Hinge(4.7) - 0.18], [2.6, f35Hinge(2.6) - 0.18]],
    at: [3.55, 2.7],
    room: [1.6, 0.62],
  },
  band: -6.45,
};

export const LIVERY: Record<string, Livery> = { sr71, f22, f35 };

/**
 * The lines above that run in a feature the kit already has: where each sits (z at span station x), over which
 * span, and what the kit has there (an engraved groove, or a crease where a surface is deflected). The tests
 * measure the mesh at these stations, so a drawn hinge can never drift off the modelled one.
 */
export const KIT_LINES: Record<string, { name: string; z: (x: number) => number; x: [number, number]; kind: "groove" | "crease" }[]> = {
  sr71: [
    { name: "inboard elevon hinge", z: srIn, x: [1.0, 2.8], kind: "crease" },
    { name: "outboard elevon hinge", z: (x) => srOut(x), x: [5.4, 6.8], kind: "groove" },
  ],
  f22: [],
  f35: [
    { name: "leading edge flap", z: f35Flap, x: [2.7, 5.1], kind: "groove" },
    { name: "flaperon hinge", z: f35Hinge, x: [2.0, 4.6], kind: "groove" },
  ],
};

/** The glass of one airframe as a box in plan view: centre z, half length, half width. */
export function glassBox(l: Livery): { z: number; len: number; half: number } {
  let z0 = Infinity, z1 = -Infinity, half = 0;
  for (const pane of l.glass) for (const [x, z] of pane) {
    z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    half = Math.max(half, Math.abs(x));
  }
  return { z: (z0 + z1) / 2, len: (z1 - z0) / 2, half };
}
