import * as THREE from "three";
import type { Livery, P2 } from "./livery";

/**
 * Surface detail for the jets. The source models are bare printable meshes, so the detail is laid on in the shader,
 * in each jet's own frame (metres; nose toward -z, top toward +y):
 *  - a structure sheet drawn per airframe from its livery table: panel lines, control surfaces, doors, the
 *    cockpit's glass panes and the tinted edge panels, projected from above onto the upper and lower skin;
 *  - a faint generic panel grid on every other surface, weathering streaks, and lines that catch the light like
 *    real engraved seams;
 *  - a paint sheet: wing walkways, the Tigotek tail code, the lead's number, small stencils;
 *  - the same code on the outer face of each fin;
 *  - engine exits in heat-stained metal with a sooted duct that glows from within, and dark intakes.
 */

/** paintUnder and structUnder: the underside's own sheets, where the airframe has them (else null) */
export type Sheets = { paint: THREE.Texture; struct: THREE.Texture; box: THREE.Vector4; paintUnder: THREE.Texture | null; structUnder: THREE.Texture | null };

export type NozzleOpts = {
  /** engine axes in the jet frame: x, y */
  axes: [number, number][];
  /** z of the lip */
  z: number;
  /** the duct's half width and half height */
  r: [number, number];
  /** how far the duct's own wall reaches from the axis, in duct half sizes (it flares toward the lip) */
  wall: number;
  /** the outer shell's half width and half height: at the lip, and at the forward end of the petals */
  out: [number, number, number, number];
  /** how far the petals run forward of the lip, and how deep the open duct is */
  petal: number;
  depth: number;
  /** a flat, two-dimensional nozzle (the F-22's) instead of a round one */
  flat: boolean;
  /** number of petals around a round nozzle */
  petals: number;
};

/**
 * The mouth of the right intake, seen from the front: its centre (x, y) and size, and the stations of its lip and
 * of its back wall. A box may lean: `shear` is how far its centre moves outboard per metre of height.
 */
export type IntakeOpts =
  | { kind: "box"; c: [number, number]; half: [number, number]; shear: number; z: [number, number] }
  | { kind: "ring"; c: [number, number]; r: number; z: [number, number] };

export type DetailOpts = {
  /** mesh local space to jet frame, in metres */
  toLocal: THREE.Matrix4;
  sheets: Sheets | null;
  seam: [number, number];
  /** cockpit glass, linear rgb */
  tint: [number, number, number];
  nozzle: NozzleOpts;
  intake: IntakeOpts | null;
  /** the marking on the outer face of each fin: texture, and its box in the side view (z0, y0, size z, size y) */
  fin: { tex: THREE.Texture; box: THREE.Vector4 } | null;
};

/** uBurn: the fire in the engines. uGlare (0..1): how far the shine is held under a soft ceiling; on for the lead
 *  while it rolls close to the camera, where a mirror-flat panel would throw the whole sun into the lens. */
export type DetailUniforms = { uBurn: { value: number }; uGlare: { value: number } };

