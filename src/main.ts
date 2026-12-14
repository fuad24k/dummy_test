import "./style.css";
import Lenis from "lenis";
import { Vector3 } from "three";
import { Stage, ZONES } from "./scene";
import { Globe } from "./globe";
import { groundY } from "./terrain";
import { STORY, sample, formation, type Pose, type V3 } from "./pose";
import { installGate } from "./gate";
import { BOOT, TELEMETRY, BEAT_NAMES, FORMATION_TAGS, CARDS, COUNTRIES, PANELS, BENCH, type Line } from "./content";

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = <T extends HTMLElement = HTMLElement>(s: string) => Array.from(document.querySelectorAll(s)) as T[];
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** 0 before a, rises to 1 by b, holds, falls to 0 between c and d. */
const band = (t: number, a: number, b: number, c = 2, d = 3) => clamp((t - a) / Math.max(b - a, 1e-6)) * (1 - clamp((t - c) / Math.max(d - c, 1e-6)));
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isSmall = () => innerWidth < 820;

/* ---------------- boot ---------------- */
const bootEl = $("#boot");
const bootLines = $(".boot-lines");
const bootBar = $(".boot-bar");
BOOT.forEach((l) => {
  const d = document.createElement("div");
  d.innerHTML = l;
  bootLines.appendChild(d);
});
const bootStart = performance.now();
const bootRows = Array.from(bootLines.children) as HTMLElement[];
bootRows.forEach((r, i) => setTimeout(() => r.classList.add("on"), 180 + i * 260));

/* ---------------- stage ---------------- */
const canvas = $<HTMLCanvasElement>("#stage");
const stage = new Stage(canvas);
const globe = new Globe($<HTMLCanvasElement>("#globe"), stage.glowTex);
if (import.meta.env.DEV) (window as unknown as { stage: Stage }).stage = stage;

/* ---------------- static content ---------------- */
const cardsEl = $("#cards");
CARDS.forEach((c, i) => {
  const a = document.createElement("a");
  a.className = "card";
  a.href = c.href;
  a.target = "_blank";
  a.rel = "noopener";
  a.innerHTML = `<img alt="" data-card="${i}" /><span class="num mono">0${i + 1}</span><span class="go" aria-hidden="true">↗</span><h3>${c.title}</h3><p>${c.text}</p>`;
  cardsEl.appendChild(a);
});
$("#country-list").innerHTML = COUNTRIES.map((c) => `<li>${c.name}</li>`).join("");

