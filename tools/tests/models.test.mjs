// The aircraft are whole: checks on the shipped models and on the specs that hang effects on them.
//   node --test tools/tests/
// R3_MODELS and R3_JETS point the suite at another build's models or specs (how each check was shown to fail on
// the build before it: see the commit message).
import { pathToFileURL } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { jetFrame, rayHit, topAt, openEdges, distanceTo, ROOT } from "./mesh.mjs";

const MODELS = path.resolve(ROOT, process.env.R3_MODELS || "public/models");
const { JETS, LEAD_CALLOUTS } = await import(pathToFileURL(path.resolve(ROOT, process.env.R3_JETS || "src/jets.ts")).href);
const spec = (key) => JETS.find((j) => j.key === key);
const cache = new Map();
const model = (key) => {
  if (!cache.has(key)) cache.set(key, jetFrame(spec(key), path.join(MODELS, `${key}.glb`)));
  return cache.get(key);
};

test("F-35: the wing's skin runs unbroken across the kit's cut", async () => {
  // The kit is printed in two pieces; the rear one is 44.58 of the 159.12 units of length. Joined wrongly, the back
  // strip of each wing sits 0.66 m below the front: the "cut wing".
  const m = await model("f35");
  const L = spec("f35").length;
  const cut = L / 2 - (44.58 / 159.12) * L;
  for (const x of [-4.5, -4, -3.4, -2.8, -2.2, 2.2, 2.8, 3.4, 4, 4.5]) {
    const heights = [];
    for (let dz = -0.3; dz <= 0.3001; dz += 0.05) {
      const y = topAt(m, x, cut + dz);
      assert.notEqual(y, null, `no wing under x ${x}, z ${(cut + dz).toFixed(2)}`);
      heights.push(y);
    }
    for (let i = 1; i < heights.length; i++) {
      const step = Math.abs(heights[i] - heights[i - 1]);
      assert.ok(step < 0.03, `wing skin steps ${step.toFixed(3)} m at x ${x}, z ${(cut - 0.3 + i * 0.05).toFixed(2)}`);
    }
  }
});

test("F-22: one closed skin, and nothing hangs under the belly", async () => {
  // The source model stands on its landing gear. Cut off without caps, the three struts stay as open stubs.
  const m = await model("f22");
  assert.equal(openEdges(m).length, 0, "open edges (holes) in the skin");
  let lowest = Infinity;
  for (let i = 1; i < m.P.length; i += 3) lowest = Math.min(lowest, m.P[i]);
  let belly = Infinity;
  for (const z of [-4, -2, 0, 2, 4]) belly = Math.min(belly, -50 + rayHit(m, [0, -50, z], [0, 1, 0]));
  assert.ok(belly - lowest < 0.05, `something hangs ${(belly - lowest).toFixed(2)} m under the belly`);
});

test("SR-71: one closed skin", async () => {
  assert.equal(openEdges(await model("sr71")).length, 0, "open edges (holes) in the skin");
});

test("SR-71: every callout dot sits on the aircraft's skin", async () => {
  const m = await model("sr71");
  assert.equal(LEAD_CALLOUTS?.length, 4, "four callouts");
  for (const p of LEAD_CALLOUTS) {
    const d = distanceTo(m, p);
    assert.ok(d < 0.06, `callout at (${p.join(", ")}) floats ${d.toFixed(2)} m off the skin`);
  }
});

test("every engine's glow sits on its engine's axis, at the lip of its nozzle", async () => {
  for (const key of ["sr71", "f22", "f35"]) {
    const s = spec(key);
    const m = await model(key);
    const zExit = (s.length / 2) * s.nozzleZ;
    for (const [x, y] of s.nozzles) {
      const at = `${key} nozzle (${x}, ${y})`;
      // inside the duct, the walls are the same distance away on both sides: the point is on the axis
      const o = [x, y, zExit - 0.3];
      const [px, nx, py, ny] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]].map((v) => rayHit(m, o, v, 2));
      for (const d of [px, nx, py, ny]) assert.ok(Number.isFinite(d), `${at}: not inside a duct 0.3 m in from the exit`);
      assert.ok(Math.abs(px - nx) < 0.05, `${at}: ${(Math.abs(px - nx) / 2).toFixed(3)} m off the axis sideways`);
      assert.ok(Math.abs(py - ny) < 0.05, `${at}: ${(Math.abs(py - ny) / 2).toFixed(3)} m off the axis in height`);
      // the stated size is the duct's size at that station
      assert.ok(Math.abs((px + nx) / 2 - s.nozzleR[0]) < 0.1 * s.nozzleR[0], `${at}: half width ${((px + nx) / 2).toFixed(3)} m, spec says ${s.nozzleR[0]}`);
      assert.ok(Math.abs((py + ny) / 2 - s.nozzleR[1]) < 0.1 * s.nozzleR[1], `${at}: half height ${((py + ny) / 2).toFixed(3)} m, spec says ${s.nozzleR[1]}`);
      // the exit plane is the lip: open behind it, and the duct's back wall is where the spec says
      assert.equal(rayHit(m, [x, y, zExit + 0.1], [0, 1, 0], 0.9 * s.nozzleR[1] + 0.2), Infinity, `${at}: still roofed 0.1 m behind the exit plane`);
      const back = rayHit(m, [x, y, zExit], [0, 0, -1], 4);
      assert.ok(Math.abs(back - s.nozzleDepth) < 0.08, `${at}: duct is ${back.toFixed(2)} m deep, spec says ${s.nozzleDepth}`);
    }
  }
});