export function applyDetail(mat: THREE.MeshPhysicalMaterial, o: DetailOpts): DetailUniforms {
  const n = o.nozzle;
  const it = o.intake;
  const uniforms = {
    uToLocal: { value: o.toLocal },
    uCanopyTint: { value: new THREE.Vector3(...o.tint) },
    uDecal: { value: o.sheets?.paint ?? null },
    uStruct: { value: o.sheets?.struct ?? null },
    uDecalBox: { value: o.sheets?.box ?? new THREE.Vector4(0, 0, 1, 1) },
    uHasDecal: { value: o.sheets ? 1 : 0 },
    uDecalUnder: { value: o.sheets?.paintUnder ?? null },
    uStructUnder: { value: o.sheets?.structUnder ?? null },
    uHasUnder: { value: o.sheets?.paintUnder && o.sheets.structUnder ? 1 : 0 },
    uSeam: { value: new THREE.Vector2(...o.seam) },
    uNoz: { value: [0, 1].map((i) => new THREE.Vector2(...(n.axes[i] ?? [0, 0]))) },
    uNozN: { value: Math.min(n.axes.length, 2) },
    uNozZ: { value: n.z },
    uNozR: { value: new THREE.Vector2(...n.r) },
    uNozWall: { value: n.wall },
    uNozOut: { value: new THREE.Vector4(...n.out) },
    uNozLen: { value: new THREE.Vector2(n.petal, n.depth) },
    uNozKind: { value: n.flat ? 1 : 0 },
    uNozPetals: { value: n.petals },
    uIntake: { value: it ? (it.kind === "box" ? new THREE.Vector4(it.c[0], it.c[1], it.half[0], it.half[1]) : new THREE.Vector4(it.c[0], it.c[1], it.r, it.r)) : new THREE.Vector4() },
    uIntakeZ: { value: new THREE.Vector2(...(it?.z ?? [0, 1])) },
    uIntakeKind: { value: it ? (it.kind === "box" ? 1 : 2) : 0 },
    uIntakeShear: { value: it && it.kind === "box" ? it.shear : 0 },
    uFinTex: { value: o.fin?.tex ?? null },
    uFin: { value: o.fin?.box ?? new THREE.Vector4(0, 0, 1, 1) },
    uHasFin: { value: o.fin ? 1 : 0 },
    uBurn: { value: 0 },
    uGlare: { value: 0 },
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
        uniform vec3 uCanopyTint; uniform sampler2D uDecal; uniform sampler2D uStruct; uniform vec4 uDecalBox; uniform float uHasDecal; uniform vec2 uSeam;
        uniform sampler2D uDecalUnder; uniform sampler2D uStructUnder; uniform float uHasUnder;
        uniform vec2 uNoz[2]; uniform int uNozN; uniform float uNozZ; uniform vec2 uNozR; uniform float uNozWall; uniform vec4 uNozOut; uniform vec2 uNozLen; uniform float uNozKind; uniform float uNozPetals;
        uniform vec4 uIntake; uniform vec2 uIntakeZ; uniform float uIntakeKind; uniform float uIntakeShear;
        uniform sampler2D uFinTex; uniform vec4 uFin; uniform float uHasFin;
        uniform float uBurn; uniform float uGlare;
        // a soft ceiling on a light term's brightness: unchanged under the knee, then easing toward knee + room
        vec3 jetCap(vec3 c, float k){
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), knee = 0.22, room = 0.3;
          return l > knee ? c * mix(1.0, (knee + (l - knee) / (1.0 + (l - knee) / room)) / l, k) : c;
        }
        float jetLine = 0.0;      // how strongly this pixel is a seam: darkens the paint and tilts the normal
        float jetCoat = 1.0;      // lacquer left on this pixel (none on soot)
        vec3 jetGlow = vec3(0.0); // light from inside the engine
        float dh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float dvn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(dh(i), dh(i + vec2(1, 0)), u.x), mix(dh(i + vec2(0, 1)), dh(i + vec2(1, 1)), u.x), u.y); }
        // 1 on a seam, 0 between; fades out before it aliases. fw is the width of one pixel in units of x.
        float seamLineW(float x, float w, float fw){
          float d = min(fract(x), 1.0 - fract(x));
          return (1.0 - smoothstep(w, w + fw * 1.2, d)) * (1.0 - smoothstep(0.06, 0.22, fw));
        }
        float seamLine(float x, float w){ return seamLineW(x, w, fwidth(x)); }`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        /* glsl */ `#include <metalnessmap_fragment>
        {
          vec3 an = abs(vLN);
          vec2 q = an.y >= max(an.x, an.z) ? vL.xz : (an.x >= an.z ? vL.zy : vL.xy);
          // generic staggered panels: rows along the length, columns across, each row shifted
          float u = q.y / uSeam.y;
          float row = floor(u);
          float v = q.x / uSeam.x + dh(vec2(row, 3.0)) * 0.8;
          float col = floor(v);
          float grid = max(seamLine(u, 0.008), seamLine(v, 0.011));
          float tone = dh(vec2(row, col));

          // the airframe's own structure sheet rules every surface that faces up or down; anything steeper than
          // about 45 degrees (fuselage sides, canted fins) keeps the generic panels, so nothing smears down a fin
          float plan = smoothstep(0.45, 0.7, an.y) * uHasDecal;
          vec2 duv = vec2((vL.x - uDecalBox.x) / uDecalBox.z, 1.0 - (vL.z - uDecalBox.y) / uDecalBox.w);
          // underneath, the underside's own sheet where the airframe has one: its doors and panels, no glass
          float below = step(vLN.y, 0.0) * uHasUnder;
          vec3 sm = mix(texture2D(uStruct, duv).rgb, texture2D(uStructUnder, duv).rgb, below) * uHasDecal;
          jetLine = max(grid * (1.0 - 0.65 * plan), sm.r * plan);
          // weather: faint streaks along the airflow
          float streak = dvn(vec2(q.x * 6.0, q.y * 0.5)) - 0.5;
          diffuseColor.rgb *= (0.95 + 0.09 * tone + 0.07 * streak) * (1.0 - 0.5 * jetLine) * (1.0 - 0.3 * sm.b * plan);
          roughnessFactor = clamp(roughnessFactor + (tone - 0.5) * 0.14 + streak * 0.1 + jetLine * 0.25 + sm.b * plan * 0.08, 0.04, 1.0);

          // paint sheets, projected from above onto the upper surfaces and from below onto the lower ones
          vec4 dc = texture2D(uDecal, duv) * uHasDecal * smoothstep(0.45, 0.6, vLN.y)
            + texture2D(uDecalUnder, duv) * uHasDecal * uHasUnder * smoothstep(0.45, 0.6, -vLN.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, dc.rgb, dc.a * 0.92);
          roughnessFactor = mix(roughnessFactor, 0.55, dc.a);
          // near-black paint is the big number's steel black: polished metal, not flat paint
          float steel = dc.a * (1.0 - smoothstep(0.05, 0.12, max(dc.r, max(dc.g, dc.b))));
          roughnessFactor = mix(roughnessFactor, 0.17, steel);
          metalnessFactor = mix(metalnessFactor, 0.85, steel);

          // the code on the outer face of each fin, readable from its own side
          vec2 fuv = vec2((vL.z - uFin.x) / uFin.z, (vL.y - uFin.y) / uFin.w);
          if (vLN.x > 0.0) fuv.x = 1.0 - fuv.x;
          vec4 fc = texture2D(uFinTex, fuv) * uHasFin * step(0.5, an.x) * step(0.0, vLN.x * vL.x)
            * step(0.0, fuv.x) * step(fuv.x, 1.0) * step(0.0, fuv.y) * step(fuv.y, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, fc.rgb, fc.a * 0.92);
          roughnessFactor = mix(roughnessFactor, 0.55, fc.a);

          // cockpit glass: the panes of the structure sheet, on whatever faces up under them
          float glass = smoothstep(0.4, 0.6, sm.g) * step(0.05, vLN.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, uCanopyTint, glass);
          roughnessFactor = mix(roughnessFactor, 0.05, glass);
          metalnessFactor = mix(metalnessFactor, 0.95, glass);

          // engine exits: heat-stained petals outside, soot and fire inside
          // (no branches here: the seams need screen derivatives, which are only defined in straight-line code)
          // Which side of the nozzle a surface belongs to is read from the face itself, not from the smoothed
          // normal: at a lip the smoothing bends the outer skin's normal aft, and the fire would spill around the
          // edge onto the outside of the aircraft.
          vec3 fG = cross(dFdx(vL), dFdy(vL));
          vec3 fN = fG * inversesqrt(max(dot(fG, fG), 1e-24)) * (gl_FrontFacing ? 1.0 : -1.0);
          for (int i = 0; i < 2; i++) {
            vec2 d = vL.xy - uNoz[i];
            float fwd = uNozZ - vL.z;                         // metres forward of the lip
            float near = float(i < uNozN) * step(-0.1, fwd) * step(fwd, max(uNozLen.x, uNozLen.y) + 0.15);
            float t = clamp(fwd / uNozLen.x, 0.0, 1.0);
            vec2 ro = mix(uNozOut.xy, uNozOut.zw, t);
            float rhoOut = uNozKind > 0.5 ? max(abs(d.x) / ro.x, abs(d.y) / ro.y) : length(d / ro);
            float rhoIn = uNozKind > 0.5 ? max(abs(d.x) / uNozR.x, abs(d.y) / uNozR.y) : length(d / uNozR);
            float outward = dot(fN.xy, normalize(d + 1e-5)); // above 0 on the outer shell, below 0 on the duct wall
            // the angle around the axis, taken twice so that one of the two is always clear of its own jump
            float a1 = atan(d.y, d.x), a2 = atan(-d.y, -d.x);
            float turn = uNozPetals / 6.2832;
            // inside: the duct's own wall (facing the axis, out to where its flare ends) and the back wall and lip
            // (facing aft). Whatever else faces the engine from outside, a fin root, a fairing or a tail boom,
            // lies beyond the wall's reach and is not the duct: it takes neither soot nor fire.
            float inside = near * step(-0.03, fwd) * step(fwd, uNozLen.y + 0.12)
              * max(step(outward, -0.25) * step(rhoIn, uNozWall), step(0.5, fN.z) * step(rhoIn, min(uNozWall, 1.15)));
            float shell = near * (1.0 - smoothstep(1.03, 1.12, rhoOut)) * step(fwd, uNozLen.x) * step(0.35, outward) * (1.0 - inside);
            float pet = uNozKind > 0.5 ? seamLine(d.x / 0.21, 0.05) : seamLineW(a1 * turn, 0.035, min(fwidth(a1), fwidth(a2)) * turn);
            float band = seamLine(fwd / (uNozLen.x * 0.5) + 0.5, 0.03);
            // soot at the lip, then straw, then the blue of heated metal, fading back into the paint
            vec3 burnt = mix(vec3(0.035), mix(vec3(0.22, 0.16, 0.10), vec3(0.10, 0.095, 0.14), smoothstep(0.15, 0.6, t)), smoothstep(0.0, 0.14, t));
            float k = shell * (1.0 - smoothstep(0.72, 1.0, t));
            diffuseColor.rgb = mix(diffuseColor.rgb, burnt * (1.0 - 0.5 * max(pet, band)), k);
            metalnessFactor = mix(metalnessFactor, 0.9, k);
            roughnessFactor = mix(roughnessFactor, 0.38 + 0.2 * pet, k);
            jetLine = max(jetLine, max(pet, band) * k);

            float deep = clamp(fwd / uNozLen.y, 0.0, 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), inside);
            roughnessFactor = mix(roughnessFactor, 0.9, inside);
            metalnessFactor = mix(metalnessFactor, 0.2, inside);
            jetCoat = min(jetCoat, 1.0 - inside);
            // the fire inside: brightest on the back wall, with the rings and spokes of a flame holder
            float wall = step(0.5, fN.z) * (1.0 - uNozKind);
            float holder = mix(1.0, (0.8 + 0.2 * cos(rhoIn * 9.5)) * (0.9 + 0.1 * cos(a1 * 12.0)), wall);
            // kept below the level at which the picture blooms: seen from behind an engine is a disc of fire with
            // its flame holder showing, not a white lamp
            vec3 fire = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.30, 0.05), deep * deep);
            // the fire lights the duct proper; the flare of the lip only catches a little of it
            float core = 1.0 - 0.85 * smoothstep(1.05, 1.35, rhoIn);
            jetGlow += fire * inside * core * uBurn * (0.18 + 0.85 * deep * deep) * holder;
          }

          // intakes: no light comes back out of an inlet. Darkens what faces into the duct, and its back wall.
          {
            vec2 di = vec2(abs(vL.x), vL.y) - uIntake.xy;
            di.x -= uIntakeShear * di.y;                         // a leaning mouth, straightened
            float zin = vL.z - uIntakeZ.x;                       // metres behind the lip
            float within = uIntakeKind < 1.5 ? step(abs(di.x), uIntake.z) * step(abs(di.y), uIntake.w) : step(length(di), uIntake.z * 1.06);
            float inward = -dot(vLN.xy * vec2(sign(vL.x), 1.0), normalize(di + 1e-5));
            float dark = step(0.5, uIntakeKind) * step(-0.03, zin) * step(vL.z, uIntakeZ.y + 0.08) * within
              * max(step(0.2, inward) * smoothstep(0.0, 0.3, zin), step(vLN.z, -0.6));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.008), dark * 0.96);
            roughnessFactor = mix(roughnessFactor, 0.95, dark);
            metalnessFactor = mix(metalnessFactor, 0.0, dark);
            jetCoat = min(jetCoat, 1.0 - dark);
          }
        }`
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
        {
          // engraved seams: a groove a few millimetres deep tilts the normal across each line
          vec2 dH = vec2(dFdx(jetLine), dFdy(jetLine)) * -0.0016;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1) * faceDirection;
          normal = normalize(abs(det) * normal - sign(det) * (dH.x * r1 + dH.y * r2));
        }`
      )
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += jetGlow;")
      .replace(
        "#include <lights_fragment_end>",
        /* glsl */ `#include <lights_fragment_end>
        if (uGlare > 0.0) {
          reflectedLight.directSpecular = jetCap(reflectedLight.directSpecular, uGlare);
          reflectedLight.indirectSpecular = jetCap(reflectedLight.indirectSpecular, uGlare);
          #ifdef USE_CLEARCOAT
          clearcoatSpecularDirect = jetCap(clearcoatSpecularDirect, uGlare);
          clearcoatSpecularIndirect = jetCap(clearcoatSpecularIndirect, uGlare);
          #endif
        }`
      )
      .replace(
        "#include <lights_physical_fragment>",
        "#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= jetCoat;\n#endif"
      );
  };
  mat.customProgramCacheKey = () => "jet-detail-7";
  return uniforms;
}

