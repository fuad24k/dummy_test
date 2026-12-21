// What is wrong with the picture on screen right now, measured in the page itself. Shared by the screen-size check
// (layout.mjs) and the scroll sweep (sweep.mjs).
//
// `audit` runs inside the page (page.evaluate): it reads the story's words as the browser laid them out, line by
// line, and the aircraft as the stage draws them (every triangle of every visible aircraft, projected through the
// stage's own camera into a 6 px grid), and reports:
//   cut        words that leave the screen, or sit closer than 8 px to its side
//   overJet    words that lie on an aircraft
//   overText   words that lie on other words
//   underNav   story words under the bar at the top
//   underBar   words of a flowing section read through the bar's own words (the bar has no ground there)
//   jets      how much of each visible aircraft is inside the frame, and its box on screen
//   overflowX  the page being wider than the screen
//   images     pictures on screen that have not loaded
// The dev server exposes the stage as window.__stage (src/main.ts); nothing here exists in a production build.

/** The story's words: everything laid over the moving scene. One entry per block that is read as a unit. */
export const OVERLAY = [
  ".hero-copy .eyebrow", ".hero-copy h1", ".hero-copy .sub", ".kana", ".scroll-cue",
  ".callout", "#formation .big", "#formation .statement", ".beat .big", ".beat .caption",
  "#tags .tag", "#panels .panel", "#telemetry", "#marks .mark span", ".reach-copy h2", ".country-list",
];
/** Words in the flowing sections: checked for leaving the screen, not against the aircraft. */
export const FLOW = [
  ".eyebrow", ".section-title", ".bench-lead", ".bench-stats div", ".bench-row .meta", ".bench-row li",
  ".card h3", ".card p", ".cta-copy h2", ".cta-copy p", ".cta-actions .btn", ".footer-cta", ".copyright", ".footer-links a",
];
export const NAV = ["#nav .brand", "#chapter-name", "#nav .pill", "#menu-btn"];

