import * as THREE from "three";

/**
 * Mountain terrain far below the formation, and the hazy sky around it.
 * Generated on the GPU from ridged noise: no image files, no licence to track.
 * The jets "fly" by sliding the terrain under them along their heading (uOffset).
 */

const NOISE = /* glsl */ `
  float th(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float tn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(th(i), th(i + vec2(1, 0)), u.x), mix(th(i + vec2(0, 1)), th(i + vec2(1, 1)), u.x), u.y); }
  // Ridged multifractal with a light domain warp: sharp ridgelines, soft valleys. Returns about 0..1.
  float terrain(vec2 w, int oct){
    vec2 p = w / 520.0;
    p += (vec2(tn(p * 0.5 + 3.1), tn(p * 0.5 + 8.3)) - 0.5) * 0.4;
    float h = 0.0, a = 0.5, wt = 1.0;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 9; i++) {
      if (i >= oct) break;
      float r = 1.0 - abs(tn(p) * 2.0 - 1.0);
      r *= r;
      h += a * r * wt;
      wt = clamp(r * 1.7, 0.0, 1.0);
      p = rot * p * 2.03 + vec2(7.13, 3.71);
      a *= 0.5;
    }
    return h * 1.25;
  }
`;

const vert = /* glsl */ `
  uniform vec2 uOffset; uniform float uH;
  varying vec3 vWorld; varying vec2 vP;
  ${NOISE}
  void main(){
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = w.xz + uOffset;
    w.y += terrain(vP, 4) * uH;
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

export const NZ = 10;

const frag = /* glsl */ `
  #define NZ ${NZ}
  uniform float uH; uniform float uTime; uniform float uVis; uniform vec3 uSun; uniform vec3 uHaze; uniform vec3 uInk;
  uniform float uNet; uniform vec2 uFocus; uniform vec4 uZone[NZ]; uniform float uZoneOn[NZ]; uniform vec3 uZoneTint[NZ];
  varying vec3 vWorld; varying vec2 vP;
  ${NOISE}
  vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
  void main(){
    float hn = terrain(vP, 8);
    // tree canopy: a fine bumpy layer that only shows in the lighting
    float tree = tn(vP * 0.16) * 0.55 + tn(vP * 0.5) * 0.45;
    vec3 P = vec3(vP.x, hn * uH + tree * 2.2, vP.y);
    vec3 n = normalize(cross(dFdx(P), dFdy(P)));
    if (n.y < 0.0) n = -n;
    float slope = 1.0 - n.y;

    // ground cover: dense forest in the valleys, olive scrub higher, bare rock on steep faces
    float patchN = tn(vP * 0.012 + 4.0);
    vec3 col = mix(vec3(0.085, 0.115, 0.07), vec3(0.16, 0.18, 0.10), tree);
    col = mix(col, vec3(0.30, 0.28, 0.17), smoothstep(0.4, 0.8, hn) * (0.5 + 0.45 * patchN));
    col = mix(col, vec3(0.33, 0.30, 0.25), smoothstep(0.28, 0.6, slope));
    col = mix(col, vec3(0.46, 0.43, 0.37), smoothstep(0.9, 1.15, hn) * smoothstep(0.15, 0.45, slope));

    // lakes in the lowest basins
    float basin = tn(vP * 0.0035 + 17.0);
    float water = smoothstep(0.045, 0.035, hn) * smoothstep(0.62, 0.7, basin);

    // light: sun from the top right, sky fill from above
    float diff = max(dot(n, uSun), 0.0);
    float shade = (0.18 + 0.2 * n.y + diff * 2.3) * (0.62 + 0.38 * smoothstep(0.0, 0.7, hn));
    col = lin(col) * shade;
    vec3 wcol = lin(vec3(0.06, 0.08, 0.10)) * (0.8 + 0.6 * pow(max(dot(reflect(-uSun, vec3(0.0, 1.0, 0.0)), normalize(cameraPosition - vWorld)), 0.0), 40.0) * 6.0);
    col = mix(col, wcol, water);

    // slow cloud shadows
    vec2 cs = vP * 0.0042 + uTime * vec2(0.010, 0.004);
    float cloud = smoothstep(0.5, 0.78, tn(cs) * 0.6 + tn(cs * 2.1) * 0.4);
    col *= 1.0 - 0.42 * cloud;

    // grade toward the site's cool grey, then atmospheric haze with distance
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(l), col, 0.72);
    float d = distance(cameraPosition, vWorld);
    float haze = 1.0 - exp(-d * 0.0006);
    col = mix(col, lin(uHaze), clamp(haze * 0.9, 0.0, 0.9));
    // the far edge of the world melts into the page ink
    float edge = smoothstep(1300.0, 2300.0, length(vWorld.xz));
    col = mix(col, lin(uHaze) * 0.95, edge);

    // the network, drawn on the land: a faint survey grid, then each zone as a lit outline with a soft fill
    if (uNet > 0.001) {
      vec2 w = vWorld.xz;
      float fr = 1.0 - smoothstep(180.0, 520.0, length(w - uFocus));
      col *= 1.0 - 0.22 * uNet * fr;
      vec2 g = abs(fract(w / 40.0 - 0.5) - 0.5) / fwidth(w / 40.0);
      float gl = 1.0 - min(min(g.x, g.y), 1.0);
      col += lin(vec3(0.85)) * gl * 0.07 * uNet * fr;
      // pixel footprint in metres, taken once: derivatives are not reliable inside the loop's branches
      float px = length(fwidth(w));
      for (int i = 0; i < NZ; i++) {
        float on = uZoneOn[i] * uNet;
        if (on < 0.001) continue;
        vec2 q = w - uZone[i].xy;
        float lq = length(q);
        if (lq > uZone[i].z * 1.4 + px * 10.0) continue;
        float a = atan(q.y, q.x);
        float sd = uZone[i].w;
        float kk = 1.0 + 0.16 * sin(3.0 * a + sd) + 0.09 * sin(7.0 * a + sd * 2.3) + 0.04 * sin(13.0 * a + sd * 0.7);
        float dd = lq / (uZone[i].z * kk);
        float fw = px / (uZone[i].z * kk);
        float line = 1.0 - smoothstep(0.0, fw * 1.4, abs(dd - 1.0));
        float halo = 1.0 - smoothstep(0.0, fw * 9.0, abs(dd - 1.0));
        float inside = 1.0 - smoothstep(1.0 - fw, 1.0, dd);
        vec3 tint = lin(uZoneTint[i]);
        col = mix(col, col * 0.7 + tint * 0.06, inside * on * 0.6);
        col += tint * (line * 0.85 + halo * 0.12) * on;
      }
    }
    col = mix(lin(uInk), col, uVis);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const skyFrag = /* glsl */ `
  uniform vec3 uHaze; uniform vec3 uInk; uniform float uVis; varying vec3 vDir;
  vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
  void main(){
    float k = smoothstep(-0.05, 0.42, vDir.y);
    vec3 col = mix(lin(uHaze) * 0.95, lin(uInk), k);
    gl_FragColor = vec4(mix(lin(uInk), col, uVis), 1.0);
  }
`;

