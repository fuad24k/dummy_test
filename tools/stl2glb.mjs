// Convert a printable STL into a clean GLB for the stage.
//   node tools/stl2glb.mjs <in.stl> <out.glb> [--analyze] [--keep N] [--cut axis:op:value ...] [--slice axis:op:value ...]
// Steps: parse STL, weld vertices, split into connected parts, keep the N largest
// (drops pegs and loose stands), optionally cut away triangles past a plane
// (fused stands), recentre, write a minimal GLB (positions + normals + indices).
//   --cut   drops every triangle that lies wholly past the plane. Triangles that cross it stay, so whatever was
//           fused to the model there is left as an open stub.
//   --slice cuts cleanly at the plane: crossing triangles are trimmed to it and every opening is closed with a flat
//           cap, so the model stays a closed solid (landing gear and stands come off flush).
// op is lt or gt: the side that is removed (lt removes everything below the value on that axis).
import fs from "node:fs";

const args = process.argv.slice(2);
const [inPath, outPath] = args;
const analyze = args.includes("--analyze");
const keepIdx = args.indexOf("--keep");
const keep = keepIdx > 0 ? Number(args[keepIdx + 1]) : 1;
const cuts = [];
const slices = [];
args.forEach((a, i) => { if (a === "--cut") cuts.push(args[i + 1]); if (a === "--slice") slices.push(args[i + 1]); });

function parseSTL(buf) {
  const isAscii = buf.slice(0, 5).toString() === "solid" && buf.toString("utf8", 0, 2000).includes("facet");
  const tris = [];
  if (isAscii) {
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
    const s = buf.toString("utf8");
    let m, v = [];
    while ((m = re.exec(s))) { v.push(+m[1], +m[2], +m[3]); if (v.length === 9) { tris.push(v); v = []; } }
  } else {
    const n = buf.readUInt32LE(80);
    for (let i = 0; i < n; i++) {
      const o = 84 + i * 50 + 12;
      const v = [];
      for (let k = 0; k < 9; k++) v.push(buf.readFloatLE(o + k * 4));
      tris.push(v);
    }
  }
  return tris;
}

const tris = parseSTL(fs.readFileSync(inPath));
// weld
const key = (x, y, z) => `${Math.round(x * 1e3)},${Math.round(y * 1e3)},${Math.round(z * 1e3)}`;
const map = new Map(); const pos = []; let idx = [];
for (const t of tris) for (let k = 0; k < 3; k++) {
  const x = t[k * 3], y = t[k * 3 + 1], z = t[k * 3 + 2];
  const kk = key(x, y, z);
  let id = map.get(kk);
  if (id === undefined) { id = pos.length / 3; map.set(kk, id); pos.push(x, y, z); }
  idx.push(id);
}
// drop what draws nothing: triangles whose corners welded together, and exact repeats of a face (same corners,
// same way round). Back-to-back pairs stay: they are thin sheets that must show from both sides.
{
  const seen = new Set(); const clean = [];
  let collapsed = 0, repeats = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    if (a === b || b === c || a === c) { collapsed++; continue; }
    const lo = Math.min(a, b, c);
    const k = lo === a ? `${a},${b},${c}` : lo === b ? `${b},${c},${a}` : `${c},${a},${b}`;
    if (seen.has(k)) { repeats++; continue; }
    seen.add(k);
    clean.push(a, b, c);
  }
  if (collapsed || repeats) console.log(`cleaned: ${collapsed} collapsed and ${repeats} repeated triangles dropped`);
  idx = clean;
}
// components
const parent = new Int32Array(pos.length / 3).map((_, i) => i);
const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
for (let i = 0; i < idx.length; i += 3) { const a = find(idx[i]), b = find(idx[i + 1]), c = find(idx[i + 2]); parent[b] = a; parent[find(c)] = a; }
const comps = new Map();
for (let i = 0; i < idx.length; i += 3) {
  const r = find(idx[i]);
  if (!comps.has(r)) comps.set(r, { tris: 0, min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9], list: [] });
  const c = comps.get(r); c.tris++; c.list.push(i);
  for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const v = pos[idx[i + k] * 3 + a]; c.min[a] = Math.min(c.min[a], v); c.max[a] = Math.max(c.max[a], v); }
}
const sorted = [...comps.values()].sort((a, b) => b.tris - a.tris);
const fmt = (c) => `${c.tris} tris  size ${c.max.map((v, a) => (v - c.min[a]).toFixed(1)).join(" x ")}  min ${c.min.map((v) => v.toFixed(1)).join(",")}  max ${c.max.map((v) => v.toFixed(1)).join(",")}`;
console.log(`${inPath}: ${tris.length} tris, ${pos.length / 3} verts, ${sorted.length} parts`);
sorted.slice(0, 8).forEach((c, i) => console.log(`  part ${i}: ${fmt(c)}`));
if (analyze) process.exit(0);

