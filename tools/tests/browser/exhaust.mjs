// On-screen checks of the exhaust: where it sits, what hides it, and that it is a whole flame. Needs the site
// running (see lib.mjs).
//   node tools/tests/browser/exhaust.mjs [folder for pictures of what each check saw]
//
// One aircraft at a time is put alone in front of the camera (stand.mjs) and drawn twice from each side, with the
// engines off and at full throttle; the pixels that differ are the exhaust. An "airframe" pixel is one the aircraft
// covers. Views are taken from 150 m through a long lens, so sizes can be read off the picture.
//  1. from the front: nothing of the exhaust is drawn over the airframe; from ahead and above, the flame shows
//     behind the tail and still nothing is drawn over the airframe
//  2. from behind: every engine glows, the light stays inside its own nozzle, and with the bloom on the fire keeps
//     its colour instead of burning out to a white disc
//  3. from the side: one diameter out the flame fills the nozzle's opening, at the engine's own height, and it runs
//     at least four diameters; with the throttle closed there is no flame
//  4. from above and from below (where no tail plane stands in front of it): every engine has its own flame, which
//     starts at the lip and is centred on its engine's axis
//  5. from a rear quarter: the flame never covers a part of the airframe that stands in front of it
import fs from "node:fs";
import path from "node:path";
import { launch, open, device, recorder, ensureDir, ROOT } from "./lib.mjs";
import { installStand } from "./stand.mjs";

const shots = process.argv[2] ? ensureDir(path.resolve(ROOT, process.argv[2])) : null;
const rec = recorder("exhaust on screen");
const browser = await launch();
const page = await open(browser, device("desktop-1280x800"));
await installStand(page);

const FAR = 150;

