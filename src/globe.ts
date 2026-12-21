import * as THREE from "three";
import { feature } from "topojson-client";
import land110 from "world-atlas/land-110m.json";
import { COUNTRIES } from "./content";
import { globeDistance } from "./frame";

type Ring = number[][];

/** Where the camera stands on a wide screen: a little above the equator, 4.6 radii out. */
const GLOBE_VIEW = new THREE.Vector3(0, 0.35, 4.6);

/** Dotted night globe with the 13 countries lit. Land: Natural Earth via world-atlas (public domain). */
export class Globe {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  spin = new THREE.Group();
  markers: THREE.Sprite[] = [];
  canvas: HTMLCanvasElement;
  t = 0;

  constructor(canvas: HTMLCanvasElement, glow: THREE.Texture) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.camera.position.copy(GLOBE_VIEW);
    this.camera.lookAt(0, 0, 0);
    this.scene.add(this.spin);
    this.spin.rotation.x = 0.32;

    const R = 1;
    // body
    this.spin.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.995, 64, 64), new THREE.MeshBasicMaterial({ color: 0x0d0d0f })));
    // graticule
    const gm = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.09 });
    for (let lat = -60; lat <= 60; lat += 30) this.spin.add(circle(lat, null, R * 1.001, gm));
    for (let lon = 0; lon < 180; lon += 30) this.spin.add(circle(null, lon, R * 1.001, gm));

    // land dots
    const land = feature(land110 as never, (land110 as never as { objects: { land: never } }).objects.land) as unknown as { features: { geometry: { type: string; coordinates: Ring[] | Ring[][] } }[] };
    const polys: { rings: Ring[]; box: [number, number, number, number] }[] = [];
    for (const f of land.features) {
      const g = f.geometry;
      const list = (g.type === "Polygon" ? [g.coordinates] : g.coordinates) as Ring[][];
      for (const rings of list) {
        let x0 = 180, x1 = -180, y0 = 90, y1 = -90;
        for (const [x, y] of rings[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
        polys.push({ rings, box: [x0, y0, x1, y1] });
      }
    }
    const pos: number[] = [];
    const N = 26000;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = golden * i;
      const lat = Math.asin(y) * 180 / Math.PI;
      let lon = (Math.atan2(Math.sin(th) * r, Math.cos(th) * r) * 180) / Math.PI;
      if (onLand(lon, lat, polys)) {
        const v = ll(lat, lon, R * 1.002);
        pos.push(v.x, v.y, v.z);
      }
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    this.spin.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xbfc4cc, size: 0.0105, transparent: true, opacity: 0.85, sizeAttenuation: true })));

    // markers
    for (const c of COUNTRIES) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0x7fe3ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.position.copy(ll(c.lat, c.lon, R * 1.01));
      s.scale.setScalar(0.075);
      this.spin.add(s);
      this.markers.push(s);
      const stem = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([ll(c.lat, c.lon, R), ll(c.lat, c.lon, R * 1.07)]),
        new THREE.LineBasicMaterial({ color: 0x7fe3ff, transparent: true, opacity: 0.7 })
      );
      this.spin.add(stem);
    }
    // atmosphere rim
    const rim = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.06, 64, 64),
      new THREE.ShaderMaterial({
        transparent: true, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `varying vec3 vN; void main(){ float k = pow(0.72 - dot(vN, vec3(0,0,1.0)), 3.0); gl_FragColor = vec4(vec3(0.55,0.62,0.75) * k, k); }`,
      })
    );
    this.scene.add(rim);
    this.resize();
    // the canvas takes its size from the page around it (the words above it on a phone): follow it
    new ResizeObserver(() => this.resize()).observe(canvas);
  }

  /** Size the drawing to the canvas and stand the camera back far enough for the whole globe, with its glow and
   *  the stems of its markers, to show: it fills the canvas's height where the canvas is wide, its width where it
   *  is narrow (a phone), and never more than it did on a wide screen. */
  resize() {
    const r = this.canvas.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    this.renderer.setSize(r.width, r.height, false);
    this.camera.aspect = r.width / r.height;
    this.camera.position.copy(GLOBE_VIEW).multiplyScalar(globeDistance(this.camera.fov, this.camera.aspect, GLOBE_VIEW.length()) / GLOBE_VIEW.length());
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
  }

  /** progress 0..1 through the reach section turns the globe from the Americas to Asia. */
  render(progress: number, dt: number) {
    this.t += dt;
    this.spin.rotation.y = -1.2 - progress * 2.6 - this.t * 0.02;
    const pulse = 1 + 0.25 * Math.sin(this.t * 2.6);
    this.markers.forEach((m, i) => m.scale.setScalar(0.07 * (i % 2 ? pulse : 2 - pulse)));
    this.renderer.render(this.scene, this.camera);
  }
}

function ll(lat: number, lon: number, r: number) {
  const phi = (90 - lat) * (Math.PI / 180);
  const th = (lon + 180) * (Math.PI / 180);
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
}

function circle(lat: number | null, lon: number | null, r: number, m: THREE.Material) {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 128; i++) {
    const a = (i / 128) * 360;
    pts.push(lat !== null ? ll(lat, a - 180, r) : ll(a - 180 > 90 ? 180 - (a - 180) : a - 180, lon!, r));
  }
  if (lon !== null) {
    pts.length = 0;
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0);
      v.applyAxisAngle(new THREE.Vector3(0, 1, 0), (lon * Math.PI) / 180);
      pts.push(v);
    }
  }
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), m);
}

function inRing(x: number, y: number, ring: Ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function onLand(lon: number, lat: number, polys: { rings: Ring[]; box: [number, number, number, number] }[]) {
  for (const p of polys) {
    const b = p.box;
    if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3]) continue;
    if (!inRing(lon, lat, p.rings[0])) continue;
    let hole = false;
    for (let k = 1; k < p.rings.length; k++) if (inRing(lon, lat, p.rings[k])) { hole = true; break; }
    if (!hole) return true;
  }
  return false;
}
