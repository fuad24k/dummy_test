// A small Markdown renderer for the brain's own pages. Safe by construction: every piece of text is escaped
// first, so a page can never inject markup or script (session pages quote raw HTML and code all the time).
// Links resolve against the page's path; links that leave the brain open in a new tab; any other scheme is dropped.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type LinkFn = (href: string) => { href: string; internal: boolean } | null;

function resolve(base: string, rel: string): string {
  const parts = base.split("/").slice(0, -1);
  for (const seg of rel.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

export function linker(pagePath: string, exists: (p: string) => boolean): LinkFn {
  return (raw) => {
    const href = raw.trim();
    if (/^https?:\/\//i.test(href)) return { href, internal: false };
    if (/^mailto:/i.test(href)) return { href, internal: false };
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return null;
    if (href.startsWith("#")) return null;
    let [path] = href.split("#");
    try {
      path = decodeURIComponent(path);
    } catch {
      /* keep as written */
    }
    const target = resolve(pagePath, path);
    if (!exists(target)) return null;
    return { href: `#/${encodeURI(target)}`, internal: true };
  };
}

function inline(text: string, link: LinkFn): string {
  // Pull code spans out first so nothing inside them is touched.
  const codes: string[] = [];
  let s = text.replace(/`([^`\n]+)`/g, (_, c) => {
    codes.push(`<code>${esc(c)}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  const links: string[] = [];
  s = s.replace(/\[((?:\\.|[^\]\\])*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, label: string, href: string) => {
    const l = link(href);
    const inner = fmt(esc(label.replace(/\\(.)/g, "$1")));
    let html: string;
    if (!l) html = `<span class="dead">${inner}</span>`;
    else if (l.internal) html = /^sources?$/i.test(label.trim()) ? `<a class="src" href="${esc(l.href)}" title="${esc(href)}">source</a>` : `<a href="${esc(l.href)}">${inner}</a>`;
    else html = `<a href="${esc(l.href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
    links.push(html);
    return `\u0001${links.length - 1}\u0001`;
  });
  s = fmt(esc(s));
  s = s.replace(/\u0001(\d+)\u0001/g, (_, i) => links[+i]);
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => codes[+i]);
}

function fmt(s: string): string {
  return s
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/~~([^~\n]+)~~/g, "<del>$1</del>")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>")
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>");
}

function table(rows: string[], link: LinkFn): string {
  const cells = (r: string) =>
    r
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split(/(?<!\\)\|/)
      .map((c) => c.trim());
  const head = cells(rows[0]);
  const body = rows.slice(2).map(cells);
  return (
    `<div class="table"><table><thead><tr>${head.map((c) => `<th>${inline(c, link)}</th>`).join("")}</tr></thead><tbody>` +
    body.map((r) => `<tr>${r.map((c) => `<td>${inline(c, link)}</td>`).join("")}</tr>`).join("") +
    `</tbody></table></div>`
  );
}

/** Body to HTML. Front matter must already be removed. */
export function render(md: string, link: LinkFn): string {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "), link)}</p>`);
    para = [];
  };
  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();
    const fence = t.match(/^(`{3,}|~{3,})/);
    if (fence) {
      flush();
      const mark = fence[1];
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(mark)) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`);
      continue;
    }
    if (!t) {
      flush();
      i++;
      continue;
    }
    const h = t.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flush();
      const n = Math.min(h[1].length + 1, 6);
      out.push(`<h${n}>${inline(h[2], link)}</h${n}>`);
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) {
      flush();
      out.push("<hr />");
      i++;
      continue;
    }
    if (t.startsWith("|") && i + 1 < lines.length && /^\|?\s*:?-{3,}/.test(lines[i + 1].trim())) {
      flush();
      const rows: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(lines[i++]);
      out.push(table(rows, link));
      continue;
    }
    if (t.startsWith(">")) {
      flush();
      const buf: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) buf.push(lines[i++].trim().replace(/^>\s?/, ""));
      out.push(`<blockquote>${render(buf.join("\n"), link)}</blockquote>`);
      continue;
    }
    const li = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (li) {
      flush();
      const ordered = /\d/.test(li[2]);
      const items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (m) {
          const depth = Math.min(Math.floor(m[1].replace(/\t/g, "  ").length / 2), 4);
          const box = m[3].match(/^\[( |x|X)\]\s+(.*)$/);
          const body = box ? `<span class="box${box[1] === " " ? "" : " on"}"></span>${inline(box[2], link)}` : inline(m[3], link);
          items.push(`<li style="--d:${depth}">${body}</li>`);
          i++;
        } else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length) {
          items[items.length - 1] = items[items.length - 1].replace(/<\/li>$/, ` ${inline(lines[i].trim(), link)}</li>`);
          i++;
        } else break;
      }
      out.push(ordered ? `<ol>${items.join("")}</ol>` : `<ul>${items.join("")}</ul>`);
      continue;
    }
    para.push(t);
    i++;
  }
  flush();
  return out.join("\n");
}

export function splitFrontMatter(text: string): { fm: [string, string][]; body: string } {
  if (!text.startsWith("---\n")) return { fm: [], body: text };
  const end = text.indexOf("\n---\n", 4);
  if (end < 0) return { fm: [], body: text };
  const fm: [string, string][] = [];
  for (const line of text.slice(4, end).split("\n")) {
    const m = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
    if (m) fm.push([m[1], m[2].trim().replace(/^"(.*)"$/, "$1")]);
  }
  return { fm, body: text.slice(end + 5) };
}

export { esc };
