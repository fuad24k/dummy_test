import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./brain.css";
import { esc, linker, render, splitFrontMatter } from "./md";

type Row = { p: string; t: string; g: string; d: string; s?: string; pr?: string; k?: string; im?: string; ty?: string };
type Catalog = { built: string; head: string; pages: Row[] };

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const app = $("#app");
const main = $("#main");
const side = $("#side");
const search = $<HTMLInputElement>("#q");

let cat: Catalog;
let byPath = new Map<string, Row>();
const pageCache = new Map<string, string>();

const GROUPS: { g: string; label: string; hint: string }[] = [
  { g: "wiki", label: "Wiki", hint: "Projects, state, decisions" },
  { g: "plans", label: "Plans", hint: "Every plan and promise" },
  { g: "timeline", label: "Timeline", hint: "Day by day" },
  { g: "sessions", label: "Sessions", hint: "Every chat, clean" },
  { g: "memory", label: "Memory", hint: "Claude's notes per project" },
  { g: "system", label: "System", hint: "Design, roadmap, status" },
  { g: "sources", label: "Harness", hint: "Your CLAUDE.md, agents, skills, tasks" },
  { g: "archive", label: "Archive", hint: "Your own old files" },
];

async function api(q: string) {
  const r = await fetch(`/api/brain?${q}`, { credentials: "same-origin", cache: "no-store" });
  if (r.status === 401) {
    locked();
    throw new Error("locked");
  }
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

function locked() {
  document.body.className = "is-locked";
  app.innerHTML = `<div class="lock"><div class="lock-mark"></div><h1>Locked</h1><p>This page opens from the cockpit.</p><a class="pill" href="/">Back to fuad24k.com</a></div>`;
  setTimeout(() => location.replace("/"), 2400);
}

const fmtDate = (d: string) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(d)) return d;
  const dt = new Date(d.slice(0, 10) + "T00:00:00");
  return dt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};

const projectOf = (r: Row) => r.pr || (r.g === "sessions" ? r.p.split("/").pop()!.replace(/^\d{4}-\d{2}-\d{2}_/, "").replace(/_[0-9a-f]{8}\.md$/, "") : r.g === "memory" ? r.p.split("/")[3] : "");

/* ---------------- sidebar ---------------- */
function drawSide(active: string) {
  const count = (g: string) => cat.pages.filter((r) => r.g === g).length;
  const openPlans = cat.pages.filter((r) => r.g === "plans" && r.s && !["done", "dropped"].includes(r.s) && !r.p.endsWith("index.md") && !r.p.endsWith("README.md")).length;
  const item = (href: string, label: string, n: string, on: boolean) =>
    `<a class="nav${on ? " on" : ""}" href="${href}"><span>${label}</span><b class="mono">${n}</b></a>`;
  side.innerHTML =
    `<div class="side-head mono">Brain · ${esc(cat.head)}</div>` +
    item("#/", "Now", "", active === "now") +
    item("#/START-HERE.md", "Start here", "", active === "START-HERE.md") +
    `<div class="side-rule"></div>` +
    GROUPS.map((x) => item(`#/list/${x.g}`, x.label, x.g === "plans" ? `${openPlans} open` : String(count(x.g)), active === x.g)).join("") +
    `<div class="side-foot mono">Built ${esc(new Date(cat.built).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))} Dhaka<br/>${cat.pages.length} pages</div>`;
}

/* ---------------- views ---------------- */
async function page(path: string) {
  const row = byPath.get(path);
  if (!row) return notFound();
  drawSide(row.p === "NOW.md" ? "now" : row.p === "START-HERE.md" ? row.p : row.g);
  main.innerHTML = `<div class="loading mono">Opening ${esc(row.t)}</div>`;
  let text = pageCache.get(path);
  if (text === undefined) {
    const j = await api(`p=${encodeURIComponent(path)}`);
    text = j.text as string;
    pageCache.set(path, text);
  }
  const { fm, body } = splitFrontMatter(text);
  const link = linker(path, (p) => byPath.has(p));
  const crumbs = path.split("/");
  const meta = metaChips(fm, link);
  const hasH1 = /^#\s/m.test(body.split("\n").find((l) => l.trim()) || "");
  main.innerHTML =
    `<article class="doc">` +
    `<div class="crumbs mono">${crumbs.map(esc).join(" <i>/</i> ")}</div>` +
    (hasH1 ? "" : `<h1 class="doc-title">${esc(row.t)}</h1>`) +
    (meta ? `<div class="meta">${meta}</div>` : "") +
    `<div class="md">${render(body, link)}</div>` +
    `</article>`;
  main.scrollTop = 0;
  window.scrollTo(0, 0);
}

