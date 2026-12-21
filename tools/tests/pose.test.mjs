// The story's cameras, checked on the poses themselves (no browser).
//   node --test tools/tests/
// R3_POSE points the suite at another build's poses (how each check was shown to fail on the build before it).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./mesh.mjs";

const { STORY, sample, BREAK } = await import(path.resolve(ROOT, process.env.R3_POSE || "src/pose.ts"));

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const DEG = 180 / Math.PI;
/** The last progress a chapter is keyed to (1 for most; past 1 where the story runs on while its frame leaves). */
const lastKey = (keys) => keys[keys.length - 1][0];
/** Where a world point lands in a pose's picture: x and y from 0 (left, top) to 1 (right, bottom), on a screen of the
 *  given width over height. The camera is built the way the stage builds it (lookAt with the pose's up). */
function onScreen(p, point, aspect = 16 / 9) {
  const f = norm(sub(p.look, p.cam)), r = norm(cross(f, p.up)), u = cross(r, f);
  const v = sub(point, p.cam), depth = dot(v, f), half = Math.tan((p.fov * Math.PI) / 360);
  return { x: 0.5 + (0.5 * dot(v, r)) / (depth * half * aspect), y: 0.5 - (0.5 * dot(v, u)) / (depth * half), depth };
}
/** How many screen heights the network chapter is long (index.html), and with it the progress at which its frame has gone. */
const networkLen = Number(/id="network"[^>]*--len:\s*(\d+)/.exec(fs.readFileSync(path.join(ROOT, "index.html"), "utf8"))[1]);
const networkGone = networkLen / (networkLen - 100);

/** A jet's own axes in the world, as the stage turns it (rotation order YXZ: yaw, then pitch, then roll). */
function axes([pitch, yaw, roll]) {
  const turn = ([x, y, z]) => {
    [x, y] = [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)];
    [y, z] = [y * Math.cos(pitch) - z * Math.sin(pitch), y * Math.sin(pitch) + z * Math.cos(pitch)];
    [x, z] = [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];
    return [x, y, z];
  };
  return { tail: turn([0, 0, 1]), top: turn([0, 1, 0]) };
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test("no scene looks straight up a burning engine, and a flight seen from behind is seen from above", () => {
  // Seen along its own axis a flame is a bare disc of light in the nozzle, and a tail is taken for a nose with a
  // lamp on it. Seen from behind and below, the flames run up the picture. Every frame of the story in which the
  // engines burn keeps the camera at least 15 degrees off each aircraft's tail axis, and on its upper side
  // whenever it is within 45 degrees of that axis.
  const worst = { angle: 180, at: "" };
  for (const [chapter, keys] of Object.entries(STORY)) {
    for (let i = 0; i <= 400; i++) {
      const t = (i / 400) * lastKey(keys);
      const p = sample(keys, t, chapter);
      if (p.burn < 0.5 || p.fade > 0.5) continue;
      p.jets.forEach((j, n) => {
        if (j.v < 0.5) return;
        const { tail, top } = axes(j.r);
        const toCam = [p.cam[0] - j.p[0], p.cam[1] - j.p[1], p.cam[2] - j.p[2]];
        const len = Math.hypot(...toCam);
        const angle = (Math.acos(Math.min(1, Math.max(-1, dot(tail, toCam) / len))) * 180) / Math.PI;
        const where = `${chapter} at ${t.toFixed(4)}, jet ${n}`;
        if (angle < worst.angle) Object.assign(worst, { angle, at: where });
        assert.ok(angle >= 15, `${where}: the camera is ${angle.toFixed(1)} degrees off its tail axis`);
        if (angle < 45) assert.ok(dot(top, toCam) > 0, `${where}: seen from behind and below (${angle.toFixed(1)} degrees off its tail axis)`);
      });
    }
  }
  assert.ok(worst.angle < 180, "no frame with burning engines was found");
});