/* ------------------------------------------------------------------ */
/*  Stencil numerals                                                    */
/* ------------------------------------------------------------------ */

/**
 * Block numerals in the manner of military airframe stencils: straight strokes, cut corners, and the bridges a
 * real stencil needs to hold together. Each digit is a centre-line path on a 1 x 1.5 box (y down), drawn with a
 * square pen; `cuts` are the bridges, as short lines across the strokes.
 */
const DIGITS: Record<string, { paths: P2[][]; cuts: P2[][] }> = (() => {
  const s = 0.24, h = s / 2, c = 0.17; // pen width, half pen, corner cut
  const L = h, R = 1 - h, T = h, B = 1.5 - h, M = 0.75;
  const bridge = (x: number, y: number): P2[] => [[x, y - s], [x, y + s]];
  const side = (x: number, y: number): P2[] => [[x - s, y], [x + s, y]];
  return {
    "0": { paths: [[[L + c, T], [R - c, T], [R, T + c], [R, B - c], [R - c, B], [L + c, B], [L, B - c], [L, T + c], [L + c, T], [R - c, T]]], cuts: [bridge(0.5, T), bridge(0.5, B)] },
    "1": { paths: [[[0.28, T + 0.2], [0.5, T], [0.5, 1.5]], [[0.2, B], [0.8, B]]], cuts: [side(0.5, 0.82)] },
    "2": { paths: [[[L, 0.4], [L, T + c], [L + c, T], [R - c, T], [R, T + c], [R, M - c], [R - c, M], [L + c, M], [L, M + c], [L, B], [1, B]]], cuts: [bridge(0.5, T), bridge(0.5, M), bridge(0.5, B)] },
    "3": { paths: [[[L, 0.34], [L, T + c], [L + c, T], [R - c, T], [R, T + c], [R, M - c], [R - c, M], [R, M + c], [R, B - c], [R - c, B], [L + c, B], [L, B - c], [L, 1.16]], [[0.4, M], [R - c, M]]], cuts: [bridge(0.5, T), bridge(0.5, B)] },
    "4": { paths: [[[L, 0], [L, 0.98], [1, 0.98]], [[0.72, 0], [0.72, 1.5]]], cuts: [bridge(0.42, 0.98), side(0.72, 0.62)] },
    "5": { paths: [[[1, T], [L, T], [L, M], [R - c, M], [R, M + c], [R, B - c], [R - c, B], [L + c, B], [L, B - c], [L, 1.16]]], cuts: [bridge(0.55, T), bridge(0.5, M), bridge(0.5, B)] },
    "6": { paths: [[[R, 0.34], [R, T + c], [R - c, T], [L + c, T], [L, T + c], [L, B - c], [L + c, B], [R - c, B], [R, B - c], [R, M + c], [R - c, M], [L, M]]], cuts: [bridge(0.5, T), bridge(0.5, B), bridge(0.5, M)] },
    "7": { paths: [[[0, T], [R, T], [R, T + c], [0.42, 1.5]]], cuts: [bridge(0.5, T)] },
    "8": { paths: [[[L + c, T], [R - c, T], [R, T + c], [R, M - c], [R - c, M], [R, M + c], [R, B - c], [R - c, B], [L + c, B], [L, B - c], [L, M + c], [L + c, M], [L, M - c], [L, T + c], [L + c, T], [R - c, T]], [[L + c, M], [R - c, M]]], cuts: [bridge(0.5, T), bridge(0.5, B)] },
    "9": { paths: [[[L, 1.16], [L, B - c], [L + c, B], [R - c, B], [R, B - c], [R, T + c], [R - c, T], [L + c, T], [L, T + c], [L, M - c], [L + c, M], [R, M]]], cuts: [bridge(0.5, T), bridge(0.5, B), bridge(0.5, M)] },
  };
})();

