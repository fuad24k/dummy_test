// POST { password } -> sets the session cookie. DELETE -> locks again.
import { checkPassword, clearCookie, noStore, sameOrigin, sessionCookie } from "./_brain.js";

// Best effort per instance: after 8 wrong tries from one address in 15 minutes, wait.
const tries = new Map();
const WINDOW = 15 * 60 * 1000;
const LIMIT = 8;

function address(req) {
  return String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export default async function handler(req, res) {
  noStore(res);
  if (!sameOrigin(req)) return res.status(403).json({ ok: false });
  if (req.method === "DELETE") {
    res.setHeader("Set-Cookie", clearCookie());
    return res.status(200).json({ ok: true });
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, DELETE");
    return res.status(405).json({ ok: false });
  }
  const who = address(req);
  const now = Date.now();
  const recent = (tries.get(who) || []).filter((t) => now - t < WINDOW);
  if (recent.length >= LIMIT) return res.status(429).json({ ok: false, wait: true });

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  const password = body && typeof body.password === "string" ? body.password : "";
  let ok = false;
  try {
    ok = checkPassword(password);
  } catch {
    return res.status(503).json({ ok: false });
  }
  if (!ok) {
    recent.push(now);
    tries.set(who, recent);
    await pause(700);
    return res.status(401).json({ ok: false });
  }
  tries.delete(who);
  res.setHeader("Set-Cookie", sessionCookie());
  return res.status(200).json({ ok: true });
}
