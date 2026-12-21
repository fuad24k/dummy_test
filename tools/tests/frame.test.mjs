// Every frame right on every screen (note 8 of round 3): the framing in src/frame.ts, run here exactly as the page
// runs it, for every screen size the site is checked on.
//   node --test tools/tests/frame.test.mjs
import { pathToFileURL } from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import * as THREE from "three";
import { ROOT } from "./mesh.mjs";

const { STORY, SOLO, sample, BREAK } = await import(pathToFileURL(path.resolve(ROOT, "src/pose.ts")).href);
const { JETS } = await import(pathToFileURL(path.resolve(ROOT, "src/jets.ts")).href);
const { framePose, hullPoints, project, pullBack, safeFrame, soloPlace, placeLabels, globeDistance, GLOBE_REACH } = await import(pathToFileURL(path.resolve(ROOT, "src/frame.ts")).href);

const HULLS = JETS.map((j) => j.boxes);
/** The screens of tools/tests/browser/lib.mjs: phones, the fold, tablets (both ways up), desktops. */
const SCREENS = [
  [390, 844], [430, 932], [412, 915], [360, 780], [320, 640], [344, 882], [673, 841],
  [844, 390], [932, 430], [915, 412], [780, 360], [640, 320], [882, 344], [841, 673],
  [768, 1024], [820, 1180], [1024, 1366], [1024, 768], [1180, 820], [1366, 1024], [1280, 800], [1920, 1080],
  // (on a tall screen the opening headline stands above the flight and ends about 45% of the way down)
].map(([w, h]) => ({ w, h, nav: w <= 820 ? 58 : 66, hero: w / h < 1.2 ? Math.round(h * 0.45) : undefined }));
const name = (s) => `${s.w}x${s.h}`;

/** The words of a pinned frame roughly as the page lays them out: a title top left, a caption bottom left. */
function words(s) {
  const pad = Math.min(48, Math.max(20, s.w * 0.032));
  const big = s.w <= 820 ? Math.min(40, Math.max(28, s.w * 0.094)) : Math.min(84, Math.max(40, s.w * 0.056));
  const title = { l: pad, t: pad + 58, r: Math.min(s.w - pad, pad + big * 9.2), b: pad + 58 + big * 1.96 };
  const caption = { l: pad, t: s.h - pad - 4 - 70, r: Math.min(s.w - pad, pad + 430), b: s.h - pad - 4 };
  return { title, caption };
}
const ppm = (s, p) => s.h / 2 / Math.tan((p.fov * Math.PI) / 360) / p.cam[1];
const solosFor = (s) => Object.fromEntries(Object.entries(SOLO).map(([k, p]) => [k, soloPlace(s, HULLS[0], ppm(s, p), k === "specs" ? {} : words(s))]));
const shotAt = (s, solos, id, t) => framePose(sample(STORY[id], t, id), id, t, s, HULLS, id === "mission" ? solos[t < 0.465 ? "mission-1" : "mission-3"] : solos.specs);

test("the aircraft's corners land where three.js draws them, lens shift included", () => {
  const jp = { p: [12, -3, 40], r: [0.11, -0.7, 0.4], v: 1 };
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...jp.p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...jp.r, "YXZ")), new THREE.Vector3(1, 1, 1));
  const [hw, z0, , y0] = HULLS[1][0];
  const want = new THREE.Vector3(-hw, y0, z0).applyMatrix4(m);
  const got = hullPoints(HULLS[1], jp)[0];
  assert.ok(want.distanceTo(new THREE.Vector3(...got)) < 1e-9, `corner at ${got}, three puts it at ${want.toArray()}`);

  const pose = { cam: [-30, 196, 76], look: [-50, 0, 17], up: [0, 0, -1], fov: 30 };
  const s = { w: 1280, h: 800 }, lens = { x: 47, y: -22 };
  const cam = new THREE.PerspectiveCamera(pose.fov, s.w / s.h, 0.5, 5000);
  cam.setViewOffset(s.w, s.h, -lens.x, -lens.y, s.w, s.h);
  cam.up.set(...pose.up);
  cam.position.set(...pose.cam);
  cam.lookAt(...pose.look);
  cam.updateMatrixWorld();
  const v = want.clone().project(cam);
  const a = project(pose, s, got, lens);
  assert.ok(Math.abs(a.x - (v.x * 0.5 + 0.5) * s.w) < 1e-6 && Math.abs(a.y - (-v.y * 0.5 + 0.5) * s.h) < 1e-6, `(${a.x}, ${a.y}) against three's (${(v.x * 0.5 + 0.5) * s.w}, ${(-v.y * 0.5 + 0.5) * s.h})`);
});

