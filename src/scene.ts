import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { JETS, type JetSpec } from "./jets";
import { applyDetail, makeFin, makeSheets, type DetailUniforms } from "./detail";
import { LIVERY } from "./livery";
import { Terrain, groundY } from "./terrain";
import { makeHeatPass, MAX_PLUMES } from "./heat";
import { Flame } from "./exhaust";
import type { Pose } from "./pose";
import type { Box, Lens } from "./frame";

const NO_LENS: Lens = { x: 0, y: 0 };

/** Page ink, converted to the linear working space the composer clears in. */
const INK = new THREE.Color().setRGB(10 / 255, 10 / 255, 11 / 255, THREE.SRGBColorSpace);

/* ------------------------------------------------------------------ */
/*  One jet: model, afterburners, blueprint edges                      */
/* ------------------------------------------------------------------ */

export class Jet {
  spec: JetSpec;
  group = new THREE.Group();
  body = new THREE.Group();
  edgeLines: THREE.LineSegments[] = [];
  /** one flame per engine, each on its own nozzle */
  flames: Flame[] = [];
  /** the flames' hulls: everything of the exhaust that is not the airframe itself */
  plumes: THREE.Mesh[] = [];
  edgeMat = new THREE.LineBasicMaterial({ color: 0xcfe9ff, transparent: true, opacity: 0, depthWrite: false });
  length = 1;
  ready = false;
  /** nozzle exits in the jet frame (metres) */
  exits: THREE.Vector3[] = [];
  /** the paint's live values, one set per skin material */
  detail: DetailUniforms[] = [];

  constructor(spec: JetSpec) {
    this.spec = spec;
    this.group.add(this.body);
    spec.nozzles.forEach((_, i) => {
      const flame = new Flame({ r: spec.nozzleR, length: spec.plume, flat: spec.nozzlePetals === 0 }, i * 37.1 + spec.length);
      this.flames.push(flame);
      this.plumes.push(flame.mesh);
      this.group.add(flame.mesh);
    });
  }

  setModel(root: THREE.Object3D) {
    const s = this.spec;
    root.rotation.set(s.fix[0], s.fix[1], s.fix[2]);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const scale = s.length / size.z;
    const wrap = new THREE.Group();
    wrap.add(root);
    const center = box.getCenter(new THREE.Vector3());
    root.position.sub(center);
    wrap.scale.setScalar(scale);
    this.body.add(wrap);
    this.length = s.length;

    // Jet frame: each mesh's transform relative to the jet group, in metres. Collect the upward-facing triangles
    // for the decal sheet while we are at it.
    this.group.updateMatrixWorld(true);
    const toGroup = this.group.matrixWorld.clone().invert();
    const tris: [number, number, number, number, number, number][] = [];
    const meshes: { m: THREE.Mesh; rel: THREE.Matrix4 }[] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const rel = toGroup.clone().multiply(m.matrixWorld);
      meshes.push({ m, rel });
      const pos = m.geometry.getAttribute("position");
      const idx = m.geometry.getIndex();
      const n = idx ? idx.count : pos.count;
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
      for (let i = 0; i < n; i += 3) {
        const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
        a.fromBufferAttribute(pos, ia).applyMatrix4(rel);
        b.fromBufferAttribute(pos, ib).applyMatrix4(rel);
        c.fromBufferAttribute(pos, ic).applyMatrix4(rel);
        e1.subVectors(b, a); e2.subVectors(c, a);
        const ny = e1.z * e2.x - e1.x * e2.z; // y of cross(e1, e2)
        if (Math.abs(ny) > 1e-6) tris.push([a.x, a.z, b.x, b.z, c.x, c.z]);
      }
    });
    const sheets = tris.length
      ? makeSheets(tris, { key: s.key, code: s.code, number: s.number, size: s.length > 25 ? 2048 : 1024, livery: LIVERY[s.key] })
      : null;
    // each fin carries the aircraft's number over the flight's letters
    const fin = makeFin(s.number?.text ?? s.code.slice(-2), s.code.slice(0, 3), new THREE.Vector4(...s.fin));
    const halfL = s.length / 2;
    const nozzle = {
      axes: s.nozzles,
      z: halfL * s.nozzleZ,
      r: s.nozzleR,
      wall: s.nozzleWall,
      out: s.nozzleOut,
      petal: s.nozzlePetal,
      depth: s.nozzleDepth,
      flat: s.nozzlePetals === 0,
      petals: s.nozzlePetals,
    };
    const relOf = new Map(meshes.map(({ m, rel }) => [m, rel]));

    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = false;
      const src = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      const name = `${m.name} ${src?.name ?? ""}`.toLowerCase();
      const glass = /glass|canopy|cockpit|window|visor/.test(name) || (src && src.transparent && (src.opacity ?? 1) < 0.95);
      const mat = glass
        ? new THREE.MeshPhysicalMaterial({ color: 0x1a1712, metalness: 0.9, roughness: 0.06, clearcoat: 1, envMapIntensity: 1.6 })
        : new THREE.MeshPhysicalMaterial({
            color: s.color,
            metalness: s.metalness,
            roughness: s.roughness,
            clearcoat: 0.35,
            clearcoatRoughness: 0.4,
            normalMap: src?.normalMap ?? null,
            roughnessMap: null,
            envMapIntensity: 1.15,
          });
      if (!glass) {
        this.detail.push(
          applyDetail(mat as THREE.MeshPhysicalMaterial, {
            toLocal: relOf.get(m) ?? new THREE.Matrix4(),
            sheets,
            seam: s.seam,
            tint: s.canopy.tint,
            nozzle,
            intake: s.intake,
            fin,
          })
        );
      }
      m.material = mat;
      // Blueprint edges, built once from the same geometry; a child of the mesh so it inherits every transform.
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), this.edgeMat);
      lines.visible = false;
      m.add(lines);
      this.edgeLines.push(lines);
    });

    // every flame starts on its own engine's axis, in the plane of its nozzle's lip (measured on the model:
    // tools/tests/models.test.mjs holds the spec to the mesh)
    s.nozzles.forEach(([x, y], i) => {
      this.flames[i].place(x, y, halfL * s.nozzleZ);
      this.exits[i] = new THREE.Vector3(x, y, halfL * s.nozzleZ);
    });
    this.ready = true;
  }

  update(time: number, burn: number, blueprint: number, glare = 0) {
    // the fire inside each engine follows the throttle, with the flicker of a real flame
    const fire = burn * (0.92 + 0.08 * Math.sin(time * 31) * Math.sin(time * 17.3));
    for (const d of this.detail) { d.uBurn.value = fire; d.uGlare.value = glare; }
    for (const f of this.flames) f.update(time, burn);
    this.edgeMat.opacity = blueprint * 0.55;
    const on = blueprint > 0.01;
    if (this.edgeLines.length && this.edgeLines[0].visible !== on) this.edgeLines.forEach((l) => (l.visible = on));
  }
}

