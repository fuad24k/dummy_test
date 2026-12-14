// Convert a printable STL into a clean GLB for the stage.
//   node tools/stl2glb.mjs <in.stl> <out.glb> [--analyze] [--keep N] [--cut axis:op:value ...]
// Steps: parse STL, weld vertices, split into connected parts, keep the N largest
// (drops pegs and loose stands), optionally cut away triangles past a plane
// (fused stands), recentre, write a minimal GLB (positions + normals + indices).
import fs from "node:fs";

const args = process.argv.slice(2);
const [inPath, outPath] = args;
const analyze = args.includes("--analyze");
const keepIdx = args.indexOf("--keep");
const keep = keepIdx > 0 ? Number(args[keepIdx + 1]) : 1;
const cuts = [];
args.forEach((a, i) => { if (a === "--cut") cuts.push(args[i + 1]); });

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
const map = new Map(); const pos = []; const idx = [];
for (const t of tris) for (let k = 0; k < 3; k++) {
  const x = t[k * 3], y = t[k * 3 + 1], z = t[k * 3 + 2];
  const kk = key(x, y, z);
  let id = map.get(kk);
  if (id === undefined) { id = pos.length / 3; map.set(kk, id); pos.push(x, y, z); }
  idx.push(id);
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
// compact + recentre
const remap = new Map(); const P = []; const I = [];
for (const i of keepTris) for (let k = 0; k < 3; k++) {
  const id = idx[i + k];
  let n = remap.get(id);
  if (n === undefined) { n = P.length / 3; remap.set(id, n); P.push(pos[id * 3], pos[id * 3 + 1], pos[id * 3 + 2]); }
  I.push(n);
}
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
