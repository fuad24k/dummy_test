// Geometry helpers for the model tests: load a GLB as the stage builds it, cast rays at it, walk its edges.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });

/** three.js Matrix4.makeRotationFromEuler, order XYZ */
function eulerXYZ([x, y, z]) {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  return [
    [c * e, -c * f, d],
    [a * f + b * e * d, a * e - b * f * d, -b * c],
    [b * f - a * e * d, b * e + a * f * d, a * c],
  ];
}

/**
 * A model in the jet frame, exactly as Jet.setModel places it: turned by the spec's `fix`, its bounding box centred
 * on the origin, scaled so its length is the real aircraft's. Metres; nose toward -z, top toward +y.
 * Returns flat positions P, triangle indices I, and the size of the box.
 */
export async function jetFrame(spec, file) {
  const doc = await io.read(file);
  const R = eulerXYZ(spec.fix);
  const pts = [];
  const tris = [];
  const el = [0, 0, 0];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute("POSITION");
      const idx = prim.getIndices();
      const base = pts.length / 3;
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, el);
        const x = m[0] * el[0] + m[4] * el[1] + m[8] * el[2] + m[12];
        const y = m[1] * el[0] + m[5] * el[1] + m[9] * el[2] + m[13];
        const z = m[2] * el[0] + m[6] * el[1] + m[10] * el[2] + m[14];
        pts.push(R[0][0] * x + R[0][1] * y + R[0][2] * z, R[1][0] * x + R[1][1] * y + R[1][2] * z, R[2][0] * x + R[2][1] * y + R[2][2] * z);
      }
      if (idx) for (const v of idx.getArray()) tris.push(base + v);
      else for (let i = 0; i < pos.getCount(); i++) tris.push(base + i);
    }
  }
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pts.length; i += 3) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], pts[i + a]); mx[a] = Math.max(mx[a], pts[i + a]); }
  const s = spec.length / (mx[2] - mn[2]);
  const c = mn.map((v, a) => (v + mx[a]) / 2);
  for (let i = 0; i < pts.length; i += 3) for (let a = 0; a < 3; a++) pts[i + a] = (pts[i + a] - c[a]) * s;
  return { P: Float64Array.from(pts), I: Uint32Array.from(tris), size: mx.map((v, a) => (v - mn[a]) * s) };
}

/** Distance along a ray to the nearest triangle, or Infinity. `dir` must be a unit vector. */
export function rayHit({ P, I }, o, dir, max = Infinity) {
  let best = Infinity;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2];
    const e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2];
    const px = dir[1] * e2z - dir[2] * e2y, py = dir[2] * e2x - dir[0] * e2z, pz = dir[0] * e2y - dir[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-14) continue;
    const inv = 1 / det;
    const tx = o[0] - P[a], ty = o[1] - P[a + 1], tz = o[2] - P[a + 2];
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dir[0] * qx + dir[1] * qy + dir[2] * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (d > 1e-9 && d < best) best = d;
  }
  return best <= max ? best : Infinity;
}

/** Distance from a point to the model's nearest surface. */
export function distanceTo({ P, I }, p) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  let best = Infinity;
  for (let t = 0; t < I.length; t += 3) {
    // closest point on a triangle (Ericson, Real-Time Collision Detection)
    const a = [P[I[t] * 3], P[I[t] * 3 + 1], P[I[t] * 3 + 2]];
    const b = [P[I[t + 1] * 3], P[I[t + 1] * 3 + 1], P[I[t + 1] * 3 + 2]];
    const c = [P[I[t + 2] * 3], P[I[t + 2] * 3 + 1], P[I[t + 2] * 3 + 2]];
    const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a);
    const d1 = dot(ab, ap), d2 = dot(ac, ap);
    let d;
    if (d1 <= 0 && d2 <= 0) d = len(ap);
    else {
      const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
      const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
      const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
      let q;
      if (d3 >= 0 && d4 <= d3) q = b;
      else if (vc <= 0 && d1 >= 0 && d3 <= 0) q = a.map((v, k) => v + ab[k] * (d1 / (d1 - d3)));
      else if (d6 >= 0 && d5 <= d6) q = c;
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) q = a.map((v, k) => v + ac[k] * (d2 / (d2 - d6)));
      else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) q = b.map((v, k) => v + (c[k] - v) * ((d4 - d3) / (d4 - d3 + (d5 - d6))));
      else { const den = 1 / (va + vb + vc); q = a.map((v, k) => v + ab[k] * vb * den + ac[k] * vc * den); }
      d = len(sub(p, q));
    }
    if (d < best) best = d;
  }
  return best;
}

/** Height of the model's upper skin under a point seen from above (the first surface a ray from the sky meets). */
export function topAt(mesh, x, z) {
  const d = rayHit(mesh, [x, 100, z], [0, -1, 0]);
  return Number.isFinite(d) ? 100 - d : null;
}

/**
 * Open edges: edges that belong to one triangle only once vertices at the same place are joined. A closed skin has
 * none; a hole or a part cut off without a cap leaves a loop of them. Returns each open edge as its two end points.
 */
export function openEdges({ P, I }, grid = 1e-4) {
  const ids = new Map();
  const W = new Uint32Array(P.length / 3);
  for (let i = 0; i < W.length; i++) {
    const k = `${Math.round(P[i * 3] / grid)},${Math.round(P[i * 3 + 1] / grid)},${Math.round(P[i * 3 + 2] / grid)}`;
    let id = ids.get(k);
    if (id === undefined) { id = ids.size; ids.set(k, id); }
    W[i] = id;
  }
  const n = ids.size;
  const edges = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]];
    const w = v.map((i) => W[i]);
    if (w[0] === w[1] || w[1] === w[2] || w[0] === w[2]) continue;
    for (let k = 0; k < 3; k++) {
      const p = w[k], r = w[(k + 1) % 3];
      const key = p < r ? p * n + r : r * n + p;
      const e = edges.get(key);
      if (e) e.count++;
      else edges.set(key, { count: 1, a: v[k], b: v[(k + 1) % 3] });
    }
  }
  const open = [];
  for (const e of edges.values()) if (e.count === 1) open.push([[P[e.a * 3], P[e.a * 3 + 1], P[e.a * 3 + 2]], [P[e.b * 3], P[e.b * 3 + 1], P[e.b * 3 + 2]]]);
  return open;
}