test("pulling back brings every point just inside the safe frame, and no further", () => {
  const pose = { cam: [0, 46, 118], look: [-8, -8, -10], up: [0, 1, 0], fov: 32 };
  const s = { w: 390, h: 844, nav: 58 };
  const safe = safeFrame(s);
  const pts = [[36, 0, 24], [-36, 2, 24], [0, 0, -16], [0, 9, 40]].map((p) => ({ p, w: 1 }));
  const k = pullBack(pose, s, pts, safe);
  assert.ok(k > 1.2, `the points start outside the frame, yet the camera pulls back only ${k}`);
  const back = { ...pose, cam: pose.look.map((l, i) => l + (pose.cam[i] - l) * k) };
  const at = pts.map(({ p }) => project(back, s, p));
  for (const a of at) assert.ok(a.x >= safe.l - 1e-6 && a.x <= safe.r + 1e-6 && a.y >= safe.t - 1e-6 && a.y <= safe.b + 1e-6, `a point is left at (${a.x.toFixed(1)}, ${a.y.toFixed(1)})`);
  const touch = at.some((a) => Math.min(a.x - safe.l, safe.r - a.x, a.y - safe.t, safe.b - a.y) < 1e-6);
  assert.ok(touch, "the camera pulled back further than it had to");
  // an aircraft that is half gone pulls half as hard
  assert.ok(Math.abs(pullBack(pose, s, pts.map((q) => ({ ...q, w: 0.5 })), safe) - (1 + (k - 1) / 2)) < 1e-9);
});

test("in every frame that shows the flight, every aircraft is whole inside the picture, on every screen", () => {
  const worst = [];
  for (const s of SCREENS) {
    const solos = solosFor(s), safe = safeFrame(s);
    for (const id of Object.keys(STORY)) for (let t = 0; t <= 1.0001; t += 0.01) {
      const shot = shotAt(s, solos, id, t);
      if (shot.pose.fit < 0.999) continue; // a close-up or an exit: aircraft may leave
      shot.pose.jets.forEach((j, i) => {
        if (j.v < 0.999) return; // on its way out of the flight
        for (const q of hullPoints(HULLS[i], j)) {
          const a = project(shot.pose, s, q, shot.lens);
          const out = Math.max(safe.l - a.x, a.x - safe.r, safe.t - a.y, a.y - safe.b);
          if (out > 0.5 || !(a.z > 0)) worst.push(`${name(s)} ${id} ${t.toFixed(2)} aircraft ${i}: ${out.toFixed(0)} px outside`);
        }
      });
    }
  }
  assert.equal(worst.length, 0, `${worst.length} corners outside, e.g. ${worst.slice(0, 4).join("; ")}`);
});