// keep the largest parts, then apply cuts
let keepTris = sorted.slice(0, keep).flatMap((c) => c.list);
const axisI = { x: 0, y: 1, z: 2 };
for (const c of cuts) {
  const [ax, op, val] = c.split(":");
  const a = axisI[ax], v = Number(val);
  keepTris = keepTris.filter((i) => {
    // drop the triangle if all three corners are past the plane
    const past = [0, 1, 2].every((k) => { const p = pos[idx[i + k] * 3 + a]; return op === "lt" ? p < v : p > v; });
    return !past;
  });
}
// compact
const remap = new Map(); const P = []; let I = [];
for (const i of keepTris) for (let k = 0; k < 3; k++) {
  const id = idx[i + k];
  let n = remap.get(id);
  if (n === undefined) { n = P.length / 3; remap.set(id, n); P.push(pos[id * 3], pos[id * 3 + 1], pos[id * 3 + 2]); }
  I.push(n);
}

// clean slices: trim to the plane and cap the openings
for (const s of slices) {
  const [ax, op, val] = s.split(":");
  const before = I.length / 3;
  const r = slicePlane(P, I, axisI[ax], op, Number(val));
  I = r.I;
  console.log(`slice ${s}: ${before} -> ${I.length / 3} tris, ${r.loops} opening(s) capped with ${r.capTris} tris${r.open ? `, ${r.open} edge(s) left open` : ""}`);
}