/* ------------------------------------------------------------------ */
/*  Cloud deck far below the formation                                 */
/* ------------------------------------------------------------------ */

const cloudFrag = /* glsl */ `
  uniform float uTime; uniform float uOpacity; uniform float uSpeed; uniform vec2 uOffset;
  varying vec2 vUv; varying vec3 vWorld;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
  float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<6;i++){ v+=a*noise(p); p*=2.03; a*=0.5; } return v; }
  void main(){
    vec2 p = (vWorld.xz + uOffset * 0.8) * 0.0065 + vec2(uTime * 0.004, 0.0);
    float n = fbm(p + fbm(p * 0.6 + 3.1) * 1.4);
    float c = smoothstep(0.5, 0.95, n);
    float r = length(vWorld.xz) / 900.0;
    float fade = 1.0 - smoothstep(0.35, 1.0, r);
    vec3 col = mix(vec3(0.30, 0.32, 0.35), vec3(0.62, 0.64, 0.66), c);
    gl_FragColor = vec4(col, c * fade * uOpacity * 0.55);
  }
`;
const cloudVert = /* glsl */ `
  varying vec2 vUv; varying vec3 vWorld;
  void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
`;

/* ------------------------------------------------------------------ */
/*  Network grid world                                                 */
/* ------------------------------------------------------------------ */

const gridFrag = /* glsl */ `
  uniform vec3 uFocus; varying vec3 vWorld;
  float line(float x, float w){ float d = abs(fract(x - 0.5) - 0.5) / fwidth(x); return 1.0 - min(d / w, 1.0); }
  void main(){
    vec2 g = vWorld.xz / 16.0;
    float l = max(line(g.x, 0.6), line(g.y, 0.6)) * 0.07;
    vec2 cell = abs(fract(g + 0.5) - 0.5);
    float cross = (step(cell.x, 0.02) * step(cell.y, 0.075) + step(cell.y, 0.02) * step(cell.x, 0.075));
    float v = max(l, min(cross, 1.0) * 0.38);
    float r = length(vWorld.xz - uFocus.xz) / 420.0;
    float fade = 1.0 - smoothstep(0.2, 1.0, r);
    gl_FragColor = vec4(vec3(0.85), v * fade);
  }
`;

export type Zone = { key: string; label: string; sub?: string; x: number; z: number; r: number; kind: "core" | "partner" | "industry"; beat: number; members?: string[] };

