import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { JETS, type JetSpec } from "./jets";
import { applyDetail, makeDecals } from "./detail";
import { Terrain } from "./terrain";
import type { Pose } from "./pose";

/** Page ink, converted to the linear working space the composer clears in. */
const INK = new THREE.Color().setRGB(10 / 255, 10 / 255, 11 / 255, THREE.SRGBColorSpace);

/* ------------------------------------------------------------------ */
/*  One jet: model, afterburners, blueprint edges                      */
/* ------------------------------------------------------------------ */

const burnVert = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
`;
const burnFrag = /* glsl */ `
  uniform float uTime; uniform float uBurn; uniform float uSeed;
  varying vec2 vUv;
  float hash(float n){ return fract(sin(n)*43758.5453); }
  void main(){
    // vUv.y: 1 at the nozzle, 0 at the tip of the plume
    float y = vUv.y;
    float core = smoothstep(0.0, 1.0, y);
    float flick = 0.85 + 0.15 * hash(floor(uTime*30.0) + uSeed);
    // shock diamonds
    float d = 0.55 + 0.45 * cos((1.0 - y) * 34.0 - uTime * 6.0);
    float edge = 1.0 - abs(vUv.x - 0.5) * 2.0;
    edge = pow(max(edge, 0.0), 1.6);
    vec3 blue = vec3(0.30, 0.42, 1.0);
    vec3 white = vec3(0.92, 0.95, 1.0);
    vec3 col = mix(blue, white, pow(core, 3.0) * edge);
    float a = core * edge * flick * mix(0.75, 1.0, d) * uBurn;
    gl_FragColor = vec4(col * a * 2.2, a);
  }