/**
 * Draw a stencil number centred on (0, 0) of the current transform; `height` in the canvas's units. `gap` is the
 * clear space between numerals, in numeral widths. Returns the width drawn.
 */
export function drawStencil(g: CanvasRenderingContext2D, text: string, height: number, paint: string, gap = 0.26): number {
  const u = height / 1.5; // one box unit: a numeral is 1 wide and 1.5 tall
  const width = (text.length + (text.length - 1) * gap) * u;
  // drawn on its own layer, so the bridges cut only the numerals
  const pad = Math.ceil(u * 0.2);
  const layer = document.createElement("canvas");
  layer.width = Math.ceil(width) + pad * 2;
  layer.height = Math.ceil(height) + pad * 2;
  const l = layer.getContext("2d")!;
  l.lineJoin = "miter";
  l.miterLimit = 4;
  l.lineCap = "butt";
  [...text].forEach((ch, i) => {
    const d = DIGITS[ch];
    if (!d) return;
    l.save();
    l.translate(pad + i * (1 + gap) * u, pad);
    l.scale(u, u);
    l.strokeStyle = paint;
    l.lineWidth = 0.24;
    for (const p of d.paths) {
      l.beginPath();
      p.forEach(([x, y], k) => (k ? l.lineTo(x, y) : l.moveTo(x, y)));
      l.stroke();
    }
    l.globalCompositeOperation = "destination-out";
    l.strokeStyle = "#000";
    l.lineWidth = 0.075;
    for (const p of d.cuts) {
      l.beginPath();
      l.moveTo(p[0][0], p[0][1]);
      l.lineTo(p[1][0], p[1][1]);
      l.stroke();
    }
    l.restore();
  });
  g.drawImage(layer, -width / 2 - pad, -height / 2 - pad);
  return width;
}