// Names and groups exactly as tigotek.net/about lists them (14 Dec 2026). Industry shares from tigotek.net home.
export const ZONES: Zone[] = [
  { key: "core", label: "Tigotek", sub: "One signature", x: 0, z: 0, r: 22, kind: "core", beat: 0 },
  { key: "it", label: "IT partners", x: -104, z: -14, r: 30, kind: "partner", beat: 0, members: ["Tirzok", "Brain Station 23", "Kaz Software", "Riseup Labs", "Ontik Technology", "Trends Bird"] },
  { key: "media", label: "Media partners", x: 54, z: -66, r: 17, kind: "partner", beat: 0, members: ["Studio89", "Brownfish Studio"] },
  { key: "infra", label: "Infrastructure", x: 4, z: 72, r: 13, kind: "partner", beat: 0, members: ["Felicity IDC Limited"] },
  { key: "tech", label: "Technology partners", x: 96, z: 14, r: 28, kind: "partner", beat: 0, members: ["Google", "AWS", "Microsoft", "Hetzner", "SiteGround", "Namecheap", "Zimbra"] },
  { key: "telecom", label: "Telecom", sub: "35%", x: -150, z: 80, r: 24, kind: "industry", beat: 1, members: ["Grameenphone", "Robi"] },
  { key: "auto", label: "Automotive & mobility", sub: "30%", x: 168, z: -44, r: 24, kind: "industry", beat: 1, members: ["Mercedes-Benz", "BYD", "Suzuki", "Yamaha"] },
  { key: "gov", label: "Government & regulatory", sub: "15%", x: -60, z: -140, r: 16, kind: "industry", beat: 1, members: ["BTRC"] },
  { key: "estate", label: "Real estate & construction", sub: "10%", x: 140, z: -130, r: 14, kind: "industry", beat: 1, members: ["Shanta Holdings"] },
  { key: "mfg", label: "Manufacturing", sub: "10%", x: -190, z: -60, r: 14, kind: "industry", beat: 1, members: ["RAK Ceramics"] },
];

/** Where each member's node sits inside its zone (world units, grid space). */
export function memberSpots(z: Zone): [number, number][] {
  const m = z.members ?? [];
  if (m.length <= 1) return m.map(() => [z.x, z.z]);
  return m.map((_, i) => {
    const a = (i / m.length) * Math.PI * 2 + z.x * 0.01;
    const rr = z.r * (m.length > 4 ? (i % 2 ? 0.38 : 0.62) : 0.5);
    return [z.x + Math.cos(a) * rr, z.z + Math.sin(a) * rr];
  });
}
function blob(r: number, seed: number) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const k = 1 + 0.16 * Math.sin(3 * a + seed) + 0.09 * Math.sin(7 * a + seed * 2.3) + 0.04 * Math.sin(13 * a + seed * 0.7);
    pts.push(new THREE.Vector2(Math.cos(a) * r * k, Math.sin(a) * r * k));
  }
  return pts;
}

const arcVert = /* glsl */ `
  attribute float u; varying float vU;
  void main(){ vU = u; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
`;
const arcFrag = /* glsl */ `
  uniform float uProg; uniform float uTime; uniform vec3 uColor; varying float vU;
  void main(){
    if (vU > uProg) discard;
    float dash = step(0.5, fract(vU * 26.0 - uTime * 1.5));
    gl_FragColor = vec4(uColor, 0.35 + 0.5 * dash);
  }
`;

/* ------------------------------------------------------------------ */
/*  Stage                                                              */
/* ------------------------------------------------------------------ */

/** Draws the scene into the stage's own target: multisampled colour for clean edges, and depth for the heat haze. */
class ScenePass extends Pass {
  constructor(private scene: THREE.Scene, private camera: THREE.Camera, private target: THREE.WebGLRenderTarget) {
    super();
    this.needsSwap = false;
  }
  render(renderer: THREE.WebGLRenderer) {
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
  }
}

/** Samples per pixel when the scene is drawn: four with a mouse, two on touch screens. Measured against the build
 *  before it (interleaved, same GPU): four samples cost about 4% more per frame at phone size, two cost nothing. */
