// POST { password } -> sets the session cookie. DELETE -> locks again.
import { bucket, checkPassword, clearCookie, noStore, sameOrigin, sessionCookie } from "./_brain.js";

// Best effort per instance (memory is lost on a cold start and not shared between instances; a durable limit needs
// a shared store or a firewall rule, see out/SECURITY.md):
//   one address: after 8 wrong tries in 15 minutes, wait. An IPv6 /64 counts as one address, because anyone who
//   holds one (every home line and server) can rotate through 2^64 addresses.
//   everyone: after 30 wrong tries in 15 minutes on this instance, from any mix of addresses, every login waits.
// The check, the password test and the record of a wrong try run without a break (scrypt is synchronous), so
// parallel requests on one instance cannot slip past the count.
const WINDOW = 15 * 60 * 1000;
const LIMIT = 8;
const GLOBAL = 30;
const tries = new Map(); // address bucket -> times of its wrong tries
let all = []; // times of every wrong try on this instance

function address(req) {
  return bucket(String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "").split(",")[0]);
}

/** Forget wrong tries older than the window, so memory stays bounded by the global ceiling. */
function prune(now) {
  all = all.filter((t) => now - t < WINDOW);
  for (const [who, times] of tries) {
    const recent = times.filter((t) => now - t < WINDOW);
    if (recent.length) tries.set(who, recent);
    else tries.delete(who);
  }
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
  prune(now);
  if (all.length >= GLOBAL || (tries.get(who) || []).length >= LIMIT) return res.status(429).json({ ok: false, wait: true });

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
    all.push(now);
    tries.set(who, [...(tries.get(who) || []), now]);
    await pause(700);
    return res.status(401).json({ ok: false });
  }
  tries.delete(who);
  res.setHeader("Set-Cookie", sessionCookie());
  return res.status(200).json({ ok: true });
}
