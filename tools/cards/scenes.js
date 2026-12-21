// The six pictures on the ecosystem cards. Each one is a small still life built here from nothing but boxes, tubes
// and drawn textures, and lit like the rest of the site: dark floor, one soft key from the upper right, a cold rim.
// Nothing is photographed, bought or copied. tools/build-cards.mjs renders them to public/images/cards/.
//
//   Papers            a stack of reports, the top sheets fanned out
//   Events            a month of days, one of them raised and lit
//   Goodies           a box with its lid lifting off and light coming out
//   Partner Program   a chain, its middle link bright
//   Inside Ventures   a runway at night and the line of a climb-out
//   Our Stars         a certificate being read by a line of light, a star in front of it
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";

const INK = 0x0a0a0b;
const SANS = '"Geist Variable", "Helvetica Neue", Arial, sans-serif';
const MONO = '"Geist Mono Variable", ui-monospace, Menlo, monospace';
const COLD = "#9fd8ff";

/** The same numbers every time: the pictures must not change from one build to the next. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function texture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

const M = {
  mercury: (o = {}) => new THREE.MeshStandardMaterial({ color: 0xb4bac3, metalness: 1, roughness: 0.24, ...o }),
  dark: (o = {}) => new THREE.MeshStandardMaterial({ color: 0x1a1b1f, metalness: 0.85, roughness: 0.42, ...o }),
  matte: (o = {}) => new THREE.MeshStandardMaterial({ color: 0x111215, metalness: 0.1, roughness: 0.7, ...o }),
  paper: (o = {}) => new THREE.MeshStandardMaterial({ color: 0xf0efea, metalness: 0, roughness: 0.92, ...o }),
  light: (color = 0xffffff, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false }),
};

/** A soft round glow that always faces the camera. */
let glowMap;
function glow(size, color = 0xffffff, opacity = 1) {
  glowMap ||= texture(256, 256, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,255,255,0.42)"); r.addColorStop(0.6, "rgba(255,255,255,0.08)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  s.scale.setScalar(size);
  return s;
}

function shadows(o) {
  o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return o;
}

/** The room every picture is taken in. */
function studio({ key = [3.2, 6.2, 3.4], aim = [0, 0, 0], power = 1, floor = 0x14151a, rough = 0.58 } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(INK);
  scene.fog = new THREE.Fog(INK, 6, 15);
  const spot = new THREE.SpotLight(0xffffff, 420 * power, 0, 0.36, 1, 2);
  spot.position.set(...key);
  spot.target.position.set(...aim);
  spot.castShadow = true;
  spot.shadow.mapSize.set(4096, 4096);
  spot.shadow.camera.near = 2; spot.shadow.camera.far = 14;
  spot.shadow.bias = -0.00015; spot.shadow.normalBias = 0.012; spot.shadow.radius = 5; spot.shadow.blurSamples = 20;
  // the rim is silver with only a breath of cold in it: on the dark floor a bluer one reads as a violet room
  const rim = new THREE.DirectionalLight(0xc3cbd9, 1.3 * power);
  rim.position.set(-4, 2.4, -3.6);
  scene.add(spot, spot.target, rim, new THREE.HemisphereLight(0xe6e9f0, 0x08080a, 0.22));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: floor, roughness: rough, metalness: 0.3 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  return scene;
}

/** `rise` lifts the whole subject in the picture by that share of its height, as a shift lens does (upright lines
 *  stay upright). The card's words lie over the lower third of its picture, so every subject sits above it. */
function camera(pos, look, fov, rise = 0) {
  const c = new THREE.PerspectiveCamera(fov, 1, 0.05, 60);
  c.position.set(...pos);
  c.userData.look = new THREE.Vector3(...look);
  c.userData.rise = rise;
  return c;
}

/** Rows of grey bars where a page has text: it reads as print without pretending to say anything. */
function lines(g, x, y, w, n, { lh = 30, h = 10, color = "#b9b8b2", rnd = Math.random, last = 0.6 } = {}) {
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const ww = i === n - 1 ? w * last : w * (0.9 + 0.1 * rnd());
    g.fillRect(x, y + i * lh, ww, h);
  }
  return y + n * lh;
}

