// The brain gate: four quick taps on the lead jet's cockpit open a password box. Nothing on the page hints at it.
// The password is checked on the server (api/brain-login.js); this file holds no secret.

const TAPS = 4; // "more than three"
const GAP = 1600; // ms allowed between taps

type Hooks = { onOpen?: () => void; onClose?: () => void };

export function installGate(hits: (x: number, y: number, slop: number) => boolean, hooks: Hooks = {}) {
  let count = 0;
  let last = 0;
  let open: HTMLElement | null = null;

  // Taps are read from pointer events, not "click": iOS Safari sends no click for a tap on the 3D canvas (it is not
  // a link or a button), so a click listener never hears a phone. A tap is a press that ends where it began, soon;
  // a press that turns into a scroll is cancelled by the browser and never counts.
  let down: { id: number; x: number; y: number; t: number; touch: boolean } | null = null;
  addEventListener(
    "pointerdown",
    (e) => {
      if (open || !e.isPrimary || e.button > 0) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("a, button, input, textarea, select, label, #menu, #nav")) return void (down = null);
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), touch: e.pointerType !== "mouse" };
    },
    { passive: true }
  );
  addEventListener("pointercancel", () => (down = null), { passive: true });
  addEventListener(
    "pointerup",
    (e) => {
      const d = down;
      down = null;
      if (open || !d || d.id !== e.pointerId) return;
      const now = performance.now();
      if (now - d.t > 600 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > (d.touch ? 14 : 6)) return;
      if (!hits(d.x, d.y, d.touch ? 44 : 26)) {
        count = 0;
        return;
      }
      count = now - last > GAP ? 1 : count + 1;
      last = now;
      if (count >= TAPS) {
        count = 0;
        show();
      }
    },
    { passive: true }
  );

  function show() {
    hooks.onOpen?.();
    const el = document.createElement("div");
    el.className = "gate";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "Brain");
    el.innerHTML = `
      <form class="gate-card" novalidate>
        <div class="gate-ring" aria-hidden="true"><i></i></div>
        <p class="mono gate-eyebrow">TGK 01 · Restricted</p>
        <h2>Brain</h2>
        <input type="text" name="username" value="fuad24k-brain" autocomplete="username" hidden />
        <input class="gate-input" type="password" name="password" placeholder="Password" autocomplete="current-password" required />
        <button class="gate-go" type="submit">Open</button>
        <p class="mono gate-msg" aria-live="polite"></p>
      </form>`;
    document.body.appendChild(el);
    open = el;
    requestAnimationFrame(() => el.classList.add("on"));
    const form = el.querySelector("form")!;
    const input = el.querySelector<HTMLInputElement>(".gate-input")!;
    const msg = el.querySelector<HTMLElement>(".gate-msg")!;
    const go = el.querySelector<HTMLButtonElement>(".gate-go")!;
    setTimeout(() => input.focus(), 60);

    const close = () => {
      el.classList.remove("on");
      removeEventListener("keydown", onKey);
      setTimeout(() => el.remove(), 260);
      open = null;
      hooks.onClose?.();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    addEventListener("keydown", onKey);
    el.addEventListener("pointerdown", (e) => {
      if (e.target === el) close();
    });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!input.value || go.disabled) return;
      go.disabled = true;
      msg.textContent = "Checking";
      try {
        const r = await fetch("/api/brain-login", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: input.value }),
        });
        if (r.ok) {
          msg.textContent = "Cleared";
          el.classList.add("ok");
          location.href = "/brain";
          return;
        }
        msg.textContent = r.status === 429 ? "Too many tries. Wait 15 minutes" : r.status === 401 ? "Not recognised" : "Unavailable";
      } catch {
        msg.textContent = "Unavailable";
      }
      input.value = "";
      input.focus();
      el.classList.remove("shake");
      void el.offsetWidth;
      el.classList.add("shake");
      go.disabled = false;
    });
  }
}
