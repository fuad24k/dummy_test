// Merge STL files into one binary STL, each with an optional transform.
//   node tools/stl-merge.mjs out.stl a.stl b.stl:rx180 c.stl:ry180:t0,0,-5
// Transforms (applied left to right): rx180, ry180, rz180, tX,Y,Z (translate).
import fs from "node:fs";

const [out, ...ins] = process.argv.slice(2);
function read(p) {
  const buf = fs.readFileSync(p);
  const ascii = buf.slice(0, 5).toString() === "solid" && buf.toString("utf8", 0, 2000).includes("facet");
  const v = [];
  if (ascii) { const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g; const s = buf.toString("utf8"); let m; while ((m = re.exec(s))) v.push(+m[1], +m[2], +m[3]); }
  else { const n = buf.readUInt32LE(80); for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) v.push(buf.readFloatLE(84 + i * 50 + 12 + k * 4)); }
  return v;
}
const all = [];
for (const spec of ins) {
  const [p, ...ops] = spec.split(":");
  const v = read(p);
  for (let i = 0; i < v.length; i += 3) {
    let [x, y, z] = [v[i], v[i + 1], v[i + 2]];
    for (const op of ops) {
      if (op === "rx180") { y = -y; z = -z; }
      else if (op === "ry180") { x = -x; z = -z; }
      else if (op === "rz180") { x = -x; y = -y; }
      else if (op[0] === "t") { const [a, b, c] = op.slice(1).split(",").map(Number); x += a; y += b; z += c; }
    }
    all.push(x, y, z);
  }
}
const n = all.length / 9;
const b = Buffer.alloc(84 + n * 50);
b.writeUInt32LE(n, 80);
for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) b.writeFloatLE(all[i * 9 + k], 84 + i * 50 + 12 + k * 4);
fs.writeFileSync(out, b);
console.log(`wrote ${out}: ${n} tris`);