/* ------------------------------------------------------------------ */
/*  Papers                                                             */
/* ------------------------------------------------------------------ */
function page(kind, seed) {
  const rnd = seeded(seed);
  return texture(1024, 1448, (g, w, h) => {
    g.fillStyle = "#f2f1ec"; g.fillRect(0, 0, w, h);
    const m = 96;
    g.fillStyle = "#1b1c1f"; g.font = `600 24px ${MONO}`; g.textBaseline = "top";
    g.fillText("TIGOTEK PAPERS", m, 80);
    g.textAlign = "right"; g.fillText(kind === "title" ? "WHITE PAPER" : kind === "chart" ? "RESEARCH DATA" : "R&D REPORT", w - m, 80); g.textAlign = "left";
    g.fillRect(m, 124, w - 2 * m, 3);
    let y = 190;
    if (kind === "title") {
      g.font = `650 104px ${SANS}`; g.fillStyle = "#0e0f11";
      g.fillText("White", m, y); g.fillText("paper", m, y + 108);
      y += 290;
      g.fillStyle = "#8d8c86"; g.fillRect(m, y, 300, 14); y += 70;
      y = lines(g, m, y, w - 2 * m, 7, { rnd }) + 46;
      y = lines(g, m, y, w - 2 * m, 5, { rnd }) + 60;
      g.fillStyle = "#1b1c1f"; g.fillRect(m, y, 190, 8); y += 44;
      const cw = (w - 2 * m - 48) / 2;
      lines(g, m, y, cw, 9, { rnd, lh: 28 }); lines(g, m + cw + 48, y, cw, 9, { rnd, lh: 28 });
    } else if (kind === "chart") {
      g.fillStyle = "#0e0f11"; g.fillRect(m, y, 520, 30); y += 86;
      const cw = (w - 2 * m - 48) / 2;
      lines(g, m, y, cw, 6, { rnd, lh: 28 }); lines(g, m + cw + 48, y, cw, 6, { rnd, lh: 28 });
      y += 230;
      // the chart: a quiet grid, one curve climbing through its points
      const cx = m, cy = y, ch = 520, cwid = w - 2 * m;
      g.strokeStyle = "#d3d2cc"; g.lineWidth = 2;
      for (let i = 0; i <= 5; i++) { g.beginPath(); g.moveTo(cx, cy + (ch * i) / 5); g.lineTo(cx + cwid, cy + (ch * i) / 5); g.stroke(); }
      g.strokeStyle = "#1b1c1f"; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy + ch); g.lineTo(cx + cwid, cy + ch); g.stroke();
      const pts = [];
      for (let i = 0; i < 9; i++) pts.push([cx + 40 + ((cwid - 80) * i) / 8, cy + ch - 50 - (ch - 110) * Math.pow(i / 8, 1.7) - (rnd() - 0.5) * 34]);
      g.strokeStyle = "#0e0f11"; g.lineWidth = 7; g.lineJoin = "round"; g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke();
      pts.forEach(([px, py], i) => { g.fillStyle = i === 8 ? "#6f8cff" : "#0e0f11"; g.beginPath(); g.arc(px, py, i === 8 ? 16 : 10, 0, 7); g.fill(); });
      y = cy + ch + 70;
      lines(g, m, y, w - 2 * m, 5, { rnd });
    } else {
      g.fillStyle = "#0e0f11"; g.fillRect(m, y, 440, 30); y += 86;
      y = lines(g, m, y, w - 2 * m, 4, { rnd }) + 50;
      // a table of short entries
      for (let r = 0; r < 9; r++) {
        g.fillStyle = r === 0 ? "#1b1c1f" : "#d6d5cf"; g.fillRect(m, y + r * 62, w - 2 * m, r === 0 ? 4 : 2);
        for (let c = 0; c < 4; c++) { g.fillStyle = r === 0 ? "#1b1c1f" : "#a9a8a2"; g.fillRect(m + c * ((w - 2 * m) / 4) + 6, y + r * 62 + 22, 60 + rnd() * 90, 12); }
      }
      y += 9 * 62 + 60;
      for (let b = 0; b < 12; b++) { const bh = 40 + rnd() * 190; g.fillStyle = b === 9 ? "#6f8cff" : "#1b1c1f"; g.fillRect(m + b * 70, y + 240 - bh, 44, bh); }
    }
    g.fillStyle = "#8d8c86"; g.font = `500 20px ${MONO}`; g.fillText(String(seed % 40 + 1).padStart(2, "0"), w - m - 24, h - 90);
  });
}
function sheet(map) {
  const side = M.paper({ color: 0xdedcd6 });
  const top = M.paper(map ? { map } : {});
  const s = new THREE.Mesh(new THREE.BoxGeometry(0.63, 0.0034, 0.89), [side, side, top, M.paper(), side, side]);
  return s;
}
function papers() {
  const scene = studio({ aim: [0.1, 0, 0.1] });
  const rnd = seeded(7);
  const stack = new THREE.Group();
  const N = 26;
  for (let i = 0; i < N; i++) {
    const s = sheet(i === N - 1 ? page("table", 31) : null);
    s.position.set((rnd() - 0.5) * 0.012, 0.0018 + i * 0.0036, (rnd() - 0.5) * 0.012);
    s.rotation.y = (rnd() - 0.5) * 0.03;
    stack.add(s);
  }
  // the top of the stack fans out: three reports sliding off each other
  [["chart", 12, 0.06, 0.02, -0.16], ["title", 3, 0.15, 0.06, -0.36]].forEach(([kind, seed, x, z, turn], k) => {
    const s = sheet(page(kind, seed));
    s.position.set(x, 0.0018 + (N + k) * 0.0036, z);
    s.rotation.y = turn;
    stack.add(s);
  });
  stack.rotation.y = 0.32;
  stack.position.set(-0.1, 0, -0.05);
  // one sheet has left the stack: it lies beside it, as far from the camera as the stack is (nearer, it would lie
  // under the card's words)
  const loose = sheet(page("chart", 22));
  loose.position.set(0.5, 0.002, -0.56);
  loose.rotation.y = 0.72;
  const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.36, 32), M.mercury({ roughness: 0.18 }));
  pen.rotation.set(Math.PI / 2, 0, 0.35);
  pen.position.set(0.46, 0.016, -0.5);
  scene.add(shadows(stack), shadows(loose), shadows(pen));
  return { scene, camera: camera([1.25, 1.62, 1.75], [0.12, -0.12, 0.2], 32, 0.04) };
}