const SHOW = ["status", "kind", "importance", "project", "scope", "type", "said", "last_touched", "updated", "due", "waiting_on", "started", "user_turns", "models", "quote_by", "folder"];
const LINKS = ["source", "closed_by", "overtaken"];
function metaChips(fm: [string, string][], link: ReturnType<typeof linker>) {
  const m = new Map(fm);
  const chips: string[] = [];
  for (const k of SHOW) {
    let v = m.get(k);
    if (!v || v === "[]" || v === '""') continue;
    if (k === "started") v = fmtDate(v);
    if (k === "models") v = v.replace(/[[\]"]/g, "").replace(/claude-/g, "");
    const cls = k === "status" ? ` st-${esc(v)}` : k === "importance" ? ` im-${esc(v)}` : "";
    chips.push(`<span class="chip${cls}"><i>${esc(k.replace(/_/g, " "))}</i>${esc(v)}</span>`);
  }
  for (const k of LINKS) {
    const v = m.get(k);
    if (!v) continue;
    const l = link("/" + v.replace(/^\/+/, "")) || link(v);
    // front matter paths are written from the brain root
    const root = byPath.has(v) ? `#/${encodeURI(v)}` : null;
    const href = root || (l && l.internal ? l.href : null);
    chips.push(`<span class="chip"><i>${esc(k.replace(/_/g, " "))}</i>${href ? `<a href="${esc(href)}">${esc(v.split("/").pop()!)}</a>` : esc(v)}</span>`);
  }
  const q = m.get("quote");
  return chips.join("") + (q ? `<blockquote class="quote">${esc(q)}</blockquote>` : "");
}

function rowHtml(r: Row, extra = "") {
  const proj = projectOf(r);
  return (
    `<a class="row" href="#/${encodeURI(r.p)}">` +
    `<span class="row-t">${esc(r.t)}</span>` +
    `<span class="row-m mono">${extra}${proj ? `<em>${esc(proj)}</em>` : ""}${r.d ? `<time>${esc(fmtDate(r.d))}</time>` : ""}</span>` +
    `</a>`
  );
}

function list(g: string, filter = "") {
  drawSide(g);
  const info = GROUPS.find((x) => x.g === g)!;
  let rows = cat.pages.filter((r) => r.g === g);
  const f = filter.toLowerCase();
  if (f) rows = rows.filter((r) => (r.t + " " + r.p + " " + (r.pr || "")).toLowerCase().includes(f));
  let body = "";
  if (g === "plans") {
    const real = rows.filter((r) => /plans\/P-/.test(r.p));
    const open = real.filter((r) => !["done", "dropped"].includes(r.s || ""));
    const closed = real.filter((r) => ["done", "dropped"].includes(r.s || ""));
    const rank = (r: Row) => ({ high: 0, medium: 1, low: 2 })[r.im as "high"] ?? 3;
    open.sort((a, b) => rank(a) - rank(b) || b.d.localeCompare(a.d));
    closed.sort((a, b) => b.d.localeCompare(a.d));
    const chip = (r: Row) => `<span class="dot st-${esc(r.s || "")}"></span>${r.im ? `<span class="imp im-${esc(r.im)}">${esc(r.im)}</span>` : ""}`;
    body =
      section(`Open · ${open.length}`, open.map((r) => rowHtml(r, chip(r))).join("")) +
      (closed.length ? section(`Closed · ${closed.length}`, closed.map((r) => rowHtml(r, chip(r))).join("")) : "");
    const other = rows.filter((r) => !/plans\/P-/.test(r.p));
    if (other.length) body += section("Lists", other.map((r) => rowHtml(r)).join(""));
  } else if (g === "sessions" || g === "timeline") {
    rows.sort((a, b) => b.p.localeCompare(a.p));
    const months = new Map<string, Row[]>();
    for (const r of rows) {
      const k = (r.d || r.p.match(/\d{4}-\d{2}/)?.[0] || "Undated").slice(0, 7);
      (months.get(k) || months.set(k, []).get(k)!).push(r);
    }
    body = [...months].map(([k, rs]) => section(monthName(k) + ` · ${rs.length}`, rs.map((r) => rowHtml(r)).join(""))).join("");
  } else {
    const key = (r: Row) =>
      g === "memory" ? r.p.split("/")[3] : g === "wiki" ? r.p.split("/").slice(1, -1).join("/") || "wiki" : r.p.split("/").slice(0, -1).join("/") || "brain";
    const groups = new Map<string, Row[]>();
    for (const r of rows.sort((a, b) => a.t.localeCompare(b.t))) (groups.get(key(r)) || groups.set(key(r), []).get(key(r))!).push(r);
    body = [...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, rs]) => section(`${k} · ${rs.length}`, rs.map((r) => rowHtml(r, r.s ? `<span class="dot st-${esc(r.s)}"></span>` : "")).join("")))
      .join("");
  }
  main.innerHTML =
    `<div class="listing"><header class="list-head"><div><h1>${info.label}</h1><p>${info.hint}</p></div>` +
    `<input class="filter" id="filter" placeholder="Filter ${info.label.toLowerCase()}" value="${esc(filter)}" autocomplete="off" spellcheck="false" /></header>` +
    (body || `<p class="empty">Nothing here yet.</p>`) +
    `</div>`;
  const fi = $<HTMLInputElement>("#filter");
  fi.addEventListener("input", () => {
    const pos = fi.selectionStart;
    history.replaceState(null, "", `#/list/${g}${fi.value ? "?f=" + encodeURIComponent(fi.value) : ""}`);
    list(g, fi.value);
    const again = $<HTMLInputElement>("#filter");
    again.focus();
    again.setSelectionRange(pos, pos);
  });
}

