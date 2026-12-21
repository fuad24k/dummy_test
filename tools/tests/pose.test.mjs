// The story's cameras, checked on the poses themselves (no browser).
//   node --test tools/tests/
// R3_POSE points the suite at another build's poses (how each check was shown to fail on the build before it).
import { pathToFileURL } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./mesh.mjs";

const { STORY, sample, BREAK, PEEL, ROLLS, DARK, NETWORK_LEN } = await import(pathToFileURL(path.resolve(ROOT, process.env.R3_POSE || "src/pose.ts")).href);
const { JETS } = await import(pathToFileURL(path.resolve(ROOT, "src/jets.ts")).href);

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
  // engines burn keeps the camera at least 15 degrees off each aircraft's tail axis, and whenever it is within 45
  // degrees of that axis the flames trail down the picture (seen from above; the lead rolled upside down in the
  // network's break shows its belly, and its flames still trail down).
  const worst = { angle: 180, at: "" };
  for (const [chapter, keys] of Object.entries(STORY)) {
    for (let i = 0; i <= 400; i++) {
      const t = (i / 400) * lastKey(keys);
      const p = sample(keys, t, chapter);
      if (p.burn < 0.5 || p.fade > 0.5) continue;
      p.jets.forEach((j, n) => {
        if (j.v < 0.5) return;
        const { tail } = axes(j.r);
        const toCam = [p.cam[0] - j.p[0], p.cam[1] - j.p[1], p.cam[2] - j.p[2]];
        const len = Math.hypot(...toCam);
        const angle = (Math.acos(Math.min(1, Math.max(-1, dot(tail, toCam) / len))) * 180) / Math.PI;
        const where = `${chapter} at ${t.toFixed(4)}, jet ${n}`;
        if (angle < worst.angle) Object.assign(worst, { angle, at: where });
        assert.ok(angle >= 15, `${where}: the camera is ${angle.toFixed(1)} degrees off its tail axis`);
        if (angle < 45) {
          const a = onScreen(p, j.p), b = onScreen(p, j.p.map((c, k) => c + tail[k] * 10));
          assert.ok(b.y > a.y, `${where}: seen from behind and below, its flames run up the picture (${angle.toFixed(1)} degrees off its tail axis)`);
        }
      });
    }
  }
  assert.ok(worst.angle < 180, "no frame with burning engines was found");
});

/** The network's progress `s` screens of scroll into the break, and the pose there. */
const tAt = (s) => BREAK.from + (s * 100) / (NETWORK_LEN - 100);
const breakAt = (s) => sample(STORY.network, tAt(s), "network");
/** How tall aircraft `i` stands in a 16:9 picture, in picture heights, nose to tail seen square on. */
const size = (p, i) => JETS[i].length / (onScreen(p, p.jets[i].p).depth * 2 * Math.tan((p.fov * Math.PI) / 360));
/** Where aircraft `i`'s nose and tail land in the picture. */
const ends = (p, i) => {
  const { tail } = axes(p.jets[i].r), h = JETS[i].length / 2, at = (k) => p.jets[i].p.map((c, n) => c + tail[n] * h * k);
  return { nose: onScreen(p, at(-1)), tail: onScreen(p, at(1)) };
};