/* ------------------------------------------------------------------ */
/*  Events                                                             */
/* ------------------------------------------------------------------ */
function events() {
  const scene = studio({ aim: [0, 0, 0], power: 0.85 });
  const group = new THREE.Group();
  const size = 0.2, gap = 0.034, step = size + gap, PICK = 24, LIFT = 0.05;
  const face = (n, lit) => texture(256, 256, (g, w) => {
    g.fillStyle = lit ? "#f4f4f2" : "#17181c"; g.fillRect(0, 0, w, w);
    if (!n) return;
    g.fillStyle = lit ? "#0a0a0b" : "#8b9098"; g.font = `${lit ? 650 : 500} ${lit ? 128 : 92}px ${SANS}`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(String(n), w / 2, w / 2 + 6);
  });
  const geo = new RoundedBoxGeometry(size, 0.07, size, 5, 0.022);
  for (let cell = 0; cell < 35; cell++) {
    const day = cell - 2 + 1; // the month starts on the third column
    const n = day >= 1 && day <= 31 ? day : 0;
    const lit = n === PICK;
    const body = lit ? M.paper({ color: 0xf4f4f2, emissive: 0xffffff, emissiveIntensity: 0.55 }) : M.dark({ roughness: 0.5 });
    const top = lit ? new THREE.MeshStandardMaterial({ map: face(n, true), emissiveMap: face(n, true), emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.6 }) : M.dark({ map: face(n, false), color: 0xffffff, roughness: 0.5, metalness: 0.6 });
    const tile = new THREE.Mesh(geo, [body, body, top, body, body, body]);
    const col = cell % 7, row = Math.floor(cell / 7);
    // the picked day stands a little proud of its row: any higher and, from this camera, it covers the day behind
    // it and the month reads 16, 24, 18
    tile.position.set((col - 3) * step, 0.035 + (lit ? LIFT : n ? 0 : -0.028), (row - 2) * step);
    if (lit) {
      const lamp = new THREE.PointLight(0xffffff, 1.4, 1.5, 2);
      lamp.position.set(tile.position.x, 0.06 + LIFT, tile.position.z);
      const halo = glow(1.1, 0xe4e9f2, 0.5);
      halo.position.set(tile.position.x, 0.07 + LIFT, tile.position.z);
      group.add(lamp, halo);
      tile.castShadow = false;
    } else tile.castShadow = true;
    tile.receiveShadow = true;
    group.add(tile);
  }
  // the days of the week along the far edge
  ["M", "T", "W", "T", "F", "S", "S"].forEach((d, i) => {
    const label = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 0.5), new THREE.MeshBasicMaterial({ map: texture(256, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.fillStyle = "#c8ccd2"; g.font = `500 62px ${MONO}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(d, w / 2, h / 2);
    }), transparent: true, toneMapped: false, opacity: 0.75 }));
    label.rotation.x = -Math.PI / 2;
    label.position.set((i - 3) * step, 0.002, -3 * step + 0.02);
    group.add(label);
  });
  group.rotation.y = 0.38;
  scene.add(group);
  return { scene, camera: camera([0.72, 1.42, 1.72], [0.02, -0.2, 0.08], 34, 0.09) };
}

/* ------------------------------------------------------------------ */
/*  Goodies                                                            */
/* ------------------------------------------------------------------ */
function goodies() {
  const scene = studio({ aim: [0, 0.2, 0], power: 0.8 });
  const g = new THREE.Group();
  const W = 1.0, H = 0.34, D = 0.68, T = 0.028;
  const shell = M.matte({ color: 0x0f1013, roughness: 0.55, metalness: 0.25 });
  const inner = M.paper({ color: 0xcfd3d8, roughness: 0.8 });
  const wall = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [shell, shell, shell, shell, shell, shell]); m.position.set(x, y, z); return m; };
  g.add(wall(W, T, D, 0, T / 2, 0), wall(W, H, T, 0, H / 2, D / 2 - T / 2), wall(W, H, T, 0, H / 2, -D / 2 + T / 2), wall(T, H, D, -W / 2 + T / 2, H / 2, 0), wall(T, H, D, W / 2 - T / 2, H / 2, 0));
  // the lining, lit from below by the lamp in the box
  const lining = (w, h, x, y, z, ry, rx = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), inner); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); return m; };
  g.add(lining(W - 2 * T, H - T, 0, H / 2 + T / 2, D / 2 - T - 0.001, Math.PI), lining(W - 2 * T, H - T, 0, H / 2 + T / 2, -D / 2 + T + 0.001, 0),
    lining(D - 2 * T, H - T, -W / 2 + T + 0.001, H / 2 + T / 2, 0, Math.PI / 2), lining(D - 2 * T, H - T, W / 2 - T - 0.001, H / 2 + T / 2, 0, -Math.PI / 2));
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(W - 2 * T, D - 2 * T), M.light(0xffffff, 1.6));
  bed.rotation.x = -Math.PI / 2; bed.position.y = T + 0.002;
  // (its reach ends at the walls: a point light casts no shadow here, and a longer one lit the floor round the box)
  const lamp = new THREE.PointLight(0xffffff, 3.2, 0.72, 2);
  lamp.position.set(0, 0.2, 0);
  g.add(bed, lamp);
  // what is in it: two books, a pack of cards
  const book = (w, h, d, x, z, lean, cover) => {
    const b = new THREE.Group();
    const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, 0.006), cover);
    const pages = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, h * 0.96, d * 0.97), M.paper());
    pages.position.x = w * 0.02;
    b.add(body, pages);
    b.position.set(x, T + h / 2 + 0.03, z);
    b.rotation.z = lean;
    return b;
  };
  g.add(book(0.05, 0.42, 0.3, -0.24, -0.04, 0.2, M.mercury({ roughness: 0.32 })), book(0.042, 0.38, 0.28, -0.14, 0.02, 0.33, M.matte({ color: 0x1c1d22 })));
  const deck = new THREE.Group();
  for (let i = 0; i < 16; i++) {
    const c = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.0035, 0.28, 2, 0.0016), i === 15 ? M.paper({ map: texture(400, 560, (x, w, h) => {
      x.fillStyle = "#f2f1ec"; x.fillRect(0, 0, w, h); x.fillStyle = "#0e0f11"; x.font = `600 30px ${MONO}`; x.textBaseline = "top"; x.fillText("PROMPT", 40, 44); x.fillText("PACK", 40, 84);
      x.fillRect(40, 150, 320, 5); x.fillStyle = "#b9b8b2"; for (let k = 0; k < 7; k++) x.fillRect(40, 196 + k * 34, 320 * (k === 6 ? 0.5 : 0.94), 12);
      x.fillStyle = "#6f8cff"; x.beginPath(); x.arc(w - 66, h - 66, 20, 0, 7); x.fill();
    }) }) : M.paper());
    c.position.y = i * 0.0036;
    c.rotation.y = (i - 8) * 0.012;
    deck.add(c);
  }
  deck.position.set(0.2, T + 0.2, 0.02);
  deck.rotation.set(-1.05, 0.25, 0.1);
  g.add(deck);
  // the lid, lifting off
  const lid = new THREE.Group();
  lid.add(new THREE.Mesh(new RoundedBoxGeometry(W + 0.03, 0.06, D + 0.03, 4, 0.012), shell));
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.004, 0.09), M.mercury({ roughness: 0.3, map: texture(600, 180, (x, w, h) => {
    x.fillStyle = "#c9ced6"; x.fillRect(0, 0, w, h); x.fillStyle = "#16171a"; x.font = `600 64px ${MONO}`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("TGK GOODIES", w / 2, h / 2 + 4);
  }) }));
  plate.position.set(0, 0.032, 0.12);
  lid.add(plate);
  lid.position.set(0.06, H + 0.36, -0.12);
  lid.rotation.set(-0.34, 0.12, 0.2);
  g.add(lid);
  const beam = glow(1.7, 0xeaf2ff, 0.34);
  beam.position.set(0, H + 0.12, 0);
  g.add(beam);
  g.rotation.y = -0.5;
  shadows(g);
  bed.castShadow = false;
  scene.add(g);
  return { scene, camera: camera([1.55, 1.42, 2.05], [0, 0.2, 0.05], 39, 0.13) };
}

/* ------------------------------------------------------------------ */
/*  Partner Program                                                    */
/* ------------------------------------------------------------------ */
function partners() {
  const scene = studio({ aim: [0, 0.1, 0], power: 0.9 });
  // one link: a rounded bar bent into a long ring
  const L = 0.5, R = 0.16, r = 0.05;
  class Link extends THREE.Curve {
    getPoint(t, out = new THREE.Vector3()) {
      const straight = L - 2 * R, arc = Math.PI * R, total = 2 * straight + 2 * arc;
      let s = t * total;
      if (s < straight) return out.set(-straight / 2 + s, 0, R);
      s -= straight;
      if (s < arc) { const a = s / R; return out.set(straight / 2 + Math.sin(a) * R, 0, Math.cos(a) * R); }
      s -= arc;
      if (s < straight) return out.set(straight / 2 - s, 0, -R);
      s -= straight;
      const a = s / R;
      return out.set(-straight / 2 - Math.sin(a) * R, 0, -Math.cos(a) * R);
    }
  }
  const geo = new THREE.TubeGeometry(new Link(), 240, r, 28, true);
  const chain = new THREE.Group();
  const n = 7, pitch = L - 2 * r - 0.03;
  for (let i = 0; i < n; i++) {
    const mid = i === 3;
    const link = new THREE.Mesh(geo, mid ? M.mercury({ color: 0xf1f3f6, roughness: 0.1 }) : M.mercury({ color: 0x7d838c, roughness: 0.3 }));
    const upright = i % 2 === 1;
    // the chain runs along a gentle bow; every other link stands on edge and passes through its neighbours
    const x = (i - 3) * pitch;
    link.position.set(x, upright ? R + r : r, 0.16 * Math.sin((i - 3) * 0.5));
    link.rotation.set(upright ? Math.PI / 2 : 0, 0.5 * 0.16 * Math.cos((i - 3) * 0.5) * -1.2, 0);
    if (upright) link.position.y = R + r - 0.01;
    else link.position.y = r + 0.0;
    chain.add(link);
  }
  // the flat links lift to meet the standing ones, as a chain lies when it is pulled straight
  chain.children.forEach((l, i) => { if (i % 2 === 0) l.position.y = R + r - 0.01; });
  chain.rotation.y = 0.52;
  chain.position.set(0, 0, 0);
  const rest = new THREE.Group();
  rest.add(chain);
  // lying on the floor: the flat links touch it
  rest.position.y = -(R + r - 0.01) + r;
  chain.children.forEach((l, i) => { if (i % 2 === 1) l.position.y += 0; });
  scene.add(shadows(rest));
  const glint = glow(0.9, 0xdfeaff, 0.22);
  glint.position.set(0, 0.25, 0);
  scene.add(glint);
  return { scene, camera: camera([1.05, 1.02, 1.75], [0, -0.06, 0.02], 30) };
}

/* ------------------------------------------------------------------ */
/*  Inside Ventures                                                    */
/* ------------------------------------------------------------------ */
function ventures() {
  // night: the ground beside the runway is dull and dark, and the dark closes in well before the far end
  const scene = studio({ key: [2.6, 6, 1.5], aim: [0, 0, -0.6], power: 0.6, floor: 0x0b0c0e, rough: 0.9 });
  scene.fog = new THREE.Fog(INK, 2.5, 11);
  const LEN = 10, WID = 0.9;
  const strip = new THREE.Mesh(new THREE.BoxGeometry(WID, 0.02, LEN), [M.matte(), M.matte(), new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0.05, map: texture(512, 4096, (g, w, h) => {
    const rnd = seeded(5);
    g.fillStyle = "#1d1e22"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26000; i++) { const v = 22 + rnd() * 26; g.fillStyle = `rgba(${v},${v},${v + 2},0.5)`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
    g.fillStyle = "#e9ebee";
    // threshold bars, the runway's number, the centre line (the near end is the bottom of the drawing)
    for (let i = 0; i < 8; i++) g.fillRect(34 + i * 58, h - 250, 34, 190);
    g.save(); g.translate(w / 2, h - 420); g.font = `650 150px ${SANS}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("24", 0, 0); g.restore();
    for (let y = h - 640; y > 0; y -= 190) g.fillRect(w / 2 - 7, y - 110, 14, 110);
    g.fillRect(14, 0, 8, h); g.fillRect(w - 22, 0, 8, h);
  }) }), M.matte(), M.matte(), M.matte()]);
  strip.position.set(0, 0.01, 1 - LEN / 2);
  strip.receiveShadow = true;
  scene.add(strip);
  // edge lights, and their pools on the floor
  for (let z = 0.8; z > -LEN + 1.2; z -= 0.42) {
    for (const side of [-1, 1]) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), M.light(0xffffff, 3));
      bulb.position.set(side * (WID / 2 + 0.05), 0.03, z);
      const halo = glow(0.16, 0xe4e9f2, 0.85);
      halo.position.copy(bulb.position);
      scene.add(bulb, halo);
    }
  }
  // the climb-out: a line of light that leaves the centre line and rises
  // (it starts beyond the runway's number, which stays whole)
  const path = new THREE.CatmullRomCurve3([[0, 0.03, -1.0], [0, 0.03, -1.9], [0, 0.05, -2.6], [0.02, 0.22, -3.6], [0.06, 0.62, -4.6], [0.12, 1.2, -5.7], [0.2, 1.95, -6.9], [0.3, 2.9, -8.2]].map((p) => new THREE.Vector3(...p)));
  const trail = new THREE.Mesh(new THREE.TubeGeometry(path, 300, 0.007, 10, false), M.light(0xcfe6ff, 2.2));
  const haze = new THREE.Mesh(new THREE.TubeGeometry(path, 300, 0.03, 10, false), new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  scene.add(trail, haze);
  const lit = [trail, haze];
  for (let i = 0; i <= 30; i++) {
    const p = path.getPoint(i / 30);
    const dot = glow(0.11 + 0.1 * (i / 30), 0xbfe0ff, 0.2);
    dot.position.copy(p);
    scene.add(dot);
    lit.push(dot);
  }
  const head = glow(0.75, 0xeaf4ff, 0.95);
  head.position.copy(path.getPoint(1));
  scene.add(head);
  lit.push(head);
  // the climb-out is a light of its own: the night that swallows the far end of the runway does not dim it
  for (const o of lit) o.material.fog = false;
  // seen from short final, low and close to the centre line: dark ground first (the card's words lie there), then
  // the threshold, the number and the lights running to their vanishing point, and the climb-out leaving the
  // runway for the top of the picture
  return { scene, camera: camera([0.2, 0.36, 3.1], [0.05, 0.36, -4], 40, 0.14) };
}