test("only the duct's own wall takes the engine's glow: its reach lies in a clear ring around every nozzle", async () => {
  // The skin shader lights whatever faces an engine's axis out to `nozzleWall` duct half sizes. Fin roots, wing
  // fairings and tail booms face the engines too; the reach has to end between the duct's wall and the nearest of
  // them, with room on both sides, or they glow orange on the outside of the aircraft.
  for (const key of ["sr71", "f22", "f35"]) {
    const s = spec(key);
    const { P, I } = await model(key);
    const zExit = (s.length / 2) * s.nozzleZ;
    const flat = s.nozzlePetals === 0;
    assert.ok(s.nozzleWall > 1 && s.nozzleWall < 1.5, `${key}: nozzleWall is ${s.nozzleWall}`);
    let duct = 0, ring = 0;
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
      const mid = [0, 1, 2].map((k) => (P[a + k] + P[b + k] + P[c + k]) / 3);
      const fwd = zExit - mid[2];
      if (fwd < -0.03 || fwd > s.nozzleDepth + 0.12) continue;
      const e1 = [0, 1, 2].map((k) => P[b + k] - P[a + k]), e2 = [0, 1, 2].map((k) => P[c + k] - P[a + k]);
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const area = Math.hypot(...n) / 2;
      if (area < 1e-10) continue;
      for (const [x, y] of s.nozzles) {
        const dx = mid[0] - x, dy = mid[1] - y;
        const facesAxis = (n[0] * dx + n[1] * dy) / (2 * area * Math.hypot(dx, dy)) < -0.25;
        if (!facesAxis) continue;
        const rho = flat ? Math.max(Math.abs(dx) / s.nozzleR[0], Math.abs(dy) / s.nozzleR[1]) : Math.hypot(dx / s.nozzleR[0], dy / s.nozzleR[1]);
        if (rho < s.nozzleWall - 0.04) duct += area;
        else if (rho <= s.nozzleWall + 0.04) ring += area;
      }
    }
    assert.ok(duct > 0.5, `${key}: only ${duct.toFixed(2)} m2 of duct wall inside the reach`);
    assert.ok(ring < 0.005, `${key}: ${ring.toFixed(3)} m2 of skin faces the engine right at the reach (${s.nozzleWall}): it is not in a clear ring`);
  }
});

test("every aircraft lies inside its two boxes, and the boxes are no bigger than the aircraft", async () => {
  // The framing keeps these boxes inside the picture and clear of the words: a box smaller than the aircraft lets a
  // wing tip leave the frame, a bigger one makes every aircraft smaller on screen than it has to be.
  for (const key of ["sr71", "f22", "f35"]) {
    const s = spec(key);
    const { P } = await model(key);
    assert.equal(s.boxes?.length, 2, `${key}: two boxes, forebody then wings`);
    assert.equal(s.boxes[0][2], s.boxes[1][1], `${key}: the wing box starts where the forebody ends`);
    const reach = s.boxes.map(() => ({ hw: 0, y0: Infinity, y1: -Infinity }));
    let out = 0, worst = "";
    for (let i = 0; i < P.length; i += 3) {
      const x = Math.abs(P[i]), y = P[i + 1], z = P[i + 2];
      // a point on the seam between the boxes belongs to the wider one
      const k = z > s.boxes[0][2] - 0.01 ? 1 : 0;
      const [hw, z0, z1, y0, y1] = s.boxes[k];
      if (x > hw + 0.01 || y < y0 - 0.01 || y > y1 + 0.01 || z < z0 - 0.02 || z > z1 + 0.02) {
        out++;
        worst = `(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}) is outside box ${k}`;
      }
      const r = reach[k];
      r.hw = Math.max(r.hw, x);
      r.y0 = Math.min(r.y0, y);
      r.y1 = Math.max(r.y1, y);
    }
    assert.equal(out, 0, `${key}: ${out} points of the model lie outside its boxes, e.g. ${worst}`);
    s.boxes.forEach(([hw, , , y0, y1], k) => {
      const r = reach[k];
      assert.ok(hw - r.hw < 0.12, `${key} box ${k}: ${(hw - r.hw).toFixed(2)} m wider than the aircraft`);
      assert.ok(y1 - r.y1 < 0.3 && r.y0 - y0 < 0.3, `${key} box ${k}: taller than the aircraft (${r.y0.toFixed(2)}..${r.y1.toFixed(2)} against ${y0}..${y1})`);
    });
    assert.ok(Math.abs(s.boxes[0][1] + s.length / 2) < 0.01 && Math.abs(s.boxes[1][2] - s.length / 2) < 0.01, `${key}: the boxes run from nose to tail`);
  }
});