test("before the bench the flight comes in close, then the four wingmen break out to the sides of the picture", () => {
  // Fuad's note on the Industries frame (round 4): the planes come close to the screen slowly, then spread sideways;
  // far off they were too small. Checked on the poses: from the start of the break until the wingmen turn, all five
  // come nearer at every step, and by then the flight is large (each aircraft three times the size it stood at in
  // the Industries frame: the lead over a third of the picture's height, every wingman over a fifth). Then each
  // wingman turns outward, banked into its turn and flying nose first through
  // the flight's own frame; it moves outward in the picture at every step and leaves a 16:9 picture by its side,
  // still large, before the lead is half way through its first roll.
  const N = 120, turn = PEEL.from, gone = (ROLLS[0][0] + ROLLS[0][1]) / 2;
  let prev = breakAt(0);
  for (let i = 1; i <= N; i++) {
    const s = (turn * i) / N, p = breakAt(s);
    p.jets.forEach((j, n) => assert.ok(onScreen(p, j.p).depth < onScreen(prev, prev.jets[n].p).depth, `${s.toFixed(3)} screens in: aircraft ${n} comes no nearer`));
    prev = p;
  }
  const big = breakAt(turn), far = breakAt(0), side = big.jets.map((j) => Math.sign(j.p[0]));
  big.jets.forEach((_, n) => {
    const now = size(big, n), was = size(far, n);
    assert.ok(now > (n ? 0.2 : 0.35) && now > 3 * was, `as the wingmen turn, aircraft ${n} stands ${now.toFixed(2)} of the picture's height (${was.toFixed(2)} in the Industries frame)`);
  });
  const left = [];
  for (let i = 1; i <= N; i++) {
    const s = turn + ((gone - turn) * i) / N, p = breakAt(s), where = `${s.toFixed(3)} screens in`;
    for (let n = 1; n < 5; n++) {
      if (left[n]) continue;
      const j = p.jets[n], q = prev.jets[n], a = onScreen(p, j.p), b = onScreen(prev, q.p);
      assert.ok((a.x - b.x) * side[n] > 0, `${where}: wingman ${n} moves back toward the middle of the picture`);
      assert.ok(-side[n] * j.r[1] * DEG >= -0.5, `${where}: wingman ${n} is turned inward (${(j.r[1] * DEG).toFixed(1)} degrees)`);
      assert.ok(-side[n] * j.r[2] * DEG >= -1, `${where}: wingman ${n} is banked away from its turn (${(j.r[2] * DEG).toFixed(1)} degrees)`);
      if (Math.abs(j.r[1] - q.r[1]) * DEG > 1) assert.ok(Math.abs(j.r[2]) * DEG >= 10, `${where}: wingman ${n} turns flat (bank ${(j.r[2] * DEG).toFixed(1)} degrees)`);
      // nose first through the flight's frame: the flight's own coming in is the camera's, not the wingman's
      const step = [0, 2].map((k) => j.p[k] - p.jets[0].p[k] - (q.p[k] - prev.jets[0].p[k])), len = Math.hypot(...step);
      if (len > 0.3) {
        const yaw = (j.r[1] + q.r[1]) / 2, off = Math.acos(Math.min(1, (-step[0] * Math.sin(yaw) - step[1] * Math.cos(yaw)) / len)) * DEG;
        assert.ok(off < 6, `${where}: wingman ${n} slides ${off.toFixed(1)} degrees off its own nose`);
      }
      if (a.x < -0.02 || a.x > 1.02) {
        left[n] = s;
        assert.ok(a.y > 0.05 && a.y < 0.95, `wingman ${n} leaves the picture ${(a.y * 100).toFixed(0)}% down, not by its side`);
        assert.ok(size(p, n) > 0.25, `wingman ${n} is only ${size(p, n).toFixed(2)} of the picture's height as it leaves`);
      }
    }
    prev = p;
  }
  for (let n = 1; n < 5; n++) assert.ok(left[n], `wingman ${n} is still in the picture half way through the lead's first roll`);
});