test("before the bench the flight breaks: the lead holds its line, the four wingmen peel away in banked arcs", () => {
  // Fuad's sketch on the Industries frame: one arrow straight up from the lead, four arcs out to the sides. Checked
  // on the poses from the start of the break to the moment the pinned frame lets go (progress 1): the lead never
  // leaves its line or banks; every wingman moves away from that line the whole time, turns outward and is banked
  // into its turn; all five fly nose first along their own paths at the same pace.
  const keys = STORY.network;
  const from = BREAK?.from ?? 0.78, N = 110;
  const at = (i) => sample(keys, from + ((1 - from) * i) / N, "network");
  const first = at(0), last = at(N);
  const side = first.jets.map((j) => Math.sign(j.p[0]));

  assert.ok(first.jets[0].p[2] - last.jets[0].p[2] > 200, `the lead flies on only ${(first.jets[0].p[2] - last.jets[0].p[2]).toFixed(0)} m during the break`);
  for (let n = 1; n < 5; n++) {
    const out = (last.jets[n].p[0] - first.jets[n].p[0]) * side[n];
    assert.ok(out > 100, `wingman ${n} ends only ${out.toFixed(0)} m further out than it started`);
    const turned = -side[n] * last.jets[n].r[1] * DEG;
    assert.ok(turned >= (n < 3 ? 40 : 80), `wingman ${n} has turned ${turned.toFixed(0)} degrees outward by the end`);
  }
  // the outer pair goes further round than the inner pair, and nobody crosses anybody
  assert.ok(Math.abs(last.jets[3].r[1]) > Math.abs(last.jets[1].r[1]) + 20 * (Math.PI / 180), "the outer pair turns no further than the inner pair");

  // The spline between keys leans a hair the other way as a move begins (measured: 1.6 cm, 0.2 degrees of yaw, 0.7
  // of roll). The limits below sit under what can be seen: a twentieth of a metre in a frame 560 m wide, and less
  // than the one degree of idle sway the stage gives every aircraft.
  const BACK = 0.05, YAW = 0.5, ROLL = 1;
  let prev = first;
  for (let i = 1; i <= N; i++) {
    const p = at(i), t = from + ((1 - from) * i) / N, where = `network at ${t.toFixed(3)}`;
    const lead = p.jets[0];
    assert.ok(Math.abs(lead.p[0]) < 0.01 && Math.abs(lead.r[1]) < 1e-4 && Math.abs(lead.r[2]) < 1e-4, `${where}: the lead left its line (x ${lead.p[0].toFixed(2)}, yaw ${(lead.r[1] * DEG).toFixed(1)}, roll ${(lead.r[2] * DEG).toFixed(1)})`);
    const leadStep = prev.jets[0].p[2] - lead.p[2];
    assert.ok(leadStep >= 0, `${where}: the lead flew backwards`);
    for (let n = 1; n < 5; n++) {
      const j = p.jets[n], q = prev.jets[n];
      const step = [j.p[0] - q.p[0], j.p[2] - q.p[2]], len = Math.hypot(...step);
      assert.ok(step[0] * side[n] >= -BACK, `${where}: wingman ${n} moved ${(-step[0] * side[n]).toFixed(2)} m back toward the lead's line`);
      assert.ok(-side[n] * j.r[1] * DEG >= -YAW, `${where}: wingman ${n} is turned inward (${(j.r[1] * DEG).toFixed(1)} degrees)`);
      assert.ok(-side[n] * j.r[2] * DEG >= -ROLL, `${where}: wingman ${n} is banked away from its turn (${(j.r[2] * DEG).toFixed(1)} degrees)`);
      assert.ok(Math.abs(len - leadStep) <= 0.12 * leadStep + 0.05, `${where}: wingman ${n} covers ${len.toFixed(2)} m while the lead covers ${leadStep.toFixed(2)} m`);
      if (len > 0.5) {
        // nose first: the way it moved and the way it points agree (yaw is a turn to the left of straight ahead, -z)
        const yaw = (j.r[1] + q.r[1]) / 2, nose = [-Math.sin(yaw), -Math.cos(yaw)];
        const off = Math.acos(Math.min(1, (step[0] * nose[0] + step[1] * nose[1]) / len)) * DEG;
        assert.ok(off < 6, `${where}: wingman ${n} slides ${off.toFixed(1)} degrees off its own nose`);
      }
      // a turning aircraft is banked: more than a degree of turn in this step means at least ten degrees of bank
      if (Math.abs(j.r[1] - q.r[1]) * DEG > 1) assert.ok(Math.abs(j.r[2]) * DEG >= 10, `${where}: wingman ${n} turns flat (bank ${(j.r[2] * DEG).toFixed(1)} degrees)`);
    }
    prev = p;
  }
});

test("no frame of the story is empty: nothing fades to black and an aircraft is always in the picture", () => {
  // The old end of the network chapter faded to a plain black frame that held for a whole screen of scrolling.
  // Every frame of every chapter now shows the scene, with at least one aircraft inside a 16:9 picture.
  for (const [chapter, keys] of Object.entries(STORY)) {
    for (let i = 0; i <= 400; i++) {
      const t = (i / 400) * Math.min(lastKey(keys), chapter === "network" ? networkGone : 1);
      const p = sample(keys, t, chapter), where = `${chapter} at ${t.toFixed(4)}`;
      assert.ok(p.fade < 0.02, `${where}: the frame is faded ${(p.fade * 100).toFixed(0)}% to black`);
      const seen = p.jets.filter((j) => j.v >= 0.5).map((j) => onScreen(p, j.p)).filter((s) => s.depth > 0 && s.x > 0.03 && s.x < 0.97 && s.y > 0.03 && s.y < 0.97);
      assert.ok(seen.length > 0, `${where}: no aircraft is in the picture`);
    }
  }
});

test("the lead is still in the picture, above the bench, while the bench comes up over the network", () => {
  // Past progress 1 the pinned frame scrolls away and the bench covers the scene from the bottom. The story must
  // be keyed that far, and the lead must stay clear above the bench's edge until the bench has most of the screen.
  const keys = STORY.network;
  assert.ok(lastKey(keys) >= networkGone, `the network is keyed to ${lastKey(keys).toFixed(3)}, its frame is on screen to ${networkGone.toFixed(3)} (--len: ${networkLen})`);
  for (let i = 0; i <= 70; i++) {
    const covered = i / 100; // the share of the screen the bench has taken
    const p = sample(keys, 1 + covered * (networkGone - 1), "network");
    const lead = onScreen(p, p.jets[0].p);
    assert.ok(lead.depth > 0 && lead.y > 0.06 && Math.abs(lead.x - 0.5) < 0.01, `bench at ${i}%: the lead is at ${(lead.x * 100).toFixed(0)}% across, ${(lead.y * 100).toFixed(0)}% down`);
    assert.ok(lead.y < 1 - covered - 0.08, `bench at ${i}%: the lead is ${(lead.y * 100).toFixed(0)}% down the screen, the bench's edge at ${((1 - covered) * 100).toFixed(0)}%`);
  }
});