export function audit(args) {
  const { OVERLAY, FLOW, NAV, edge = 8 } = args;
  const st = window.__stage;
  const W = innerWidth, H = innerHeight;
  const out = { w: W, h: H, y: Math.round(scrollY), label: document.querySelector("#chapter-name")?.textContent ?? "", cut: [], overJet: [], overText: [], underNav: [], jets: [], images: [], overflowX: 0 };
  out.overflowX = Math.max(0, document.documentElement.scrollWidth - W);

  /** How much of an element shows: the product of opacity up the tree, 0 when hidden. */
  const shown = (el) => {
    let o = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden") return 0;
      o *= Number(cs.opacity);
      if (o < 0.3) return 0;
    }
    return o;
  };
  const name = (el) => {
    const id = el.id ? `#${el.id}` : "";
    const cls = typeof el.className === "string" && el.className ? `.${el.className.trim().split(/\s+/).join(".")}` : "";
    const text = (el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 28);
    return `${el.tagName.toLowerCase()}${id}${cls} "${text}"`;
  };
  /** The lines of text of an element, as boxes on screen. A label that is a box of its own (a name on the map
   *  with its ground and border, a build panel) counts as the whole box. */
  const lines = (el) => {
    if (el.matches(".tag.zone, .panel")) {
      const q = el.getBoundingClientRect();
      return q.width < 2 || q.bottom < 0 || q.top > H ? [] : [{ l: q.left, t: q.top, r: q.right, b: q.bottom }];
    }
    const r = document.createRange();
    r.selectNodeContents(el);
    const boxes = [];
    for (const q of r.getClientRects()) {
      if (q.width < 2 || q.height < 2) continue;
      if (q.bottom < 0 || q.top > H) continue;
      boxes.push({ l: q.left, t: q.top, r: q.right, b: q.bottom });
    }
    return boxes;
  };
  const collect = (sels) => {
    const items = [];
    for (const sel of sels) for (const el of document.querySelectorAll(sel)) {
      if (!shown(el)) continue;
      const boxes = lines(el);
      if (boxes.length) items.push({ el, sel, name: name(el), boxes });
    }
    return items;
  };
  const overlay = collect(OVERLAY), flow = collect(FLOW), nav = collect(NAV);
  const meet = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));

  // words that leave the screen (the marquee and the footer's giant name are meant to)
  for (const it of [...overlay, ...flow, ...nav]) {
    let worst = 0, side = "";
    for (const b of it.boxes) {
      if (b.l < edge - 0.5 && edge - b.l > worst) { worst = edge - b.l; side = "left"; }
      if (b.r > W - edge + 0.5 && b.r - (W - edge) > worst) { worst = b.r - (W - edge); side = "right"; }
    }
    // the story's words are pinned to the screen: they must not leave it at the top or bottom either
    if (overlay.includes(it)) for (const b of it.boxes) {
      if (b.b > H + 0.5 && b.t < H && b.b - H > worst) { worst = b.b - H; side = "bottom"; }
    }
    if (worst > 0) out.cut.push(`${it.name}: ${worst.toFixed(0)} px past the ${side} margin`);
  }

  // how many of each kind of moving label are on screen (one that finds no free place is left out)
  out.shown = {};
  for (const [kind, sel] of [["zone", "#tags .tag.zone"], ["tag", "#tags .tag:not(.zone)"], ["panel", "#panels .panel"], ["callout", ".callout"]]) {
    out.shown[kind] = overlay.filter((it) => it.el.matches(sel)).length;
  }

  // words on words
  const inFlow = (el) => ["static", "relative"].includes(getComputedStyle(el).position);
  for (let i = 0; i < overlay.length; i++) for (let j = i + 1; j < overlay.length; j++) {
    const a = overlay[i], b = overlay[j];
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    // two blocks that follow each other in the same column cannot lie on each other: their line boxes touch
    if (a.el.parentElement === b.el.parentElement && inFlow(a.el) && inFlow(b.el)) continue;
    let area = 0;
    for (const x of a.boxes) for (const y of b.boxes) area += meet(x, y);
    if (area > 24) out.overText.push(`${a.name} x ${b.name}: ${area.toFixed(0)} px2`);
  }
  // story words under the bar
  for (const a of overlay) for (const b of nav) {
    let area = 0;
    for (const x of a.boxes) for (const y of b.boxes) area += meet(x, y);
    if (area > 12) out.underNav.push(`${a.name} under ${b.name}: ${area.toFixed(0)} px2`);
  }
  // The words of a flowing section do pass under the bar as one scrolls. There the bar must stand on a ground of
  // its own that hides them, or its words and theirs are read through each other. The ground is whatever is painted
  // behind the bar's words: the bar's own background or one of its two layers, as opaque as the layer is shown.
  const barEl = document.querySelector("#nav");
  out.ground = Math.max(...["", "::before", "::after"].map((layer) => {
    const cs = getComputedStyle(barEl, layer || null);
    if (layer && (cs.content === "none" || cs.display === "none")) return 0;
    const paint = cs.backgroundImage !== "none" ? cs.backgroundImage : cs.backgroundColor;
    const m = /rgba?\(([^)]+)\)/.exec(paint);
    if (!m) return 0;
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    return (parts.length > 3 ? Number(parts[3]) : 1) * (layer ? Number(cs.opacity) : 1);
  }));
  out.barWords = [];
  out.underBar = [];
  for (const a of flow) for (const b of nav) {
    let area = 0;
    for (const x of a.boxes) for (const y of b.boxes) area += meet(x, y);
    if (area <= 12) continue;
    out.barWords.push(a.name);
    if (out.ground < 0.9) out.underBar.push(`${a.name} through ${b.name}: ${area.toFixed(0)} px2 (the bar's ground is ${(out.ground * 100).toFixed(0)}% opaque)`);
  }

  // the aircraft, as drawn
  const stageOn = st && getComputedStyle(st.renderer.domElement).visibility !== "hidden";
  const cell = 6, gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
  const grid = new Uint8Array(gw * gh);
  if (stageOn) {
    const mul = (a, b) => {
      const o = new Float64Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      return o;
    };
    const cam = st.camera;
    cam.updateMatrixWorld();
    const pv = mul(cam.projectionMatrix.elements, cam.matrixWorldInverse.elements);
    st.jets.forEach((j, ji) => {
      if (!j.ready || !j.group.visible) return void out.jets.push(null);
      let n = 0, inside = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      j.body.traverse((m) => {
        if (!m.isMesh) return;
        const e = mul(pv, m.matrixWorld.elements);
        const pos = m.geometry.getAttribute("position"), idx = m.geometry.getIndex();
        const sx = new Float32Array(pos.count), sy = new Float32Array(pos.count), ok = new Uint8Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
          const X = pos.getX(i), Y = pos.getY(i), Z = pos.getZ(i);
          const w = e[3] * X + e[7] * Y + e[11] * Z + e[15];
          if (w <= cam.near) continue; // behind the camera
          sx[i] = ((e[0] * X + e[4] * Y + e[8] * Z + e[12]) / w * 0.5 + 0.5) * W;
          sy[i] = (-(e[1] * X + e[5] * Y + e[9] * Z + e[13]) / w * 0.5 + 0.5) * H;
          ok[i] = 1;
          n++;
          if (sx[i] >= 0 && sx[i] <= W && sy[i] >= 0 && sy[i] <= H) inside++;
          if (sx[i] < x0) x0 = sx[i]; if (sx[i] > x1) x1 = sx[i]; if (sy[i] < y0) y0 = sy[i]; if (sy[i] > y1) y1 = sy[i];
        }
        const count = idx ? idx.count : pos.count;
        for (let t = 0; t < count; t += 3) {
          const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
          if (!ok[a] || !ok[b] || !ok[c]) continue;
          const ax = sx[a], ay = sy[a], bx = sx[b], by = sy[b], cx = sx[c], cy = sy[c];
          const c0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) / cell)), c1 = Math.min(gw - 1, Math.floor(Math.max(ax, bx, cx) / cell));
          const r0 = Math.max(0, Math.floor(Math.min(ay, by, cy) / cell)), r1 = Math.min(gh - 1, Math.floor(Math.max(ay, by, cy) / cell));
          if (c1 < c0 || r1 < r0) continue;
          if (c1 - c0 < 2 && r1 - r0 < 2) { for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) grid[r * gw + q] = ji + 1; continue; }
          const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
          if (Math.abs(d) < 1e-6) continue;
          for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) {
            const px = (q + 0.5) * cell, py = (r + 0.5) * cell;
            const u = ((px - ax) * (cy - ay) - (py - ay) * (cx - ax)) / d, v = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / d;
            if (u >= -0.02 && v >= -0.02 && u + v <= 1.02) grid[r * gw + q] = ji + 1;
          }
        }
      });
      out.jets.push(n ? { inside: inside / n, box: [x0, y0, x1, y1].map((v) => Math.round(v)) } : null);
    });
    // words on aircraft: cells of an aircraft inside a line of text
    const hits = (b) => {
      const tally = {};
      const c0 = Math.max(0, Math.floor((b.l + 1) / cell)), c1 = Math.min(gw - 1, Math.floor((b.r - 1) / cell));
      const r0 = Math.max(0, Math.floor((b.t + 1) / cell)), r1 = Math.min(gh - 1, Math.floor((b.b - 1) / cell));
      for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) { const g = grid[r * gw + q]; if (g) tally[g - 1] = (tally[g - 1] || 0) + 1; }
      return tally;
    };
    for (const it of [...overlay, ...nav]) {
      const tally = {};
      for (const b of it.boxes) for (const [k, v] of Object.entries(hits(b))) tally[k] = (tally[k] || 0) + v;
      for (const [k, v] of Object.entries(tally)) if (v >= 2) out.overJet.push(`${it.name} on aircraft ${k}: ${v * cell * cell} px2`);
    }
  }

  // the footer's aircraft is a picture, 27 m wide and 45 m tall: the airframe and its flames fill the middle 62% of
  // its width, from 3% to 93% of its height
  const fj = document.querySelector(".footer-jet");
  if (fj && shown(fj)) {
    const r = fj.getBoundingClientRect();
    if (r.bottom > 0 && r.top < H && r.width > 10) {
      const box = { l: r.left + r.width * 0.19, r: r.right - r.width * 0.19, t: r.top + r.height * 0.03, b: r.top + r.height * 0.93 };
      // it is whole when that lies inside the screen's width and inside the footer, under the bar at the top
      const f = document.querySelector("#footer").getBoundingClientRect();
      const bar = document.querySelector("#nav").getBoundingClientRect().bottom;
      out.footerJet = { box: [box.l, box.t, box.r, box.b].map(Math.round), cut: Math.round(Math.max(0, -box.l, box.r - W, Math.max(f.top, bar) - box.t, box.b - f.bottom)) };
      for (const it of [...flow, ...nav]) {
        let area = 0;
        for (const b of it.boxes) area += meet(box, b);
        if (area > 24) out.overJet.push(`${it.name} on the footer's aircraft: ${area.toFixed(0)} px2`);
      }
    }
  }

  // pictures on screen that have not loaded
  for (const img of document.querySelectorAll("main img")) {
    const r = img.getBoundingClientRect();
    if (r.bottom < 0 || r.top > H || r.width < 2) continue;
    if (!img.complete || !img.naturalWidth) out.images.push(img.currentSrc || img.src || img.id || "img");
  }

  // the globe: whole inside its canvas and inside the screen, clear of the words beside it
  const g = window.__globe;
  if (g) {
    const r = g.canvas.getBoundingClientRect();
    if (r.bottom > 40 && r.top < H - 40) {
      const d = g.camera.position.length();
      const fov = (g.camera.fov * Math.PI) / 360;
      // the stems of the globe's markers reach 7% past its surface (its glow 6%)
      const rad = (Math.tan(Math.asin(Math.min(0.999, 1.07 / d))) / Math.tan(fov)) * (r.height / 2);
      const c = g.camera.position.clone().set(0, 0, 0).project(g.camera);
      const cx = r.left + (c.x * 0.5 + 0.5) * r.width, cy = r.top + (-c.y * 0.5 + 0.5) * r.height;
      const sticky = g.canvas.closest(".sticky").getBoundingClientRect();
      const lim = { l: Math.max(r.left, sticky.left, 0), r: Math.min(r.right, sticky.right, W), t: Math.max(r.top, sticky.top, 0), b: Math.min(r.bottom, sticky.bottom, H) };
      const spill = Math.max(lim.l - (cx - rad), (cx + rad) - lim.r, lim.t - (cy - rad), (cy + rad) - lim.b);
      out.globe = { rad: Math.round(rad), cx: Math.round(cx), cy: Math.round(cy), spill: Math.round(spill), words: [] };
      for (const it of overlay) for (const b of it.boxes) {
        const nx = Math.max(b.l, Math.min(cx, b.r)), ny = Math.max(b.t, Math.min(cy, b.b));
        if (Math.hypot(nx - cx, ny - cy) < rad * 0.94) { out.globe.words.push(it.name); break; }
      }
    }
  }
  return out;
}
