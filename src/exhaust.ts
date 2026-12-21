import * as THREE from "three";

/**
 * The flame behind one engine: a body of burning gas, not a picture of one.
 *
 * Each flame is a volume that starts at the lip of its nozzle and runs aft along the engine's axis. The mesh is
 * only its hull (a tube around the space the flame can fill); the shader walks every line of sight through that
 * tube and adds up the light of the gas it passes, so the flame is right from every side: a tapering cone with
 * shock diamonds from the side, a disc of fire when one looks up the engine from behind.
 *
 * Depth is left to the scene: the hull is drawn like any other object, so whatever part of the aircraft stands
 * between the camera and the flame hides it. Seen from the front, the airframe covers its own nozzles and only the
 * flame that trails behind the tail shows. The hull holds nothing but open air behind the lip, so the flame can
 * never show through a wall. The glow inside the nozzle itself is painted on the duct's own skin (detail.ts).
 */

/** The hull's half width and half height, in openings: the flame never reaches it. */
const HULL = 1.2;
/** Throttle below which nothing burns behind the nozzle (military power: hot gas, no flame). */
export const FLAME_FROM = 0.3;

const vert = /* glsl */ `
  varying vec3 vP; varying vec3 vCam;
  void main(){
    vP = position;
    // the camera in the hull's own space, where the flame is a tube of radius 1 from z = 0 (the lip) to z = 1
    vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const frag = /* glsl */ `
  #define HULL ${HULL.toFixed(2)}
  #define STEPS 10
  // length of one shock cell, in opening diameters
  #define CELL 1.25
  // the light of gas so deep that nothing shows through it: looking up the flame from behind gathers its whole length
  #define LIMIT 1.0
  uniform float uTime; uniform float uGain; uniform float uSeed;
  /** flame length in opening diameters; 1 for a flat, two-dimensional nozzle; the opening's radius in metres */
  uniform float uDia; uniform float uFlat; uniform float uRad;
  /** metres per unit of the hull's space: across, up, along */
  uniform vec3 uScale;
  varying vec3 vP; varying vec3 vCam;

  float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

  /** light given off at a point of the hull's space */
  vec3 flame(vec3 p){
    // 0 at the lip, 1 at the tip. Held to that range: on the hull's own edge a pixel's centre can lie just off the
    // hull, and a station before the lip has no power of 0.85 (it drew a dotted black ring around the nozzle)
    float s = clamp(p.z, 0.0, 1.0);
    float xd = s * uDia;                             // opening diameters downstream
    // the far half wanders a little as the flow breaks up
    vec2 q = p.xy * HULL + 0.045 * s * s * vec2(sin(xd * 1.3 - uTime * 13.0 + uSeed), cos(xd * 1.1 - uTime * 16.0 + uSeed * 1.7));
    // a flat nozzle sheds a flat flame that rounds off within a few diameters
    float rho = mix(length(q), pow(dot(q * q, q * q), 0.25), uFlat * (1.0 - smoothstep(0.0, 0.35, s)));
    float ph = 6.2832 * xd / CELL;
    float cell = exp(-xd / (CELL * 3.5));            // the shock cells weaken downstream
    // the flame's edge: a cone that swells and pinches with each cell
    float env = mix(1.0, 0.22, pow(s, 0.85)) * (1.0 + 0.09 * sin(ph) * cell);
    float x = rho / env;
    if (x >= 1.0) return vec3(0.0);
    float w = 1.0 - x * x;
    float body = w * w;                              // zero at the edge
    float mid = body * body;                         // the hot middle
    float knot = pow(0.5 - 0.5 * sin(ph), 4.0) * cell; // shock diamonds, where each cell pinches
    float fade = exp(-1.7 * s) * (1.0 - smoothstep(0.55, 1.0, s));
    float flick = 0.94 + 0.06 * sin(uTime * 41.0 + uSeed + xd * 3.0);
    // the body burns orange and reddens as it cools; the middle and the diamonds burn toward yellow; a thin blue
    // edge shows where the gas leaves the nozzle
    // (colours are kept deep: the picture's film curve washes a bright orange out to pale yellow)
    vec3 warm = mix(vec3(1.0, 0.30, 0.05), vec3(0.90, 0.15, 0.03), smoothstep(0.0, 0.7, s));
    vec3 c = warm * body
           + vec3(1.0, 0.55, 0.18) * mid * (0.9 * exp(-xd * 0.9) + 2.6 * knot)
           + vec3(0.22, 0.26, 0.90) * (body - mid) * 0.22 * exp(-xd * 1.2);
    return c * fade * flick;
  }

  void main(){
    // from where this line of sight enters the hull to where it leaves: every length here is about 1, so the
    // arithmetic holds from any distance
    vec3 d = normalize(vP - vCam);
    float a = dot(d.xy, d.xy), b = dot(vP.xy, d.xy), c = min(dot(vP.xy, vP.xy) - 1.0, 0.0);
    float t1 = 1e9;
    if (a > 1e-8) t1 = (-b + sqrt(max(b * b - a * c, 0.0))) / a;
    if (abs(d.z) > 1e-8) t1 = min(t1, (d.z > 0.0 ? 1.0 - vP.z : -vP.z) / d.z);
    t1 = clamp(t1, 0.0, 4.0);
    float seg = t1 / float(STEPS);
    float jit = ign(gl_FragCoord.xy);
    vec3 sum = vec3(0.0);
    for (int i = 0; i < STEPS; i++) sum += flame(vP + d * ((float(i) + jit) * seg));
    // light gathered along the way, measured in opening radii of path
    vec3 col = sum * (length(d * uScale) * seg / uRad) * uGain;
    // burning gas is not clear: the more of it a line of sight crosses, the more it hides what lies behind, and
    // its own light levels off. Thin, the flame adds to the picture; deep (looking up the engine from behind) it
    // covers the lit duct instead of piling on it, so the fire keeps its colour and never burns out to a white lamp.
    float m = max(col.r, max(col.g, col.b));
    float cover = 1.0 - exp(-m / LIMIT);
    gl_FragColor = vec4(col * (cover * LIMIT / max(m, 1e-5)), cover);
  }