/* ---------------- bench: every name, as tigotek.net/about lists it ---------------- */
{
  const esc = (s: string) => s.replace(/&/g, "&amp;");
  const count = (g: string) => BENCH.find((b) => b.group === g)!.names.length;
  const stats: [number, string][] = [
    [count("IT partners"), "IT partners"],
    [count("Media partners"), "Media partners"],
    [count("Infrastructure partner"), "Infrastructure"],
    [count("Technology partners"), "Technology partners"],
    [count("Delivered for"), "Clients delivered for"],
    [COUNTRIES.length, "Countries"],
  ];
  $("#bench-stats").innerHTML = stats.map(([n, l]) => `<div><b data-n="${n}">0</b><span>${l}</span></div>`).join("");
  $("#bench-rows").innerHTML = BENCH.map(
    (b, i) => `<div class="bench-row${b.group === "Delivered for" ? " clients" : ""}">
      <div class="meta"><span class="idx mono">${String(i + 1).padStart(2, "0")} · ${String(b.names.length).padStart(2, "0")}</span><h3>${b.group}</h3><span class="note mono">${b.note}</span></div>
      <ul>${b.names.map((n, k) => `<li style="--i:${k}">${esc(n)}</li>`).join("")}</ul>
    </div>`
  ).join("");
  const partners = BENCH.filter((b) => b.group !== "Delivered for").flatMap((b) => b.names);
  const clients = BENCH.find((b) => b.group === "Delivered for")!.names;
  const track = (names: string[]) => { const h = names.map((n) => `<span>${esc(n)}</span>`).join(""); return h + h; };
  $("#mq1").innerHTML = track(partners);
  $("#mq2").innerHTML = track(clients);
  const io = new IntersectionObserver(
    (es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add("in");
      e.target.querySelectorAll<HTMLElement>("b[data-n]").forEach((b) => {
        const n = Number(b.dataset.n), t0 = performance.now();
        const tick = (now: number) => { const k = Math.min(1, (now - t0) / 1100); b.textContent = String(Math.round(n * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      });
      io.unobserve(e.target);
    }),
    { threshold: 0.35 }
  );
  $$(".bench-row, #bench-stats").forEach((el) => io.observe(el));
}

const tagsEl = $("#tags");
const formationTags = FORMATION_TAGS.map((t) => {
  const d = document.createElement("div");
  d.className = "tag";
  d.innerHTML = `${t.title}<small>${t.sub}</small>`;
  tagsEl.appendChild(d);
  return d;
});
const tagSize: number[] = [];
const zoneTags = ZONES.map((z) => {
  const d = document.createElement("div");
  d.className = `tag zone${z.kind === "industry" ? " hot" : ""}`;
  d.innerHTML = `${z.label}${z.sub ? ` · ${z.sub}` : z.members ? ` · ${z.members.length}` : ""}${z.members ? `<span class="names">${z.members.join("<br>")}</span>` : ""}`;
  tagsEl.appendChild(d);
  return d;
});

const panelsEl = $("#panels");
const panels = PANELS.map((p) => {
  const d = document.createElement("div");
  d.className = "panel";
  const body = p.body.replace(p.hl, `<span class="hl">${p.hl}</span>`);
  d.innerHTML = `<span class="hd">${p.head}</span>${body}`;
  panelsEl.appendChild(d);
  return d;
});

// HUD ring ticks
const ticks = $("#hud-rings .ticks");
for (let i = 0; i < 72; i++) {
  const a = (i / 72) * Math.PI * 2;
  const r0 = i % 6 === 0 ? 352 : 362, r1 = 372;
  ticks.insertAdjacentHTML("beforeend", `<line x1="${Math.cos(a) * r0}" y1="${Math.sin(a) * r0}" x2="${Math.cos(a) * r1}" y2="${Math.sin(a) * r1}" />`);
}
const rings = $("#hud-rings");
const lines = document.querySelector("#callout-lines") as SVGSVGElement;
const callouts = $$(".callout");

/* ---------------- ground marks ("Requirements mapped") ----------------
   Boxes pinned to fields on the terrain below the formation, moving with the ground as it slides past.
   Each mark has a home spot (world x, z) ahead of the camera; when the ground has carried it far enough
   it fades and is pinned again at home, so it never pops. */
const MARKS: { label: string; at: [number, number] }[] = [
  { label: "Operations", at: [-330, -880] },
  { label: "Users and roles", at: [-60, -960] },
  { label: "Data", at: [220, -900] },
  { label: "Integrations", at: [420, -820] },
  { label: "Reporting", at: [-460, -760] },
  { label: "Payments", at: [330, -980] },
  { label: "Compliance", at: [-200, -1000] },
  { label: "Support", at: [80, -800] },
];
const marksEl = document.createElement("div");
marksEl.id = "marks";
marksEl.setAttribute("aria-hidden", "true");
marksEl.innerHTML = MARKS.map((m, i) => `<div class="mark"><i></i><span class="mono">Field ${String(i + 1).padStart(2, "0")} · ${m.label}</span></div>`).join("");
document.body.appendChild(marksEl);
const markEls = Array.from(marksEl.children) as HTMLElement[];
const markPins = MARKS.map(() => ({ x: 0, z: 0, set: false }));
const mv = new Vector3();
const CALLOUT_ANCHORS: V3[] = [
  [0, 0.6, -14.5], // nose
  [-5.3, 0.9, -3], // left inlet spike
  [5.3, 0.9, 9], // right nacelle
  [-8.5, 0.4, 11], // left wing trailing edge
];

/* ---------------- menu ---------------- */
const menuBtn = $("#menu-btn");
const menu = $("#menu");
menuBtn.addEventListener("click", () => {
  const open = menu.hidden;
  menu.hidden = !open;
  menuBtn.setAttribute("aria-expanded", String(open));
});
$$("#menu a").forEach((a) =>
  a.addEventListener("click", (e) => {
    e.preventDefault();
    menu.hidden = true;
    menuBtn.setAttribute("aria-expanded", "false");
    const target = document.querySelector(a.getAttribute("href")!) as HTMLElement;
    lenis.scrollTo(target, { duration: 1.4 });
  })
);

/* ---------------- telemetry ---------------- */
const tele = $("#telemetry");
let teleKey = "";
function setTelemetry(key: string) {
  if (key === teleKey) return;
  teleKey = key;
  const list: Line[] = TELEMETRY[key] ?? [];
  tele.innerHTML = list.map((l) => `<div class="${l.c ?? ""}">${l.t}</div>`).join("");
  Array.from(tele.children).forEach((c, i) => setTimeout(() => teleKey === key && c.classList.add("on"), 90 + i * 140));
}

/* ---------------- sections ---------------- */
type Sec = { el: HTMLElement; id: string; name: string; top: number; height: number; sticky: boolean };
let secs: Sec[] = [];
function measure() {
  secs = $$("[data-chapter]").map((el) => {
    const r = el.getBoundingClientRect();
    return { el, id: el.dataset.chapter!, name: el.dataset.name ?? "", top: r.top + scrollY, height: el.offsetHeight, sticky: el.classList.contains("chapter") };
  });
}

/* ---------------- scroll ---------------- */
// Light smoothing: the page answers the wheel at once and settles in a few frames.
const lenis = new Lenis({ lerp: 0.14, smoothWheel: !reduced, wheelMultiplier: 1.2, touchMultiplier: 1.4 });
installGate((x, y, slop) => stage.hitsCockpit(x, y, slop), { onOpen: () => lenis.stop(), onClose: () => lenis.start() });
lenis.stop();
if (import.meta.env.DEV) {
  Object.assign(window, {
    __stage: stage,
    __go: (id: string, t: number) => {
      measure();
      const s = secs.find((x) => x.id === id)!;
      const y = s.top + t * Math.max(s.height - innerHeight, 1);
      lenis.scrollTo(y, { immediate: true, force: true });
      return y;
    },
  });
}

const chapterName = $("#chapter-name");
const fade = $("#fade");
let lastName = "";

function frame(now: number) {
  lenis.raf(now);
  const y = lenis.scroll;
  // the sticky frames are 100vh tall; on a phone that is the tall viewport, which the stage measures
  const vh = stage.h;

  // active section: the last one whose top has passed
  let active = secs[0];
  for (const s of secs) if (s.top <= y + 2) active = s;
  const local = (s: Sec) => clamp((y - s.top) / Math.max(s.height - vh, 1));

  const story = STORY[active.id];
  const showStage = !!story;
  canvas.style.visibility = showStage ? "visible" : "hidden";
  let pose: Pose | null = null;
  let t = 0;
  if (story) {
    t = local(active);
    pose = sample(story, t, active.id);
    // Tall screens: widen the lens on wide formation shots (not the single-jet top views, which already fit),
    // and centre the hero formation under the headline instead of beside it.
    const aspect = innerWidth / innerHeight;
    if (aspect < 1.2) {
      const beat = Math.min(4, Math.floor(t * 5));
      const wide = active.id === "hero" || active.id === "formation" || active.id === "network" || (active.id === "mission" && beat !== 1 && beat !== 3);
      if (wide) {
        const h = Math.tan((pose.fov * Math.PI) / 360) * ((active.id === "mission" ? 1.5 : 1.05) / aspect);
        pose = { ...pose, fov: Math.min(70, (Math.atan(h) * 360) / Math.PI) };
      }
      // the formation's break to both sides is wider than a phone: draw the wings in on tall screens
      const sq = active.id === "formation" ? clamp((t - 0.5) / 0.4) : active.id === "mission" ? 1 - clamp(t / 0.06) : 0;
      if (sq > 0) {
        const k = 1 - 0.5 * sq * sq * (3 - 2 * sq);
        pose = { ...pose, jets: pose.jets.map((j) => ({ ...j, p: [j.p[0] * k, j.p[1], j.p[2]] as [number, number, number] })) };
      }
      if (active.id === "hero") {
        const d: [number, number, number] = [64, 0, -40];
        pose = { ...pose, cam: [pose.cam[0] + d[0], pose.cam[1], pose.cam[2] + d[2]], look: [pose.look[0] + d[0], pose.look[1], pose.look[2] + d[2]] };
      }
    }
    stage.apply(pose);
    stage.render();
  }

  // ---- overlays per chapter ----
  const hero = secs.find((s) => s.id === "hero")!;
  const ht = hero === active ? t : y < hero.top ? 0 : 1;
  const heroCopy = $(".hero-copy");
  heroCopy.style.opacity = String(1 - clamp(ht / 0.42));
  heroCopy.style.transform = `translateY(${-ht * 60}px)`;
  ($(".scroll-cue") as HTMLElement).style.opacity = String(1 - clamp(ht / 0.15));
  ($(".kana") as HTMLElement).style.opacity = String(1 - clamp(ht / 0.42));

  // rays, rings, fade from the pose
  document.documentElement.style.setProperty("--rays", String(pose ? pose.rays : 0));
  fade.style.opacity = String(pose ? pose.fade : 0);

  // rings follow the lead jet
  if (pose && pose.rings > 0.01 && pose.grid < 0.5) {
    const c = stage.projectJet(0, [0, 0, 0]);
    rings.style.left = `${c.x}px`;
    rings.style.top = `${c.y}px`;
    rings.style.opacity = String(pose.rings);
    rings.style.rotate = `${now * 0.004}deg`;
  } else rings.style.opacity = "0";

  // ---- ground marks ----
  const mOn = active.id === "mission" && pose ? band(t, 0.035, 0.07, 0.15, 0.185) : 0;
  marksEl.style.opacity = String(mOn);
  if (mOn > 0.001) {
    const off = stage.terrain.offset;
    const cam = stage.camera.position;
    MARKS.forEach((m, i) => {
      const pin = markPins[i];
      // world position = terrain spot minus the distance flown
      let wx = pin.x - off.x, wz = pin.z - off.y;
      if (!pin.set || Math.hypot(wx - m.at[0], wz - m.at[1]) > 460) {
        // first pin: stagger each mark along its path so they never all fade together
        const shift = pin.set ? 0 : 40 + ((i * 97) % 340);
        pin.x = m.at[0] + off.x;
        pin.z = m.at[1] + shift + off.y;
        pin.set = true;
        wx = m.at[0];
        wz = m.at[1] + shift;
      }
      const travelled = Math.hypot(wx - m.at[0], wz - m.at[1]);
      const life = clamp(travelled / 40) * (1 - clamp((travelled - 380) / 80));
      mv.set(wx, groundY(pin.x, pin.z), wz);
      const dist = mv.distanceTo(cam);
      const sp = stage.projectWorld(mv);
      const el = markEls[i];
      const on = !sp.behind && sp.x > -40 && sp.x < innerWidth + 40 && sp.y > 60 && sp.y < innerHeight - 40;
      el.style.opacity = on ? String(life * clamp(Math.min(sp.x / 80, (innerWidth - sp.x) / 80))) : "0";
      if (!on) return;
      const size = clamp(26000 / dist, 20, 64);
      el.style.transform = `translate(${sp.x - size / 2}px, ${sp.y - size / 2}px)`;
      el.style.setProperty("--s", `${size}px`);
    });
  } else markPins.forEach((p) => (p.set = false));

  // ---- specs callouts ----
  let svg = "";
  if (active.id === "specs") {
    const w = innerWidth;
    const small = isSmall();
    callouts.forEach((el, i) => {
      const o = band(t, 0.2 + i * 0.1, 0.3 + i * 0.1, 0.86, 0.96);
      const a = stage.projectJet(0, CALLOUT_ANCHORS[i]);
      const right = el.dataset.side === "right";
      const cw = el.offsetWidth;
      const x = right ? (small ? w - cw - 20 : w * 0.66) : small ? 20 : w * 0.09;
      // keep the lower right label clear of the flight log
      const maxY = right ? innerHeight - 300 : innerHeight - 170;
      const yy = Math.min(a.y - 14, maxY);
      el.style.opacity = String(o);
      el.style.transform = `translate(${x}px, ${yy}px)`;
      if (o > 0.01) {
        const x0 = right ? x - 18 : x + cw + 18;
        const ly = yy + 14;
        // horizontal run from the label, then an elbow onto the airframe
        const kx = a.x + (right ? 36 : -36);
        const ex = x0 + (kx - x0) * o, ey = ly;
        svg += `<line x1="${x0}" y1="${ly}" x2="${ex}" y2="${ey}" opacity="${o}"/>`;
        if (o > 0.98) svg += `<line x1="${kx}" y1="${ly}" x2="${a.x}" y2="${a.y}" opacity="${o}"/><circle cx="${a.x}" cy="${a.y}" r="2.6"/>`;
      }
    });
  } else callouts.forEach((el) => (el.style.opacity = "0"));
  lines.innerHTML = svg;

  // ---- formation tags ----
  const formSec = active.id === "formation";
  formationTags.forEach((el, i) => {
    if (!formSec || !pose || (i > 0 && isSmall())) return void (el.style.opacity = "0");
    // on a phone the lead's tag would sit under a wingman once the flight breaks, so it bows out first
    const o = band(t, 0.3 + i * 0.05, 0.4 + i * 0.05, 0.9, 1) * (isSmall() ? 1 - clamp((t - 0.55) / 0.12) : 1);
    const off: V3 = i === 0 ? [7, 0, -4] : [5, 0, 0];
    const p = stage.projectJet(i, off);
    el.style.opacity = String(o);
    el.style.transform = `translate(${p.x}px, ${p.y - 10}px)`;
  });
  const fsec = $("#formation .sticky");
  const ftitle = fsec.querySelector(".big") as HTMLElement;
  const fstate = fsec.querySelector(".statement") as HTMLElement;
  const ftt = active.id === "formation" ? t : y < secs.find((s) => s.id === "formation")!.top ? 0 : 1;
  ftitle.style.opacity = String(band(ftt, 0.12, 0.26, 0.88, 0.98));
  fstate.style.opacity = String(band(ftt, 0.32, 0.46, 0.88, 0.98));
  fstate.style.transform = `translateY(${(1 - band(ftt, 0.32, 0.46)) * 20}px)`;

  // ---- beats (mission, network) ----
  let beatName = "";
  for (const id of ["mission", "network"]) {
    const sec = secs.find((s) => s.id === id)!;
    const beats = $$(`#${id} .beat`);
    const tt = active === sec ? t : y < sec.top ? -1 : 2;
    const n = beats.length;
    beats.forEach((b, i) => {
      const a = i / n, e = (i + 1) / n;
      const o = band(tt, a + 0.02, a + 0.06, e - 0.05, e - 0.01);
      b.style.opacity = String(o);
      b.style.transform = `translateY(${(1 - clamp((tt - a - 0.02) / 0.04)) * 24}px)`;
      if (active === sec && tt >= a && tt < e) {
        beatName = BEAT_NAMES[id][i];
        setTelemetry(`${id}-${i}`);
      }
    });
  }

  // ---- build panels (mission beat 2) ----
  const missionSec = secs.find((s) => s.id === "mission")!;
  const mt = active === missionSec ? t : -1;
  const po = isSmall() ? 0 : band(mt, 0.43, 0.47, 0.56, 0.59);
  panels.forEach((p, i) => {
    p.style.opacity = String(po);
    if (po > 0.01) {
      const c = stage.projectJet(0, [0, 0, 0]);
      const small = isSmall();
      const x = i === 0 ? (small ? 16 : Math.max(24, c.x - 420)) : small ? innerWidth - 200 : Math.min(innerWidth - 260, c.x + 150);
      const yy = i === 0 ? c.y + 60 : c.y - 210;
      p.style.transform = `translate(${x}px, ${yy}px)`;
    }
  });

  // ---- network zone tags ----
  // On a phone the zones sit close together on screen, so a tag that would cover one already placed is left out.
  const netSec = active.id === "network";
  const placed: [number, number, number, number][] = [];
  const smallNet = isSmall();
  zoneTags.forEach((el, i) => {
    const z = ZONES[i];
    if (!netSec || !pose) return void (el.style.opacity = "0");
    const on = z.beat === 0 ? pose.zones0 : pose.zones1;
    const p = stage.projectWorld(new Vector3(z.x + z.r * 0.6, stage.groundAt(z.x + z.r * 0.6, z.z - z.r * 0.9) + 4, z.z - z.r * 0.9));
    let o = on * pose.grid * (1 - pose.fade);
    if (smallNet && o > 0.01) {
      const w = (tagSize[i] ||= el.offsetWidth), h = 22;
      const box: [number, number, number, number] = [p.x, p.y, p.x + w, p.y + h];
      const offScreen = box[0] < 4 || box[2] > innerWidth - 4;
      if (offScreen || placed.some((b) => box[0] < b[2] + 6 && box[2] + 6 > b[0] && box[1] < b[3] + 4 && box[3] + 4 > b[1])) o = 0;
      else placed.push(box);
    }
    el.style.opacity = String(o);
    el.style.transform = `translate(${p.x}px, ${p.y}px)`;
  });

  // ---- telemetry for non-beat chapters ----
  if (["hero", "specs"].includes(active.id)) setTelemetry(active.id);
  else if (!["mission", "network"].includes(active.id)) setTelemetry("");
  // on a phone the flight log shares the bottom edge with the story captions, so it shows only on the opening frame
  tele.style.opacity = isSmall() ? (active.id === "hero" ? "1" : "0") : active.id === "specs" ? String(band(t, 0.22, 0.32, 0.86, 0.96)) : "1";

  // ---- nav ticker ----
  const name = beatName || active.name;
  if (name !== lastName) {
    lastName = name;
    chapterName.textContent = name;
  }

  // ---- globe ----
  const reach = secs.find((s) => s.id === "reach")!;
  if (y + vh > reach.top && y < reach.top + reach.height) globe.render(clamp((y - reach.top) / Math.max(reach.height - vh, 1)), 1 / 60);

  requestAnimationFrame(frame);
}

/* ---------------- stills for cards, CTA, footer ---------------- */
async function makeStills() {
  const D = Math.PI / 180;
  const base = sample(STORY.formation, 1);
  const lead = sample(STORY.specs, 0.6);
  const S = (o: Partial<Pose>): Pose => ({ ...base, rings: 0, rays: 0, fade: 0, grid: 0, scan: 0, life: 0, ...o });
  const poses: Pose[] = [
    S({ cam: [34, 52, 120], look: [-12, -4, 4], up: [0, 1, 0], fov: 30, jets: formation(0, 1), burn: 1, cloud: 1 }),
    S({ ...lead, cam: [46, 3, -4], look: [0, 0, 1], up: [0, 1, 0], fov: 30, burn: 0.8, cloud: 0.8, rings: 0, rays: 0, life: 0 }),
    S({ cam: [44, 16, -6], look: [24, 0, 12], up: [0, 1, 0], fov: 28, jets: formation(0, 1), burn: 0.9, cloud: 0.9 }),
    S({ cam: [0, -5, -78], look: [0, 1, 12], up: [0, 1, 0], fov: 30, jets: formation(0, 1), burn: 0.6, cloud: 0 }),
    S({ cam: [-80, 26, 62], look: [-46, 0, 22], up: [0, 1, 0], fov: 26, jets: formation(0, 1, [0, 0, 0], 4 * D, 24 * D), burn: 1, cloud: 0.9 }),
    S({ ...lead, cam: [0, 66, 0.01], look: [0, 0, 0], up: [0, 0, -1], blueprint: 1, burn: 0.4, cloud: 0.3, life: 0 }),
  ];
  const imgs = $$<HTMLImageElement>("img[data-card]");
  for (let i = 0; i < poses.length; i++) {
    const wide = i === 0 && !isSmall();
    imgs[i].src = await stage.still(poses[i], wide ? 1600 : 900, wide ? 920 : 920);
  }
  $<HTMLImageElement>("#cta-img").src = await stage.still(S({ ...lead, cam: [24, 9, -34], look: [0, 0, -3], up: [0, 1, 0], fov: 32, burn: 0.7, cloud: 0.8, life: 0 }), 1400, 1050);
  $<HTMLImageElement>("#footer-img").src = await stage.still(S({ ...lead, cam: [0, 60, 0.01], look: [0, 0, 0], up: [0, 0, -1], burn: 0.9, cloud: 0, life: 0 }), 1400, 1400, true);
}

/* ---------------- go ---------------- */
async function start() {
  measure();
  // A phone fires resize whenever its address bar slides in or out. Only a real change of the stage's box (a turn
  // of the phone, a new window size) re-lays the page; the bar alone changes nothing, so the flight never jumps.
  let lastW = innerWidth;
  addEventListener("resize", () => {
    const changed = stage.resize();
    if (!changed && innerWidth === lastW) return;
    lastW = innerWidth;
    globe.resize();
    measure();
  });
  const tm = performance.now();
  await stage.load((p) => bootBar.style.setProperty("--p", String(p)));
  if (import.meta.env.DEV) console.log("[boot] load ms", Math.round(performance.now() - tm));
  if (stage.missing.length && import.meta.env.PROD) {
    $(".boot-label").textContent = "Airframes unavailable";
    return;
  }
  const ts = performance.now();
  await makeStills();
  if (import.meta.env.DEV) console.log("[boot] stills ms", Math.round(performance.now() - ts));
  const wait = Math.max(0, 180 + BOOT.length * 260 + 500 - (performance.now() - bootStart));
  setTimeout(() => {
    bootEl.classList.add("done");
    lenis.start();
  }, wait);
  requestAnimationFrame(frame);
}
start();
