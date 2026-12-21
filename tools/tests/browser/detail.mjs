// On-screen checks of each airframe's paint and detail. Needs the site running (see lib.mjs).
//   node tools/tests/browser/detail.mjs
//
// One aircraft at a time is put alone in front of the camera and drawn with one part of its detail changed, so each
// check looks only at the pixels that part answers for:
// 1. the cockpit glass is drawn on the panes of the livery, and not on the skin around them
// 2. a panel line of the livery darkens the skin exactly where the table draws it
// 3. each fin carries its marking, reading left to right from its own side
// 4. the inside of the engine glows with the throttle, and is soot without it
// 5. the intake is dark inside
// 6. the nozzle's shell is painted as heated metal
import { pathToFileURL } from "node:url";
import path from "node:path";
import { launch, open, device, recorder, ROOT } from "./lib.mjs";

const { LIVERY, glassBox } = await import(pathToFileURL(path.join(ROOT, "src", "livery.ts")).href);

/** one point of an authored panel line per model, clear of other lines and of the paint: a chine panel joint, the
 *  flaperon hinge, the tailplane's line */
const LINE_PROBES = { sr71: [1.25, -6.1], f22: [4.0, 5.407], f35: [2.9, 6.05] };

const rec = recorder("jet detail on screen");
const browser = await launch();
const page = await open(browser, device("desktop-1280x800"));

await page.evaluate(() => {
  const st = window.__stage;
  const orig = st.apply.bind(st);
  const V3 = st.camera.position.constructor;
  const T = (window.__T = { view: null });
  // while a view is set, the stage shows one aircraft at the origin, level, with nothing around it
  st.apply = (p) => {
    const v = T.view;
    if (!v) return orig(p);
    const jets = p.jets.map((j, i) => ({ ...j, p: i === v.jet ? [0, 0, 0] : [0, -5000, 0], r: [0, 0, 0], v: i === v.jet ? 1 : 0 }));
    orig({ ...p, cam: v.cam, look: v.look, up: v.up, fov: 30, jets, burn: v.burn, blueprint: 0, scan: 0, speed: 0, life: 0, drift: 0, cloud: 0, rings: 0, rays: 0, fade: 0, grid: 0, zones0: 0, zones1: 0, arcs0: 0, arcs1: 0 });
    st.terrain.group.visible = false;
    st.scene.background = null;
    st.renderer.setClearColor(0x2b3038, 1);
  };
  /** draw one frame of that view (no plume, no bloom, no haze: the airframe alone) and keep its pixels */
  T.frame = (view) => {
    T.view = view;
    st.follow.forEach((f) => (f.init = false));
    st.apply(st.pose);
    const j = st.jets[view.jet];
    for (const o of j.plumes) o.visible = false;
    const bloom = st.bloom.enabled, amp = st.heat.uniforms.uAmp.value;
    st.bloom.enabled = false;
    st.heat.uniforms.uAmp.value = 0;
    st.render();
    st.bloom.enabled = bloom;
    st.heat.uniforms.uAmp.value = amp;
    const gl = st.renderer.getContext();
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return { px, W, H };
  };
  /** mean colour of the 5 x 5 pixels around a point of the jet frame */
  T.at = (f, jet, p) => {
    const s = st.projectJet(jet, p);
    const x = Math.round((s.x / st.w) * f.W), y = Math.round(f.H - 1 - (s.y / st.h) * f.H);
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= f.W || Y >= f.H) continue;
      const i = (Y * f.W + X) * 4;
      r += f.px[i]; g += f.px[i + 1]; b += f.px[i + 2]; n++;
    }
    return n ? [r / n, g / n, b / n] : null;
  };
  /** first skin a ray meets, in the jet frame (the aircraft must be in a view) */
  T.cast = (jet, o, d) => {
    st.jets[jet].group.updateMatrixWorld(true);
    st.ray.set(new V3(...o), new V3(...d));
    const hit = st.ray.intersectObject(st.jets[jet].body, true).find((h) => h.object.isMesh);
    return hit ? [hit.point.x, hit.point.y, hit.point.z] : null;
  };
  /** pixels that differ between two frames, and how bright they are in each */
  T.diff = (a, b) => {
    let n = 0, la = 0, lb = 0;
    for (let i = 0; i < a.px.length; i += 4) {
      const d = Math.max(Math.abs(a.px[i] - b.px[i]), Math.abs(a.px[i + 1] - b.px[i + 1]), Math.abs(a.px[i + 2] - b.px[i + 2]));
      if (d <= 10) continue;
      n++;
      la += a.px[i] + a.px[i + 1] + a.px[i + 2];
      lb += b.px[i] + b.px[i + 1] + b.px[i + 2];
    }
    return { n, a: n ? la / n / 3 : 0, b: n ? lb / n / 3 : 0 };
  };
  /** a small one-off texture of the same class as the sheets: `left` and `right` are css colours of its halves */
  T.swatch = (like, left, right) => {
    const c = document.createElement("canvas");
    c.width = 64; c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = left; g.fillRect(0, 0, 32, 64);
    g.fillStyle = right; g.fillRect(32, 0, 32, 64);
    const t = new like.constructor(c);
    t.colorSpace = like.colorSpace;
    return t;
  };
});