/* ------------------------------------------------------------------ */
/*  Sheets                                                              */
/* ------------------------------------------------------------------ */

type Tri = [number, number, number, number, number, number];

/**
 * A number painted large on the upper surface in stencil numerals, centred on the spine at station `z`, `height`
 * metres tall, its top toward the nose. `gap` is the clear space between numerals in metres: wide enough, and the
 * numerals sit either side of the fuselage.
 */
export type BigNumber = { text: string; z: number; height: number; gap?: number };

export type SheetOpts = {
  /** the model's key: airframes of the same model share one structure sheet */
  key: string;
  /** tail code, painted in the left wing's walkway */
  code: string;
  number?: BigNumber;
  /** sheet size along its longer side, in pixels */
  size: number;
  livery: Livery;
};

const PAINT = "rgba(214,218,222,0.9)";
/** The large number is shiny steel black (Fuad, round 4): the shader reads paint this dark as polished black metal
 *  under the lacquer, so the numerals catch the light as dark chrome. The fine lettering keeps PAINT. */
const NUMBER_PAINT = "rgba(18,20,24,0.97)";
const FACE = `"Geist Mono Variable", ui-monospace, monospace`;

type Plan = {
  box: THREE.Vector4;
  k: number; W: number; H: number;
  mask: HTMLCanvasElement;
  inside: (x: number, z: number) => boolean;
  struct: THREE.Texture;
  structUnder: THREE.Texture | null;
};
const plans = new Map<string, Plan>();

