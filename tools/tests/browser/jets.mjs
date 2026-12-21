// On-screen checks of the aircraft themselves. Needs the site running (see lib.mjs).
//   node tools/tests/browser/jets.mjs
//
// 1. The heat haze never changes a pixel of an aircraft: each story point is drawn twice, with the haze off and on,
//    and every pixel that an airframe covers must come out the same. (Before the haze read the scene's depth it
//    bent the wings of the jets it overlapped, which read as broken geometry.)
// 2. The haze is alive: it does change the picture behind the engines.
// 3. Each callout dot in the specs chapter lands on the lead aircraft.
import { launch, open, go, device, recorder } from "./lib.mjs";

const rec = recorder("jets on screen");
const browser = await launch();
const page = await open(browser, device("desktop-1280x800"));

const POINTS = [["hero", 0.2], ["formation", 0.6], ["mission", 0.48], ["mission", 0.9], ["network", 0.75]];
let hazePixels = 0;
for (const [id, t] of POINTS) {
  await go(page, { id, t }, 900);
  const r = await page.evaluate(() => {
    const st = window.__stage;
    const gl = st.renderer.getContext();
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const grab = () => { const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    const bloom = st.bloom.enabled;
    st.bloom.enabled = false; // the bloom spreads light across edges; this check is about the haze alone
    st.apply(st.pose);
    const amp = st.heat.uniforms.uAmp.value;
    st.heat.uniforms.uAmp.value = 0;
    st.render();
    const off = grab();
    st.heat.uniforms.uAmp.value = amp;
    st.render();
    const on = grab();
    st.bloom.enabled = bloom;

    // which pixels are aircraft: draw the airframes alone, flat white on black
    const RT = st.composer.renderTarget1.constructor;
    const Basic = st.scan.material.constructor;
    const rt = new RT(W, H);
    const shown = st.scene.children.map((c) => c.visible);
    st.scene.children.forEach((c) => (c.visible = false));
    const parts = [];
    st.jets.forEach((j, i) => {
      j.group.visible = shown[st.scene.children.indexOf(j.group)];
      for (const o of j.plumes) { parts.push([o, o.visible]); o.visible = false; }
    });
    const white = new Basic({ color: 0xffffff });
    const prevOverride = st.scene.overrideMaterial;
    st.scene.overrideMaterial = white;
    const clear = st.renderer.getClearColor(new white.color.constructor()).clone();
    const alpha = st.renderer.getClearAlpha();
    st.renderer.setClearColor(0x000000, 1);
    st.renderer.setRenderTarget(rt);
    st.renderer.render(st.scene, st.camera);
    const mask = new Uint8Array(W * H * 4);
    st.renderer.readRenderTargetPixels(rt, 0, 0, W, H, mask);
    st.renderer.setRenderTarget(null);
    st.renderer.setClearColor(clear, alpha);
    st.scene.overrideMaterial = prevOverride;
    st.scene.children.forEach((c, i) => (c.visible = shown[i]));
    parts.forEach(([o, v]) => (o.visible = v));
    rt.dispose();
    white.dispose();

    const jet = (x, y) => x >= 0 && y >= 0 && x < W && y < H && mask[(y * W + x) * 4] > 127;
    let jets = 0, bent = 0, worst = 0, behind = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const d = Math.max(Math.abs(on[i] - off[i]), Math.abs(on[i + 1] - off[i + 1]), Math.abs(on[i + 2] - off[i + 2]));
        // well inside an airframe: two pixels of airframe on every side (edges are blends with what is behind)
        const inside = jet(x, y) && jet(x - 2, y) && jet(x + 2, y) && jet(x, y - 2) && jet(x, y + 2);
        if (inside) { jets++; if (d > 6) bent++; worst = Math.max(worst, d); }
        else if (!jet(x, y) && d > 6) behind++;
      }
    }
    return { jets, bent, worst, behind, plumes: st.heat.uniforms.uCount.value };
  });
  rec.check(`haze leaves the aircraft alone at ${id}@${t}`, r.jets > 500 && r.bent === 0, `${r.jets} aircraft pixels, ${r.bent} changed by the haze (largest change ${r.worst}/255)`);
  hazePixels += r.behind;
}
rec.check("the haze still shimmers what is behind the engines", hazePixels > 200, `${hazePixels} background pixels changed across the story points`);

// callout dots
await go(page, { id: "specs", t: 0.7 }, 1500);
const dots = await page.evaluate(() => {
  const st = window.__stage;
  return [...document.querySelectorAll("#callout-lines circle")].map((c) => {
    const x = Number(c.getAttribute("cx")), y = Number(c.getAttribute("cy"));
    st.ray.setFromCamera({ x: (x / st.w) * 2 - 1, y: -(y / st.h) * 2 + 1 }, st.camera);
    return { x: Math.round(x), y: Math.round(y), hit: st.ray.intersectObject(st.jets[0].body, true).length > 0 };
  });
});
rec.check("the specs chapter shows its four callouts", dots.length === 4, `${dots.length} dots`);
dots.forEach((d, i) => rec.check(`callout ${i + 1} touches the aircraft`, d.hit, `dot at ${d.x}, ${d.y}`));

rec.check("no errors in the page", page.errors.length === 0, page.errors.slice(0, 3).join(" | "));
await browser.close();
rec.done();
