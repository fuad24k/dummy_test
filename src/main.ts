import "./style.css";
import Lenis from "lenis";
import { Raycaster, Vector2, Vector3 } from "three";
import { Stage, ZONES } from "./scene";
import { Globe } from "./globe";
import { groundY } from "./terrain";
import { STORY, SOLO, NETWORK_BEATS, breakScreens, sample, type Pose, type V3 } from "./pose";
import { flight, installSound } from "./sound";
import { installGate } from "./gate";
import { JETS, LEAD_CALLOUTS } from "./jets";
import { framePose, placeLabels, safeFrame, soloPlace, type Box, type Screen, type Solo } from "./frame";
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
// (the on-screen checks in tools/tests/browser read the stage and the globe through these; dev server only)
if (import.meta.env.DEV) Object.assign(window, { stage, __globe: globe });

/* ---------------- static content ---------------- */
const cardsEl = $("#cards");
/** The north-east arrow, drawn: the ↗ character is shown as a coloured emoji on iPhones (style.css, svg.ne). */
const ARROW = `<svg class="ne" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 9 9 3M4.2 3H9v4.8" /></svg>`;
// Each card has its own picture in two shapes: upright for a column card, wide for a card that is wider than tall
// (the first card on a wide screen; every card where one column is 540 px or wider, up to the 820 px breakpoint).
const cardSet = (name: string, shape: "tall" | "wide") =>
  (shape === "tall" ? [440, 880] : [820, 1640]).map((w) => `images/cards/${name}-${shape}-${w}.webp ${w}w`).join(", ");