export const sceneSamples = (coarse: boolean) => (coarse ? 2 : 4);

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.5, 5000);
  composer: EffectComposer;
  /** the scene as drawn, before any pass: colour and depth */
  sceneRT: THREE.WebGLRenderTarget;
  bloom: UnrealBloomPass;
  jets: Jet[] = [];
  cloud: THREE.Mesh;
  cloudMat: THREE.ShaderMaterial;
  terrain: Terrain;
  private lastT = 0;
  /** false while rendering stills, so the ground does not jump */
  live = true;
  scan: THREE.Mesh;
  grid = new THREE.Group();
  gridMat: THREE.ShaderMaterial;
  zoneObjs: { zone: Zone; line: THREE.LineLoop; fill: THREE.Mesh; node: THREE.Sprite; mat: THREE.LineBasicMaterial; fillMat: THREE.MeshBasicMaterial; dots: THREE.Sprite[] }[] = [];
  arcs: { mesh: THREE.Line; mat: THREE.ShaderMaterial; beat: number; a: [number, number]; b: [number, number]; lift: number }[] = [];
  heat: ShaderPass;
  /** where each jet actually is: it follows its pose with a little lag, so the formation flexes like real aircraft */
  private follow: { p: THREE.Vector3; r: THREE.Vector3; yawRate: number; init: boolean }[] = [];
  glowTex: THREE.Texture;
  /** seconds since the stage was made, stepped once per frame (three's Timer: its Clock is deprecated) */
  private timer = new THREE.Timer();
  private time = 0;
  pose: Pose | null = null;
  missing: string[] = [];
  w = 1;
  h = 1;

  constructor(canvas: HTMLCanvasElement) {
    // The canvas itself only ever receives the finished picture as one flat quad, so it needs no multisampling of
    // its own: the scene's target (sceneRT) carries it, where the aircraft edges are actually drawn.
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
    this.renderer.setClearColor(INK, 1);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const key = new THREE.DirectionalLight(0xffffff, 3.2);
    key.position.set(60, 120, -80); // top right, matching the light rays and the terrain's sun
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.55;

    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fb4ff, 0.9);
    rim.position.set(-80, 20, 90);
    this.scene.add(rim);
    this.scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x0a0a0b, 0.35));

    this.glowTex = makeGlowTexture();

    // Cloud deck
    this.cloudMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uSpeed: { value: 0.05 }, uOffset: { value: new THREE.Vector2() } },
      vertexShader: cloudVert, fragmentShader: cloudFrag, transparent: true, depthWrite: false,
    });
    this.cloud = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), this.cloudMat);
    this.cloud.rotation.x = -Math.PI / 2;
    this.cloud.position.y = -120;
    this.scene.add(this.cloud);

    // Ground and sky
    this.terrain = new Terrain(key.position.clone(), INK);
    this.scene.add(this.terrain.group);
    this.cloudMat.uniforms.uOffset.value = this.terrain.offset;

    // Scan bar for the "Prove" beat
    this.scan = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 0.35),
      new THREE.MeshBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.scan.rotation.x = -Math.PI / 2;
    this.scan.position.y = 4;
    this.scene.add(this.scan);

    // Jets
    for (const spec of JETS) {
      const j = new Jet(spec);
      this.jets.push(j);
      this.scene.add(j.group);
    }

    // Grid world lives far below, so the two worlds never share a frame.
    this.gridMat = new THREE.ShaderMaterial({
      uniforms: { uFocus: { value: new THREE.Vector3() } },
      vertexShader: cloudVert, fragmentShader: gridFrag, transparent: true, depthWrite: false,
      extensions: { derivatives: true } as never,
    });
    ZONES.forEach((zone, i) => {
      const pts = blob(zone.r, i * 1.7 + 0.4);
      const geo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p.x, 0.2, p.y)));
      const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 });
      const line = new THREE.LineLoop(geo, mat);
      line.position.set(zone.x, 0, zone.z);
      const fillMat = new THREE.MeshBasicMaterial({ color: zone.kind === "industry" ? 0xffb08a : 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
      const fill = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts)), fillMat);
      fill.rotation.x = Math.PI / 2;
      fill.position.set(zone.x, 0.1, zone.z);
      const color = zone.kind === "industry" ? 0xff6b5e : zone.kind === "core" ? 0xffd27a : 0x7fe3ff;
      const node = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
      node.position.set(zone.x, 1.5, zone.z);
      node.scale.setScalar(zone.r * 0.9);
      this.grid.add(node);
      const dots: THREE.Sprite[] = [];
      const spots: [number, number][] = zone.kind === "core" ? [] : zone.members?.length ? memberSpots(zone) : [[zone.x, zone.z]];
      if (zone.members?.length) {
        node.scale.setScalar(zone.r * 0.5);
        for (const [mx, mz] of spots) {
          const d = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
          d.position.set(mx, 1.6, mz);
          d.scale.setScalar(7);
          this.grid.add(d);
          dots.push(d);
        }
      }
      this.zoneObjs.push({ zone, line, fill, node, mat, fillMat, dots });
      spots.forEach(([mx, mz], k) => {
        const a = new THREE.Vector3(0, 0.5, 0);
        const b = new THREE.Vector3(mx, 0.5, mz);
        const mid = a.clone().add(b).multiplyScalar(0.5);
        mid.y = a.distanceTo(b) * (0.22 + 0.06 * (k % 3));
        const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
        const cp = curve.getPoints(120);
        const g = new THREE.BufferGeometry().setFromPoints(cp);
        g.setAttribute("u", new THREE.Float32BufferAttribute(cp.map((_, q) => q / (cp.length - 1)), 1));
        const am = new THREE.ShaderMaterial({
          uniforms: { uProg: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color(color) } },
          vertexShader: arcVert, fragmentShader: arcFrag, transparent: true, depthWrite: false,
        });
        const mesh = new THREE.Line(g, am);
        mesh.frustumCulled = false;
        this.grid.add(mesh);
        this.arcs.push({ mesh, mat: am, beat: zone.beat, a: [0, 0], b: [mx, mz], lift: 0.3 + 0.08 * (k % 3) });
      });
    });
    this.scene.add(this.grid);
    this.terrain.setZones(ZONES.map((z, i) => ({ x: z.x, z: z.z, r: z.r, seed: i * 1.7 + 0.4, beat: z.beat, kind: z.kind })));

    this.sceneRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: sceneSamples(window.matchMedia("(pointer: coarse)").matches),
      depthTexture: new THREE.DepthTexture(1, 1),
    });
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new ScenePass(this.scene, this.camera, this.sceneRT));
    this.heat = makeHeatPass(this.sceneRT);
    this.composer.addPass(this.heat);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.85, 0.55, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize(true);
  }

  async load(onProgress: (p: number) => void) {
    // the decal sheets are drawn in the site's mono face
    const T0 = performance.now();
    await document.fonts.load('600 64px "Geist Mono Variable"').catch(() => undefined);
    if (import.meta.env.DEV) console.log("[boot] fonts", Math.round(performance.now() - T0));
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const parts = this.jets.map(() => 0);
    const report = () => onProgress(parts.reduce((a, b) => a + b, 0) / parts.length);
    const cache = new Map<string, Promise<THREE.Object3D | null>>();
    const get = (url: string, i: number) => {
      if (!cache.has(url)) {
        cache.set(
          url,
          loader
            .loadAsync(url, (e) => {
              if (e.total) {
                parts[i] = e.loaded / e.total;
                report();
              }
            })
            .then((g) => g.scene)
            .catch(() => null)
        );
      }
      return cache.get(url)!;
    };
    const firstUser = new Map<string, number>();
    this.jets.forEach((j, i) => { if (!firstUser.has(j.spec.url)) firstUser.set(j.spec.url, i); });
    const roots = await Promise.all(this.jets.map((j, i) => get(j.spec.url, i)));
    if (import.meta.env.DEV) console.log("[boot] models", Math.round(performance.now() - T0));
    this.missing = [];
    // Clone every shared model before any jet mutates it.
    const models = this.jets.map((j, i) => {
      const root = roots[i];
      if (!root) this.missing.push(j.spec.url);
      return !root ? placeholder(j.spec) : firstUser.get(j.spec.url) === i ? root : root.clone(true);
    });
    this.jets.forEach((j, i) => {
      const t1 = performance.now();
      j.setModel(models[i]);
      if (import.meta.env.DEV) console.log("[boot] setModel", i, Math.round(performance.now() - t1));
      parts[i] = 1;
    });
    report();
  }

  /** Size the stage to its canvas box (100vw x 100vh). On a phone 100vh is the tall viewport, so the stage keeps its
   *  size while the browser's address bar slides in and out; it only redraws at a new size when the box changes.
   *  Phones and tablets render at a lower pixel ratio: their screens are dense and the bloom and heat passes are
   *  full-screen, so this is what keeps the flight at a steady frame rate. */
  resize(force = false) {
    const c = this.renderer.domElement;
    const w = c.clientWidth || window.innerWidth;
    const h = c.clientHeight || window.innerHeight;
    if (!force && w === this.w && h === this.h) return false;
    this.w = w;
    this.h = h;
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.3 : 1.75);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.w, this.h);
    const pw = Math.max(1, Math.floor(this.w * dpr)), ph = Math.max(1, Math.floor(this.h * dpr));
    if (this.sceneRT.samples !== sceneSamples(coarse)) {
      this.sceneRT.samples = sceneSamples(coarse);
      this.sceneRT.dispose(); // rebuilt at the new sample count on the next frame
    }
    this.sceneRT.setSize(pw, ph);
    this.heat.uniforms.uPx.value.set(1 / pw, 1 / ph);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
    return true;
  }

  /** Screen position (CSS px) of a point in a jet's local frame. */
  projectJet(i: number, local: [number, number, number]) {
    const v = new THREE.Vector3(...local);
    this.jets[i].group.localToWorld(v);
    return this.toScreen(v);
  }

  private ray = new THREE.Raycaster();

  /** True when a screen point (CSS px) lands on the lead jet's cockpit: its canopy, in jet-frame metres, with room
   *  for a finger. The brain gate counts these taps. */
  hitsCockpit(x: number, y: number, slop = 26): boolean {
    const j = this.jets[0];
    if (!j || !j.ready || !j.group.visible) return false;
    const c = j.spec.canopy;
    j.group.updateMatrixWorld();
    this.ray.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1), this.camera);
    const hit = this.ray.intersectObject(j.body, true)[0];
    if (hit) {
      const p = j.group.worldToLocal(hit.point.clone());
      const g = slop > 26 ? 1.6 : 1;
      if ((p.x / (c.half * 2.2 * g)) ** 2 + ((p.z - c.z) / (c.len * 1.4 * g)) ** 2 <= 1) return true;
    }
    const s = this.projectJet(0, [0, c.y, c.z]);
    return !s.behind && Math.hypot(s.x - x, s.y - y) <= slop;
  }

  projectWorld(p: THREE.Vector3) {
    return this.toScreen(p.clone());
  }

  private toScreen(v: THREE.Vector3) {
    v.project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h, behind: v.z > 1 };
  }

  /** World height of the ground under a world point, as the terrain is right now. */
  groundAt(x: number, z: number) {
    return groundY(x + this.terrain.offset.x, z + this.terrain.offset.y);
  }

  /** For each aircraft, the boxes on screen (CSS px) around its two parts as they are drawn now, forebody then
   *  wings; none for an aircraft that is not on stage or reaches behind the camera. What labels are kept clear of. */
  jetBoxes(): Box[][] {
    const v = new THREE.Vector3();
    return this.jets.map((j) => {
      if (!j.ready || !j.group.visible) return [];
      j.group.updateMatrixWorld();
      const out: Box[] = [];
      for (const [hw, z0, z1, y0, y1] of j.spec.boxes) {
        const b = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
        for (const x of [-hw, hw]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
          v.set(x, y, z).applyMatrix4(j.group.matrixWorld).applyMatrix4(this.camera.matrixWorldInverse);
          if (v.z > -this.camera.near) return [];
          v.applyMatrix4(this.camera.projectionMatrix);
          const sx = (v.x * 0.5 + 0.5) * this.w, sy = (-v.y * 0.5 + 0.5) * this.h;
          b.l = Math.min(b.l, sx); b.r = Math.max(b.r, sx); b.t = Math.min(b.t, sy); b.b = Math.max(b.b, sy);
        }
        out.push(b);
      }
      return out;
    });
  }

  /** Set the stage to a pose. `lens` moves the whole picture on the screen (CSS px, right and down) without turning
   *  the camera: how an aircraft is put beside the words instead of under them. */
  apply(p: Pose, lens: Lens = NO_LENS) {
    this.pose = p;
    const t = (this.time = this.timer.update().getElapsed());
    const net = p.grid;
    const cam = this.camera;
    cam.fov = p.fov;
    if (lens.x || lens.y) cam.setViewOffset(this.w, this.h, -lens.x, -lens.y, this.w, this.h);
    else if (cam.view?.enabled) cam.clearViewOffset();
    cam.up.set(p.up[0], p.up[1], p.up[2]).normalize();
    cam.position.set(p.cam[0], p.cam[1], p.cam[2]);
    cam.lookAt(p.look[0], p.look[1], p.look[2]);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(); // the haze and the labels project through this camera before the frame is drawn

    const dt = this.live ? Math.min(Math.max(t - this.lastT, 0), 0.05) : 0;
    this.lastT = t;

    this.jets.forEach((j, i) => {
      const jp = p.jets[i];
      let f = this.follow[i];
      if (!f) f = this.follow[i] = { p: new THREE.Vector3(), r: new THREE.Vector3(), yawRate: 0, init: false };
      // Follow the pose with a short lag; wingmen lag a touch more than the lead, so turns ripple through the
      // formation instead of moving it as one rigid block. Stills and the first frame snap.
      const lag = 7.5 / (1 + 0.22 * i);
      const k = !this.live || !f.init ? 1 : 1 - Math.exp(-dt * lag);
      const prevYaw = f.r.y;
      f.p.lerp(new THREE.Vector3(jp.p[0], jp.p[1], jp.p[2]), k);
      f.r.x += (jp.r[0] - f.r.x) * k;
      f.r.y += (jp.r[1] - f.r.y) * k;
      f.r.z += (jp.r[2] - f.r.z) * k;
      const rate = dt > 0 && f.init ? (f.r.y - prevYaw) / dt : 0;
      f.yawRate += (rate - f.yawRate) * (dt > 0 ? 1 - Math.exp(-dt * 4) : 1);
      f.init = true;
      // Aircraft bank into a turn: roll follows the rate of turn (positive yaw is a left turn, left wing down).
      const bank = Math.max(-0.45, Math.min(0.45, f.yawRate * 0.55));
      // Life: small independent drifts on two frequencies each, steadier on the lead.
      const L = p.life * (i === 0 ? 0.6 : 1);
      const ph = i * 1.9;
      const bob = (Math.sin(t * 0.83 + ph) * 0.28 + Math.sin(t * 1.91 + ph * 1.3) * 0.1) * L;
      const side = (Math.sin(t * 0.47 + ph * 0.7) * 0.35 + Math.sin(t * 1.23 + ph) * 0.08) * L;
      const fore = Math.sin(t * 0.31 + ph * 1.7) * 0.5 * L;
      const roll = (Math.sin(t * 0.61 + ph) * 0.018 + Math.sin(t * 1.7 + ph * 0.6) * 0.006) * L;
      const pitch = Math.sin(t * 0.73 + ph * 1.1) * 0.006 * L;
      const c = Math.cos(f.r.y), sn = Math.sin(f.r.y);
      j.group.position.set(f.p.x + side * c + fore * sn, f.p.y + bob, f.p.z - side * sn + fore * c);
      j.group.rotation.set(f.r.x + pitch, f.r.y, f.r.z + roll + bank, "YXZ");
      j.group.visible = jp.v > 0.01;
      j.update(t, p.burn, p.blueprint, i === 0 ? p.glare : 0);
    });

    // fly: slide the ground under the formation along the lead's heading
    this.terrain.fly(dt, p.jets[0].r[1], (22 + 46 * p.speed) * p.drift);
    this.terrain.set(t, this.live ? 1 : this.stillGround);
    this.terrain.setNet(net, p.zones0, p.zones1, p.glook[0], p.glook[2]);
    this.cloudMat.uniforms.uTime.value = t;
    this.cloudMat.uniforms.uOpacity.value = p.cloud;
    this.cloudMat.uniforms.uSpeed.value = 0.03 + p.speed * 0.12;
    this.cloud.visible = p.cloud > 0.01;

    const sm = this.scan.material as THREE.MeshBasicMaterial;
    sm.opacity = p.scan > 0 && p.scan < 1 ? 0.9 : 0;
    this.scan.position.z = -18 + 36 * p.scan;
    this.scan.visible = sm.opacity > 0;

    // the network, drawn on the ground under the formation
    this.grid.visible = net > 0.01;
    if (this.grid.visible) {
      this.zoneObjs.forEach(({ zone, node, dots }) => {
        const on = (zone.beat === 0 ? p.zones0 : p.zones1) * net;
        const pulse = 1 + 0.12 * Math.sin(t * 2.4 + zone.x);
        node.position.set(zone.x, this.groundAt(zone.x, zone.z) + 6, zone.z);
        node.scale.setScalar(zone.r * (dots.length ? 0.45 : 0.85) * pulse);
        (node.material as THREE.SpriteMaterial).opacity = on * (dots.length ? 0.5 : 1);
        dots.forEach((d, k) => {
          d.position.y = this.groundAt(d.position.x, d.position.z) + 6;
          d.scale.setScalar(6.5 * (1 + 0.18 * Math.sin(t * 3.1 + k * 1.7 + zone.z)));
          (d.material as THREE.SpriteMaterial).opacity = on;
        });
      });
      this.arcs.forEach((arc) => {
        const prog = (arc.beat === 0 ? p.arcs0 : p.arcs1) * (net > 0.5 ? 1 : net * 2);
        arc.mat.uniforms.uProg.value = prog;
        arc.mat.uniforms.uTime.value = t;
        arc.mesh.visible = prog > 0.001;
        if (!arc.mesh.visible) return;
        const pos = arc.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
        const [ax, az] = arc.a, [bx, bz] = arc.b;
        const ha = this.groundAt(ax, az) + 4, hb = this.groundAt(bx, bz) + 4;
        const dist = Math.hypot(bx - ax, bz - az);
        const peak = dist * arc.lift + 30;
        const n = pos.count;
        for (let q = 0; q < n; q++) {
          const u = q / (n - 1);
          pos.setXYZ(q, ax + (bx - ax) * u, ha + (hb - ha) * u + peak * 4 * u * (1 - u), az + (bz - az) * u);
        }
        pos.needsUpdate = true;
      });
    }

    this.updateHeat(p.burn);
    this.bloom.strength = 0.42 + p.burn * 0.18;
  }

  /** Feed the heat-haze pass one segment per engine: where the plume starts and ends on screen, and how far from
   *  the camera each end is, so the pass can tell what is in front of the hot gas and what is behind it. */
  private updateHeat(burn: number) {
    const u = this.heat.uniforms;
    const cam = this.camera;
    const near = cam.near + 0.05;
    const tanHalf = Math.tan((cam.fov * Math.PI) / 360);
    let n = 0;
    let beyond = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const j of this.jets) {
      if (!j.group.visible || !j.ready) continue;
      j.group.updateMatrixWorld();
      // the far side of this aircraft: its centre's distance plus a radius that holds nose, tail and wing tips
      beyond = Math.max(beyond, -a.setFromMatrixPosition(j.group.matrixWorld).applyMatrix4(cam.matrixWorldInverse).z + j.spec.length * 0.65);
      for (const e of j.exits) {
        if (n >= MAX_PLUMES || !e) continue;
        // both ends in the camera's frame (it looks down -z)
        a.copy(e).applyMatrix4(j.group.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
        b.set(e.x, e.y, e.z + j.spec.plume * 1.1).applyMatrix4(j.group.matrixWorld).applyMatrix4(cam.matrixWorldInverse);
        let za = -a.z, zb = -b.z;
        if (za < near && zb < near) continue; // wholly behind the camera
        // a plume that crosses the camera plane is cut there, so its screen position stays meaningful
        if (za < near) { a.lerp(b, (near - za) / (zb - za)); za = near; }
        else if (zb < near) { b.lerp(a, (near - zb) / (za - zb)); zb = near; }
        a.applyMatrix4(cam.projectionMatrix);
        b.applyMatrix4(cam.projectionMatrix);
        u.uSeg.value[n].set(a.x * 0.5 + 0.5, a.y * 0.5 + 0.5, b.x * 0.5 + 0.5, b.y * 0.5 + 0.5);
        u.uSegZ.value[n].set(za, zb);
        // the plume's radius as a share of the screen's height, one metre out: the same from every direction
        u.uRad.value[n] = (j.spec.plumeWidth * 0.8) / (2 * tanHalf);
        n++;
      }
    }
    u.uCount.value = n;
    u.uTime.value = this.time;
    u.uAmp.value = 0.55 * Math.min(1, burn * 1.4);
    u.uAspect.value = this.w / Math.max(this.h, 1);
    u.uNear.value = cam.near;
    u.uFar.value = cam.far;
    u.uBeyond.value = beyond;
  }

  render() {
    this.composer.render();
  }

  /** Render a still of a pose into an object URL, for cards and the footer. */
  private stillGround = 1;
  /** Where the lead's flames start and end in the last still, as fractions of its width and height, and its
   *  nozzles' radius as a fraction of the width: a page draws the flames live over the picture there. */
  stillPlumes: { x: number; y: number; ex: number; ey: number; r: number }[] = [];
  async still(p: Pose, w: number, h: number, transparent = false): Promise<string> {
    this.live = false;
    this.stillGround = transparent ? 0 : 1;
    const prevW = this.w, prevH = this.h;
    const target = new THREE.WebGLRenderTarget(w, h, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const aspect = this.camera.aspect;
    this.camera.aspect = w / h;
    this.apply(p);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    const lead = this.jets[0];
    lead.group.updateMatrixWorld(true);
    const at = (x: number, y: number, z: number) => {
      const v = new THREE.Vector3(x, y, z).applyMatrix4(lead.group.matrixWorld).project(this.camera);
      return [(v.x + 1) / 2, (1 - v.y) / 2];
    };
    this.stillPlumes = lead.exits.map((e) => {
      const [x, y] = at(e.x, e.y, e.z), [ex, ey] = at(e.x, e.y, e.z + lead.spec.plume), [rx] = at(e.x + lead.spec.nozzleR[0], e.y, e.z);
      return { x, y, ex, ey, r: Math.abs(rx - x) };
    });
    const bg = this.scene.background;
    this.renderer.setClearColor(INK, transparent ? 0 : 1);
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
    const px = new Uint8Array(w * h * 4);
    this.renderer.readRenderTargetPixels(target, 0, 0, w, h, px);
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(INK, 1);
    this.scene.background = bg;
    target.dispose();
    this.live = true;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.w = prevW; this.h = prevH;
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d")!;
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    }
    ctx.putImageData(img, 0, 0);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), transparent ? "image/png" : "image/jpeg", 0.9));
    return URL.createObjectURL(blob);
  }
}

function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.18, "rgba(255,255,255,0.75)");
  grd.addColorStop(0.45, "rgba(255,255,255,0.18)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Development stand-in when a model file is missing. Never shipped: main.ts refuses to finish boot without real models in production. */
function placeholder(spec: JetSpec): THREE.Object3D {
  console.warn(`[stage] model missing: ${spec.url}, using placeholder`);
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.ConeGeometry(spec.length * 0.06, spec.length, 12), new THREE.MeshStandardMaterial());
  body.rotation.x = -Math.PI / 2;
  g.add(body);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(spec.length * 0.6, 0.2, spec.length * 0.3), new THREE.MeshStandardMaterial());
  wing.position.z = spec.length * 0.15;
  g.add(wing);
  (g as THREE.Object3D & { isPlaceholder?: boolean }).isPlaceholder = true;
  return g;
}