`;

let hull: THREE.BufferGeometry | null = null;
/** A tube of radius 1 around z, from z = 0 to z = 1, closed at both ends. */
function hullGeometry() {
  if (!hull) {
    hull = new THREE.CylinderGeometry(1, 1, 1, 24, 1, false);
    hull.rotateX(Math.PI / 2);
    hull.translate(0, 0, 0.5);
  }
  return hull;
}

export type FlameOpts = {
  /** the opening's half width and half height at the lip, in metres */
  r: [number, number];
  /** length of the flame at full throttle, in metres */
  length: number;
  /** a flat, two-dimensional nozzle */
  flat: boolean;
};

export class Flame {
  mesh: THREE.Mesh;
  private u: Record<string, THREE.IUniform>;

  constructor(private o: FlameOpts, seed: number) {
    this.u = {
      uTime: { value: 0 },
      uGain: { value: 0 },
      uSeed: { value: seed },
      uDia: { value: 1 },
      uFlat: { value: o.flat ? 1 : 0 },
      uRad: { value: Math.sqrt(o.r[0] * o.r[1]) },
      uScale: { value: new THREE.Vector3(1, 1, 1) },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      // the flame's light goes on top of the picture and takes away as much of what is behind as it covers
      // (colour already multiplied by cover); a still on a clear ground stays clear around it
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(hullGeometry(), mat);
    // after the clouds and everything else that is see-through: nothing of that kind ever flies in front of a flame
    this.mesh.renderOrder = 10;
    this.mesh.visible = false;
  }

  /** Put the flame on its engine: the centre of the nozzle's lip, in the jet frame. */
  place(x: number, y: number, z: number) {
    this.mesh.position.set(x, y, z);
  }

  /** burn: throttle, 0..1. Below FLAME_FROM nothing burns behind the nozzle; at 1 the flame is at full length. */
  update(time: number, burn: number) {
    const k = THREE.MathUtils.smoothstep(burn, FLAME_FROM, 0.85);
    this.mesh.visible = k > 0.002;
    if (!this.mesh.visible) return;
    const len = this.o.length * (0.3 + 0.7 * THREE.MathUtils.smoothstep(burn, FLAME_FROM, 1));
    this.mesh.scale.set(this.o.r[0] * HULL, this.o.r[1] * HULL, len);
    this.u.uScale.value.copy(this.mesh.scale);
    this.u.uDia.value = len / (2 * this.u.uRad.value);
    this.u.uGain.value = 1.15 * k;
    this.u.uTime.value = time;
  }
}
