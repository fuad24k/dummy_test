// The paint is where the aircraft are: checks on the livery tables (src/livery.ts) and on the specs that place
// glass, fin markings, nozzle shells and intakes (src/jets.ts), each measured against the shipped models.
//   node --test "tools/tests/*.test.mjs"
// R3_MODELS and R3_JETS point the suite at another build's models or specs.
import { pathToFileURL } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { jetFrame, rayHit, topAt, distanceTo, ROOT } from "./mesh.mjs";

const MODELS = path.resolve(ROOT, process.env.R3_MODELS || "public/models");
const { JETS } = await import(pathToFileURL(path.resolve(ROOT, process.env.R3_JETS || "src/jets.ts")).href);
const { LIVERY, KIT_LINES, glassBox } = await import(pathToFileURL(path.resolve(ROOT, "src/livery.ts")).href);
const KEYS = ["sr71", "f22", "f35"];
const spec = (key) => JETS.find((j) => j.key === key);
const cache = new Map();
const model = (key) => {
  if (!cache.has(key)) cache.set(key, jetFrame(spec(key), path.join(MODELS, `${key}.glb`)));
  return cache.get(key);
};
const at = (p) => `(${p.map((v) => v.toFixed(2)).join(", ")})`;

test("every airframe has a livery, and its tables are well formed", () => {
  for (const key of KEYS) {
    const lv = LIVERY[key];
    assert.ok(lv, `${key}: no livery`);
    assert.ok(lv.lines.length >= 8, `${key}: only ${lv.lines.length} panel lines`);
    assert.ok(lv.glass.length >= 1, `${key}: no cockpit glass`);
    const shapes = [
      ...lv.lines.map((p) => ["line", p, 2, true]),
      ...lv.solo.map((p) => ["line", p, 2, false]),
      ...lv.panels.map((p) => ["panel", p, 3, true]),
      ...lv.glass.map((p) => ["pane", p, 3, true]),
      ...lv.frames.map((p) => ["frame", p, 2, false]),
      ...lv.tints.map((t) => ["tint", t.pts, 3, true]),
    ];
    for (const [what, pts, least, mirrored] of shapes) {
      assert.ok(pts.length >= least, `${key}: a ${what} with ${pts.length} points`);
      for (const p of pts) {
        assert.ok(p.length === 2 && p.every(Number.isFinite), `${key}: a ${what} with a bad point ${p}`);
        // shapes that are mirrored are given on the right half only
        if (mirrored) assert.ok(p[0] >= 0, `${key}: a mirrored ${what} reaches x ${p[0]}`);
      }
    }
    for (const t of lv.tints) assert.ok(t.k > 0 && t.k <= 1, `${key}: tint strength ${t.k}`);
    for (const s of lv.saws) assert.ok(s.z1 > s.z0 && s.pitch > 0 && s.depth > 0, `${key}: a sawtooth run with no length`);
  }
});

test("the cockpit glass sits on the cockpit, and a tap on the cockpit is measured against that same glass", async () => {
  for (const key of KEYS) {
    const s = spec(key), lv = LIVERY[key], m = await model(key);
    assert.ok(Number.isFinite(s.canopy?.y), `${key}: the spec does not say how high its cockpit is`);
    for (const pane of lv.glass) for (const [x, z] of pane) for (const sx of [1, -1]) {
      const y = topAt(m, sx * x, z);
      assert.notEqual(y, null, `${key}: glass at ${at([sx * x, z])} hangs off the aircraft`);
      assert.ok(y > s.canopy.y - 0.75, `${key}: glass at ${at([sx * x, z])} lies ${(s.canopy.y - y).toFixed(2)} m below the cockpit's top`);
    }
    const box = glassBox(lv);
    for (const k of ["z", "len", "half"]) assert.ok(Math.abs(s.canopy[k] - box[k]) < 0.03, `${key}: the cockpit's ${k} is ${s.canopy[k]} in the spec, the glass says ${box[k].toFixed(2)}`);
    const d = distanceTo(m, [0, s.canopy.y, s.canopy.z]);
    assert.ok(d < 0.12, `${key}: the cockpit's centre in the spec floats ${d.toFixed(2)} m off the skin`);
  }
});