/** The outline of an airframe seen from above, and its structure sheet. Built once per model. */
function planOf(tris: Tri[], o: SheetOpts): Plan {
  const hit = plans.get(o.key);
  if (hit) return hit;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const t of tris) for (let k = 0; k < 6; k += 2) {
    minX = Math.min(minX, t[k]); maxX = Math.max(maxX, t[k]);
    minZ = Math.min(minZ, t[k + 1]); maxZ = Math.max(maxZ, t[k + 1]);
  }
  const pad = 0.2;
  minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
  const sx = maxX - minX, sz = maxZ - minZ;
  const k = o.size / Math.max(sx, sz); // pixels per metre
  const W = Math.ceil(sx * k), H = Math.ceil(sz * k);

  // outline mask, rasterised directly at a quarter of the sheet's resolution (a canvas path of a few hundred
  // thousand triangles takes tens of seconds; this takes a few milliseconds)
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

  const lv = o.livery;
  /** A structure sheet: the top's, or the underside's (`under`) where the airframe has one of its own (the lead
   *  rolls close past the camera and shows it). Three independent channels, added with the "lighter" blend:
   *  red = seam, green = glass, blue = a shade darker. */
  const sheet = (under: boolean): THREE.Texture => {
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d")!;
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);
    const below = under ? lv.under ?? null : null;
    {
      const px = (x: number) => (x - minX) * k;
      const pz = (z: number) => (z - minZ) * k;
      const trace = (pts: P2[], close = false) => {
        g.beginPath();
        pts.forEach(([x, z], i) => (i ? g.lineTo(px(x), pz(z)) : g.moveTo(px(x), pz(z))));
        if (close) g.closePath();
      };
      const flip = (pts: P2[]): P2[] => pts.map(([x, z]) => [-x, z]);
      /** both halves of a mirrored shape; a shape that starts and ends on the centreline becomes one */
      const halves = (pts: P2[]): P2[][] => (pts[0][0] === 0 && pts[pts.length - 1][0] === 0 ? [[...pts, ...flip(pts).reverse()]] : [pts, flip(pts)]);
      /** how far out the planform reaches at station z */
      const edge = (z: number) => {
        for (let x = maxX; x > 0; x -= 0.02) if (inside(x, z)) return x;
        return 0;
      };
      g.globalCompositeOperation = "lighter";
      g.lineJoin = "round";
      g.lineCap = "butt";

      // blue: tinted areas, and the wedges along the edges
      for (const t of lv.tints) for (const poly of halves(t.pts)) {
        g.fillStyle = `rgba(0,0,255,${t.k})`;
        trace(poly, true);
        g.fill();
      }
      const teeth: P2[][] = [];
      for (const s of lv.saws) {
        const n = Math.max(1, Math.round((s.z1 - s.z0) / s.pitch));
        const step = (s.z1 - s.z0) / n;
        for (let i = 0; i < n; i++) {
          const za = s.z0 + i * step, zb = za + step, zm = (za + zb) / 2;
          const ea = edge(za), eb = edge(zb), em = edge(zm);
          if (!ea || !eb || !em) continue;
          teeth.push([[ea + 0.1, za], [eb + 0.1, zb], [em - s.depth, zm]]);
        }
      }
      for (const t of teeth) for (const poly of [t, flip(t)]) {
        g.fillStyle = "rgba(0,0,255,0.55)";
        trace(poly, true);
        g.fill();
      }

      // blue, underneath: corrugated skin, a fine line along the airflow every `pitch` metres
      if (below) {
        g.strokeStyle = "rgba(0,0,255,0.2)";
        g.lineWidth = Math.max(1, 0.03 * k);
        for (const c of below.corr) for (let x = c.x[0]; x <= c.x[1] + 1e-6; x += c.pitch) {
          const [z0, z1] = c.z(x);
          if (z1 <= z0) continue;
          for (const sx of [x, -x]) {
            trace([[sx, z0], [sx, z1]]);
            g.stroke();
          }
        }
      }

      // green: glass, on the top only
      if (!below) {
        g.fillStyle = "rgb(0,255,0)";
        for (const pane of lv.glass) for (const poly of halves(pane)) {
          trace(poly, true);
          g.fill();
        }
        // frames cross the glass as skin: take the green out along them
        g.globalCompositeOperation = "multiply";
        g.strokeStyle = "rgb(255,0,255)";
        g.lineWidth = Math.max(2, 0.07 * k);
        for (const f of lv.frames) {
          trace(f);
          g.stroke();
        }
        g.globalCompositeOperation = "lighter";
      }

      // red: seams
      g.strokeStyle = "rgb(255,0,0)";
      g.lineWidth = Math.max(1.6, 0.04 * k);
      for (const line of lv.lines) for (const part of [line, flip(line)]) {
        trace(part);
        g.stroke();
      }
      for (const line of lv.solo) {
        trace(line);
        g.stroke();
      }
      for (const p of below ? below.panels : lv.panels) for (const poly of halves(p)) {
        trace(poly, true);
        g.stroke();
      }
      if (below) for (const line of below.lines) for (const part of [line, flip(line)]) {
        trace(part);
        g.stroke();
      }
      else for (const pane of lv.glass) for (const poly of halves(pane)) {
        trace(poly, true);
        g.stroke();
      }
      g.strokeStyle = "rgba(255,0,0,0.6)";
      g.lineWidth = Math.max(1.2, 0.02 * k);
      for (const t of teeth) for (const poly of [t, flip(t)]) {
        // the two inner sides of each wedge; its base is the edge itself
        trace([poly[0], poly[2], poly[1]]);
        g.stroke();
      }
      g.globalCompositeOperation = "source-over";
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 8;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    return tex;
  };
  const struct = sheet(false);
  const structUnder = lv.under ? sheet(true) : null;

  const plan: Plan = { box: new THREE.Vector4(minX, minZ, sx, sz), k, W, H, mask, inside, struct, structUnder };
  plans.set(o.key, plan);
  return plan;
}

