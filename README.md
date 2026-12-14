# fuad24k.com

Al Fuad's personal site as a cinematic scroll story: an SR-71 leads a five-ship formation (F-22 on each side,
F-35 outboard) over generated mountain terrain. Copy, code and finish are our own. Every claim on the page comes from
tigotek.net or the earlier fuad24k.com (sources listed at the top of `src/content.ts`).

## Run

```
npm install
npm run dev        # http://127.0.0.1:5180
npm run build      # typecheck + production build into dist/
```

## The jets

`public/models/sr71.glb`, `f22.glb`, `f35.glb`: CC BY 4.0 printable models from Thingiverse, credited on
`/credits.html`. Rebuilt for the web with the scripts in `tools/`:

1. `node tools/stl-merge.mjs` joins split parts (the F-35 comes in two halves).
2. `node tools/stl2glb.mjs in.stl out.glb [--keep N] [--cut axis:lt|gt:value]` welds the mesh, drops loose parts
   and print stands, and writes a GLB.
3. `npx gltf-transform simplify` (SR-71 only), then
   `npx gltf-transform optimize in.glb public/models/<name>.glb --compress meshopt --simplify false`.
4. `fix` in `src/jets.ts` turns each file so the nose points to -Z and the top to +Y.

The paint is laid on in code (`src/detail.ts`): panel seams, canopy tint and a decal sheet drawn from each jet's own
outline (wing walkways, Tigotek tail codes, stencils). No national or maker insignia.

## Layout

- `src/pose.ts` the choreography: one Pose per key, per chapter, blended by scroll
- `src/scene.ts` three.js stage: jets, afterburners, clouds, network grid, stills for cards
- `src/terrain.ts` the ground and sky, generated on the GPU; the jets fly by sliding it along their heading
- `src/detail.ts` the airframe finish
- `src/heat.ts` heat haze behind the engines (screen pass)
- `src/main.ts` scroll engine (Lenis), overlays, callouts, ground marks, telemetry, boot
- `src/globe.ts` the 13-country globe (Natural Earth land, public domain)
- `src/content.ts` every line of copy and where it came from