/* ------------------------------------------------------------------ */
/*  Our Stars                                                          */
/* ------------------------------------------------------------------ */
function stars() {
  const scene = studio({ aim: [0, 0.3, 0], power: 0.85 });
  const g = new THREE.Group();
  const W = 1.0, H = 0.7;
  const face = texture(1400, 980, (x, w, h) => {
    const rnd = seeded(11);
    x.fillStyle = "#f2f1ec"; x.fillRect(0, 0, w, h);
    x.strokeStyle = "#1b1c1f"; x.lineWidth = 5; x.strokeRect(44, 44, w - 88, h - 88); x.lineWidth = 1.5; x.strokeRect(60, 60, w - 120, h - 120);
    x.fillStyle = "#1b1c1f"; x.font = `600 26px ${MONO}`; x.textAlign = "center"; x.textBaseline = "top";
    x.fillText("TIGOTEK", w / 2, 120);
    x.font = `650 110px ${SANS}`; x.fillStyle = "#0e0f11"; x.fillText("Certificate", w / 2, 180);
    x.fillStyle = "#8d8c86"; x.fillRect(w / 2 - 150, 330, 300, 10);
    x.fillStyle = "#0e0f11"; x.fillRect(w / 2 - 330, 410, 660, 30);
    x.fillStyle = "#b9b8b2";
    for (let i = 0; i < 4; i++) { const ww = 760 * (0.8 + 0.2 * rnd()); x.fillRect(w / 2 - ww / 2, 500 + i * 36, ww, 11); }
    // signature line on the left, the seal of the check on the right
    x.fillStyle = "#1b1c1f"; x.fillRect(150, 800, 330, 3); x.fillStyle = "#b9b8b2"; x.fillRect(150, 822, 190, 10);
    x.strokeStyle = "#1b1c1f"; x.lineWidth = 6; x.beginPath(); x.arc(w - 290, 770, 92, 0, 7); x.stroke(); x.lineWidth = 2; x.beginPath(); x.arc(w - 290, 770, 76, 0, 7); x.stroke();
    x.strokeStyle = "#6f8cff"; x.lineWidth = 16; x.lineCap = "round"; x.lineJoin = "round"; x.beginPath(); x.moveTo(w - 330, 772); x.lineTo(w - 300, 804); x.lineTo(w - 246, 738); x.stroke();
    x.fillStyle = "#1b1c1f"; x.font = `600 22px ${MONO}`; x.fillText("VERIFIED", w - 290, 880);
  });
  const paper = M.paper({ map: face });
  const cert = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.008), [M.paper(), M.paper(), M.paper(), M.paper(), paper, M.paper()]);
  const board = new THREE.Mesh(new RoundedBoxGeometry(W + 0.07, H + 0.07, 0.02, 3, 0.008), M.dark({ roughness: 0.38 }));
  board.position.z = -0.016;
  const stand = new THREE.Group();
  stand.add(cert, board);
  // the line of light that reads it
  const scan = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.02, 0.006), M.light(0xbfe4ff, 2.4));
  scan.position.set(0, -0.02, 0.006);
  const wash = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.02, 0.2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, map: texture(8, 128, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "rgba(159,216,255,0)"); gr.addColorStop(1, "rgba(159,216,255,0.34)"); x.fillStyle = gr; x.fillRect(0, 0, w, h);
  }) }));
  wash.position.set(0, 0.08, 0.0055);
  stand.add(scan, wash);
  stand.position.set(0, H / 2 + 0.05, -0.1);
  stand.rotation.x = -0.2;
  const foot = new THREE.Mesh(new RoundedBoxGeometry(W * 0.6, 0.04, 0.2, 3, 0.012), M.dark());
  foot.position.set(0, 0.02, -0.12);
  g.add(stand, foot);
  // the star
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, rr = i % 2 ? 0.092 : 0.22; shape[i ? "lineTo" : "moveTo"](Math.cos(a) * rr, Math.sin(a) * rr); }
  shape.closePath();
  const star = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.02, bevelSegments: 5 }), M.mercury({ color: 0xe6e9ee, roughness: 0.12 }));
  star.position.set(-0.36, 0.215, 0.36);
  star.rotation.set(-0.16, 0.5, 0.06);
  const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.03, 48), M.dark({ roughness: 0.3 }));
  puck.position.set(-0.36, 0.015, 0.37);
  g.add(star, puck);
  g.rotation.y = -0.34;
  shadows(g);
  scan.castShadow = false; wash.castShadow = false;
  scene.add(g);
  return { scene, camera: camera([1.2, 0.86, 1.95], [-0.02, 0.3, 0.02], 38.5, 0.16) };
}