/**
 * The two sheets of one airframe: its structure (shared by every airframe of the model) and its own paint
 * (walkways, tail code, stencils, number). `tris` are its triangles seen from above, in the jet frame (x, z pairs).
 */
export function makeSheets(tris: Tri[], o: SheetOpts): Sheets {
  const plan = planOf(tris, o);
  const { k, W, H } = plan;
  const minX = plan.box.x, minZ = plan.box.y;
  const px = (x: number) => (x - minX) * k;
  const pz = (z: number) => (z - minZ) * k;
  const walk = o.livery.walk;

  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  g.save();
  g.lineJoin = "miter";
  g.strokeStyle = PAINT;
  g.fillStyle = PAINT;

  // the walkway on each wing: an outline around the skin one may stand on
  g.lineWidth = Math.max(2, 0.038 * k);
  for (const sgn of [-1, 1]) {
    g.beginPath();
    walk.pts.forEach(([x, z], i) => (i ? g.lineTo(px(sgn * x), pz(z)) : g.moveTo(px(sgn * x), pz(z))));
    g.closePath();
    g.stroke();
  }

  // the tail code inside the left one, as large as its room allows
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `600 100px ${FACE}`;
  const size = Math.min((100 * walk.room[0] * k) / g.measureText(o.code).width, walk.room[1] * 0.8 * k);
  g.font = `600 ${size}px ${FACE}`;
  g.fillText(o.code, px(-walk.at[0]), pz(walk.at[1]));

  // a small stencil block inside the right one: a row of hatch marks over two lines of type, set flush left
  g.font = `500 ${Math.max(10, 0.16 * k)}px ${FACE}`;
  g.textAlign = "left";
  const left = px(walk.at[0] - walk.room[0] / 2 + 0.04), top = walk.at[1] - walk.room[1] / 2 + 0.02;
  for (let i = 0; i < 5; i++) g.fillRect(left + i * 0.1 * k, pz(top), 0.04 * k, 0.14 * k);
  g.fillText("TIGOTEK", left, pz(top + 0.28));
  g.fillText("NO STEP", left, pz(top + 0.49));

  // the aircraft's number, large on the upper surface: top of the numerals toward the nose
  if (o.number) {
    const n = o.number;
    const unit = (n.height / 1.5) * k; // one numeral's width, in pixels
    g.save();
    g.translate(px(0), pz(n.z));
    drawStencil(g, n.text, n.height * k, NUMBER_PAINT, n.gap === undefined ? 0.26 : (n.gap * k) / unit);
    g.restore();
  }

  // a yellow warning band across the spine, ahead of the canopy
  if (o.livery.band !== undefined) {
    g.fillStyle = "rgba(226,190,60,0.95)";
    g.fillRect(px(-0.18), pz(o.livery.band), 0.36 * k, 0.08 * k);
    g.fillRect(px(-0.18), pz(o.livery.band + 0.14), 0.36 * k, 0.04 * k);
  }
  g.restore();

  // clip to the outline, pulled in a little so paint never touches an edge
  g.globalCompositeOperation = "destination-in";
  g.filter = `blur(${Math.max(1, 0.04 * k)}px)`;
  g.imageSmoothingEnabled = true;
  g.drawImage(plan.mask, 0, 0, W, H);
  g.filter = "none";
  g.globalCompositeOperation = "source-over";

  const paint = new THREE.CanvasTexture(cv);
  paint.colorSpace = THREE.SRGBColorSpace;
  paint.anisotropy = 8;
  paint.generateMipmaps = true;
  paint.minFilter = THREE.LinearMipmapLinearFilter;
  const paintUnder = o.livery.under ? underPaint(o, plan) : null;
  return { paint, struct: plan.struct, box: plan.box, paintUnder, structUnder: plan.structUnder };
}

/** Red for the edges of the landing gear doors and the warnings beside them, as on a real airframe's underside. */
const WARN = "rgba(176,36,30,0.92)";
/** Fastener heads and antennas: near black, which the shader reads as polished dark metal. */
const IRON = "rgba(22,24,28,0.62)";

/**
 * The underside's paint, read from below (everything is drawn mirrored across the centreline, so that it reads true
 * when the aircraft is inverted): the number as on the top, the gear doors edged in red, a row of fasteners inside
 * every door and panel, blade antennas, and small stencils.
 */