/** Trim an indexed mesh at a plane and close what the cut opens. Adds vertices to P; returns the new index list. */
function slicePlane(P, I, a, op, value) {
  const dist = (v) => (op === "lt" ? P[v * 3 + a] - value : value - P[v * 3 + a]); // >= 0: kept
  const out = [];
  const made = new Map();
  const cutAt = (u, w) => { // u is kept, w is removed: the point where the edge meets the plane
    const du = dist(u), dw = dist(w);
    if (du < 1e-9) return u;
    const key = u < w ? `${u},${w}` : `${w},${u}`;
    let id = made.get(key);
    if (id === undefined) {
      const t = du / (du - dw);
      id = P.length / 3;
      for (let k = 0; k < 3; k++) P.push(P[u * 3 + k] + (P[w * 3 + k] - P[u * 3 + k]) * t);
      P[id * 3 + a] = value;
      made.set(key, id);
    }
    return id;
  };
  for (let i = 0; i < I.length; i += 3) {
    const v = [I[i], I[i + 1], I[i + 2]];
    const d = v.map(dist);
    const kept = d.filter((x) => x >= 0).length;
    if (kept === 3) { out.push(v[0], v[1], v[2]); continue; }
    if (kept === 0) continue;
    const poly = [];
    for (let k = 0; k < 3; k++) {
      const u = v[k], w = v[(k + 1) % 3], du = d[k], dw = d[(k + 1) % 3];
      if (du >= 0) poly.push(u);
      if (du >= 0 !== dw >= 0) poly.push(du >= 0 ? cutAt(u, w) : cutAt(w, u));
    }
    const ring = poly.filter((p, k) => p !== poly[(k + 1) % poly.length]);
    for (let k = 1; k + 1 < ring.length; k++) out.push(ring[0], ring[k], ring[k + 1]);
  }
  // the openings: edges on the plane that only one triangle uses, walked against the mesh so each cap faces outward
  const onPlane = (v) => Math.abs(P[v * 3 + a] - value) < 1e-7;
  const half = new Set();
  for (let i = 0; i < out.length; i += 3) for (let k = 0; k < 3; k++) half.add(`${out[i + k]},${out[i + ((k + 1) % 3)]}`);
  const next = new Map();
  let edges = 0;
  for (let i = 0; i < out.length; i += 3) for (let k = 0; k < 3; k++) {
    const p = out[i + k], q = out[i + ((k + 1) % 3)];
    if (!onPlane(p) || !onPlane(q) || half.has(`${q},${p}`)) continue;
    if (!next.has(q)) next.set(q, []);
    next.get(q).push(p);
    edges++;
  }
  const [ua, va] = [0, 1, 2].filter((k) => k !== a);
  const X = (v) => P[v * 3 + ua], Y = (v) => P[v * 3 + va];
  let loops = 0, capTris = 0, used = 0;
  for (const start of [...next.keys()]) {
    while (next.get(start)?.length) {
      const loop = [start];
      let cur = next.get(start).pop();
      used++;
      let guard = 0;
      while (cur !== start && guard++ < 1e6) {
        loop.push(cur);
        const n = next.get(cur);
        if (!n || !n.length) break;
        cur = n.pop();
        used++;
      }
      if (cur !== start || loop.length < 3) continue;
      const tris = earClip(loop, X, Y);
      for (const t of tris) out.push(t);
      loops++;
      capTris += tris.length / 3;
    }
  }
  return { I: out, loops, capTris, open: edges - used };
}

/** Triangulate a simple polygon (vertex ids in order) by clipping ears; triangles keep the polygon's winding. */
function earClip(loop, X, Y) {
  let area = 0;
  for (let i = 0; i < loop.length; i++) { const p = loop[i], q = loop[(i + 1) % loop.length]; area += X(p) * Y(q) - X(q) * Y(p); }
  const sign = area >= 0 ? 1 : -1;
  const cross = (p, q, r) => (X(q) - X(p)) * (Y(r) - Y(p)) - (Y(q) - Y(p)) * (X(r) - X(p));
  const ring = loop.slice();
  const tris = [];
  let guard = 0;
  while (ring.length > 3 && guard++ < loop.length * loop.length + 100) {
    let best = -1, flat = -1;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[(i + ring.length - 1) % ring.length], q = ring[i], r = ring[(i + 1) % ring.length];
      const c = cross(p, q, r) * sign;
      if (Math.abs(c) < 1e-12) { flat = i; continue; }
      if (c < 0) continue; // a reflex corner is never an ear
      let clear = true;
      for (const s of ring) {
        if (s === p || s === q || s === r) continue;
        if (cross(p, q, s) * sign >= 0 && cross(q, r, s) * sign >= 0 && cross(r, p, s) * sign >= 0) { clear = false; break; }
      }
      if (clear) { best = i; break; }
    }
    const i = best >= 0 ? best : flat >= 0 ? flat : 0; // a straight run or a stubborn corner: close it anyway
    tris.push(ring[(i + ring.length - 1) % ring.length], ring[i], ring[(i + 1) % ring.length]);
    ring.splice(i, 1);
  }
  if (ring.length === 3) tris.push(ring[0], ring[1], ring[2]);
  return tris;
}