export const CARDS = { papers, events, goodies, partners, ventures, stars };

/* ------------------------------------------------------------------ */
/*  Rendering                                                          */
/* ------------------------------------------------------------------ */
let renderer, env;
/** One card's picture at w x h pixels, as a PNG data URL. `centre` is where the subject sits across the picture
 *  (0.5 is the middle): the wide pictures put it right of the middle, clear of the card's words. */
export async function renderCard(name, w, h, centre = 0.5) {
  await document.fonts.load(`600 40px ${MONO}`);
  await document.fonts.load(`650 100px ${SANS}`);
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    env = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
    document.body.appendChild(renderer.domElement);
  }
  const { scene, camera: cam } = CARDS[name]();
  scene.environment = env;
  scene.environmentIntensity = 0.5;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  // The lens is set by the picture's height, so a wide picture shows the subject as large as a tall one and more
  // of the room beside it. Off-centre (across, or lifted by the camera's rise), the picture is a window cut from a
  // larger frame: the perspective stays true.
  const rise = cam.userData.rise || 0;
  const fullW = 2 * Math.max(centre, 1 - centre) * w, fullH = (1 + 2 * Math.abs(rise)) * h;
  cam.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * (fullH / h)));
  cam.aspect = w / h;
  if (fullW > w + 0.5 || fullH > h + 0.5) cam.setViewOffset(fullW, fullH, centre >= 0.5 ? 0 : fullW - w, rise > 0 ? fullH - h : 0, w, h);
  cam.updateProjectionMatrix();
  cam.lookAt(cam.userData.look);
  renderer.render(scene, cam);
  const url = renderer.domElement.toDataURL("image/png");
  scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  return url;
}