const section = (title: string, inner: string) => `<section class="block"><h2 class="mono">${esc(title)}</h2><div class="rows">${inner}</div></section>`;
const monthName = (k: string) =>
  /^\d{4}-\d{2}$/.test(k) ? new Date(k + "-01T00:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : k;

async function home() {
  if (byPath.has("NOW.md")) {
    await page("NOW.md");
    drawSide("now");
    const plans = cat.pages.filter((r) => /plans\/P-/.test(r.p));
    const open = plans.filter((r) => !["done", "dropped"].includes(r.s || "")).length;
    const n = (g: string) => cat.pages.filter((r) => r.g === g).length;
    const tiles = [
      [String(open), "open plans", "#/list/plans"],
      [String(n("wiki")), "wiki pages", "#/list/wiki"],
      [String(n("sessions")), "sessions", "#/list/sessions"],
      [String(n("timeline")), "days", "#/list/timeline"],
    ];
    const art = main.querySelector(".doc");
    art?.insertAdjacentHTML(
      "afterbegin",
      `<div class="tiles">${tiles.map(([v, l, h]) => `<a class="tile" href="${h}"><b>${v}</b><span class="mono">${l}</span></a>`).join("")}</div>`
    );
  } else list("wiki");
}

let searchSeq = 0;
async function runSearch(q: string) {
  drawSide("");
  const seq = ++searchSeq;
  main.innerHTML = `<div class="loading mono">Searching</div>`;
  const j = await api(`q=${encodeURIComponent(q)}`);
  if (seq !== searchSeq) return;
  const hits = j.hits as { p: string; t: string; snip: string }[];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const mark = (s: string) => {
    let h = esc(s);
    for (const w of words) h = h.replace(new RegExp(esc(w).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), (m) => `<mark>${m}</mark>`);
    return h;
  };
  main.innerHTML =
    `<div class="listing"><header class="list-head"><div><h1>${esc(q)}</h1><p>${hits.length ? `${hits.length} pages` : "No page holds every word"}</p></div></header>` +
    `<div class="rows">${hits
      .map((h) => `<a class="row hit" href="#/${encodeURI(h.p)}"><span class="row-t">${esc(h.t)}</span><span class="snip">${mark(h.snip)}</span><span class="row-m mono">${esc(h.p)}</span></a>`)
      .join("")}</div></div>`;
}

function notFound() {
  drawSide("");
  main.innerHTML = `<div class="listing"><header class="list-head"><div><h1>Not in the brain</h1><p>That page is not part of this copy.</p></div></header></div>`;
}

/* ---------------- router ---------------- */
async function route() {
  document.body.classList.remove("menu-open");
  const h = decodeURI(location.hash.replace(/^#\/?/, ""));
  try {
    if (!h) return await home();
    if (h.startsWith("list/")) {
      const [g, qs] = h.slice(5).split("?f=");
      if (GROUPS.some((x) => x.g === g)) return list(g, qs ? decodeURIComponent(qs) : "");
      return notFound();
    }
    if (h.startsWith("search?q=")) {
      const q = decodeURIComponent(h.slice(9));
      search.value = q;
      return await runSearch(q);
    }
    return await page(h);
  } catch (e) {
    if ((e as Error).message !== "locked") main.innerHTML = `<div class="loading mono">Could not open: ${esc((e as Error).message)}</div>`;
  }
}

/* ---------------- boot ---------------- */
async function boot() {
  try {
    cat = await api("i=1");
  } catch {
    return;
  }
  byPath = new Map(cat.pages.map((r) => [r.p, r]));
  document.body.className = "is-open";
  if (innerWidth < 860) search.placeholder = "Search";
  addEventListener("hashchange", route);
  let t: number | undefined;
  search.addEventListener("input", () => {
    clearTimeout(t);
    const q = search.value.trim();
    t = window.setTimeout(() => {
      if (q.length >= 2) location.hash = `#/search?q=${encodeURIComponent(q)}`;
    }, 260);
  });
  search.addEventListener("keydown", (e) => {
    if (e.key === "Escape") search.blur();
  });
  addEventListener("keydown", (e) => {
    const typing = (e.target as HTMLElement)?.matches?.("input, textarea");
    if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
      e.preventDefault();
      search.focus();
      search.select();
    }
  });
  $("#lock").addEventListener("click", async () => {
    await fetch("/api/brain-login", { method: "DELETE", credentials: "same-origin" }).catch(() => {});
    location.replace("/");
  });
  $("#menu").addEventListener("click", () => document.body.classList.toggle("menu-open"));
  // phone: a tap on the dimmed page beside the drawer closes it
  $("#main").addEventListener("click", (e) => {
    if (!document.body.classList.contains("menu-open")) return;
    e.preventDefault();
    e.stopPropagation();
    document.body.classList.remove("menu-open");
  }, true);
  await route();
}
boot();