const lum = (c) => (c[0] + c[1] + c[2]) / 3;
const fmt = (c) => (c ? `rgb ${c.map((v) => v.toFixed(0)).join(" ")}` : "off screen");

for (const ji of [0, 1, 3]) {
  const key = await page.evaluate((i) => window.__stage.jets[i].spec.key, ji);
  const lv = LIVERY[key];

  // 1. glass
  {
    const box = glassBox(lv);
    const panes = [];
    for (const pane of lv.glass) {
      const c = [0, 1].map((a) => pane.reduce((s, p) => s + p[a], 0) / pane.length);
      panes.push(c, [-c[0], c[1]]);
    }
    const front = box.z - box.len, back = box.z + box.len;
    const skin = [[0, front - 0.3], [0, back + 0.3], [0.3, front - 0.25], [-0.3, back + 0.25]];
    const r = await page.evaluate(({ ji, panes, skin, zc }) => {
      const T = window.__T, j = window.__stage.jets[ji];
      const y0 = j.spec.canopy.y;
      // seen from above and a little ahead, so the glass has sky to mirror
      const view = { jet: ji, cam: [0, y0 + 12, zc - 5], look: [0, y0, zc], up: [0, 0, -1], burn: 0 };
      const keep = j.detail.map((u) => u.uCanopyTint.value.clone());
      const shot = (r, g, b) => { j.detail.forEach((u) => u.uCanopyTint.value.set(r, g, b)); return T.frame(view); };
      const red = shot(3, 0, 0), green = shot(0, 3, 0);
      j.detail.forEach((u, i) => u.uCanopyTint.value.copy(keep[i]));
      const change = ([x, z]) => {
        const p = T.cast(ji, [x, 60, z], [0, -1, 0]);
        if (!p) return null;
        const a = T.at(red, ji, p), b = T.at(green, ji, p);
        return a && b ? Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2])) : null;
      };
      return { panes: panes.map(change), skin: skin.map(change) };
    }, { ji, panes, skin, zc: box.z });
    rec.check(`${key}: every pane of the cockpit is glass`, r.panes.every((d) => d !== null && d > 8), `colour change with the glass tint at each pane's centre: ${r.panes.map((d) => (d === null ? "none" : d.toFixed(0))).join(", ")} of 255`);
    rec.check(`${key}: the skin around the cockpit is not glass`, r.skin.every((d) => d !== null && d < 3), `colour change ahead of and behind the glass: ${r.skin.map((d) => (d === null ? "none" : d.toFixed(1))).join(", ")} of 255`);
  }

  // 2. a panel line
  {
    const [x, z] = LINE_PROBES[key];
    // the probe must be a point of the table, not a number that only this test knows
    let near = Infinity;
    for (const line of lv.lines) for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i];
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
      near = Math.min(near, Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)));
    }
    rec.check(`${key}: the probed panel line is in the livery table`, near < 0.01, `nearest line ${near.toFixed(3)} m from (${x}, ${z})`);
    const r = await page.evaluate(({ ji, x, z }) => {
      const T = window.__T, j = window.__stage.jets[ji];
      T.frame({ jet: ji, cam: [x, 9, z + 0.01], look: [x, 0, z], up: [0, 0, -1], burn: 0 });
      const p = T.cast(ji, [x, 60, z], [0, -1, 0]);
      if (!p) return null;
      const view = { jet: ji, cam: [x, p[1] + 9, z + 0.01], look: p, up: [0, 0, -1], burn: 0 };
      const on = T.at(T.frame(view), ji, p);
      const sheet = j.detail.map((u) => u.uStruct.value);
      const blank = T.swatch(sheet[0], "#000", "#000");
      j.detail.forEach((u) => (u.uStruct.value = blank));
      const off = T.at(T.frame(view), ji, p);
      j.detail.forEach((u, i) => (u.uStruct.value = sheet[i]));
      blank.dispose();
      return { on, off };
    }, { ji, x, z });
    rec.check(`${key}: the line is drawn on the skin`, !!r && lum(r.on) < 0.9 * lum(r.off), r ? `on the line ${fmt(r.on)}, the same spot without the sheet ${fmt(r.off)}` : "no skin under the probe");
  }

  // 2b. the tail code, inside the left wing's walkway
  {
    const r = await page.evaluate(({ ji, at, room }) => {
      const T = window.__T, j = window.__stage.jets[ji];
      T.frame({ jet: ji, cam: [-at[0], 9, at[1] + 0.01], look: [-at[0], 0, at[1]], up: [0, 0, -1], burn: 0 });
      const p = T.cast(ji, [-at[0], 60, at[1]], [0, -1, 0]);
      if (!p) return null;
      const view = { jet: ji, cam: [p[0], p[1] + 9, p[2] + 0.01], look: p, up: [0, 0, -1], burn: 0 };
      const painted = T.frame(view);
      const sheet = j.detail.map((u) => u.uDecal.value);
      const blank = T.swatch(sheet[0], "rgba(0,0,0,0)", "rgba(0,0,0,0)");
      j.detail.forEach((u) => (u.uDecal.value = blank));
      const bare = T.frame(view);
      j.detail.forEach((u, i) => (u.uDecal.value = sheet[i]));
      blank.dispose();
      // paint inside the room the table gives the code
      const st = window.__stage;
      const a = st.projectJet(ji, [p[0] - room[0] / 2, p[1], p[2] - room[1] / 2]), b = st.projectJet(ji, [p[0] + room[0] / 2, p[1], p[2] + room[1] / 2]);
      const sx = painted.W / st.w, sy = painted.H / st.h;
      let inRoom = 0;
      for (let y = Math.round(Math.min(a.y, b.y) * sy); y <= Math.round(Math.max(a.y, b.y) * sy); y++) for (let x = Math.round(Math.min(a.x, b.x) * sx); x <= Math.round(Math.max(a.x, b.x) * sx); x++) {
        const i = ((painted.H - 1 - y) * painted.W + x) * 4;
        if (Math.max(Math.abs(painted.px[i] - bare.px[i]), Math.abs(painted.px[i + 1] - bare.px[i + 1]), Math.abs(painted.px[i + 2] - bare.px[i + 2])) > 10) inRoom++;
      }
      return { inRoom, code: j.spec.code };
    }, { ji, at: lv.walk.at, room: lv.walk.room });
    rec.check(`${key}: the tail code is painted inside the left walkway`, !!r && r.inRoom > 1500, r ? `${r.inRoom} pixels of "${r.code}" in the room the table gives it` : "no wing under the walkway");
  }

  // 2c. an aircraft's own number, large on the upper surface (the lead's 24): one numeral on each inner wing
  {
    const r = await page.evaluate((ji) => {
      const T = window.__T, st = window.__stage, j = st.jets[ji], n = j.spec.number;
      if (!n) return null;
      const w = n.height / 1.5; // a numeral is 1 wide for every 1.5 of height
      const view = { jet: ji, cam: [0, 26, n.z + 0.01], look: [0, 0, n.z], up: [0, 0, -1], burn: 0 };
      const painted = T.frame(view);
      const sheet = j.detail.map((u) => u.uDecal.value);
      const blank = T.swatch(sheet[0], "rgba(0,0,0,0)", "rgba(0,0,0,0)");
      j.detail.forEach((u) => (u.uDecal.value = blank));
      const bare = T.frame(view);
      j.detail.forEach((u, i) => (u.uDecal.value = sheet[i]));
      blank.dispose();
      const sx = painted.W / st.w, sy = painted.H / st.h;
      const count = (side) => {
        const skin = T.cast(ji, [side * (n.gap / 2 + w / 2), 60, n.z], [0, -1, 0]);
        if (!skin) return { paint: 0, field: 0 };
        const a = st.projectJet(ji, [side * (n.gap / 2), skin[1], n.z - n.height / 2]), b = st.projectJet(ji, [side * (n.gap / 2 + w), skin[1], n.z + n.height / 2]);
        let paint = 0, field = 0;
        for (let y = Math.round(Math.min(a.y, b.y) * sy); y <= Math.round(Math.max(a.y, b.y) * sy); y++) for (let x = Math.round(Math.min(a.x, b.x) * sx); x <= Math.round(Math.max(a.x, b.x) * sx); x++) {
          const i = ((painted.H - 1 - y) * painted.W + x) * 4;
          field++;
          if (Math.max(Math.abs(painted.px[i] - bare.px[i]), Math.abs(painted.px[i + 1] - bare.px[i + 1]), Math.abs(painted.px[i + 2] - bare.px[i + 2])) > 10) paint++;
        }
        return { paint, field };
      };
      return { text: n.text, left: count(-1), right: count(1) };
    }, ji);
    if (ji === 0) rec.check(`${key}: the lead carries a number of its own`, !!r && r.text === "24", r ? `number ${r.text}` : "no number in the spec");
    // a stencil numeral fills about half of its field: paint is there, and it is a figure, not a filled block
    if (r) for (const [name, c] of [["left", r.left], ["right", r.right]]) {
      rec.check(`${key}: a numeral of ${r.text} is painted on the ${name} inner wing`, c.field > 3000 && c.paint > 0.3 * c.field && c.paint < 0.85 * c.field, `${c.paint} pixels of paint in a field of ${c.field}`);
    }
  }

  // 3. fin markings
  {
    const r = await page.evaluate((ji) => {
      const T = window.__T, j = window.__stage.jets[ji];
      const [z0, y0, sz, sy] = j.spec.fin;
      const zc = z0 + sz / 2, yc = y0 + sy / 2;
      T.frame({ jet: ji, cam: [30, yc, zc], look: [0, yc, zc], up: [0, 1, 0], burn: 0 });
      const fin = T.cast(ji, [20, yc, zc], [-1, 0, 0]);
      if (!fin) return null;
      const tex = j.detail.map((u) => u.uFinTex.value);
      const probe = T.swatch(tex[0], "#ff0000", "#00ff00");
      const out = {};
      for (const side of [1, -1]) {
        const view = { jet: ji, cam: [side * (fin[0] + 8), yc, zc], look: [side * fin[0], yc, zc], up: [0, 1, 0], burn: 0 };
        const plain = T.frame(view);
        j.detail.forEach((u) => (u.uFinTex.value = probe));
        const f = T.frame(view);
        j.detail.forEach((u, i) => (u.uFinTex.value = tex[i]));
        j.detail.forEach((u) => (u.uHasFin.value = 0));
        const bare = T.frame(view);
        j.detail.forEach((u) => (u.uHasFin.value = 1));
        // where is the red half of the probe on screen, and where the green half?
        let rn = 0, rx = 0, gn = 0, gx = 0;
        for (let y = 0; y < f.H; y++) for (let x = 0; x < f.W; x++) {
          const i = (y * f.W + x) * 4, R = f.px[i], G = f.px[i + 1], B = f.px[i + 2];
          if (R > 24 && R > 2 * G && R > 2 * B) { rn++; rx += x; }
          else if (G > 24 && G > 2 * R && G > 2 * B) { gn++; gx += x; }
        }
        out[side] = { red: rn, green: gn, redX: rn ? rx / rn : 0, greenX: gn ? gx / gn : 0, marked: T.diff(plain, bare).n };
      }
      probe.dispose();
      return out;
    }, ji);
    for (const [side, name] of [[1, "right"], [-1, "left"]]) {
      const s = r?.[side];
      rec.check(`${key}: the ${name} fin carries a marking`, !!s && s.marked > 150, s ? `${s.marked} pixels of paint` : "no fin found");
      rec.check(`${key}: the ${name} fin's marking reads left to right from its own side`, !!s && s.red > 150 && s.green > 150 && s.redX < s.greenX - 10, s ? `left half of the sheet centred at x ${s.redX.toFixed(0)} px (${s.red} px), right half at ${s.greenX.toFixed(0)} px (${s.green} px)` : "no fin found");
    }
  }

  // 4. the fire inside the engine, 5. the intake, 6. the nozzle's shell
  {
    const r = await page.evaluate((ji) => {
      const T = window.__T, j = window.__stage.jets[ji], s = j.spec;
      const [nx, ny] = s.nozzles[s.nozzles.length - 1];
      const lip = (s.length / 2) * s.nozzleZ;
      const wall = [nx, ny, lip - s.nozzleDepth + 0.03];
      const behind = (burn) => T.at(T.frame({ jet: ji, cam: [nx, ny + 0.5, lip + 8], look: [nx, ny, lip], up: [0, 1, 0], burn }), ji, wall);
      const lit = behind(1), cold = behind(0);

      const it = s.intake;
      const front = { jet: ji, cam: [it.c[0], it.c[1], it.z[0] - 7], look: [it.c[0], it.c[1], it.z[0] + 0.5], up: [0, 1, 0], burn: 0 };
      const dark = T.frame(front);
      const kind = j.detail.map((u) => u.uIntakeKind.value);
      j.detail.forEach((u) => (u.uIntakeKind.value = 0));
      const open = T.frame(front);
      j.detail.forEach((u, i) => (u.uIntakeKind.value = kind[i]));
      const intake = T.diff(dark, open);

      const zs = lip - 0.3 * s.nozzlePetal;
      T.frame({ jet: ji, cam: [nx, 12, zs + 0.01], look: [nx, 0, zs], up: [0, 0, -1], burn: 0 });
      const top = T.cast(ji, [nx, 60, zs], [0, -1, 0]);
      const above = { jet: ji, cam: [nx, top[1] + 8, zs + 0.01], look: top, up: [0, 0, -1], burn: 0 };
      const burnt = T.at(T.frame(above), ji, top);
      const count = j.detail.map((u) => u.uNozN.value);
      j.detail.forEach((u) => (u.uNozN.value = 0));
      const paint = T.at(T.frame(above), ji, top);
      j.detail.forEach((u, i) => (u.uNozN.value = count[i]));
      return { lit, cold, intake, burnt, paint };
    }, ji);
    rec.check(`${key}: the engine glows inside at full throttle`, lum(r.lit) > 140 && r.lit[0] > r.lit[2] + 30, `back wall of the duct ${fmt(r.lit)}`);
    rec.check(`${key}: the engine is soot inside with the throttle closed`, lum(r.cold) < 40, `back wall of the duct ${fmt(r.cold)}`);
    rec.check(`${key}: the intake is dark inside`, r.intake.n > 300 && r.intake.a < 0.5 * r.intake.b, `${r.intake.n} pixels inside the mouth, mean brightness ${r.intake.a.toFixed(0)} against ${r.intake.b.toFixed(0)} without the shading`);
    const shift = Math.max(...r.burnt.map((v, i) => Math.abs(v - r.paint[i])));
    rec.check(`${key}: the nozzle's shell is heated metal, not body paint`, shift > 12, `on top of the shell ${fmt(r.burnt)}, as plain paint ${fmt(r.paint)}`);
  }
}

rec.check("no errors in the page", page.errors.length === 0, page.errors.slice(0, 3).join(" | "));
await browser.close();
rec.done();
