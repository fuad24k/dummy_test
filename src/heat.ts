import * as THREE from "three";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

/**
 * Heat haze behind each engine: a screen-space pass that bends the picture inside a soft cone that starts at the
 * nozzle and widens down the plume. The ripple drifts away from the jet, as hot air does.
 */
export const MAX_PLUMES = 10;

const shader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSeg: { value: Array.from({ length: MAX_PLUMES }, () => new THREE.Vector4()) },
    uWidth: { value: new Array(MAX_PLUMES).fill(0) as number[] },
    uCount: { value: 0 },
    uTime: { value: 0 },
    uAmp: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    #define N ${MAX_PLUMES}
    uniform sampler2D tDiffuse; uniform vec4 uSeg[N]; uniform float uWidth[N];
    uniform int uCount; uniform float uTime; uniform float uAmp; uniform float uAspect;
    varying vec2 vUv;
    float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(h1(i), h1(i + vec2(1, 0)), u.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), u.x), u.y); }
    void main(){
      vec2 off = vec2(0.0);
      for (int i = 0; i < N; i++) {
        if (i >= uCount) break;
        vec2 a = uSeg[i].xy, b = uSeg[i].zw;
        vec2 ab = (b - a) * vec2(uAspect, 1.0);
        vec2 ap = (vUv - a) * vec2(uAspect, 1.0);
        float L = max(length(ab), 1e-5);
        vec2 dir = ab / L;
        float s = dot(ap, dir) / L;                       // 0 at the nozzle, 1 at the end
        if (s < -0.05 || s > 1.4) continue;
        float d = abs(ap.x * dir.y - ap.y * dir.x);       // distance from the axis
        float w = uWidth[i] * (0.35 + 1.3 * clamp(s, 0.0, 1.4));
        float k = (1.0 - smoothstep(0.0, w, d)) * smoothstep(-0.05, 0.08, s) * (1.0 - smoothstep(0.7, 1.4, s));
        if (k <= 0.0) continue;
        vec2 q = vec2(d / max(w, 1e-4) * 3.0, s * 7.0 - uTime * 5.5 + float(i) * 3.1);
        vec2 n = vec2(vn(q), vn(q + 19.7)) - 0.5;
        off += n * k * w;
      }
      gl_FragColor = texture2D(tDiffuse, vUv + off * uAmp);
    }
  `,
};

export function makeHeatPass() {
  return new ShaderPass(shader);
}