// recentre
const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
for (let i = 0; i < P.length; i += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], P[i + a]); mx[a] = Math.max(mx[a], P[i + a]); }
const ctr = mn.map((v, a) => (v + mx[a]) / 2);
for (let i = 0; i < P.length; i += 3) for (let a = 0; a < 3; a++) P[i + a] -= ctr[a];
// smooth normals with a crease angle: split vertices whose face normals differ by more than 40 degrees
const faceN = [];
for (let i = 0; i < I.length; i += 3) {
  const [a, b, c] = [I[i], I[i + 1], I[i + 2]].map((j) => P.slice(j * 3, j * 3 + 3));
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const l = Math.hypot(...n) || 1; faceN.push(n.map((x) => x / l));
}
const vFaces = new Map();
for (let f = 0; f < I.length / 3; f++) for (let k = 0; k < 3; k++) { const v = I[f * 3 + k]; if (!vFaces.has(v)) vFaces.set(v, []); vFaces.get(v).push(f); }
const cos = Math.cos((40 * Math.PI) / 180);
const outP = [], outN = [], outI = [];
const cacheV = new Map();
for (let f = 0; f < I.length / 3; f++) for (let k = 0; k < 3; k++) {
  const v = I[f * 3 + k]; const fn = faceN[f];
  const group = vFaces.get(v).filter((g) => { const n = faceN[g]; return n[0] * fn[0] + n[1] * fn[1] + n[2] * fn[2] > cos; });
  const sig = `${v}:${group.sort((a, b) => a - b).join(",")}`;
  let id = cacheV.get(sig);
  if (id === undefined) {
    const n = [0, 0, 0]; for (const g of group) { n[0] += faceN[g][0]; n[1] += faceN[g][1]; n[2] += faceN[g][2]; }
    const l = Math.hypot(...n) || 1;
    id = outP.length / 3; cacheV.set(sig, id);
    outP.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); outN.push(n[0] / l, n[1] / l, n[2] / l);
  }
  outI.push(id);
}
// GLB
const pBuf = Buffer.from(new Float32Array(outP).buffer);
const nBuf = Buffer.from(new Float32Array(outN).buffer);
const iBuf = Buffer.from(new Uint32Array(outI).buffer);
const bin = Buffer.concat([pBuf, nBuf, iBuf]);
const pmin = [1e9, 1e9, 1e9], pmax = [-1e9, -1e9, -1e9];
for (let i = 0; i < outP.length; i += 3) for (let a = 0; a < 3; a++) { pmin[a] = Math.min(pmin[a], outP[i + a]); pmax[a] = Math.max(pmax[a], outP[i + a]); }
const json = {
  asset: { version: "2.0", generator: "fuad24k stl2glb" },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: "airframe" }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
  materials: [{ name: "airframe", pbrMetallicRoughness: { baseColorFactor: [0.3, 0.3, 0.32, 1], metallicFactor: 0.6, roughnessFactor: 0.4 } }],
  buffers: [{ byteLength: bin.length }],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: pBuf.length, target: 34962 },
    { buffer: 0, byteOffset: pBuf.length, byteLength: nBuf.length, target: 34962 },
    { buffer: 0, byteOffset: pBuf.length + nBuf.length, byteLength: iBuf.length, target: 34963 },
  ],
  accessors: [
    { bufferView: 0, componentType: 5126, count: outP.length / 3, type: "VEC3", min: pmin, max: pmax },
    { bufferView: 1, componentType: 5126, count: outN.length / 3, type: "VEC3" },
    { bufferView: 2, componentType: 5125, count: outI.length, type: "SCALAR" },
  ],
};
let js = Buffer.from(JSON.stringify(json));
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const binPad = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + binPad.length, 8);
const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
fs.writeFileSync(outPath, Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(binPad.length, 0x004e4942), binPad]));
console.log(`wrote ${outPath}: ${outI.length / 3} tris, size ${pmax.map((v, a) => (v - pmin[a]).toFixed(1)).join(" x ")}`);
