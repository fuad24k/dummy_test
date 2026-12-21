// A test stand inside the page: one aircraft alone in front of the camera, drawn with its engines off and on, so a
// check can look at the exhaust and nothing else. `await installStand(page)` puts it on `window.__X`:
//   X.frame(view, bloomOn)  draw a view, return its pixels (rows top to bottom); no haze, bloom only when asked
//   X.mask(view)            which pixels the airframe covers entirely
//   X.pair(view, bloomOn)   the view with engines off and on, the change per pixel, the airframe, `air(x, y, grow)`
//   X.px(jet, point, frame) where a point of the jet frame lands in a frame
//   X.fov(metres, dist)     the lens that shows `metres` of height at `dist`
// A view is { jet, cam, look, up, fov, burn }; the aircraft stands at the origin, level, so world is the jet frame.
export async function installStand(page) {
  await page.evaluate(() => {
    const st = window.__stage;
    const orig = st.apply.bind(st);
    const V3 = st.camera.position.constructor;
    const X = (window.__X = { view: null });
    // while a view is set, the stage shows one aircraft at the origin, level, with nothing around it
    st.apply = (p) => {
      const v = X.view;
      if (!v) return orig(p);
      const jets = p.jets.map((j, i) => ({ ...j, p: i === v.jet ? [0, 0, 0] : [0, -5000, 0], r: [0, 0, 0], v: i === v.jet ? 1 : 0 }));
      orig({ ...p, cam: v.cam, look: v.look, up: v.up, fov: v.fov, jets, burn: v.burn, blueprint: 0, scan: 0, speed: 0, life: 0, drift: 0, cloud: 0, rings: 0, rays: 0, fade: 0, grid: 0, zones0: 0, zones1: 0, arcs0: 0, arcs1: 0 });
      st.terrain.group.visible = false;
      st.scene.background = null;
      st.renderer.setClearColor(0x2b3038, 1);
    };
    const gl = st.renderer.getContext();
    const size = () => [gl.drawingBufferWidth, gl.drawingBufferHeight];
    /** everything that belongs to the exhaust and is not the airframe itself */
    const fx = (j) => [...(j.plumes || []), ...(j.glows || [])];
    /** put the aircraft in a view, at rest: no easing toward the pose, no bank left over from an earlier turn */
    const place = (view) => {
      X.view = view;
      st.follow.forEach((f) => { f.init = false; f.yawRate = 0; });
      st.apply(st.pose);
    };
    X.frame = (view, bloomOn = false) => {
      place(view);
      const bloom = st.bloom.enabled, amp = st.heat.uniforms.uAmp.value;
      st.bloom.enabled = bloomOn;
      st.heat.uniforms.uAmp.value = 0;
      st.render();
      st.bloom.enabled = bloom;
      st.heat.uniforms.uAmp.value = amp;
      const [W, H] = size();
      const raw = new Uint8Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      const px = new Uint8Array(W * H * 4);
      for (let y = 0; y < H; y++) px.set(raw.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
      return { px, W, H };
    };
    // Drawn three times finer than the picture: a pixel belongs to the airframe only when the airframe covers all
    // of it. A pixel on an edge, or one that a hairline gap between two parts runs through, shows what is behind.
    const FINE = 3;
    X.mask = (view) => {
      place({ ...view, burn: 0 });
      const [W0, H0] = size();
      const W = W0 * FINE, H = H0 * FINE;
      const RT = st.composer.renderTarget1.constructor;
      const Basic = st.scan.material.constructor;
      const rt = new RT(W, H);
      const shown = st.scene.children.map((c) => c.visible);
      st.scene.children.forEach((c) => (c.visible = false));
      const j = st.jets[view.jet];
      j.group.visible = true;
      const parts = fx(j).map((o) => [o, o.visible]);
      parts.forEach(([o]) => (o.visible = false));
      const white = new Basic({ color: 0xffffff });
      const prev = st.scene.overrideMaterial;
      st.scene.overrideMaterial = white;
      const clear = st.renderer.getClearColor(new white.color.constructor()).clone();
      const alpha = st.renderer.getClearAlpha();
      st.renderer.setClearColor(0x000000, 1);
      st.renderer.setRenderTarget(rt);
      st.renderer.render(st.scene, st.camera);
      const raw = new Uint8Array(W * H * 4);
      st.renderer.readRenderTargetPixels(rt, 0, 0, W, H, raw);
      st.renderer.setRenderTarget(null);
      st.renderer.setClearColor(clear, alpha);
      st.scene.overrideMaterial = prev;
      st.scene.children.forEach((c, i) => (c.visible = shown[i]));
      parts.forEach(([o, v]) => (o.visible = v));
      rt.dispose();
      white.dispose();
      const m = new Uint8Array(W0 * H0).fill(1);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (raw[((H - 1 - y) * W + x) * 4] <= 127) m[Math.floor(y / FINE) * W0 + Math.floor(x / FINE)] = 0;
      }
      return m;
    };
    X.pair = (view, bloomOn = false) => {
      const off = X.frame({ ...view, burn: 0 }, bloomOn), on = X.frame({ ...view, burn: view.burn ?? 1 }, bloomOn);
      const { W, H } = on;
      const d = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) d[i] = Math.max(Math.abs(on.px[i * 4] - off.px[i * 4]), Math.abs(on.px[i * 4 + 1] - off.px[i * 4 + 1]), Math.abs(on.px[i * 4 + 2] - off.px[i * 4 + 2]));
      const mask = X.mask(view);
      place({ ...view, burn: view.burn ?? 1 }); // leave the camera on this view, for projections
      /** true when the airframe covers this pixel and every pixel `grow` around it */
      const air = (x, y, grow = 0) => {
        for (let dy = -grow; dy <= grow; dy += Math.max(grow, 1)) for (let dx = -grow; dx <= grow; dx += Math.max(grow, 1)) {
          const X2 = x + dx, Y2 = y + dy;
          if (X2 < 0 || Y2 < 0 || X2 >= W || Y2 >= H || !mask[Y2 * W + X2]) return false;
        }
        return true;
      };
      return { on, off, d, mask, W, H, air };
    };
    X.px = (jet, p, f) => { const q = st.projectJet(jet, p); return [(q.x / st.w) * f.W, (q.y / st.h) * f.H]; };
    X.fov = (metres, dist) => (2 * Math.atan(metres / 2 / dist) * 180) / Math.PI;
    /** a frame as a PNG data address, for looking at what a check saw */
    X.png = (f, d = null) => {
      const c = document.createElement("canvas");
      c.width = f.W; c.height = f.H;
      const g = c.getContext("2d");
      const img = g.createImageData(f.W, f.H);
      if (d) for (let i = 0; i < f.W * f.H; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = Math.min(255, d[i] * 4); img.data[i * 4 + 3] = 255; }
      else { img.data.set(f.px); for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255; }
      g.putImageData(img, 0, 0);
      return c.toDataURL("image/png");
    };
    X.LIT = 10; // a pixel the exhaust changed, of 255
    X.V3 = V3;
  });
}