CARDS.forEach((c, i) => {
  const a = document.createElement("a");
  a.className = "card";
  a.href = c.href;
  a.target = "_blank";
  a.rel = "noopener";
  const wide = i === 0
    ? `<source media="(min-width: 821px)" srcset="${cardSet(c.img, "wide")}" sizes="min(822px, 64vw)" /><source media="(min-width: 540px)" srcset="${cardSet(c.img, "wide")}" sizes="calc(100vw - 40px)" />`
    : `<source media="(min-width: 540px) and (max-width: 820px)" srcset="${cardSet(c.img, "wide")}" sizes="calc(100vw - 40px)" />`;
  const img = `<img src="images/cards/${c.img}-tall-880.webp" srcset="${cardSet(c.img, "tall")}" sizes="(max-width: 820px) calc(100vw - 40px), min(404px, 31vw)" width="880" height="1000" alt="" loading="lazy" decoding="async" data-card="${c.img}" />`;
  a.innerHTML = `<picture>${wide}${img}</picture><span class="num mono">0${i + 1}</span><span class="go" aria-hidden="true">${ARROW}</span><h3>${c.title}</h3><p>${c.text}</p>`;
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
const zoneTags = ZONES.map((z) => {
  const d = document.createElement("div");
  d.className = `tag zone${z.kind === "industry" ? " hot" : ""}`;
  // (the words in "more" are left off on a small screen, where the map is small: "IT partners · 6" reads "IT · 6")
  const more = (s: string) => `<span class="more">${s}</span>`;
  const label = z.label.replace(/ (partners|& .+)$/, more);
  const count = z.kind === "core" ? more(` · ${z.sub}`) : ` · ${z.sub ?? z.members?.length}`;
  d.innerHTML = `${label}${count}${z.members ? `<span class="names">${z.members.join("<br>")}</span>` : ""}`;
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
   Each mark has a home: a point of the picture (across, down, as shares of the screen). It is pinned to the land
   the camera sees there, so the marks are spread over the ground under the flight on any screen; when the ground
   has carried it far enough it fades and is pinned again at home, so it never pops. */
const MARKS: { label: string; at: [number, number] }[] = [
  { label: "Operations", at: [0.16, 0.57] },
  { label: "Users and roles", at: [0.44, 0.5] },
  { label: "Data", at: [0.68, 0.6] },
  { label: "Integrations", at: [0.86, 0.53] },
  { label: "Reporting", at: [0.3, 0.64] },
  { label: "Payments", at: [0.78, 0.47] },
  { label: "Compliance", at: [0.1, 0.46] },
  { label: "Support", at: [0.56, 0.67] },
];
const markRay = new Raycaster();
/** The land the camera sees at a point of the picture (shares of the screen): where that line of sight meets it. */
function landAt(u: number, v: number) {
  markRay.setFromCamera(new Vector2(u * 2 - 1, 1 - v * 2), stage.camera);
  const o = markRay.ray.origin, d = markRay.ray.direction;
  const under = (s: number) => o.y + d.y * s <= stage.groundAt(o.x + d.x * s, o.z + d.z * s);
  let far = 60;
  while (far < 4000 && !under(far)) far += 30;
  let near = far - 30;
  for (let n = 0; n < 6; n++) { const mid = (near + far) / 2; if (under(mid)) far = mid; else near = mid; }
  return { x: o.x + d.x * far, z: o.z + d.z * far };
}
const marksEl = document.createElement("div");
marksEl.id = "marks";
marksEl.setAttribute("aria-hidden", "true");
marksEl.innerHTML = MARKS.map((m, i) => `<div class="mark"><i></i><span class="mono">Field ${String(i + 1).padStart(2, "0")} · ${m.label}</span></div>`).join("");
document.body.appendChild(marksEl);
const markEls = Array.from(marksEl.children) as HTMLElement[];
/** where each mark is pinned (terrain x and z), the terrain's offset when it was, and the metres it started with */
const markPins = MARKS.map(() => ({ x: 0, z: 0, set: false, ox: 0, oz: 0, head: 0 }));
/** each mark's label: how wide it is, and how much of it shows (it fades out while an aircraft passes over it) */
const markLabel = MARKS.map(() => ({ w: 0, show: 1 }));
const mv = new Vector3();
const CALLOUT_ANCHORS: V3[] = LEAD_CALLOUTS;

/* ---------------- labels that find their own place ----------------
   The tags on the aircraft, the names on the land and the two build panels move with the scene. Each has a few
   places it may take around the thing it names; every frame it takes the first one that lies on no aircraft, on no
   words and on no other label (placeLabels in src/frame.ts), and it fades out and in when it has to move. One
   that fits nowhere is left out. */
function labelSet(els: HTMLElement[]) {
  const pick = els.map(() => -1), fade = els.map(() => 0);
  let size: [number, number][] = [];
  return {
    /** (dev server only: what the last frame was laid out from, for tools/tests/browser) */
    last: null as unknown,
    measure: () => void (size = els.map((el) => [el.offsetWidth, el.offsetHeight])),
    size: (i: number) => size[i] ?? [0, 0],
    /** `cands[i]`: the top-left corners label i may take (none: it is not shown); `want[i]`: its opacity in place;
     *  `sizes`: the labels' sizes this frame, when they are not the measured ones */
    update(cands: [number, number][][], want: number[], obstacles: Box[], frame: Box, dt: number, onPlace?: (i: number, k: number) => void, sizes = size) {
      const boxes = cands.map((list, i) => list.map(([x, y]) => ({ l: x, t: y, r: x + (sizes[i]?.[0] ?? 0), b: y + (sizes[i]?.[1] ?? 0) })));
      const placed = (ks: number[]) => ks.filter((k) => k >= 0).length;
      let next = placeLabels(boxes, obstacles, frame, pick);
      // one is left out while the others hold their places: lay them all out afresh if that shows more of them
      if (placed(next) < boxes.filter((b) => b.length).length) {
        const fresh = placeLabels(boxes, obstacles, frame);
        if (placed(fresh) > placed(next)) next = fresh;
      }
      if (import.meta.env.DEV) this.last = { boxes, obstacles, frame, next };
      els.forEach((el, i) => {
        if (next[i] !== pick[i] && pick[i] >= 0 && fade[i] > 0.02 && cands[i][pick[i]]) fade[i] = Math.max(0, fade[i] - dt * 9);
        else {
          if (next[i] !== pick[i]) fade[i] = 0;
          pick[i] = next[i];
          if (pick[i] >= 0) fade[i] = Math.min(1, fade[i] + dt * 7);
        }
        const at = pick[i] >= 0 ? cands[i][pick[i]] : undefined;
        el.style.opacity = String(at ? want[i] * fade[i] : 0);
        if (at) {
          el.style.transform = `translate(${at[0]}px, ${at[1]}px)`;
          onPlace?.(i, pick[i]);
        }
      });
    },
    hide: () => els.forEach((el, i) => { el.style.opacity = "0"; pick[i] = -1; fade[i] = 0; }),
  };
}
const tagSet = labelSet(formationTags);
const zoneSet = labelSet(zoneTags);
const panelSet = labelSet(panels);
if (import.meta.env.DEV) Object.assign(window, { __labels: { tags: tagSet, zones: zoneSet, panels: panelSet } });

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

/* ---------------- the screen: what is measured once per size ----------------
   Where the words of each pinned frame sit, so the aircraft can be framed between them (src/frame.ts). */
const HULLS = JETS.map((j) => j.boxes);
let screen: Screen = { w: 1, h: 1, nav: 60 };
/** where the lead goes in each frame that shows it alone */
let solos: Record<string, Solo> = {};
/** the specs: true when there is no room for a note on either side of the lead, and they show one at a time under it */
let stacked = false;
/** the place of the specs' notes when they are stacked */
let slot: Box = { l: 0, t: 0, r: 0, b: 0 };
/** the words of each pinned frame that labels and aircraft stay clear of, by chapter (and beat) */
let words: Record<string, Box[]> = {};
/** An element's box inside its pinned frame: the screen, while the frame is pinned. Laid-out boxes, so the small
 *  slide a beat makes while it fades in does not count. */
function boxOf(el: HTMLElement | null): Box | null {
  if (!el || !el.offsetWidth) return null;
  let l = 0, t = 0;
  for (let e: HTMLElement | null = el; e && !e.classList.contains("sticky"); e = e.offsetParent as HTMLElement | null) { l += e.offsetLeft; t += e.offsetTop; }
  return { l, t, r: l + el.offsetWidth, b: t + el.offsetHeight };
}
/** The flight log's box for a frame: bottom right on wide screens (phones show it on the opening frame only). */
function logBox(key: string): Box | null {
  const rows = TELEMETRY[key] ?? [];
  if (isSmall() || !rows.length) return null;
  const pad = clamp(innerWidth * 0.032, 20, 48);
  const wide = Math.max(...rows.map((r) => r.t.length)) * 6.9 + 6, tall = rows.length * 19.5;
  return { l: screen.w - pad - wide, t: screen.h - pad + 4 - tall, r: screen.w - pad, b: screen.h - pad + 4 };
}
function layout() {
  screen = { w: stage.w, h: stage.h, nav: Math.round($("#nav").getBoundingClientRect().bottom), hero: boxOf($(".hero-copy"))?.b };
  const pad = clamp(innerWidth * 0.032, 20, 48);
  const ppm = (p: Pose) => screen.h / 2 / Math.tan((p.fov * Math.PI) / 360) / p.cam[1];
  const both = (a: Box | null, b: Box | null) => [a, b].filter(Boolean) as Box[];

  // the specs: a note either side of the lead where there is room for one, else one at a time under it
  const specs = $("#specs .sticky");
  const room = screen.w / 2 - HULLS[0][1][0] * ppm(SOLO.specs) - 40 - pad;
  stacked = room < 210 || screen.h < 560;
  specs.classList.toggle("stack", stacked);
  specs.style.setProperty("--cw", `${Math.round(Math.min(300, Math.max(room, 120)))}px`);
  calloutSize = callouts.map((c) => [c.offsetWidth, c.offsetHeight]);
  const tallest = Math.max(...calloutSize.map((s) => s[1]));
  const foot = boxOf($("#mission .caption"))?.b ?? screen.h - pad;
  slot = { l: pad, t: foot - tallest, r: pad + callouts[0].offsetWidth, b: foot };
  solos = { specs: soloPlace(screen, HULLS[0], ppm(SOLO.specs), stacked ? { caption: slot } : {}) };

  words = {};
  for (const id of ["mission", "network"]) $$(`#${id} .beat`).forEach((b, i) => {
    const title = boxOf(b.querySelector<HTMLElement>(".big")), caption = boxOf(b.querySelector<HTMLElement>(".caption")), log = logBox(`${id}-${i}`);
    words[`${id}-${i}`] = [title, caption, log].filter(Boolean) as Box[];
    if (id === "mission" && SOLO[`mission-${i}`]) solos[`mission-${i}`] = soloPlace(screen, HULLS[0], ppm(SOLO[`mission-${i}`]), { title, caption, side: log });
  });
  words.formation = both(boxOf($("#formation .big")), boxOf($("#formation .statement")));

  tagSet.measure();
  panelSet.measure();
  // the names on the land come in two sizes: with their members listed, and the name alone
  zoneFull = zoneTags.map((el) => { el.classList.remove("brief"); return [el.offsetWidth, el.offsetHeight]; });
  zoneBrief = zoneTags.map((el) => { el.classList.add("brief"); const s: [number, number] = [el.offsetWidth, el.offsetHeight]; el.classList.remove("brief"); return s; });
  markEls.forEach((el, i) => (markLabel[i].w = (el.lastElementChild as HTMLElement).offsetWidth));
}
let zoneFull: [number, number][] = [], zoneBrief: [number, number][] = [], calloutSize: [number, number][] = [];
const ftitle = $("#formation .big"), fstate = $("#formation .statement");

/* ---------------- scroll ---------------- */
// Light smoothing: the page answers the wheel at once and settles in a few frames.
const lenis = new Lenis({ lerp: 0.14, smoothWheel: !reduced, wheelMultiplier: 1.2, touchMultiplier: 1.4 });
installGate((x, y, slop) => stage.hitsCockpit(x, y, slop), { onOpen: () => lenis.stop(), onClose: () => lenis.start() });
installSound(document.querySelector<HTMLButtonElement>("#sound-btn"));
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
const nav = $("#nav");
const fade = $("#fade");
let grounded = false;
let lastName = "";
let lastNow = 0;

function frame(now: number) {
  lenis.raf(now);
  const y = lenis.scroll;
  // the sticky frames are 100vh tall; on a phone that is the tall viewport, which the stage measures
  const vh = stage.h;

  // active section: the last one whose top has passed
  let active = secs[0];
  for (const s of secs) if (s.top <= y + 2) active = s;
  const local = (s: Sec) => clamp((y - s.top) / Math.max(s.height - vh, 1));
  // Past its end a pinned frame scrolls away while the next section comes up over the scene. The chapter's progress
  // runs on through that stretch at the same pace (to height / (height - vh)), for a story that is keyed past 1.
  const exitOf = (s: Sec) => clamp((y - (s.top + s.height - vh)) / vh) * (vh / Math.max(s.height - vh, 1));

  const story = STORY[active.id];
  const showStage = !!story;
  canvas.style.visibility = showStage ? "visible" : "hidden";
  if (!story) flight(null);
  let pose: Pose | null = null;
  let t = 0;
  if (story) {
    t = local(active);
    // The story's pose, then the shot of it for this screen: a wider lens on tall screens, the lead placed between
    // the words where it is shown alone, the camera back far enough for every aircraft to be whole (src/frame.ts).
    const solo = active.id === "mission" ? solos[t < 0.465 ? "mission-1" : "mission-3"] : solos.specs;
    const shot = framePose(sample(story, t + exitOf(active), active.id), active.id, t, screen, HULLS, solo ?? null);
    pose = shot.pose;
    stage.apply(pose, shot.lens);
    // a rush of air just before each of the lead's rolls (src/sound.ts)
    flight(active.id === "network" ? breakScreens(t + exitOf(active)) : null);
    stage.render();
  }
  const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
  lastNow = now;
  // what labels stay clear of in this frame: every aircraft on stage, and the frame's own words while they show
  const jetBoxes = pose ? stage.jetBoxes() : [];
  const inFrame = safeFrame(screen);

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
    // a mark is on the ground: it is left out while an aircraft flies over it, or the frame's words lie on it
    const over = [...jetBoxes.flat(), ...(words["mission-0"] ?? [])];
    MARKS.forEach((m, i) => {
      const pin = markPins[i];
      let travelled = pin.head + Math.hypot(off.x - pin.ox, off.y - pin.oz);
      if (!pin.set || travelled > 460) {
        // the first time, each mark counts as some way along its path, so they never all fade together
        const land = landAt(m.at[0], m.at[1]);
        pin.head = pin.set ? 0 : 40 + ((i * 97) % 300);
        pin.x = land.x + off.x;
        pin.z = land.z + off.y;
        pin.ox = off.x;
        pin.oz = off.y;
        pin.set = true;
        travelled = pin.head;
      }
      const life = clamp(travelled / 40) * (1 - clamp((travelled - 380) / 80));
      // world position = terrain spot minus the distance flown
      mv.set(pin.x - off.x, groundY(pin.x, pin.z), pin.z - off.y);
      const dist = mv.distanceTo(cam);
      const sp = stage.projectWorld(mv);
      const el = markEls[i];
      const size = clamp(26000 / dist, 20, 64);
      const lab = markLabel[i];
      // the square with its label above it; the label runs to the left where the right would cut it
      const l = sp.x - size / 2, wide = Math.max(size, lab.w);
      const flip = l + wide > screen.w - 12;
      if (el.classList.contains("flip") !== flip) el.classList.toggle("flip", flip);
      const box: Box = flip ? { l: l + size - wide, t: sp.y - size / 2 - 20, r: l + size, b: sp.y + size / 2 } : { l, t: sp.y - size / 2 - 20, r: l + wide, b: sp.y + size / 2 };
      const clear = !over.some((o) => box.l < o.r + 6 && box.r + 6 > o.l && box.t < o.b + 6 && box.b + 6 > o.t);
      lab.show = clamp(lab.show + (clear ? dt * 6 : -dt * 9));
      // it fades before any side of the screen would cut it, and under the bar at the top
      const edge = clamp(Math.min((box.l - 8) / 50, (screen.w - 8 - box.r) / 50, (box.t - screen.nav - 4) / 30, (screen.h - 12 - box.b) / 40));
      const o = sp.behind ? 0 : life * lab.show * edge;
      el.style.opacity = String(o);
      if (o <= 0) return;
      el.style.transform = `translate(${l}px, ${sp.y - size / 2}px)`;
      el.style.setProperty("--s", `${size}px`);
    });
  } else markPins.forEach((p) => (p.set = false));

  // ---- specs callouts ----
  let svg = "";
  if (active.id === "specs") {
    const w = screen.w;
    const wing = jetBoxes[0]?.[1];
    const log = logBox("specs");
    callouts.forEach((el, i) => {
      const a = stage.projectJet(0, CALLOUT_ANCHORS[i]);
      if (stacked) {
        // No room beside the aircraft: one note at a time in the slot under it, and its number on the airframe
        // at the point it speaks of.
        const s = 0.18 + i * 0.19;
        const o = i < 3 ? band(t, s, s + 0.04, s + 0.15, s + 0.19) : band(t, s, s + 0.04, 0.9, 0.96);
        const out = a.x < w / 2 - 4 ? -1 : 1;
        el.style.opacity = String(o);
        el.style.transform = `translate(${slot.l}px, ${slot.t}px)`;
        svg += `<circle cx="${a.x}" cy="${a.y}" r="2.4" opacity="${(0.35 + 0.65 * o) * band(t, 0.16, 0.2, 0.9, 0.96)}"/>`;
        if (o > 0.01) svg += `<circle class="ring" cx="${a.x}" cy="${a.y}" r="9" opacity="${o}"/><text x="${a.x + out * 16}" y="${a.y + 3.5}" text-anchor="${out < 0 ? "end" : "start"}" opacity="${o}">0${i + 1}</text>`;
        return;
      }
      const o = band(t, 0.2 + i * 0.1, 0.3 + i * 0.1, 0.86, 0.96);
      const right = el.dataset.side === "right";
      const [cw, ch] = calloutSize[i] ?? [300, 100];
      // beside the aircraft: never nearer than 40 px to its wing, never past the side of the screen
      const x = right ? Math.max(w * 0.66, (wing?.r ?? w / 2) + 40) : Math.min(w * 0.09, (wing?.l ?? w / 2) - 40 - cw);
      // the lower right note stays clear of the flight log, and none leaves the bottom of the screen
      const yy = Math.min(a.y - 14, (right && log ? log.t - 16 : slot.b) - ch);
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

  // ---- formation: title, statement, and a tag on each aircraft ----
  const ftt = active.id === "formation" ? t : y < secs.find((s) => s.id === "formation")!.top ? 0 : 1;
  const fo = [band(ftt, 0.12, 0.26, 0.88, 0.98), band(ftt, 0.32, 0.46, 0.88, 0.98)];
  ftitle.style.opacity = String(fo[0]);
  fstate.style.opacity = String(fo[1]);
  fstate.style.transform = `translateY(${(1 - band(ftt, 0.32, 0.46)) * 20}px)`;
  if (active.id === "formation" && pose) {
    const small = isSmall();
    const want: number[] = [];
    const cands = formationTags.map((_, i): [number, number][] => {
      // on a phone only the lead is named, and its tag bows out before the flight breaks around it
      want[i] = i > 0 && small ? 0 : band(t, 0.3 + i * 0.05, 0.4 + i * 0.05, 0.9, 1) * (small ? 1 - clamp((t - 0.55) / 0.12) : 1);
      const parts = jetBoxes[i];
      if (want[i] <= 0.01 || parts?.length !== 2) return [];
      const [fore, wing] = parts;
      const [tw, th] = tagSet.size(i);
      const l = Math.min(fore.l, wing.l), r = Math.max(fore.r, wing.r), top = Math.min(fore.t, wing.t), bot = Math.max(fore.b, wing.b);
      const cx = (l + r) / 2, cy = (top + bot) / 2, mid = (fore.t + fore.b) / 2 - th / 2;
      // the lead: beside its nose; an escort: behind its tail, ahead of its nose, then at either wing tip
      if (i === 0) return [[fore.r + 40, mid], [fore.l - 40 - tw, mid], [cx - tw / 2, top - th - 10], [cx - tw / 2, bot + 50]];
      const outer: [number, number] = i % 2 ? [l - tw - 10, cy - th / 2] : [r + 10, cy - th / 2];
      const inner: [number, number] = i % 2 ? [r + 10, cy - th / 2] : [l - tw - 10, cy - th / 2];
      return [[cx - tw / 2, bot + (bot - top) * 0.3 + 6], [cx - tw / 2, top - th - 10], outer, inner];
    });
    const shown = (words.formation ?? []).filter((_, k) => fo[k] > 0.05);
    tagSet.update(cands, want, [...jetBoxes.flat(), ...shown], inFrame, dt);
  } else tagSet.hide();

  // ---- beats (mission, network) ----
  let beatName = "";
  for (const id of ["mission", "network"]) {
    const sec = secs.find((s) => s.id === id)!;
    const beats = $$(`#${id} .beat`);
    const tt = active === sec ? t : y < sec.top ? -1 : 2;
    const n = beats.length;
    beats.forEach((b, i) => {
      const a = id === "network" ? NETWORK_BEATS[i] : i / n, e = id === "network" ? NETWORK_BEATS[i + 1] : (i + 1) / n;
      const o = band(tt, a + 0.02, a + 0.06, e - 0.05, e - 0.01) * (active === sec && pose ? pose.copy : 1);
      b.style.opacity = String(o);
      b.style.transform = `translateY(${(1 - clamp((tt - a - 0.02) / 0.04)) * 24}px)`;
      // the last beat keeps the name to the end of its chapter, so the ticker never falls back to the chapter's own
      if (active === sec && tt >= a && (tt < e || i === n - 1)) {
        beatName = BEAT_NAMES[id][i];
        setTelemetry(`${id}-${i}`);
      }
    });
  }

  // ---- build panels (mission beat 2): beside the lead, on open sky and land ----
  const po = active.id === "mission" && pose && !isSmall() ? band(t, 0.43, 0.47, 0.56, 0.59) : 0;
  if (po > 0.01) {
    const c = stage.projectJet(0, [0, 0, 0]);
    // the lead's forebody reaches across the right of the frame: the file tree hangs under it, the build log
    // stands over it
    const nose = jetBoxes[0]?.[0] ?? { l: c.x, t: c.y - 40, r: c.x + 400, b: c.y + 60 };
    const cands = panels.map((_, i): [number, number][] => {
      const [pw, ph] = panelSet.size(i);
      return i === 0
        ? [[nose.l + 40, nose.b + 12], [nose.l + 170, nose.b + 12], [nose.l - pw - 20, nose.b + 30], [nose.l + 40, nose.t - 12 - ph]]
        : [[Math.min(screen.w - pw - 40, c.x + 150), c.y - 210], [nose.l + 80, nose.t - 14 - ph], [nose.l + 220, nose.t - 14 - ph], [c.x - 80, c.y - 90 - ph]];
    });
    panelSet.update(cands, panels.map(() => po), [...jetBoxes.flat(), ...(words["mission-2"] ?? [])], inFrame, dt);
  } else panelSet.hide();

  // ---- network: a name on each region of the map ----
  const zo = active.id === "network" && pose ? pose.grid * (1 - pose.fade) * pose.copy : 0;
  if (pose && zo > 0.01) {
    // once the industries are on the map too, the partners keep their names and drop their lists
    const brief = pose.zones1 > 0.5;
    const want: number[] = [], sizes: [number, number][] = [], nodes: Box[] = [];
    const cands = zoneTags.map((el, i): [number, number][] => {
      const z = ZONES[i];
      const short = brief && z.kind !== "industry";
      if (el.classList.contains("brief") !== short) el.classList.toggle("brief", short);
      want[i] = (z.beat === 0 ? pose.zones0 : pose.zones1) * zo;
      const [tw, th] = (sizes[i] = (short ? zoneBrief[i] : zoneFull[i]) ?? [0, 0]);
      if (want[i] <= 0.01) return [];
      const gy = stage.groundAt(z.x, z.z) + 4;
      const c = stage.projectWorld(mv.set(z.x, gy, z.z)), e = stage.projectWorld(mv.set(z.x + z.r, gy, z.z)), n = stage.projectWorld(mv.set(z.x, gy, z.z - z.r));
      const rx = Math.abs(e.x - c.x), ry = Math.abs(c.y - n.y);
      // no name lies on the middle of a region, its own or another's
      nodes.push({ l: c.x - rx * 0.3, t: c.y - ry * 0.3, r: c.x + rx * 0.3, b: c.y + ry * 0.3 });
      const R: [number, number][] = [[c.x + rx * 0.6, c.y - ry * 0.9], [c.x + rx + 6, c.y - th / 2], [c.x + rx * 0.6, c.y + ry * 0.9 - th]];
      const L: [number, number][] = [[c.x - rx * 0.6 - tw, c.y - ry * 0.9], [c.x - rx - 6 - tw, c.y - th / 2], [c.x - rx * 0.6 - tw, c.y + ry * 0.9 - th]];
      const up = c.y - ry - 6 - th, down = c.y + ry + 6;
      const mid: [number, number][] = [[c.x - tw / 2, up], [c.x - tw / 2, down]];
      // (where the map is crowded: over or under the region but off to one side, or a row further out)
      const far: [number, number][] = [[c.x - rx * 0.3, up], [c.x + rx * 0.3 - tw, up], [c.x - rx * 0.3, down], [c.x + rx * 0.3 - tw, down], [c.x - tw / 2, up - th - 6], [c.x - tw / 2, down + th + 6]];
      // a region left of the middle is named on its left, one on the right on its right: the names open outward
      return z.x < 0 ? [...L, ...mid, ...R, ...far] : [...R, ...mid, ...L, ...far];
    });
    const beat = words[t < NETWORK_BEATS[1] ? "network-0" : "network-1"] ?? [];
    zoneSet.update(cands, want, [...jetBoxes.flat(), ...beat, ...nodes], inFrame, dt, undefined, sizes);
  } else zoneSet.hide();

  // ---- telemetry for non-beat chapters ----
  if (["hero", "specs"].includes(active.id)) setTelemetry(active.id);
  else if (!["mission", "network"].includes(active.id)) setTelemetry("");
  // on a phone the flight log shares the bottom edge with the story captions, so it shows only on the opening frame
  tele.style.opacity = isSmall() ? (active.id === "hero" ? "1" : "0") : active.id === "specs" ? String(band(t, 0.22, 0.32, 0.86, 0.96)) : String(pose ? pose.copy : 1);

  // ---- nav ticker ----
  const name = beatName || active.name;
  if (name !== lastName) {
    lastName = name;
    chapterName.textContent = name;
  }
  // The words of a flowing section pass under the bar as one scrolls. While such a section lies under it the bar
  // stands on the page's own ground, so they go under it and never through its words (over the story the bar is
  // clear and the scene shows through; the last screen has nothing that passes).
  const under = secs.some((s) => !s.sticky && s.id !== "footer" && s.top <= y + screen.nav && s.top + s.height > y + screen.nav);
  if (under !== grounded) nav.classList.toggle("grounded", (grounded = under));

  // ---- globe ----
  const reach = secs.find((s) => s.id === "reach")!;
  if (y + vh > reach.top && y < reach.top + reach.height) globe.render(clamp((y - reach.top) / Math.max(reach.height - vh, 1)), 1 / 60);

  requestAnimationFrame(frame);
}

/* ---------------- the still for the footer ---------------- */
// (the ecosystem cards carry their own pictures now, so nothing else is rendered while the page boots)
async function makeStills() {
  const base = sample(STORY.formation, 1);
  const lead = sample(STORY.specs, 0.6);
  const S = (o: Partial<Pose>): Pose => ({ ...base, rings: 0, rays: 0, fade: 0, grid: 0, scan: 0, life: 0, ...o });
  // the lead from straight above, whole: 27 m across and 45 m from ahead of its nose to the end of its flames. The
  // still holds the airframe with its engines lit but no flame behind them (a throttle under FLAME_FROM); the
  // flames are drawn live over it, where the still says they start (style.css, .burn), so they flicker.
  const img = $<HTMLImageElement>("#footer-img");
  img.src = await stage.still(S({ ...lead, cam: [0, 84, 4.51], look: [0, 0, 4.5], up: [0, 0, -1], burn: 0.25, cloud: 0, life: 0, solo: 0, fit: 0 }), 900, 1500, true);
  for (const f of stage.stillPlumes) {
    // the picture is 3 wide to 5 tall: the flame's run in fifths of its height (the plume's hot part, 0.8 of its
    // length, clear of the line under it), and its lean off straight down
    const dx = (f.ex - f.x) * 3 * 0.8, dy = (f.ey - f.y) * 5 * 0.8;
    const el = document.createElement("i");
    el.className = "burn";
    el.style.cssText = `--x: ${f.x}; --y: ${f.y}; --w: ${2.1 * f.r}; --l: ${Math.hypot(dx, dy) / 5}; --a: ${(-Math.atan2(dx, dy) * 180) / Math.PI}deg`;
    img.parentElement!.append(el);
  }
}

/* ---------------- go ---------------- */
async function start() {
  measure();
  layout();
  // A phone fires resize whenever its address bar slides in or out. Only a real change of the stage's box (a turn
  // of the phone, a new window size) re-lays the page; the bar alone changes nothing, so the flight never jumps.
  let lastW = innerWidth;
  addEventListener("resize", () => {
    const changed = stage.resize();
    if (!changed && innerWidth === lastW) return;
    lastW = innerWidth;
    globe.resize();
    measure();
    layout();
  });
  // The page grows after the first measure (the fonts arrive, the bench wraps its names anew): every section's
  // place is measured again whenever the page's height changes, or the bar at the top would name the wrong one.
  new ResizeObserver(() => { measure(); layout(); }).observe($("main"));
  document.fonts.ready.then(() => { measure(); layout(); });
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