export class Terrain {
  group = new THREE.Group();
  mat: THREE.ShaderMaterial;
  skyMat: THREE.ShaderMaterial;
  /** Ground distance flown, in metres, along x and z. */
  offset = new THREE.Vector2();

  constructor(sun: THREE.Vector3, ink: THREE.Color) {
    const haze = new THREE.Color(0.36, 0.40, 0.44);
    const inkS = ink.clone().convertLinearToSRGB();
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uOffset: { value: this.offset },
        uH: { value: GROUND_H },
        uTime: { value: 0 },
        uVis: { value: 1 },
        uSun: { value: sun.clone().normalize() },
        uHaze: { value: haze },
        uInk: { value: inkS },
        uNet: { value: 0 },
        uFocus: { value: new THREE.Vector2() },
        uZone: { value: Array.from({ length: NZ }, () => new THREE.Vector4()) },
        uZoneOn: { value: new Array(NZ).fill(0) as number[] },
        uZoneTint: { value: Array.from({ length: NZ }, () => new THREE.Color(1, 1, 1)) },
      },
      vertexShader: vert,
      fragmentShader: frag,
      fog: false,
    });
    const geo = new THREE.PlaneGeometry(4800, 4800, 420, 420);
    geo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(geo, this.mat);
    ground.position.y = GROUND_Y;
    ground.frustumCulled = false;
    this.group.add(ground);

    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { uHaze: { value: haze }, uInk: { value: inkS }, uVis: { value: 1 } },
      vertexShader: skyVert,
      fragmentShader: skyFrag,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 32, 16), this.skyMat);
    sky.renderOrder = -1;
    this.group.add(sky);
  }

  /** Slide the ground under the formation. heading: the formation's yaw; speed in metres per second. */
  fly(dt: number, heading: number, speed: number) {
    // a jet at yaw 0 flies toward -z; positive yaw turns the nose toward -x
    this.offset.x += -Math.sin(heading) * speed * dt;
    this.offset.y += -Math.cos(heading) * speed * dt;
  }

  private zones: { beat: number }[] = [];
  /** The network's zones, in world metres; drawn on the ground when setNet turns them on. */
  setZones(zs: { x: number; z: number; r: number; seed: number; beat: number; kind: string }[]) {
    const u = this.mat.uniforms;
    zs.slice(0, NZ).forEach((z, i) => {
      u.uZone.value[i].set(z.x, z.z, z.r, z.seed);
      u.uZoneTint.value[i].set(z.kind === "industry" ? 0xff8a6e : z.kind === "core" ? 0xffd27a : 0xbfeeff);
    });
    this.zones = zs;
  }

  setNet(net: number, beat0: number, beat1: number, fx: number, fz: number) {
    const u = this.mat.uniforms;
    u.uNet.value = net;
    u.uFocus.value.set(fx, fz);
    this.zones.forEach((z, i) => (u.uZoneOn.value[i] = z.beat === 0 ? beat0 : beat1));
  }

  set(time: number, vis: number) {
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uVis.value = vis;
    this.skyMat.uniforms.uVis.value = vis;
    this.group.visible = vis > 0.001;
  }
}