for (const ji of [0, 1, 3]) {
  const key = await page.evaluate((i) => window.__stage.jets[i].spec.key, ji);

  const r = await page.evaluate(({ ji, FAR, keep }) => {
    const X = window.__X, st = window.__stage, j = st.jets[ji], s = j.spec;
    const aspect = st.w / st.h;
    const lip = (s.length / 2) * s.nozzleZ;
    const flat = s.nozzlePetals === 0;
    const [rx, ry] = s.nozzleR;
    const dia = 2 * Math.sqrt(rx * ry); // the opening's diameter (of the circle with its area)
    const maxNx = Math.max(...s.nozzles.map((n) => Math.abs(n[0])));
    const ny = s.nozzles[0][1];
    const out = { pics: {} };
    const pic = (name, f) => { if (keep) out.pics[name] = [X.png(f.on), X.png(f.off), X.png(f.on, f.d)]; };

    // 1. from the front, and from ahead and above
    {
      const v = { jet: ji, cam: [0, 0, -FAR], look: [0, 0, 0], up: [0, 1, 0], fov: X.fov((s.length * 0.75) / aspect, FAR) };
      const f = X.pair(v);
      pic("front", f);
      let over = 0, air = 0;
      for (let y = 0; y < f.H; y++) for (let x = 0; x < f.W; x++) if (f.air(x, y, 2)) { air++; if (f.d[y * f.W + x] > X.LIT) over++; }
      out.front = { over, air };
      const el = (30 * Math.PI) / 180;
      const v2 = { jet: ji, cam: [0, Math.sin(el) * FAR, -Math.cos(el) * FAR], look: [0, 0, s.length * 0.2], up: [0, 1, 0], fov: X.fov(s.length * 1.1, FAR) };
      const g = X.pair(v2);
      pic("front-high", g);
      let over2 = 0, behind = 0;
      for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) {
        if (g.d[y * g.W + x] <= X.LIT) continue;
        if (g.air(x, y, 2)) over2++;
        else if (!g.mask[y * g.W + x]) behind++;
      }
      out.frontHigh = { over: over2, behind };
    }

    // 2. from behind, looking straight up the engines
    {
      const v = { jet: ji, cam: [0, ny, lip + FAR], look: [0, ny, lip], up: [0, 1, 0], fov: X.fov((2 * (maxNx + 2.2)) / aspect, FAR) };
      const f = X.pair(v);
      pic("behind", f);
      const o = X.px(ji, [0, ny, lip], f), ex = X.px(ji, [1, ny, lip], f), ey = X.px(ji, [0, ny + 1, lip], f);
      const ppm = ex[0] - o[0]; // pixels per metre
      const grow = 1.1, tol = 2 / ppm;
      const [ox, oy] = [s.nozzleOut[0], s.nozzleOut[1]]; // the shell's outline at the lip
      const inNozzle = (x, y) => s.nozzles.some(([nx, nyy]) => {
        const dx = Math.abs(x - nx), dy = Math.abs(y - nyy);
        return flat ? dx <= ox * grow + tol && dy <= oy * grow + tol : Math.hypot(dx / (ox * grow + tol), dy / (oy * grow + tol)) <= 1;
      });
      let onAir = 0, outside = 0, worst = 0;
      const per = s.nozzles.map(() => 0);
      for (let y = 0; y < f.H; y++) for (let x = 0; x < f.W; x++) {
        if (f.d[y * f.W + x] <= X.LIT) continue;
        const mx = (x + 0.5 - o[0]) / ppm, my = ny + (y + 0.5 - o[1]) / (ey[1] - o[1]);
        s.nozzles.forEach(([nx, nyy], k) => { if (Math.abs(mx - nx) <= rx && Math.abs(my - nyy) <= ry) per[k]++; });
        if (!f.air(x, y, 2)) continue;
        onAir++;
        if (!inNozzle(mx, my)) {
          outside++;
          worst = Math.max(worst, Math.min(...s.nozzles.map(([nx, nyy]) => Math.max(Math.abs(mx - nx) - ox, Math.abs(my - nyy) - oy))));
        }
      }
      // the same view through the whole picture chain: is the fire still fire, or a white disc?
      const b = X.frame({ ...v, burn: 1 }, true);
      if (keep) out.pics["behind-bloom"] = [X.png(b)];
      const core = s.nozzles.map(([nx, nyy]) => {
        const c = X.px(ji, [nx, nyy, lip], b);
        const rad = Math.max(2, Math.round(0.45 * Math.min(rx, ry) * ppm));
        let R = 0, G = 0, B = 0, n = 0;
        for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
          if (dx * dx + dy * dy > rad * rad) continue;
          const i = ((Math.round(c[1]) + dy) * b.W + Math.round(c[0]) + dx) * 4;
          R += b.px[i]; G += b.px[i + 1]; B += b.px[i + 2]; n++;
        }
        return [R / n, G / n, B / n];
      });
      out.behind = { onAir, outside, worst, per, core, ppm };
    }

    // 3. from the right side, level with the engines
    {
      const [nx] = s.nozzles[s.nozzles.length - 1];
      const zc = lip + s.plume * 0.45;
      const v = { jet: ji, cam: [FAR, ny, zc], look: [0, ny, zc], up: [0, 1, 0], fov: X.fov((s.plume * 1.7) / aspect, FAR) };
      const f = X.pair(v);
      pic("side", f);
      const a = X.px(ji, [nx, ny, lip], f), bz = X.px(ji, [nx, ny, lip + 1], f), by = X.px(ji, [nx, ny + 1, lip], f);
      const ppmZ = bz[0] - a[0], ppmY = by[1] - a[1]; // signed pixels per metre along the body and up
      const lit = (x, y) => x >= 0 && y >= 0 && x < f.W && y < f.H && f.d[Math.round(y) * f.W + Math.round(x)] > X.LIT;
      // along the engine's axis, aft of the lip: how far the flame runs
      let last = null;
      for (let m = 0; m <= s.plume * 1.6; m += 1 / Math.abs(ppmZ)) if (lit(a[0] + m * ppmZ, a[1])) last = m;
      // across the flame, one diameter out: from its upper edge to its lower edge. (A tail plane may stand in front
      // of its middle in this view, and rightly hides it; the edges show above and below.)
      const xs = a[0] + dia * ppmZ;
      const reach = Math.round(2 * Math.abs(ppmY));
      let top = null, bottom = null;
      for (let dy = -reach; dy <= reach; dy++) if (lit(xs, a[1] + dy)) { if (top === null) top = dy; bottom = dy; }
      const height = top === null ? 0 : (bottom - top + 1) / Math.abs(ppmY);
      const centre = top === null ? null : (top + bottom) / 2 / ppmY; // metres above the engine's axis
      // throttle closed: at flight idle nothing burns behind the nozzle
      const idle = X.pair({ ...v, burn: 0.25 });
      let idleLit = 0, fullLit = 0;
      for (let y = 0; y < f.H; y++) for (let x = 0; x < f.W; x++) {
        const behindLip = (x - a[0]) * Math.sign(ppmZ) > 0.3 * Math.abs(ppmZ);
        if (!behindLip || f.mask[y * f.W + x]) continue;
        if (idle.d[y * f.W + x] > X.LIT) idleLit++;
        if (f.d[y * f.W + x] > X.LIT) fullLit++;
      }
      out.side = { last, height, centre, dia, opening: 2 * ry, width: 2 * rx, idleLit, fullLit };
    }

    // 4. from above and from below
    for (const [name, sign] of [["above", 1], ["below", -1]]) {
      const zc = lip + s.plume * 0.45;
      const v = { jet: ji, cam: [0, sign * FAR, zc], look: [0, 0, zc], up: [0, 0, -1], fov: X.fov(Math.max(s.plume * 1.7, (2 * (maxNx + 3)) / aspect), FAR) };
      const f = X.pair(v);
      pic(name, f);
      out[name] = s.nozzles.map(([nx, nyy]) => {
        // along the engine's axis, where the flame is in the open: how far behind the lip is its first light?
        const l0 = X.px(ji, [nx, nyy, lip], f), l1 = X.px(ji, [nx, nyy, lip + 1], f);
        const ppmZ = l1[1] - l0[1];
        let first = null;
        for (let m = 0; m <= 3 && first === null; m += 0.5 / Math.abs(ppmZ)) {
          if (f.d[Math.round(l0[1] + m * ppmZ) * f.W + Math.round(l0[0])] > X.LIT) first = m;
        }
        const stations = [1, 2.5].map((k) => {
          const z = lip + k * dia;
          const c = X.px(ji, [nx, nyy, z], f), e = X.px(ji, [nx + 1, nyy, z], f);
          const ppm = e[0] - c[0];
          // the flame across its own opening's width: where is the middle of its light?
          let sum = 0, mom = 0, n = 0;
          for (let m = -rx; m <= rx; m += 0.5 / Math.abs(ppm)) {
            const x = Math.round(c[0] + m * ppm), y = Math.round(c[1]);
            const dv = f.d[y * f.W + x];
            if (dv > X.LIT) { sum += dv; mom += dv * m; n++; }
          }
          return { lit: (n * 0.5) / Math.abs(ppm), off: sum ? mom / sum : null };
        });
        return { first, stations };
      });
    }

    // 5. from a rear quarter, high: does any flame cover a part of the airframe that stands in front of it?
    {
      const az = (35 * Math.PI) / 180, el = (22 * Math.PI) / 180, dist = s.length * 2.2;
      const v = { jet: ji, cam: [Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, lip + Math.cos(az) * Math.cos(el) * dist], look: [0, ny, lip], up: [0, 1, 0], fov: 30 };
      const f = X.pair(v);
      pic("rear-quarter", f);
      const cam = new X.V3(...v.cam);
      const pts = [];
      for (let y = 0; y < f.H; y++) for (let x = 0; x < f.W; x++) if (f.d[y * f.W + x] > X.LIT && f.air(x, y, 2)) pts.push([x, y]);
      const step = Math.max(1, Math.floor(pts.length / 240));
      let tested = 0, covered = 0, inDuct = 0, behindFlame = 0;
      const where = [];
      j.group.updateMatrixWorld(true);
      /** what one line of sight through the picture meets: nothing, the inside of a nozzle, skin behind a flame, or skin in front of every flame */
      const look = (px, py) => {
        st.ray.setFromCamera({ x: (px / f.W) * 2 - 1, y: -((py / f.H) * 2 - 1) }, st.camera);
        const hit = st.ray.intersectObject(j.body, true).find((h) => h.object.isMesh);
        if (!hit) return { kind: "none" };
        const p = hit.point; // the aircraft stands at the origin, level: world is the jet frame
        // a surface inside a nozzle is lit by its own fire
        const duct = s.nozzles.some(([nx, nyy]) => {
          const fwd = lip - p.z;
          const rho = flat ? Math.max(Math.abs(p.x - nx) / rx, Math.abs(p.y - nyy) / ry) : Math.hypot((p.x - nx) / rx, (p.y - nyy) / ry);
          return fwd > -0.06 && fwd < s.nozzleDepth + 0.15 && rho <= 1.5;
        });
        if (duct) return { kind: "duct" };
        // where this line of sight first meets the space a flame can fill: a tube 1.6 openings wide behind a lip
        const dir = st.ray.ray.direction;
        let enter = Infinity;
        for (const [nx, nyy] of s.nozzles) {
          const ax = dir.x / (rx * 1.6), ay = dir.y / (ry * 1.6), bx = (cam.x - nx) / (rx * 1.6), byy = (cam.y - nyy) / (ry * 1.6);
          const A = ax * ax + ay * ay, B = ax * bx + ay * byy, C = bx * bx + byy * byy - 1;
          const h = B * B - A * C;
          if (h <= 0 || A < 1e-12) continue;
          let t0 = (-B - Math.sqrt(h)) / A, t1 = (-B + Math.sqrt(h)) / A;
          const za = (lip - 0.05 - cam.z) / dir.z, zb = (lip + s.plume * 1.6 - cam.z) / dir.z;
          t0 = Math.max(t0, Math.min(za, zb)); t1 = Math.min(t1, Math.max(za, zb));
          if (t1 > t0 && t1 > 0) enter = Math.min(enter, Math.max(t0, 0));
        }
        return { kind: hit.distance < enter - 0.05 ? "front" : "behind", p };
      };
      for (let k = 0; k < pts.length; k += step) {
        const [x, y] = pts[k];
        const c = look(x + 0.5, y + 0.5);
        if (c.kind === "none") continue;
        tested++;
        if (c.kind === "duct") { inDuct++; continue; }
        if (c.kind === "behind") { behindFlame++; continue; }
        // Skin in front of every flame, yet the pixel changed. A pixel is a small square, not a point: on an edge it
        // also holds what lies past that edge. It counts against the flame only when all of it is such skin.
        const rest = [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4], [0, -0.4], [0, 0.4], [-0.4, 0], [0.4, 0]].map(([dx, dy]) => look(x + 0.5 + dx, y + 0.5 + dy).kind);
        if (rest.includes("duct")) inDuct++;
        else if (rest.includes("behind")) behindFlame++;
        else { covered++; if (where.length < 3) where.push(`(${c.p.x.toFixed(2)}, ${c.p.y.toFixed(2)}, lip ${(c.p.z - lip).toFixed(2)})`); }
      }
      out.quarter = { lit: pts.length, tested, covered, inDuct, behindFlame, where };
    }
    window.__X.view = null;
    return out;
  }, { ji, FAR, keep: !!shots });

  if (shots) {
    for (const [name, urls] of Object.entries(r.pics)) {
      urls.forEach((u, i) => fs.writeFileSync(path.join(shots, `${key}-${name}${["", "-off", "-change"][i]}.png`), Buffer.from(u.split(",")[1], "base64")));
    }
  }

  // 1
  rec.check(`${key}: from the front, no exhaust is drawn over the airframe`, r.front.air > 2000 && r.front.over === 0, `${r.front.over} of ${r.front.air} airframe pixels changed by the exhaust`);
  rec.check(`${key}: from ahead and above, the flame shows behind the tail and nothing is drawn over the airframe`, r.frontHigh.over === 0 && r.frontHigh.behind > 60, `${r.frontHigh.behind} pixels of flame behind the aircraft, ${r.frontHigh.over} over the airframe`);
  // 2
  rec.check(`${key}: from behind, every engine glows`, r.behind.per.every((n) => n > 40), `lit pixels inside each opening: ${r.behind.per.join(", ")}`);
  rec.check(`${key}: from behind, the light stays inside its nozzle`, r.behind.onAir > 0 && r.behind.outside === 0, `${r.behind.outside} of ${r.behind.onAir} lit airframe pixels lie outside a nozzle's outline, the farthest by ${(r.behind.worst * 100).toFixed(0)} cm`);
  r.behind.core.forEach((c, i) => rec.check(`${key}: from behind with the bloom on, engine ${i + 1} is fire, not a white disc`, c[0] > 150 && c[0] - c[2] >= 60, `centre of the opening rgb ${c.map((v) => v.toFixed(0)).join(" ")}`));
  // 3
  const sd = r.side;
  rec.check(`${key}: from the side, one diameter out, the flame fills the nozzle's opening at the engine's height`, sd.height >= 0.7 * sd.opening && sd.height <= 1.6 * sd.opening && Math.abs(sd.centre) <= 0.06, sd.centre === null ? "no flame" : `flame ${sd.height.toFixed(2)} m from edge to edge, its middle ${(sd.centre * 100).toFixed(1)} cm above the axis, opening ${sd.opening.toFixed(2)} m`);
  rec.check(`${key}: the flame runs at least four diameters`, sd.last !== null && sd.last >= 4 * sd.dia, sd.last === null ? "no flame" : `${sd.last.toFixed(1)} m of flame, the opening is ${sd.dia.toFixed(2)} m across`);
  rec.check(`${key}: with the throttle closed there is no flame`, sd.idleLit <= 20 && sd.fullLit > 400, `${sd.idleLit} lit pixels behind the nozzle at idle, ${sd.fullLit} at full throttle`);
  // 4
  for (const name of ["above", "below"]) {
    r[name].forEach(({ first, stations }, k) => {
      rec.check(`${key}: from ${name}, engine ${k + 1}'s flame starts at the lip`, first !== null && first <= 0.15, first === null ? "no flame on the engine's axis" : `first light ${first.toFixed(2)} m behind the lip`);
      // one diameter out the flame is at least half as wide as its opening; further out it has narrowed, but it is there
      const ok = stations.every((q) => q.off !== null && Math.abs(q.off) <= 0.06) && stations[0].lit >= 0.5 * sd.width;
      rec.check(`${key}: from ${name}, engine ${k + 1} has its own flame, centred on its axis`, ok, stations.map((q, n) => `${n ? "2.5" : "1"} diameters out: ${q.off === null ? "no flame" : `${q.lit.toFixed(2)} m of light, centred ${(q.off * 100).toFixed(1)} cm off the axis`}`).join("; "));
    });
  }
  // 5
  const q = r.quarter;
  rec.check(`${key}: from a rear quarter, no flame covers a part of the airframe that stands in front of it`, q.tested > 20 && q.covered === 0, `${q.tested} lit airframe pixels traced: ${q.inDuct} inside a nozzle, ${q.behindFlame} behind a flame, ${q.covered} in front of every flame${q.where.length ? ` at ${q.where.join(" ")}` : ""}`);
}

rec.check("no errors in the page", page.errors.length === 0, page.errors.slice(0, 3).join(" | "));
await browser.close();
rec.done();