test("every line, door and tinted panel of the livery lies on its aircraft", async () => {
  for (const key of KEYS) {
    const lv = LIVERY[key], m = await model(key);
    const on = (x, z) => topAt(m, x, z) !== null;
    for (const line of [...lv.lines, ...lv.solo]) {
      assert.ok(on(...line[0]), `${key}: a line starts off the aircraft at ${at(line[0])}`);
      // walk the line in 5 cm steps and add up what lies over the airframe
      let total = 0, over = 0;
      for (let i = 1; i < line.length; i++) {
        const [ax, az] = line[i - 1], [bx, bz] = line[i];
        const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 0.05));
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n;
          total += len / n;
          if (on(ax + (bx - ax) * t, az + (bz - az) * t)) over += len / n;
        }
      }
      assert.ok(over >= Math.min(0.3, total * 0.5), `${key}: the line from ${at(line[0])} has only ${over.toFixed(2)} of its ${total.toFixed(2)} m on the aircraft`);
    }
    for (const p of lv.panels) for (const v of p) assert.ok(on(...v), `${key}: a door's corner at ${at(v)} is off the aircraft`);
    for (const t of lv.tints) {
      const c = [0, 1].map((a) => t.pts.reduce((s, p) => s + p[a], 0) / t.pts.length);
      assert.ok(on(...c), `${key}: a tinted panel centred at ${at(c)} is off the aircraft`);
    }
  }
});

test("each wing's walkway is fixed skin: on the wing, clear of every control surface, with room for the tail code", async () => {
  const inside = (poly, [x, z]) => {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ax, az] = poly[i], [bx, bz] = poly[j];
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
    }
    return hit;
  };
  const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const cross = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
  for (const key of KEYS) {
    const lv = LIVERY[key], m = await model(key);
    const w = lv.walk;
    assert.ok(w && w.pts.length >= 3, `${key}: no walkway`);
    for (const v of w.pts) assert.notEqual(topAt(m, ...v), null, `${key}: the walkway's corner at ${at(v)} is off the wing`);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [w.at[0] + (u * w.room[0]) / 2, w.at[1] + (v * w.room[1]) / 2];
      assert.ok(inside(w.pts, p), `${key}: the tail code's room reaches ${at(p)}, outside the walkway`);
    }
    for (const t of lv.tints) {
      for (const v of w.pts) assert.ok(!inside(t.pts, v), `${key}: the walkway's corner at ${at(v)} lies on a control surface`);
      for (const v of t.pts) assert.ok(!inside(w.pts, v), `${key}: a control surface's corner at ${at(v)} lies in the walkway`);
      for (let i = 0; i < w.pts.length; i++) for (let k = 0; k < t.pts.length; k++) {
        assert.ok(!cross(w.pts[i], w.pts[(i + 1) % w.pts.length], t.pts[k], t.pts[(k + 1) % t.pts.length]), `${key}: the walkway's outline crosses a control surface near ${at(w.pts[i])}`);
      }
    }
  }
});

