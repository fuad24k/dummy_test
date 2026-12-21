// On-screen check of the way out of the network chapter. Needs the site running (see lib.mjs).
//   node tools/tests/browser/break.mjs [device,device]
//
// Fuad's note 4: between the Industries frame and the bench the lead flies straight on while the four wingmen peel
// off sideways in banking arcs, scrubbed by the scroll, and no frame is empty and black. Checked on the real page:
// 1. the Industries frame still shows its words; once the break starts they are gone and the ticker keeps its name;
// 2. step by step through the break the lead stays on the centre line and climbs the picture, every wingman moves
//    outward and is banked into its own turn;
// 3. the last pinned frame and the frames while the bench comes up are pictures, not black, with the lead above the
//    bench's edge; nothing of the old frame (flight log, labels) lies over the bench;
// 4. the ticker never falls back to a chapter's own name at the end of a chapter that has beats.
import { launch, open, go, device, recorder } from "./lib.mjs";

const rec = recorder("the break before the bench");
const browser = await launch();
const names = (process.argv[2] || "desktop-1280x800,iphone-390x844").split(",");

/** What the page shows right now: words, ticker, where the aircraft are, how bright the visible scene is. */
const look = (page) =>
  page.evaluate(() => {
    const st = window.__stage;
    const num = (el) => (el ? Number(getComputedStyle(el).opacity) : 0);
    const gl = st.renderer.getContext();
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    st.apply(st.pose);
    st.render();
    const px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const bench = document.querySelector("#bench").getBoundingClientRect().top;
    // mean brightness (0..255) of the scene that is not under the bench (readPixels counts rows from the bottom)
    const open = Math.max(0, Math.min(1, bench / innerHeight));
    let sum = 0, n = 0;
    for (let y = Math.ceil(H * (1 - open)); y < H; y += 3) for (let x = 0; x < W; x += 3) { const i = (y * W + x) * 4; sum += (px[i] + px[i + 1] + px[i + 2]) / 3; n++; }
    return {
      w: innerWidth, h: innerHeight, bench,
      ticker: document.querySelector("#chapter-name").textContent,
      beats: [...document.querySelectorAll("#network .beat")].map(num),
      tags: [...document.querySelectorAll(".tag.zone")].map(num),
      tele: num(document.querySelector("#telemetry")), teleLines: document.querySelector("#telemetry").children.length,
      fade: num(document.querySelector("#fade")),
      stage: getComputedStyle(document.querySelector("#stage")).visibility,
      bright: n ? sum / n : 0,
      jets: st.jets.map((j, i) => ({ ...st.projectJet(i, [0, 0, 0]), roll: j.group.rotation.z, yaw: j.group.rotation.y, x3: j.group.position.x })),
    };
  });