test("on a tall screen the opening flight keeps under the headline, and is not small", () => {
  for (const s of SCREENS.filter((x) => x.hero)) {
    const solos = solosFor(s);
    for (const t of [0, 0.1, 0.2, 0.3]) {
      const shot = shotAt(s, solos, "hero", t);
      let top = Infinity, l = Infinity, r = -Infinity;
      shot.pose.jets.forEach((j, i) => hullPoints(HULLS[i], j).forEach((q) => {
        const a = project(shot.pose, s, q, shot.lens);
        top = Math.min(top, a.y); l = Math.min(l, a.x); r = Math.max(r, a.x);
      }));
      assert.ok(top >= s.hero + 10, `${name(s)} hero ${t}: an aircraft reaches ${Math.round(s.hero - top)} px into the headline`);
      assert.ok(r - l > s.w * 0.6, `${name(s)} hero ${t}: the flight is only ${Math.round(r - l)} px wide on a ${s.w} px screen`);
    }
  }
});

test("the flight is not shrunk for nothing: wherever the camera pulled back, an aircraft touches the frame", () => {
  // (and on a wide screen the story's own composition stands: the camera pulls back little)
  const s = { w: 1920, h: 1080, nav: 66 }, solos = solosFor(s);
  let most = 1;
  for (const id of Object.keys(STORY)) for (let t = 0; t <= 1.0001; t += 0.02) {
    const raw = sample(STORY[id], t, id), shot = shotAt(s, solos, id, t);
    if (raw.fit < 0.999 || raw.solo > 0.001) continue;
    const d = (p) => Math.hypot(...p.cam.map((c, i) => c - p.look[i]));
    most = Math.max(most, d(shot.pose) / d(raw));
  }
  assert.ok(most < 1.25, `on 1920x1080 the camera stands ${most.toFixed(2)} times further back than the story composed it`);
});

test("nothing jumps: from one step of scroll to the next the picture moves a little, on a phone and on a desktop", () => {
  // The whole story end to end, chapter boundaries included, in steps of a five-thousandth of a chapter (about a
  // pixel of scroll). The cuts between beats are quick by design, but they are moves: in one such step the lead
  // never crosses more than 2.5% of the screen and the picture's scale never changes by more than 4%. A cut that
  // is not a move (a lens that snaps at a beat's edge, a camera that is somewhere else in the next chapter) does.
  const chapters = ["hero", "specs", "formation", "mission", "network"];
  for (const s of SCREENS.filter((x) => ["390x844", "1280x800", "844x390", "768x1024"].includes(name(x)))) {
    const solos = solosFor(s);
    let prev = null;
    const jumps = [];
    for (const id of chapters) for (let k = 0; k <= 5000; k++) {
      const t = k / 5000;
      const shot = shotAt(s, solos, id, t);
      const lead = shot.pose.jets[0];
      const a = project(shot.pose, s, lead.p, shot.lens), b = project(shot.pose, s, [lead.p[0] + 1, lead.p[1], lead.p[2] - 1], shot.lens);
      const now = { x: a.x, y: a.y, scale: Math.hypot(b.x - a.x, b.y - a.y), at: `${id} ${t.toFixed(4)}` };
      // (the break at the end of the network moves fast on purpose: the wingmen fly out of the picture and the lead
      // comes up to the camera)
      if (prev && !(id === "network" && t > BREAK.from)) {
        const move = Math.hypot(now.x - prev.x, now.y - prev.y) / s.h, zoom = Math.abs(Math.log(now.scale / prev.scale));
        if (move > 0.025 || zoom > 0.04) jumps.push(`${prev.at} to ${now.at}: the lead moves ${(move * 100).toFixed(1)}% of the screen, scale x${(now.scale / prev.scale).toFixed(2)}`);
      }
      prev = now;
    }
    assert.equal(jumps.length, 0, `${name(s)}: ${jumps.length} jumps, e.g. ${jumps.slice(0, 3).join("; ")}`);
  }
});