test("the lead comes on and twists: two whole rolls, each nearer; a half roll that takes some 30% of it out of the top; a last roll that fills the screen", () => {
  // Fuad's note: the main jet becomes the biggest while twisting; one twist to a bigger jet, another nearer still
  // with its details clear, a half twist that leaves some 70% of it in the picture, and the last twist very close.
  const N = 400, endS = ROLLS[ROLLS.length - 1][1];
  let prev = breakAt(0);
  for (let i = 1; i <= N; i++) {
    const s = (endS * i) / N, p = breakAt(s), lead = p.jets[0], at = onScreen(p, lead.p), where = `${s.toFixed(3)} screens in`;
    assert.ok(Math.abs(at.x - 0.5) < 0.005, `${where}: the lead is ${(at.x * 100).toFixed(1)}% across, off the centre line`);
    assert.ok(Math.abs(lead.r[0]) < 1e-6 && Math.abs(lead.r[1]) < 1e-6, `${where}: the lead pitches or yaws`);
    // (the spline between keys leans a hair the other way as a roll begins: less than the degree of idle sway)
    assert.ok(lead.r[2] <= prev.jets[0].r[2] + Math.PI / 180, `${where}: the lead rolls back`);
    prev = p;
  }
  assert.deepEqual(ROLLS.map((r) => r[2]), [1, 1, 0.5, 1], "the rolls are one, one, a half and one");
  assert.ok(Math.abs(breakAt(endS + 0.15).jets[0].r[2] + 3.5 * 2 * Math.PI) < 1e-3, "the lead does not end three and a half turns round");
  ROLLS.forEach(([s0, s1], k) => {
    // each roll is a roll of its own: between two the lead holds level, or inverted after the half
    if (k > 0) assert.ok(s0 > ROLLS[k - 1][1], `roll ${k + 1} starts before roll ${k} ends`);
    const a = size(breakAt(s0), 0), b = size(breakAt(s1), 0);
    if (k !== 2) assert.ok(b > a * 1.15, `roll ${k + 1}: the lead grows only from ${a.toFixed(2)} to ${b.toFixed(2)} picture heights`);
  });
  assert.ok(size(breakAt(ROLLS[1][1]), 0) > 0.9, "after the second roll the lead is not close enough for its markings to read");
  const half = breakAt(ROLLS[2][1]), e = ends(half, 0), centre = onScreen(half, half.jets[0].p);
  const out = -e.nose.y / (e.tail.y - e.nose.y);
  assert.ok(centre.y > 0.05 && out > 0.2 && out < 0.4, `after the half roll ${(out * 100).toFixed(0)}% of the lead is out of the top (its centre ${(centre.y * 100).toFixed(0)}% down)`);
  assert.ok(size(breakAt(endS), 0) > 2, "the last roll does not fill the screen");
});

test("the last roll goes to black, and the bench comes up over the black", () => {
  // The flight's end is the bench's own black: the lead's last roll is so close that it fills the screen, the
  // screen goes dark while it turns, and the pinned frame lets go only once it is black.
  const keys = STORY.network, last = lastKey(keys), endS = ((last - BREAK.from) * (NETWORK_LEN - 100)) / 100;
  assert.ok(last >= networkGone, `the network is keyed to ${last.toFixed(3)}, its frame is on screen to ${networkGone.toFixed(3)} (--len: ${networkLen})`);
  assert.equal(NETWORK_LEN, networkLen, "pose.ts and index.html give the network different lengths");
  assert.ok(DARK.from < ROLLS[3][1] && DARK.to > ROLLS[3][1], "the screen does not go dark during the last roll");
  assert.ok(size(breakAt(DARK.from), 0) > 1.5, "the lead is not close as the screen goes dark");
  assert.ok(tAt(DARK.to) <= 1, `the pinned frame lets go at ${tAt(DARK.to).toFixed(3)}, before the screen is black`);
  let prev = 0;
  for (let i = 0; i <= 600; i++) {
    const s = (endS * i) / 600, f = breakAt(s).fade;
    if (s < DARK.from) assert.ok(f < 0.01, `${s.toFixed(3)} screens in: faded ${(f * 100).toFixed(0)}% before the last roll`);
    if (s >= DARK.to) assert.ok(f > 0.99, `${s.toFixed(3)} screens in: only ${(f * 100).toFixed(0)}% dark after the last roll`);
    assert.ok(f >= prev - 1e-6, `${s.toFixed(3)} screens in: the dark lifts`);
    prev = f;
  }
});

test("no frame of the story is empty: an aircraft is always in the picture, until the last roll's black", () => {
  // The old end of the network chapter faded to a plain black frame that held for a whole screen of scrolling. Every
  // frame now shows the scene with at least one aircraft inside a 16:9 picture; the one black is the network's last
  // roll, with the bench right behind it.
  for (const [chapter, keys] of Object.entries(STORY)) {
    const end = chapter === "network" ? tAt(DARK.from) : Math.min(lastKey(keys), 1);
    for (let i = 0; i <= 400; i++) {
      const t = (i / 400) * end;
      const p = sample(keys, t, chapter), where = `${chapter} at ${t.toFixed(4)}`;
      assert.ok(p.fade < 0.02, `${where}: the frame is faded ${(p.fade * 100).toFixed(0)}% to black`);
      const seen = p.jets.filter((j) => j.v >= 0.5).map((j) => onScreen(p, j.p)).filter((s) => s.depth > 0 && s.x > 0.03 && s.x < 0.97 && s.y > 0.03 && s.y < 0.97);
      assert.ok(seen.length > 0, `${where}: no aircraft is in the picture`);
    }
  }
});
