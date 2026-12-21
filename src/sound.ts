/**
 * Sound: a soft rush of air just before each of the lead's rolls, as if the flight were cutting through it. No boom:
 * a band of noise that sweeps up as the air parts and falls away behind, with a thin hiss at its edge, made on the
 * spot from filtered noise (Web Audio), so there is nothing to download.
 *
 * A browser lets a page make sound only once the visitor has clicked, tapped or pressed a key: the first of those
 * turns it on. The switch in the header turns it off and on again, and the choice is kept for the next visit.
 */
import { ROLLS } from "./pose";

const KEY = "fb_sound";
/** Where each rush starts, in screens into the break: just before a roll. */
export const CUES = ROLLS.map(([s0]) => s0 - 0.06);
/** The body's gain at the height of a rush. The band passes some -30 dB of the noise, so with the master at half
 *  a rush peaks near -24 dBFS over 50 ms: heard, but quiet, under whatever else is playing. */
const PEAK = 3.2;

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
let button: HTMLButtonElement | null = null;
let muted = (() => {
  try {
    return localStorage.getItem(KEY) === "off";
  } catch {
    return false;
  }
})();

const playing = () => !!ctx && ctx.state === "running" && !muted;

function show() {
  if (!button) return;
  const on = playing();
  button.dataset.on = on ? "1" : "0";
  button.setAttribute("aria-pressed", String(on));
  button.setAttribute("aria-label", on ? "Sound on. Turn it off" : "Sound off. Turn it on");
}

/** Pink noise (Paul Kellet's filter): the hiss of moving air, softer at the top than white noise. */
export function pink(c: BaseAudioContext, seconds: number): AudioBuffer {
  const n = Math.floor(c.sampleRate * seconds), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
  return buf;
}

/** One rush of air into `dest`, starting at `t` (seconds, on the context's clock), as loud as `level` (0..1.1). */
export function rush(c: BaseAudioContext, dest: AudioNode, src: AudioBuffer, t: number, level: number) {
  const dur = 1.5;
  const n = c.createBufferSource();
  n.buffer = src;
  // the body: a band of noise that sweeps up as the air parts, then falls away behind
  const band = c.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = 0.9;
  band.frequency.setValueAtTime(300, t);
  band.frequency.exponentialRampToValueAtTime(1700, t + 0.45);
  band.frequency.exponentialRampToValueAtTime(420, t + dur);
  const body = c.createGain();
  body.gain.setValueAtTime(0.0001, t);
  body.gain.exponentialRampToValueAtTime(PEAK * level, t + 0.42);
  // and dies away like air settling behind it: a soft tail, not a stop
  body.gain.setTargetAtTime(0.0001, t + 0.42, 0.22);
  // the edge: a thin, short hiss at the height of it, the cut itself
  const edge = c.createBiquadFilter();
  edge.type = "highpass";
  edge.frequency.value = 4500;
  const hiss = c.createGain();
  hiss.gain.setValueAtTime(0.0001, t);
  hiss.gain.setValueAtTime(0.0001, t + 0.2);
  hiss.gain.exponentialRampToValueAtTime(0.25 * PEAK * level, t + 0.44);
  hiss.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
  // across the picture with the roll, from a little left to a little right
  const pan: AudioNode = typeof c.createStereoPanner === "function" ? c.createStereoPanner() : c.createGain();
  if (pan instanceof StereoPannerNode) {
    pan.pan.setValueAtTime(-0.3, t);
    pan.pan.linearRampToValueAtTime(0.3, t + dur);
  }
  n.connect(band).connect(body).connect(pan);
  n.connect(edge).connect(hiss).connect(pan);
  pan.connect(dest);
  n.start(t, Math.random() * Math.max(0, src.duration - dur - 0.1), dur + 0.05);
  n.onended = () => pan.disconnect();
}

/** Makes the sound ready and starts it, if the visitor has not turned it off. Called on a click, tap or key. */
function wake() {
  if (muted) return;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = 0.5;
    out.connect(ctx.destination);
    noise = pink(ctx, 2.5);
    ctx.addEventListener("statechange", show);
  }
  if (ctx.state !== "running") ctx.resume().then(show, () => {});
  show();
}

let last: number | null = null;
let lastAt = 0;
/** Each frame: how far into the network's break the scroll is (screens), or null outside the network. A rush plays
 *  as the scroll passes a cue going forward; a jump (a reload, a link to a chapter) plays nothing. */
export function flight(s: number | null) {
  const now = performance.now();
  if (s !== null && last !== null && s > last && s - last < 0.5) {
    const speed = (s - last) / Math.max((now - lastAt) / 1000, 1 / 240); // screens a second
    for (const cue of CUES) if (last < cue && s >= cue && playing() && ctx && out && noise) rush(ctx, out, noise, ctx.currentTime + 0.01, Math.min(1.1, 0.6 + 0.2 * speed));
  }
  last = s;
  lastAt = now;
}

/** The switch in the header, and the first click, tap or key anywhere else, which turns the sound on. */
export function installSound(btn: HTMLButtonElement | null) {
  button = btn;
  const first = (e: Event) => {
    if (button && e.target instanceof Node && button.contains(e.target)) return; // the switch decides for itself
    wake();
  };
  for (const ev of ["pointerdown", "keydown", "touchend"]) window.addEventListener(ev, first, { capture: true, passive: true });
  btn?.addEventListener("click", () => {
    if (playing()) {
      muted = true;
      ctx?.suspend().then(show, () => {});
    } else {
      muted = false;
      wake();
    }
    try {
      localStorage.setItem(KEY, muted ? "off" : "on");
    } catch {
      /* private mode: the choice lasts this visit */
    }
    show();
  });
  show();
}