for (const name of names) {
  const d = device(name);
  const page = await open(browser, d);
  const tag = (s) => `${d.name}: ${s}`;
  const { from, gone } = await page.evaluate(async () => {
    const { BREAK } = await import("/src/pose.ts");
    const el = document.querySelector("#network"), vh = document.querySelector("#stage").clientHeight;
    return { from: BREAK.from, gone: el.offsetHeight / (el.offsetHeight - vh) };
  });

  // 1. the words
  await go(page, { id: "network", t: from - 0.06 }, 1200);
  const before = await look(page);
  rec.check(tag("the Industries frame shows its title and its labels"), before.beats[1] > 0.9 && before.tags.filter((o) => o > 0.9).length >= 2 && before.ticker === "Industries",
    `title ${before.beats[1].toFixed(2)}, ${before.tags.filter((o) => o > 0.9).length} labels, ticker ${before.ticker}`);

  // 2. the break, step by step
  const steps = [];
  for (const t of [from + 0.04, from + 0.08, from + 0.12, from + 0.16, from + 0.2, 1]) {
    await go(page, { id: "network", t }, 1100);
    steps.push({ t, ...(await look(page)) });
  }
  const s0 = steps[0];
  rec.check(tag("once the break starts the words are gone"), steps.every((s) => s.beats.every((o) => o < 0.02) && s.tags.every((o) => o < 0.02) && s.tele < 0.02),
    `largest opacity left: title ${Math.max(...steps.flatMap((s) => s.beats)).toFixed(2)}, label ${Math.max(...steps.flatMap((s) => s.tags)).toFixed(2)}, flight log ${Math.max(...steps.map((s) => s.tele)).toFixed(2)}`);
  rec.check(tag("the ticker keeps the beat's name through the break"), steps.every((s) => s.ticker === "Industries"), steps.map((s) => s.ticker).join(", "));
  rec.check(tag("the lead stays on the centre line"), steps.every((s) => Math.abs(s.jets[0].x - s.w / 2) < s.w * 0.01 && Math.abs(s.jets[0].roll) < 0.05),
    `furthest off centre ${Math.max(...steps.map((s) => Math.abs(s.jets[0].x - s.w / 2))).toFixed(1)} px`);
  rec.check(tag("the lead climbs the picture at every step"), steps.every((s, i) => i === 0 || s.jets[0].y < steps[i - 1].jets[0].y - 2),
    steps.map((s) => Math.round(s.jets[0].y)).join(" > "));
  // The outer pair goes first; the inner pair flies on 45 m before it turns, so at the first step it is still
  // straight. From the second step on all four are in their turns.
  const deg = (r) => Math.round((r * 180) / Math.PI);
  rec.check(tag("the outer pair breaks first"), [3, 4].every((n) => Math.abs(s0.jets[n].yaw) > 0.08) && [1, 2].every((n) => Math.abs(s0.jets[n].yaw) < 0.03),
    `at the first step the wingmen are turned ${[1, 2, 3, 4].map((n) => deg(s0.jets[n].yaw)).join(", ")} degrees`);
  for (let n = 1; n < 5; n++) {
    const side = Math.sign(s0.jets[n].x3);
    rec.check(tag(`wingman ${n} moves outward at every step of its turn`), steps.every((s, i) => i < 2 || (s.jets[n].x3 - steps[i - 1].jets[n].x3) * side > 1),
      steps.map((s) => Math.round(s.jets[n].x3)).join(", ") + " m");
    // left of the lead: a left turn, left wing down (positive yaw and roll); right of it the mirror
    rec.check(tag(`wingman ${n} is turned and banked outward at every step of its turn`), steps.every((s, i) => i < 1 || (-side * s.jets[n].yaw > 0.02 && -side * s.jets[n].roll > 0.1)),
      steps.map((s) => `${deg(s.jets[n].yaw)}/${deg(s.jets[n].roll)}`).join(", ") + " degrees yaw/roll");
  }

  // 3. the frames that used to be black
  const end = steps[steps.length - 1];
  rec.check(tag("the last pinned frame is a picture with the lead in it"), end.fade < 0.02 && end.stage === "visible" && end.bright > 25 && end.jets[0].y > 40 && end.jets[0].y < end.h * 0.6,
    `fade ${end.fade.toFixed(2)}, mean brightness ${end.bright.toFixed(0)} of 255, lead ${Math.round(end.jets[0].y)} px down`);
  // On a tall screen the lens is widened to hold the map, which puts the lead lower in the picture (37% down on a
  // 390x844 phone when the bench starts, against 21% on a wide screen): there the bench reaches it past the half.
  for (const covered of d.w > d.h ? [0.25, 0.5, 0.7] : [0.25, 0.5]) {
    await go(page, { id: "network", t: 1 + covered * (gone - 1) }, 1100);
    const s = await look(page);
    rec.check(tag(`bench ${covered * 100}% up: the scene above it is a picture with the lead in it`),
      Math.abs(s.bench - s.h * (1 - covered)) < 4 && s.stage === "visible" && s.fade < 0.02 && s.bright > 18 && s.jets[0].y > 30 && s.jets[0].y < s.bench - s.h * 0.08,
      `bench edge ${Math.round(s.bench)} px, lead ${Math.round(s.jets[0].y)} px down, mean brightness above the bench ${s.bright.toFixed(0)}`);
    rec.check(tag(`bench ${covered * 100}% up: nothing of the old frame lies over it`), s.tele < 0.02 && s.tags.every((o) => o < 0.02) && s.beats.every((o) => o < 0.02) && s.ticker === "Industries",
      `flight log ${s.tele.toFixed(2)}, ticker ${s.ticker}`);
  }
  await go(page, { sel: "#bench", at: 0 }, 900);
  const bench = await look(page);
  rec.check(tag("at the bench the ticker says Bench and the stage rests"), bench.ticker === "Bench" && bench.stage === "hidden", `ticker ${bench.ticker}, stage ${bench.stage}`);

  // 4. the end of the mission chapter keeps its last beat's name too
  await go(page, { id: "mission", t: 1 }, 900);
  const mission = await look(page);
  rec.check(tag("the end of the mission chapter still reads Governance"), mission.ticker === "Governance", `ticker ${mission.ticker}`);

  rec.check(tag("no errors in the page"), page.errors.length === 0, page.errors.slice(0, 3).join(" | "));
  await page.context().close();
}
await browser.close();
rec.done();