test("the lead is number 24: in its tail code, and large on level skin either side of the fuselage", async () => {
  const s = JETS[0], m = await model("sr71");
  assert.equal(s.key, "sr71", "the lead is the SR-71");
  const n = s.number;
  assert.ok(n, "the lead has no number of its own (its fins would show the last two characters of its code)");
  assert.equal(n.text, "24");
  assert.ok(s.code.endsWith("24"), `the lead's tail code is "${s.code}"`);
  for (const other of JETS.slice(1)) assert.ok(!other.number && !other.code.endsWith("24"), `${other.code} also carries the lead's number`);
  // large enough to read when the whole aircraft is in the picture
  assert.ok(n.height >= 0.075 * s.length, `numerals ${n.height} m tall on an aircraft of ${s.length} m`);
  // a numeral is 1 wide for every 1.5 of height; the two stand `gap` apart, one on each inner wing
  const w = n.height / 1.5;
  assert.ok(n.gap >= 1.7, `the numerals stand ${n.gap} m apart: they would run onto the fuselage tube (0.8 m either side of the spine)`);
  for (const side of [-1, 1]) {
    const x0 = side * (n.gap / 2), x1 = side * (n.gap / 2 + w);
    const ys = [];
    for (let i = 0; i <= 6; i++) {
      ys.push([]);
      for (let k = 0; k <= 8; k++) {
        const x = x0 + ((x1 - x0) * i) / 6, z = n.z - n.height / 2 + (n.height * k) / 8;
        const y = topAt(m, x, z);
        assert.notEqual(y, null, `the numeral's field reaches ${at([x, z])}, off the aircraft`);
        ys[i].push(y);
      }
    }
    // paint is laid from above and only takes on skin that faces up: no step or wall under a numeral
    for (let i = 0; i <= 6; i++) for (let k = 0; k <= 8; k++) {
      if (i) assert.ok(Math.abs(ys[i][k] - ys[i - 1][k]) / (w / 6) < 0.75, `the skin under the ${side < 0 ? "left" : "right"} numeral rises ${Math.abs(ys[i][k] - ys[i - 1][k]).toFixed(2)} m across ${(w / 6).toFixed(2)} m (a fuselage side or a nacelle)`);
      if (k) assert.ok(Math.abs(ys[i][k] - ys[i][k - 1]) / (n.height / 8) < 0.75, `the skin under the ${side < 0 ? "left" : "right"} numeral steps ${Math.abs(ys[i][k] - ys[i][k - 1]).toFixed(2)} m along the body`);
    }
  }
});

test("hinge and flap lines run in the grooves and creases the kits already have", async () => {
  const h = 0.005, arm = 6; // 5 mm steps; a groove is judged against the skin 3 cm either side
  for (const key of KEYS) {
    const m = await model(key);
    for (const line of KIT_LINES[key]) {
      for (let i = 0; i < 4; i++) {
        const x = line.x[0] + ((line.x[1] - line.x[0]) * i) / 3;
        const z0 = line.z(x);
        const zs = [], ys = [];
        for (let k = -22; k <= 22; k++) { zs.push(z0 + k * h); ys.push(topAt(m, x, z0 + k * h)); }
        let best = { v: 0, z: NaN };
        for (let k = arm; k < ys.length - arm; k++) {
          const a = ys[k - arm], b = ys[k], c = ys[k + arm];
          if (a === null || b === null || c === null) continue;
          // a groove: this point sits below the line through its neighbours. A crease: the slope changes here.
          const v = line.kind === "groove" ? (a + c) / 2 - b : Math.abs(c - b - (b - a)) / (arm * h);
          if (v > best.v) best = { v, z: zs[k] };
        }
        const where = `${key} ${line.name} at x ${x.toFixed(2)}`;
        if (line.kind === "groove") assert.ok(best.v >= 0.003, `${where}: no groove in the kit within 8 cm of z ${z0.toFixed(3)}`);
        else assert.ok(best.v >= 0.08, `${where}: no crease in the kit within 8 cm of z ${z0.toFixed(3)}`);
        assert.ok(Math.abs(best.z - z0) <= 0.02, `${where}: the kit's ${line.kind} is at z ${best.z.toFixed(3)}, the livery draws it at ${z0.toFixed(3)}`);
      }
    }
  }
});