function underPaint(o: SheetOpts, plan: Plan): THREE.Texture {
  const below = o.livery.under!;
  const { k, W, H } = plan;
  const minX = plan.box.x, minZ = plan.box.y;
  const px = (x: number) => (x - minX) * k;
  const pz = (z: number) => (z - minZ) * k;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  /** a panel's box in plan, both halves of it: one box across the spine for a panel that starts on it */
  const boxes = (pts: P2[]): [number, number, number, number][] => {
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    return x0 === 0 ? [[-x1, x1, z0, z1]] : [[x0, x1, z0, z1], [-x1, -x0, z0, z1]];
  };

  // the number, where the top has it
  if (o.number) {
    const n = { ...o.number, ...below.number };
    const unit = (n.height / 1.5) * k;
    g.save();
    g.translate(px(0), pz(n.z));
    g.scale(-1, 1);
    drawStencil(g, n.text, n.height * k, NUMBER_PAINT, n.gap === undefined ? 0.26 : (n.gap * k) / unit);
    g.restore();
  }

  // the gear doors, edged in red just inside their seams
  g.strokeStyle = WARN;
  g.lineWidth = Math.max(1.5, 0.045 * k);
  for (const d of below.gear) for (const [x0, x1, z0, z1] of boxes(d)) g.strokeRect(px(x0 + 0.08), pz(z0 + 0.08), (x1 - x0 - 0.16) * k, (z1 - z0 - 0.16) * k);

  // fasteners: a row of heads all round the inside of each door and panel
  g.fillStyle = IRON;
  const r = Math.max(0.7, 0.016 * k);
  for (const p of below.panels) for (const [x0, x1, z0, z1] of boxes(p)) {
    const a = 0.05, step = 0.13;
    const run = (ax: number, az: number, bx: number, bz: number) => {
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
      for (let i = 0; i < n; i++) {
        g.beginPath();
        g.arc(px(ax + ((bx - ax) * i) / n), pz(az + ((bz - az) * i) / n), r, 0, Math.PI * 2);
        g.fill();
      }
    };
    run(x0 + a, z0 + a, x1 - a, z0 + a);
    run(x1 - a, z0 + a, x1 - a, z1 - a);
    run(x1 - a, z1 - a, x0 + a, z1 - a);
    run(x0 + a, z1 - a, x0 + a, z0 + a);
  }

  // blade antennas: dark slivers along the airflow, with a lit edge
  for (const b of below.blades) for (const x of b.x === 0 ? [0] : [b.x, -b.x]) {
    const w = 0.08, x0 = px(x - w / 2), z0 = pz(b.z - b.len / 2);
    g.fillStyle = "rgba(12,13,16,0.96)";
    g.beginPath();
    g.roundRect(x0, z0, w * k, b.len * k, (w * k) / 2);
    g.fill();
    g.fillStyle = "rgba(205,210,216,0.35)";
    g.fillRect(x0, z0 + 0.1 * k, Math.max(1, 0.015 * k), (b.len - 0.2) * k);
  }

  // stencils: small type, top toward the nose, on both sides unless on the centreline
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const st of below.stencils) for (const x of st.at[0] === 0 ? [0] : [st.at[0], -st.at[0]]) {
    g.save();
    g.translate(px(x), pz(st.at[1]));
    g.scale(-1, 1);
    g.font = `500 ${Math.max(7, st.h * k)}px ${FACE}`;
    g.fillStyle = st.red ? WARN : PAINT;
    g.fillText(st.text, 0, 0);
    g.restore();
  }

  // clip to the outline, pulled in a little so paint never touches an edge
  g.globalCompositeOperation = "destination-in";
  g.filter = `blur(${Math.max(1, 0.04 * k)}px)`;
  g.imageSmoothingEnabled = true;
  g.drawImage(plan.mask, 0, 0, W, H);
  g.filter = "none";
  g.globalCompositeOperation = "source-over";

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

/**
 * The marking on a fin: a large stencil number over a small line of type. `box` is the fin's clear area in the side
 * view (z0, y0, size z, size y), in metres.
 */
export function makeFin(number: string, label: string, box: THREE.Vector4): { tex: THREE.Texture; box: THREE.Vector4 } {
  const k = 256 / Math.min(box.z, box.w); // pixels per metre: the short side gets 256
  const W = Math.ceil(box.z * k), H = Math.ceil(box.w * k);
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  // the number takes the upper two thirds, the code sits under it
  const numH = Math.min(H * 0.56, ((W * 0.86) / (number.length * 1.26 - 0.26)) * 1.5);
  g.save();
  g.translate(W / 2, H * 0.06 + numH / 2);
  drawStencil(g, number, numH, PAINT);
  g.restore();
  g.fillStyle = PAINT;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `600 100px ${FACE}`;
  const size = Math.min((100 * W * 0.8) / g.measureText(label).width, H * 0.2);
  g.font = `600 ${size}px ${FACE}`;
  g.fillText(label, W / 2, H * 0.06 + numH + (H * 0.94 - numH) / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return { tex, box };
}