/* ------------------------------------------------------------------ */
/*  The same ground height on the CPU, for pinning marks to the land    */
/* ------------------------------------------------------------------ */

const fr = (x: number) => x - Math.floor(x);
function th(x: number, y: number) {
  let a = fr(x * 0.1031), b = fr(y * 0.1031), c = fr(x * 0.1031);
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return fr((a + b) * c);
}
function tn(x: number, y: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = th(ix, iy), b = th(ix + 1, iy), c = th(ix, iy + 1), d = th(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
/** Height of the displaced ground (world y) at terrain coordinate (x, z), matching the vertex shader. */
export function groundY(x: number, z: number) {
  let px = x / 520, py = z / 520;
  const wx = tn(px * 0.5 + 3.1, py * 0.5 + 3.1), wy = tn(px * 0.5 + 8.3, py * 0.5 + 8.3);
  px += (wx - 0.5) * 0.4;
  py += (wy - 0.5) * 0.4;
  let h = 0, amp = 0.5, wt = 1;
  for (let i = 0; i < 4; i++) {
    let r = 1 - Math.abs(tn(px, py) * 2 - 1);
    r *= r;
    h += amp * r * wt;
    wt = Math.min(Math.max(r * 1.7, 0), 1);
    const nx = (0.8 * px + 0.6 * py) * 2.03 + 7.13;
    const ny = (-0.6 * px + 0.8 * py) * 2.03 + 3.71;
    px = nx; py = ny;
    amp *= 0.5;
  }
  return GROUND_Y + h * 1.25 * GROUND_H;
}
export const GROUND_Y = -330;
export const GROUND_H = 170;