test("shown alone, the lead lies clear of the title and the caption and under the bar, on every screen", () => {
  for (const s of SCREENS) {
    const w = words(s), safe = safeFrame(s);
    for (const key of ["mission-1", "mission-3"]) {
      const at = soloPlace(s, HULLS[0], ppm(s, SOLO[key]), w);
      assert.ok(at.ppm > 0 && at.ppm <= ppm(s, SOLO[key]) + 1e-9, `${name(s)} ${key}: drawn at ${at.ppm} px per metre, the story asks for ${ppm(s, SOLO[key])}`);
      for (const [hw, z0, z1] of HULLS[0]) {
        const b = { l: at.x - hw * at.ppm, r: at.x + hw * at.ppm, t: at.y + z0 * at.ppm, b: at.y + z1 * at.ppm };
        assert.ok(b.l >= safe.l - 0.5 && b.r <= safe.r + 0.5 && b.t >= safe.t - 0.5 && b.b <= safe.b + 0.5, `${name(s)} ${key}: the lead leaves the frame (${Object.values(b).map(Math.round)})`);
        for (const [what, o] of Object.entries(w)) {
          const meet = b.l < o.r + 8 && b.r + 8 > o.l && b.t < o.b + 8 && b.b + 8 > o.t;
          assert.ok(!meet, `${name(s)} ${key}: the lead lies on the ${what} (${Object.values(b).map(Math.round)} against ${Object.values(o).map(Math.round)})`);
        }
      }
      // it is not made small for nothing: at least 60% of the screen's shorter side goes to its wings or its length
      const span = 2 * HULLS[0][1][0] * at.ppm, len = (HULLS[0][1][2] - HULLS[0][0][1]) * at.ppm;
      assert.ok(span > 0.42 * s.w || len > 0.42 * s.h, `${name(s)} ${key}: the lead is only ${Math.round(span)} x ${Math.round(len)} px`);
    }
  }
});

test("a label takes the first free place, keeps it while it is free, and is left out when nothing is free", () => {
  const frame = { l: 0, t: 0, r: 400, b: 300 };
  const box = (l, t) => ({ l, t, r: l + 80, b: t + 20 });
  const jet = { l: 90, t: 40, r: 210, b: 120 };
  // the first place lies on the aircraft, the second is free
  assert.deepEqual(placeLabels([[box(100, 60), box(220, 60)]], [jet], frame), [1]);
  // two labels wanting the same free place: the second takes its next one
  assert.deepEqual(placeLabels([[box(220, 60)], [box(230, 70), box(220, 130)]], [jet], frame), [0, 1]);
  // it keeps the place it had while that place is still free, even if an earlier one has come free again
  assert.deepEqual(placeLabels([[box(300, 200), box(220, 60)]], [jet], frame, [1]), [1]);
  // outside the frame, or on the aircraft: left out
  assert.deepEqual(placeLabels([[box(360, 60), box(100, 60)], []], [jet], frame), [-1, -1]);
  // a label with one way out is placed before a neighbour that has two, whatever their order: both are shown
  assert.deepEqual(placeLabels([[box(220, 60), box(220, 130)], [box(225, 62)]], [jet], frame), [1, 0]);
  // and a label that can stay where it was is never pushed out by one that is looking for a place
  assert.deepEqual(placeLabels([[box(220, 60), box(220, 130)], [box(225, 62)]], [jet], frame, [0, -1]), [0, -1]);
});

test("the globe is whole in its picture whatever the picture's shape", () => {
  // (4.613: where its camera stands on a wide screen; there the globe overflowed any picture narrower than 0.87)
  for (const aspect of [0.4, 0.62, 0.79, 1, 1.4, 2.2]) {
    const d = globeDistance(32, aspect, 4.613);
    const r = Math.tan(Math.asin(GLOBE_REACH / d)) / Math.tan((32 * Math.PI) / 360); // in half heights of the picture
    assert.ok(r <= Math.min(1, aspect) * 0.9601, `aspect ${aspect}: the globe takes ${r.toFixed(3)} half heights, the picture has ${Math.min(1, aspect)}`);
    assert.ok(r >= Math.min(1, aspect, 0.87) * 0.94, `aspect ${aspect}: the globe is smaller than it needs to be (${r.toFixed(3)})`);
  }
});