`;

export class Jet {
  spec: JetSpec;
  group = new THREE.Group();
  body = new THREE.Group();
  edgeLines: THREE.LineSegments[] = [];
  plumes: THREE.Mesh[] = [];
  glows: THREE.Sprite[] = [];
  burnMats: THREE.ShaderMaterial[] = [];
  edgeMat = new THREE.LineBasicMaterial({ color: 0xcfe9ff, transparent: true, opacity: 0, depthWrite: false });
  length = 1;
  ready = false;

  constructor(spec: JetSpec, glowTex: THREE.Texture) {
    this.spec = spec;
    this.group.add(this.body);
    for (let i = 0; i < spec.nozzles.length; i++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uBurn: { value: 0 }, uSeed: { value: Math.random() * 100 } },
        vertexShader: burnVert,
        fragmentShader: burnFrag,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      // Two crossed quads make a plume that reads from above and from the side.
      const plume = new THREE.Group() as unknown as THREE.Mesh;
      for (const rot of [0, Math.PI / 2]) {
        const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
        q.rotation.z = rot;
        q.rotation.x = -Math.PI / 2;
        q.position.z = 0.5;
        (plume as unknown as THREE.Group).add(q);
      }
      this.plumes.push(plume);
      this.burnMats.push(mat);
      this.group.add(plume);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x6f8cff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.glows.push(glow);
      this.group.add(glow);
    }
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
    const decal = tris.length ? makeDecals(tris, s.code, s.key !== "sr71", s.length > 25 ? 2048 : 1024, s.key === "sr71" ? [0.7, 0.96] : [0.36, 0.86]) : null;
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
      if (!glass) applyDetail(mat as THREE.MeshPhysicalMaterial, { toLocal: relOf.get(m) ?? new THREE.Matrix4(), canopy: s.canopy, decal, seam: s.seam });
      m.material = mat;
      // Blueprint edges, built once from the same geometry; a child of the mesh so it inherits every transform.
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), this.edgeMat);
      lines.visible = false;
      m.add(lines);
      this.edgeLines.push(lines);
    });

    const halfL = s.length / 2;
    s.nozzles.forEach(([x, y], i) => {
      const p = this.plumes[i];
      p.position.set(x, y, halfL * s.nozzleZ);
      this.glows[i].position.set(x, y, halfL * s.nozzleZ + 0.2);
    });
    this.ready = true;
  }

  update(time: number, burn: number, blueprint: number) {
    const s = this.spec;
    this.burnMats.forEach((m) => {
      m.uniforms.uTime.value = time;
      m.uniforms.uBurn.value = burn;
    });
    const len = s.plume * (0.65 + 0.35 * burn);
    this.plumes.forEach((p) => {
      p.scale.set(s.plumeWidth, 1, len);
      p.visible = burn > 0.01;
    });
    this.glows.forEach((g) => {
      const k = s.plumeWidth * 3.2 * (0.6 + 0.4 * burn);
      g.scale.set(k, k, k);
      (g.material as THREE.SpriteMaterial).opacity = burn * 0.9;
      g.visible = burn > 0.01;
    });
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

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.5, 5000);
  composer: EffectComposer;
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
  arcs: { mesh: THREE.Line; mat: THREE.ShaderMaterial; beat: number }[] = [];
  glowTex: THREE.Texture;
  clock = new THREE.Clock();
  pose: Pose | null = null;
  missing: string[] = [];
  w = 1;
  h = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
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
      const j = new Jet(spec, this.glowTex);
      this.jets.push(j);
      this.scene.add(j.group);
    }

    // Grid world lives far below, so the two worlds never share a frame.
    this.gridMat = new THREE.ShaderMaterial({
      uniforms: { uFocus: { value: new THREE.Vector3() } },
      vertexShader: cloudVert, fragmentShader: gridFrag, transparent: true, depthWrite: false,
      extensions: { derivatives: true } as never,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 1, 1), this.gridMat);
    plane.rotation.x = -Math.PI / 2;
    this.grid.add(plane);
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
      this.grid.add(line, fill, node);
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
        this.grid.add(mesh);
        this.arcs.push({ mesh, mat: am, beat: zone.beat });
      });
    });    this.grid.position.y = -4000;
    this.scene.add(this.grid);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.85, 0.55, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize();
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

  resize() {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.w, this.h);
    this.camera.aspect = this.w / this.h;
    this.camera.updateProjectionMatrix();
  }

  /** Screen position (CSS px) of a point in a jet's local frame. */
  projectJet(i: number, local: [number, number, number]) {
    const v = new THREE.Vector3(...local);
    this.jets[i].group.localToWorld(v);
    return this.toScreen(v);
  }

  projectWorld(p: THREE.Vector3) {
    return this.toScreen(p.clone());
  }

  private toScreen(v: THREE.Vector3) {
    v.project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h, behind: v.z > 1 };
  }

  apply(p: Pose) {
    this.pose = p;
    const t = this.clock.getElapsedTime();
    const inGrid = p.grid > 0.5;
    const cam = this.camera;
    cam.fov = p.fov;
    cam.up.set(p.up[0], p.up[1], p.up[2]).normalize();
    if (inGrid) {
      cam.position.set(p.gcam[0], p.gcam[1] + this.grid.position.y, p.gcam[2]);
      const look = new THREE.Vector3(p.glook[0], p.glook[1] + this.grid.position.y, p.glook[2]);
      cam.up.set(0, 1, 0);
      cam.lookAt(look);
      this.gridMat.uniforms.uFocus.value.set(p.glook[0], 0, p.glook[2]);
    } else {
      cam.position.set(p.cam[0], p.cam[1], p.cam[2]);
      cam.lookAt(p.look[0], p.look[1], p.look[2]);
    }
    cam.updateProjectionMatrix();

    this.jets.forEach((j, i) => {
      const jp = p.jets[i];
      // gentle life: each jet breathes on its own phase
      const bob = Math.sin(t * 0.9 + i * 1.7) * 0.25 * p.life;
      const sway = Math.sin(t * 0.6 + i * 2.1) * 0.012 * p.life;
      j.group.position.set(jp.p[0], jp.p[1] + bob, jp.p[2]);
      j.group.rotation.set(jp.r[0], jp.r[1], jp.r[2] + sway, "YXZ");
      j.group.visible = jp.v > 0.01 && !inGrid;
      j.update(t, p.burn, p.blueprint);
    });

    // fly: slide the ground under the formation along the lead's heading
    const dt = this.live ? Math.min(Math.max(t - this.lastT, 0), 0.05) : 0;
    this.lastT = t;
    this.terrain.fly(dt, p.jets[0].r[1], 22 + 46 * p.speed);
    this.terrain.set(t, inGrid || !this.live ? (this.live ? 0 : this.stillGround) : 1);
    this.cloudMat.uniforms.uTime.value = t;
    this.cloudMat.uniforms.uOpacity.value = p.cloud;
    this.cloudMat.uniforms.uSpeed.value = 0.03 + p.speed * 0.12;
    this.cloud.visible = p.cloud > 0.01 && !inGrid;

    const sm = this.scan.material as THREE.MeshBasicMaterial;
    sm.opacity = p.scan > 0 && p.scan < 1 ? 0.9 : 0;
    this.scan.position.z = -18 + 36 * p.scan;
    this.scan.visible = sm.opacity > 0 && !inGrid;

    // grid world
    this.grid.visible = inGrid;
    this.zoneObjs.forEach(({ zone, mat, fillMat, node, dots }) => {
      const on = zone.beat === 0 ? p.zones0 : p.zones1;
      mat.opacity = 0.85 * on;
      fillMat.opacity = 0.05 * on;
      const pulse = 1 + 0.12 * Math.sin(t * 2.4 + zone.x);
      node.scale.setScalar(zone.r * (dots.length ? 0.45 : 0.85) * pulse);
      (node.material as THREE.SpriteMaterial).opacity = on * (dots.length ? 0.5 : 1);
      dots.forEach((d, k) => {
        d.scale.setScalar(6.5 * (1 + 0.18 * Math.sin(t * 3.1 + k * 1.7 + zone.z)));
        (d.material as THREE.SpriteMaterial).opacity = on;
      });
    });
    this.arcs.forEach((a) => {
      a.mat.uniforms.uProg.value = a.beat === 0 ? p.arcs0 : p.arcs1;
      a.mat.uniforms.uTime.value = t;
    });

    this.bloom.strength = 0.55 + p.burn * 0.5;
  }

  render() {
    this.composer.render();
  }

  /** Render a still of a pose into an object URL, for cards and the footer. */
  private stillGround = 1;
  async still(p: Pose, w: number, h: number, transparent = false): Promise<string> {
    this.live = false;
    this.stillGround = transparent ? 0 : 1;
    const prevW = this.w, prevH = this.h;
    const target = new THREE.WebGLRenderTarget(w, h, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const aspect = this.camera.aspect;
    this.camera.aspect = w / h;
    this.apply(p);
    this.camera.updateProjectionMatrix();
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
