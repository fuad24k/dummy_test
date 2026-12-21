// Rebuild the web models from the printable sources, with every fix recorded here so it can be repeated.
//   node tools/build-models.mjs [f35] [f22]        (no names: both)
// Sources are the STL files in raw-models/ (kept out of git); results go to public/models/*.glb.
// The SR-71 is not rebuilt here: its mesh is sound and public/models/sr71.glb stays as it is.
//
// F-35: the kit comes as a front half and a rear half, each centred on its own print bed. Joined as they lie, the
//   rear half sits 6.71 units (0.66 m at full scale) below the front, so the back strip of each wing hangs under
//   the rest of it: the "cut wing". The offset below is measured from the two cut faces (the same outline on both
//   halves); with it they meet within 0.08 units on average.
// F-22: the model stands on its landing gear on a display base. The gear is sliced off flush, just under the flat
//   belly (z 12.25 in the source), and each opening is capped, so the jet flies clean with a closed underside.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const raw = path.join(root, "raw-models");
const work = path.join(root, "out", "tmp", "models");
const out = path.join(root, "public", "models");
fs.mkdirSync(work, { recursive: true });

/** Rear half: turned to face aft (ry180), then lifted so its cut face meets the front half's. */
const F35_REAR = "ry180:t6.7107,0,0";
/** Just under the F-22's belly: everything below is landing gear and the display base. */
const F22_SLICE = "z:lt:12.1";

function run(cmd, args) {
  console.log(`\n$ ${cmd} ${args.map((a) => path.relative(root, a) || a).join(" ")}`);
  const r = spawnSync(cmd, args, { cwd: root, stdio: "inherit" });
  if (r.status !== 0) throw new Error(`${cmd} failed with status ${r.status}`);
}
const node = process.execPath;
const tool = (name) => path.join(root, "tools", name);
const gltf = path.join(root, "node_modules", ".bin", "gltf-transform");
const pack = (from, name) => run(gltf, ["optimize", from, path.join(out, `${name}.glb`), "--compress", "meshopt", "--simplify", "false"]);

const want = process.argv.slice(2);
const all = want.length === 0;

if (all || want.includes("f35")) {
  const joined = path.join(work, "f35-joined.stl");
  run(node, [tool("stl-merge.mjs"), joined, path.join(raw, "f35-front.stl"), `${path.join(raw, "f35-rear.stl")}:${F35_REAR}`]);
  run(node, [tool("stl2glb.mjs"), joined, path.join(work, "f35.glb"), "--keep", "3"]);
  pack(path.join(work, "f35.glb"), "f35");
}
if (all || want.includes("f22")) {
  run(node, [tool("stl2glb.mjs"), path.join(raw, "F22.stl"), path.join(work, "f22.glb"), "--slice", F22_SLICE]);
  pack(path.join(work, "f22.glb"), "f22");
}
for (const name of ["sr71", "f22", "f35"]) {
  const f = path.join(out, `${name}.glb`);
  console.log(`${name}.glb  ${(fs.statSync(f).size / 1024).toFixed(0)} KB`);
}
