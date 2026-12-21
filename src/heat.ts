import * as THREE from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

/**
 * Heat haze behind each engine: a screen pass that shimmers the picture inside a soft cone that starts at the
 * nozzle and widens down the plume. The ripple drifts away from the jet, as hot air does.
 *
 * It reads the scene's depth, so it only ever bends the world BEHIND the aircraft: the land, the clouds, the sky.
 * No pixel of an airframe is ever moved or copied, not even a tail seen through its own exhaust: true to life or
 * not, a rippling wing reads as broken geometry. This is what keeps every wing a clean, unbroken line from any
 * camera.
 */
export const MAX_PLUMES = 10;

const shader = {
  uniforms: {
    tScene: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    /** nozzle and plume end on screen (uv), per engine */
    uSeg: { value: Array.from({ length: MAX_PLUMES }, () => new THREE.Vector4()) },
    /** distance from the camera at the nozzle and at the plume end, in metres along the view axis */
    uSegZ: { value: Array.from({ length: MAX_PLUMES }, () => new THREE.Vector2(1, 1)) },
    /** plume radius at the nozzle as it would measure on screen one metre from the camera (units of screen height) */
    uRad: { value: new Array(MAX_PLUMES).fill(0) as number[] },
    uCount: { value: 0 },
    uTime: { value: 0 },
    uAmp: { value: 0 },
    uAspect: { value: 1 },
    uNear: { value: 0.5 },
    uFar: { value: 5000 },
    /** metres from the camera to the far side of the farthest aircraft: only what lies beyond this shimmers */
    uBeyond: { value: 0 },
    /** one pixel, in uv */
    uPx: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    #define N ${MAX_PLUMES}
    uniform sampler2D tScene; uniform sampler2D tDepth;
    uniform vec4 uSeg[N]; uniform vec2 uSegZ[N]; uniform float uRad[N];
    uniform int uCount; uniform float uTime; uniform float uAmp; uniform float uAspect; uniform float uNear; uniform float uFar;
    uniform float uBeyond;
    uniform vec2 uPx;
    varying vec2 vUv;
    float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(h1(i), h1(i + vec2(1, 0)), u.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), u.x), u.y); }
    // metres from the camera along the view axis
    float viewZ(vec2 uv){
      float d = textureLod(tDepth, uv, 0.0).x * 2.0 - 1.0;
      return 2.0 * uNear * uFar / (uFar + uNear - d * (uFar - uNear));
    }
    // the nearest thing at this pixel or right beside it: an anti-aliased edge counts as the object in front
    float frontZ(vec2 uv){
      return min(viewZ(uv), min(min(viewZ(uv + uPx), viewZ(uv - uPx)), min(viewZ(uv + vec2(uPx.x, -uPx.y)), viewZ(uv + vec2(-uPx.x, uPx.y)))));
    }
    void main(){
      vec2 off = vec2(0.0);
      float nearest = 1e9;                                  // the closest plume that shimmers this pixel
      float here = 0.0;
      bool seen = false;
      for (int i = 0; i < N; i++) {
        if (i >= uCount) break;
        vec2 a = uSeg[i].xy, b = uSeg[i].zw;
        vec2 ab = (b - a) * vec2(uAspect, 1.0);
        vec2 ap = (vUv - a) * vec2(uAspect, 1.0);
        float L = max(length(ab), 1e-5);
        vec2 dir = ab / L;
        float along = dot(ap, dir);
        float t = clamp(along / L, 0.0, 1.0);
        float pz = 1.0 / mix(1.0 / uSegZ[i].x, 1.0 / uSegZ[i].y, t); // the plume's distance at this pixel
        float w0 = uRad[i] / pz;                           // its radius on screen here
        // a plume that points at the camera is a short stub on screen: measure along it in units no shorter than
        // its own width, so the haze stays a small patch on the nozzle instead of a wide disc
        float run = max(L, w0 * 2.0);
        float s = along / run;                             // 0 at the nozzle, about 1 at the end
        if (s < -0.06 || s > 1.0) continue;
        float d = abs(ap.x * dir.y - ap.y * dir.x);        // distance from the axis
        float w = w0 * (1.0 + 1.6 * clamp(s, 0.0, 1.0));
        if (d > w) continue;
        // strongest at the exit, gone by the end; soft at the sides
        float k = (1.0 - smoothstep(0.25 * w, w, d)) * smoothstep(-0.06, 0.04, s) * exp(-s * 2.4) * (1.0 - smoothstep(0.7, 1.0, s));
        if (k <= 0.0) continue;
        if (!seen) { here = frontZ(vUv); seen = true; }
        // only the world behind the aircraft shimmers, and only where it is behind this hot gas
        k *= smoothstep(0.3, 2.5, here - pz) * smoothstep(uBeyond, uBeyond + 2.0, here);
        if (k <= 0.0) continue;
        nearest = min(nearest, pz);
        vec2 q = vec2(d / max(w0, 1e-4) * 2.2, along / max(w0, 1e-4) * 1.1 - uTime * 6.0 + float(i) * 3.1);
        vec2 n = vec2(vn(q) + 0.5 * vn(q * 2.3 + 7.1), vn(q + 19.7) + 0.5 * vn(q * 2.3 + 31.4)) / 1.5 - 0.5;
        off += n * k * w0;
      }
      vec2 uv = vUv;
      if (nearest < 1e8) {
        vec2 moved = vUv + off * uAmp / vec2(uAspect, 1.0);
        // never pull an aircraft, or anything else in front of the gas, into the haze
        if (frontZ(moved) > max(nearest + 0.2, uBeyond)) uv = moved;
      }
      // nothing in the scene is meant to be this bright: one runaway pixel must never reach the bloom
      gl_FragColor = clamp(texture2D(tScene, uv), 0.0, 64.0);
    }
  `,
};

/**
 * The pass reads the scene's colour and depth from the stage's own target (Stage.sceneRT) and hands the picture
 * on to the composer's chain, so the composer's own buffers need neither depth nor multisampling.
 */
export function makeHeatPass(scene: THREE.WebGLRenderTarget) {
  // "tNone": the composer must not swap its read buffer in for the scene
  const pass = new ShaderPass(shader, "tNone");
  pass.uniforms.tScene.value = scene.texture;
  pass.uniforms.tDepth.value = scene.depthTexture;
  return pass;
}
