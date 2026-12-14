// GET, signed in only.
//   ?i=1        the catalog: every page with its title, group, date and status
//   ?p=<path>   one page: { p, text }
//   ?q=<words>  search: up to 60 pages, best first, with a snippet
import { brain, noStore, signedIn } from "./_brain.js";

let catalog = null;

function frontMatter(text) {
  if (!text.startsWith("---\n")) return {};
  const end = text.indexOf("\n---\n", 4);
  if (end < 0) return {};
  const fm = {};
  for (const line of text.slice(4, end).split("\n")) {
    const m = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (m) fm[m[1]] = m[2].trim().replace(/^"(.*)"$/, "$1");
  }
  return fm;
}

function group(p) {
  if (p === "NOW.md") return "now";
  if (p === "START-HERE.md") return "start";
  if (p.startsWith("wiki/")) return "wiki";
  if (p.startsWith("plans/")) return "plans";
  if (p.startsWith("timeline/")) return "timeline";
  if (p.startsWith("sources/sessions/")) return "sessions";
  if (p.startsWith("sources/memory/")) return "memory";
  if (p.startsWith("sources/")) return "sources";
  if (p.startsWith("Archieve/")) return "archive";
  return "system";
}

function titleOf(p, text, fm) {
  if (fm.title) return fm.title;
  if (fm.name) return fm.name.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());
  const h = text.match(/^#\s+(.+)$/m);
  if (h) return h[1].trim();
  return p.split("/").pop().replace(/\.md$/, "");
}

function buildCatalog() {
  const b = brain();
  const pages = Object.entries(b.files).map(([p, text]) => {
    const fm = frontMatter(text);
    const g = group(p);
    const date = fm.said || fm.started?.slice(0, 10) || fm.updated || (p.match(/(\d{4}-\d{2}-\d{2})/) || [])[1] || "";
    const row = { p, t: titleOf(p, text, fm), g, d: date };
    if (fm.status) row.s = fm.status;
    if (fm.project) row.pr = fm.project;
    if (fm.kind && g === "plans") row.k = fm.kind;
    if (fm.importance) row.im = fm.importance;
    if (fm.type && g === "wiki") row.ty = fm.type;
    return row;
  });
  return { built: b.built, head: b.head, pages };
}

function search(q) {
  catalog ||= buildCatalog();
  const titles = new Map(catalog.pages.map((r) => [r.p, r.t]));
  const words = q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return [];
  const out = [];
  for (const [p, text] of Object.entries(brain().files)) {
    const low = text.toLowerCase();
    let score = 0;
    let first = -1;
    for (const w of words) {
      let i = low.indexOf(w);
      if (i < 0) {
        score = -1;
        break;
      }
      if (first < 0 || i < first) first = i;
      let n = 0;
      while (i >= 0 && n < 50) {
        n++;
        i = low.indexOf(w, i + w.length);
      }
      score += n;
    }
    if (score <= 0) continue;
    const title = titles.get(p) || p;
    if (title.toLowerCase().includes(words[0])) score += 40;
    if (p.startsWith("wiki/") || p.startsWith("plans/") || p === "NOW.md") score += 15;
    const a = Math.max(0, first - 80);
    const snip = text.slice(a, first + 160).replace(/\s+/g, " ").trim();
    out.push({ p, t: title, score, snip });
  }
  out.sort((x, y) => y.score - x.score);
  return out.slice(0, 60).map(({ score, ...r }) => r);
}

export default function handler(req, res) {
  noStore(res);
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false });
  }
  if (!signedIn(req)) return res.status(401).json({ ok: false });
  let b;
  try {
    b = brain();
  } catch {
    return res.status(503).json({ ok: false });
  }
  const { i, p, q } = req.query || {};
  if (i) {
    catalog ||= buildCatalog();
    return res.status(200).json(catalog);
  }
  if (typeof p === "string") {
    const text = b.files[p];
    if (typeof text !== "string") return res.status(404).json({ ok: false });
    return res.status(200).json({ p, text });
  }
  if (typeof q === "string") return res.status(200).json({ q, hits: search(q.slice(0, 200)) });
  return res.status(400).json({ ok: false });
}
