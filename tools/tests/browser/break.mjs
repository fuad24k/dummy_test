// On-screen check of the way out of the network chapter. Needs the site running (see lib.mjs).
//   node tools/tests/browser/break.mjs [device,device]
//
// Fuad's round 4 note: between the Industries frame and the bench the flight comes in close and large, the four
// wingmen break out to the sides, and the lead twists on toward the camera (a roll, a nearer roll, a half roll that
// takes some 30% of it out of the top, a last roll that fills the screen) and the screen goes black under the bench.
// Checked on the real page:
// 1. the Industries frame still shows its words; once the break starts they are gone and the ticker keeps its name;
// 2. the lead stays on the centre line and grows at every step of the approach; every wingman moves outward, turned
//    and banked into its turn, and is out of the picture before the lead's first roll is half done;
// 3. the lead's rolls come out where they should and it grows through them; on a wide screen the half roll leaves
//    its nose out of the top; the pinned frame lets go only once the screen is black, and nothing of the old frame
//    (flight log, labels) lies over the bench;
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
      jets: st.jets.map((j, i) => {
        // nose and tail ends, in the jet's own metres (src/jets.ts lengths): how long it stands in the picture
        const L = [32.74, 18.92, 18.92, 18.92, 18.92][i] / 2, n = st.projectJet(i, [0, 0, -L]), t = st.projectJet(i, [0, 0, L]);
        return { ...st.projectJet(i, [0, 0, 0]), nose: n.y, len: Math.hypot(n.x - t.x, n.y - t.y), roll: j.group.rotation.z, yaw: j.group.rotation.y, x3: j.group.position.x, on: j.group.visible };
      }),
    };
  });

for (const name of names) {
  const d = device(name);
  const page = await open(browser, d);
  const tag = (s) => `${d.name}: ${s}`;
  const { from, per, gone } = await page.evaluate(async () => {
    const { BREAK } = await import("/src/pose.ts");
    const el = document.querySelector("#network"), vh = document.querySelector("#stage").clientHeight;
    return { from: BREAK.from, per: (el.offsetHeight - vh) / vh, gone: el.offsetHeight / (el.offsetHeight - vh) };
  });
  // the break is paced in screens of scroll (src/pose.ts): s screens into it, as the chapter's progress
  const at = (s) => from + s / per;

  // 1. the words
  await go(page, { id: "network", t: from - 0.06 }, 1200);
  const before = await look(page);
  rec.check(tag("the Industries frame shows its title and its labels"), before.beats[1] > 0.9 && before.tags.filter((o) => o > 0.9).length >= 2 && before.ticker === "Industries",
    `title ${before.beats[1].toFixed(2)}, ${before.tags.filter((o) => o > 0.9).length} labels, ticker ${before.ticker}`);

  // 2. the approach and the break, step by step (screens into the break)
  const steps = [];
  for (const s of [0.3, 0.55, 0.8, 0.9, 1.0, 1.1]) {
    await go(page, { id: "network", t: at(s) }, 1100);
    steps.push({ s, ...(await look(page)) });
  }
  rec.check(tag("once the break starts the words are gone"), steps.every((s) => s.beats.every((o) => o < 0.02) && s.tags.every((o) => o < 0.02) && s.tele < 0.02),
    `largest opacity left: title ${Math.max(...steps.flatMap((s) => s.beats)).toFixed(2)}, label ${Math.max(...steps.flatMap((s) => s.tags)).toFixed(2)}, flight log ${Math.max(...steps.map((s) => s.tele)).toFixed(2)}`);
  rec.check(tag("the ticker keeps the beat's name through the break"), steps.every((s) => s.ticker === "Industries"), steps.map((s) => s.ticker).join(", "));
  rec.check(tag("the lead stays on the centre line"), steps.every((s) => Math.abs(s.jets[0].x - s.w / 2) < s.w * 0.01),
    `furthest off centre ${Math.max(...steps.map((s) => Math.abs(s.jets[0].x - s.w / 2))).toFixed(1)} px`);
  rec.check(tag("the flight comes nearer at every step of the approach"), steps.every((s, i) => i === 0 || s.jets[0].len > steps[i - 1].jets[0].len + 2),
    steps.map((s) => Math.round(s.jets[0].len)).join(" < ") + " px long");
  const deg = (r) => Math.round((r * 180) / Math.PI);
  for (let n = 1; n < 5; n++) {
    const side = Math.sign(steps[0].jets[n].x3 - steps[0].jets[0].x3);
    rec.check(tag(`wingman ${n} moves outward at every step of its turn`), steps.every((s, i) => i < 3 || (s.jets[n].x - steps[i - 1].jets[n].x) * side > 1 || !s.jets[n].on),
      steps.map((s) => Math.round(s.jets[n].x)).join(", ") + " px across");
    // left of the lead: a left turn, left wing down (positive yaw and roll); right of it the mirror
    rec.check(tag(`wingman ${n} is turned and banked outward through its turn`), steps.every((s, i) => i < 3 || (-side * s.jets[n].yaw > 0.02 && -side * s.jets[n].roll > 0.1)),
      steps.map((s) => `${deg(s.jets[n].yaw)}/${deg(s.jets[n].roll)}`).join(", ") + " degrees yaw/roll");
  }
  await go(page, { id: "network", t: at(1.35) }, 1100);
  const out = await look(page);
  rec.check(tag("the wingmen are out of the picture before the lead's first roll is half done"),
    [1, 2, 3, 4].every((n) => !out.jets[n].on || out.jets[n].x < 0 || out.jets[n].x > out.w), [1, 2, 3, 4].map((n) => Math.round(out.jets[n].x)).join(", ") + " px across");

  // 3. the twists, and the dark
  const twist = [];
  for (const s of [1.1, 1.6, 2.16, 2.56]) {
    await go(page, { id: "network", t: at(s) }, 1300);
    twist.push(await look(page));
  }
  // level before the first roll and after each whole one, upside down after the half (cosine of the roll: the stage
  // may hold the angle wrapped)
  const level = twist.map((s) => Math.cos(s.jets[0].roll));
  rec.check(tag("the lead comes out of each roll where it should: level, level, level, upside down"), [1, 1, 1, -1].every((c, i) => Math.abs(level[i] - c) < 0.01),
    level.map((c) => c.toFixed(2)).join(", ") + " (cosine of its roll)");
  rec.check(tag("the lead grows through its rolls"), twist[1].jets[0].len > twist[0].jets[0].len * 1.15 && twist[2].jets[0].len > twist[1].jets[0].len * 1.15,
    twist.map((s) => Math.round(s.jets[0].len)).join(", ") + " px long");
  if (d.w > d.h) rec.check(tag("after the half roll the lead's nose is out of the top, its middle in the picture"), twist[3].jets[0].nose < 0 && twist[3].jets[0].y > 0,
    `nose ${Math.round(twist[3].jets[0].nose)} px, middle ${Math.round(twist[3].jets[0].y)} px down`);
  await go(page, { id: "network", t: 1 }, 1300);
  const end = await look(page);
  rec.check(tag("the last pinned frame is black"), end.fade > 0.98, `fade ${end.fade.toFixed(2)}`);
  for (const covered of [0.25, 0.5]) {
    await go(page, { id: "network", t: 1 + covered * (gone - 1) }, 1100);
    const s = await look(page);
    rec.check(tag(`bench ${covered * 100}% up: it comes up over the black`), Math.abs(s.bench - s.h * (1 - covered)) < 4 && s.fade > 0.98,
      `bench edge ${Math.round(s.bench)} px, fade ${s.fade.toFixed(2)}`);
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