test("each fin's marking lies on the outer face of its fin", async () => {
  for (const key of KEYS) {
    const s = spec(key), m = await model(key);
    assert.equal(s.fin?.length, 4, `${key}: the spec has no fin box`);
    const [z0, y0, sz, sy] = s.fin;
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]]) {
      const z = z0 + u * sz, y = y0 + v * sy;
      // seen from the right: the first thing in the way must be the fin, well clear of the body
      const d = rayHit(m, [14, y, z], [-1, 0, 0], 14);
      assert.ok(Number.isFinite(d), `${key}: no fin behind the marking at z ${z.toFixed(2)}, y ${y.toFixed(2)}`);
      assert.ok(14 - d > 1.0, `${key}: the marking at z ${z.toFixed(2)}, y ${y.toFixed(2)} lands on the body (x ${(14 - d).toFixed(2)})`);
      // and it is a fin: a thin surface, with open air again a little further in
      const through = rayHit(m, [14 - d - 0.01, y, z], [-1, 0, 0], 1);
      assert.ok(through < 0.4, `${key}: what carries the marking at z ${z.toFixed(2)}, y ${y.toFixed(2)} is ${through.toFixed(2)} m thick, not a fin`);
    }
  }
});

test("each nozzle's outer shell is as wide as the spec says, from the lip to the end of its petals", async () => {
  for (const key of KEYS) {
    const s = spec(key), m = await model(key);
    assert.ok(s.nozzleOut && s.nozzlePetal > 0, `${key}: the spec has no nozzle shell`);
    const [x, y] = s.nozzles[s.nozzles.length - 1];
    const zLip = (s.length / 2) * s.nozzleZ;
    for (const f of [0.1 / s.nozzlePetal, 0.5, 0.9]) {
      const fwd = f * s.nozzlePetal;
      const want = s.nozzleOut[1] + (s.nozzleOut[3] - s.nozzleOut[1]) * f;
      for (const sgn of [1, -1]) {
        const d = rayHit(m, [x, y + sgn * 2.4, zLip - fwd], [0, -sgn, 0], 2.4);
        assert.ok(Number.isFinite(d), `${key}: no shell ${fwd.toFixed(2)} m forward of the lip`);
        const got = 2.4 - d;
        assert.ok(Math.abs(got - want) < 0.08 * want, `${key}: shell half height ${got.toFixed(3)} m at ${fwd.toFixed(2)} m forward of the lip (${sgn > 0 ? "top" : "bottom"}), spec says ${want.toFixed(3)}`);
      }
    }
  }
});

test("each intake in the spec is an opening that ends at its back wall", async () => {
  for (const key of KEYS) {
    const s = spec(key), m = await model(key);
    const it = s.intake;
    assert.ok(it, `${key}: the spec has no intake`);
    const pts = [];
    if (it.kind === "box") {
      // a leaning box: its centre moves outboard by `shear` for every metre of height
      for (const u of [-0.9, -0.45, 0, 0.45, 0.9]) for (const v of [-0.9, -0.45, 0, 0.45, 0.9]) pts.push([it.c[0] + it.shear * v * it.half[1] + u * it.half[0], it.c[1] + v * it.half[1]]);
    } else {
      for (const f of [0.5, 0.7, 0.85, 0.95]) for (let k = 0; k < 12; k++) pts.push([it.c[0] + Math.cos((k / 12) * 2 * Math.PI) * f * it.r, it.c[1] + Math.sin((k / 12) * 2 * Math.PI) * f * it.r]);
    }
    const [z0, z1] = it.z;
    const ahead = -s.length / 2 - 1; // look in from in front of the nose, as the air arrives
    let deepest = -Infinity;
    for (const [x, y] of pts) {
      const d = rayHit(m, [x, y, ahead], [0, 0, 1], 60);
      assert.ok(Number.isFinite(d), `${key}: looking into the intake at ${at([x, y])} one sees straight past the aircraft`);
      const z = ahead + d;
      assert.ok(z <= z1 + 0.25, `${key}: at ${at([x, y])} the intake runs on to z ${z.toFixed(2)}, past its back wall at ${z1}`);
      deepest = Math.max(deepest, z);
    }
    assert.ok(deepest >= z0 + 0.6 * (z1 - z0), `${key}: no opening here: nothing is deeper than z ${deepest.toFixed(2)} (lip ${z0}, back wall ${z1})`);
    assert.ok(Math.abs(deepest - z1) < 0.25, `${key}: the back wall is at z ${deepest.toFixed(2)}, spec says ${z1}`);
  }
});
