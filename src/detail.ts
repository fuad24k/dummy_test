import * as THREE from "three";

/**
 * Surface detail for the jets. The source models are bare printable meshes, so the detail is laid on in the shader,
 * in each jet's own frame (metres; nose toward -z, top toward +y):
 *  - panel seams on a staggered grid, with a slight tone and gloss change from panel to panel;
 *  - a dark tinted canopy;
 *  - a top-view decal sheet drawn from the jet's real outline: wing walkway lines, the Tigotek tail code,
 *    small stencils and a yellow accent, like the markings on a working airframe.
 */

export type Canopy = { z: number; len: number; half: number; y: number; tint: [number, number, number] };

export type DetailOpts = {
  /** mesh local space to jet frame, in metres */
  toLocal: THREE.Matrix4;
  canopy?: Canopy;
  decal: { tex: THREE.Texture; box: THREE.Vector4 } | null;
  seam: [number, number];
};

export function applyDetail(mat: THREE.MeshPhysicalMaterial, o: DetailOpts) {
  const c = o.canopy;
  const uniforms = {
    uToLocal: { value: o.toLocal },
    uCanopy: { value: c ? new THREE.Vector4(c.z, c.len, c.half, c.y) : new THREE.Vector4(0, 0, 0, 999) },
    uCanopyTint: { value: new THREE.Vector3(...(c?.tint ?? [0.02, 0.02, 0.02])) },
    uDecal: { value: o.decal?.tex ?? null },
    uDecalBox: { value: o.decal?.box ?? new THREE.Vector4(0, 0, 1, 1) },
    uHasDecal: { value: o.decal ? 1 : 0 },
    uSeam: { value: new THREE.Vector2(...o.seam) },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform mat4 uToLocal; varying vec3 vL; varying vec3 vLN;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvL = (uToLocal * vec4(position, 1.0)).xyz; vLN = normalize(mat3(uToLocal) * objectNormal);"
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        varying vec3 vL; varying vec3 vLN;
        uniform vec4 uCanopy; uniform vec3 uCanopyTint; uniform sampler2D uDecal; uniform vec4 uDecalBox; uniform float uHasDecal; uniform vec2 uSeam;
        float dh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        // 1 on a seam, 0 between; fades out before it aliases
        float seamLine(float x, float w){
          float fw = fwidth(x);
          float d = min(fract(x), 1.0 - fract(x));
          return (1.0 - smoothstep(w, w + fw * 1.2, d)) * (1.0 - smoothstep(0.06, 0.22, fw));
        }`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        /* glsl */ `#include <metalnessmap_fragment>
        {
          vec3 an = abs(vLN);
          vec2 q = an.y >= max(an.x, an.z) ? vL.xz : (an.x >= an.z ? vL.zy : vL.xy);
          // staggered panels: rows along the length, columns across, each row shifted
          float u = q.y / uSeam.y;
          float row = floor(u);
          float v = q.x / uSeam.x + dh(vec2(row, 3.0)) * 0.8;
          float col = floor(v);
          float line = max(seamLine(u, 0.008), seamLine(v, 0.011));
          float tone = dh(vec2(row, col));
          diffuseColor.rgb *= (0.95 + 0.09 * tone) * (1.0 - 0.38 * line);
          roughnessFactor = clamp(roughnessFactor + (tone - 0.5) * 0.14 + line * 0.25, 0.04, 1.0);

          // decal sheet, projected from above onto the upper surfaces
          if (uHasDecal > 0.5 && vLN.y > 0.3) {
            vec2 duv = vec2((vL.x - uDecalBox.x) / uDecalBox.z, 1.0 - (vL.z - uDecalBox.y) / uDecalBox.w);
            vec4 dc = texture2D(uDecal, duv);
            diffuseColor.rgb = mix(diffuseColor.rgb, dc.rgb, dc.a * 0.92);
            roughnessFactor = mix(roughnessFactor, 0.55, dc.a);
          }

          // canopy: an ellipse in plan view, on the upper surface
          vec2 e = vec2(vL.x / max(uCanopy.z, 1e-3), (vL.z - uCanopy.x) / max(uCanopy.y, 1e-3));
          float ce = dot(e, e);
          if (ce < 1.0 && vL.y > uCanopy.w && vLN.y > 0.05) {
            float rim = smoothstep(0.78, 0.92, ce);
            diffuseColor.rgb = mix(uCanopyTint, diffuseColor.rgb * 0.55, rim);
            roughnessFactor = mix(0.05, roughnessFactor, rim);
            metalnessFactor = mix(0.95, metalnessFactor, rim);
          }
        }`
      );
  };
  mat.customProgramCacheKey = () => "jet-detail";
}

/* ------------------------------------------------------------------ */
/*  Decal sheet                                                         */
/* ------------------------------------------------------------------ */

type Tri = [number, number, number, number, number, number];

/**
 * Draws the markings for one airframe from its top outline. `tris` are the upward-facing triangles in the jet frame
 * (x, z pairs). Returns the texture and the plan-view box it covers (minX, minZ, sizeX, sizeZ).
 */
export function makeDecals(tris: Tri[], code: string, accent: boolean, S = 2048, wing: [number, number] = [0.36, 0.86]): { tex: THREE.Texture; box: THREE.Vector4 } {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const t of tris) for (let k = 0; k < 6; k += 2) {
    minX = Math.min(minX, t[k]); maxX = Math.max(maxX, t[k]);
    minZ = Math.min(minZ, t[k + 1]); maxZ = Math.max(maxZ, t[k + 1]);
  }
  const pad = 0.2;
  minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
  const sx = maxX - minX, sz = maxZ - minZ;
  const k = S / Math.max(sx, sz); // pixels per metre
  const W = Math.ceil(sx * k), H = Math.ceil(sz * k);
  const px = (x: number) => (x - minX) * k;
  const pz = (z: number) => (z - minZ) * k;

  // 1. outline mask, rasterised directly at a quarter of the sheet's resolution (a canvas path of a few hundred
  //    thousand triangles takes tens of seconds; this takes a few milliseconds)
  const R = 4;
  const MW = Math.ceil(W / R), MH = Math.ceil(H / R);
  const cov = new Uint8Array(MW * MH);
  const kr = k / R;
  for (const t of tris) {
    const ax = (t[0] - minX) * kr, ay = (t[1] - minZ) * kr;
    const bx = (t[2] - minX) * kr, by = (t[3] - minZ) * kr;
    const cx = (t[4] - minX) * kr, cy = (t[5] - minZ) * kr;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(MW - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(MH - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const qx = x + 0.5, qy = y + 0.5;
        const w0 = ((bx - qx) * (cy - qy) - (by - qy) * (cx - qx)) / area;
        const w1 = ((cx - qx) * (ay - qy) - (cy - qy) * (ax - qx)) / area;
        if (w0 >= -0.02 && w1 >= -0.02 && w0 + w1 <= 1.02) cov[y * MW + x] = 255;
      }
    }
  }
  const mask = document.createElement("canvas");
  mask.width = MW; mask.height = MH;
  const mctx = mask.getContext("2d")!;
  const mimg = mctx.createImageData(MW, MH);
  for (let i = 0; i < cov.length; i++) {
    mimg.data[i * 4] = mimg.data[i * 4 + 1] = mimg.data[i * 4 + 2] = 255;
    mimg.data[i * 4 + 3] = cov[i];
  }
  mctx.putImageData(mimg, 0, 0);
  const inside = (x: number, z: number) => {
    const ix = Math.floor((x - minX) * kr), iz = Math.floor((z - minZ) * kr);
    return ix >= 0 && iz >= 0 && ix < MW && iz < MH && cov[iz * MW + ix] > 0;
  };
  // half-span of the outline at each depth, to find the main wing
  const rows = 160;
  let best = { z: 0, half: 0 };
  for (let i = 0; i < rows; i++) {
    const z = minZ + ((i + 0.5) / rows) * sz;
    let h = 0;
    for (let x = 0; x <= maxX; x += sx / 400) if (inside(x, z)) h = x;
    if (h > best.half) best = { z, half: h };
  }
  // wing chord at the middle of the marking band: where the outline is solid along z
  const bandMid = best.half * (wing[0] + wing[1]) / 2;
  let c0 = best.z, c1 = best.z;
  while (c0 - 0.05 > minZ && inside(bandMid, c0 - 0.05)) c0 -= 0.05;
  while (c1 + 0.05 < maxZ && inside(bandMid, c1 + 0.05)) c1 += 0.05;
  const chord = Math.max(c1 - c0, 1);
  const midZ = (c0 + c1) / 2;
  const bandW = best.half * (wing[1] - wing[0]);

  // 2. markings, clipped to the outline
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  const paint = "rgba(214,218,222,0.9)";
  g.save();
  g.lineJoin = "round";
  g.strokeStyle = paint;
  g.fillStyle = paint;

  // walkway boxes on both wings
  g.lineWidth = Math.max(2, 0.05 * k);
  for (const sgn of [-1, 1]) {
    const x0 = sgn * best.half * wing[0], x1 = sgn * best.half * wing[1];
    g.strokeRect(px(Math.min(x0, x1)), pz(c0 + chord * 0.14), Math.abs(x1 - x0) * k, chord * 0.66 * k);
    g.beginPath();
    g.moveTo(px(x0), pz(c0 + chord * 0.3));
    g.lineTo(px(x0 + sgn * bandW * 0.22), pz(c0 + chord * 0.3));
    g.stroke();
  }

  // tail code on the left wing, sized to fit inside the box
  g.save();
  g.translate(px(-bandMid), pz(midZ));
  const along = chord * 0.62, across = bandW * 0.8; // room in metres, along z and along x
  const rotate = along > across * 1.3; // a long narrow band reads better turned along the chord
  if (rotate) g.rotate(-Math.PI / 2);
  const room = rotate ? along : across, tall = rotate ? across : along;
  g.font = `600 100px "Geist Mono Variable", ui-monospace, monospace`;
  const size = Math.min((100 * room * k) / g.measureText(code).width, tall * 0.55 * k);
  g.font = `600 ${size}px "Geist Mono Variable", ui-monospace, monospace`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(code, 0, 0);
  g.restore();

  // stencils: small type and hatching on the right wing and the spine
  g.font = `500 ${Math.max(10, 0.16 * k)}px "Geist Mono Variable", ui-monospace, monospace`;
  g.textAlign = "center";
  g.fillText("TIGOTEK", px(bandMid), pz(midZ - chord * 0.08));
  g.fillText("NO STEP", px(bandMid), pz(midZ + chord * 0.12));
  const hx = px(best.half * wing[1] - 0.8), hz = pz(c0 + chord * 0.2);
  for (let i = 0; i < 5; i++) g.fillRect(hx + i * 0.12 * k, hz, 0.05 * k, 0.32 * k);

  // spine access panels: thin outlined rectangles down the centreline
  g.lineWidth = Math.max(1.5, 0.03 * k);
  const len = sz;
  for (const f of [0.38, 0.52, 0.64]) {
    const z = minZ + len * f;
    if (inside(0, z)) g.strokeRect(px(-0.28), pz(z), 0.56 * k, 0.9 * k);
  }

  // yellow accent ahead of the canopy, like a warning band
  if (accent) {
    g.fillStyle = "rgba(226,190,60,0.95)";
    const zA = minZ + len * 0.2;
    g.fillRect(px(-0.18), pz(zA), 0.36 * k, 0.08 * k);
    g.fillRect(px(-0.18), pz(zA + 0.14), 0.36 * k, 0.04 * k);
  }
  g.restore();

  // clip to the outline, pulled in a little so paint never touches an edge
  g.globalCompositeOperation = "destination-in";
  g.filter = `blur(${Math.max(1, 0.04 * k)}px)`;
  g.imageSmoothingEnabled = true;
  g.drawImage(mask, 0, 0, W, H);
  g.filter = "none";
  g.globalCompositeOperation = "source-over";

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return { tex, box: new THREE.Vector4(minX, minZ, sx, sz) };
}
