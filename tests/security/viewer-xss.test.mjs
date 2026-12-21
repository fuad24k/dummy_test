// The viewer's Markdown renderer must never turn page text into markup or script, whatever a brain page holds
// (session pages quote raw HTML and code all the time). Evidence for the XSS verdict in out/SECURITY.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { esc, linker, render, splitFrontMatter } from "../../src/brain/md.ts";

const PAGES = new Set(["wiki/a.md", "wiki/b.md", "NOW.md"]);
const link = linker("wiki/a.md", (p) => PAGES.has(p));
const ALLOWED = new Set(["p", "h2", "h3", "h4", "h5", "h6", "strong", "em", "del", "code", "pre", "a", "span", "ul", "ol", "li", "blockquote", "hr", "div", "table", "thead", "tbody", "tr", "th", "td"]);

const PAYLOADS = [
  "<script>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  "<svg onload=alert(1)>",
  "<iframe src=javascript:alert(1)>",
  '"><script>alert(1)</script>',
  "[click](javascript:alert(1))",
  "[click](JaVaScRiPt:alert(1))",
  "[click](data:text/html,<script>alert(1)</script>)",
  "[click](vbscript:msgbox)",
  '[click](https://a.example/"onmouseover="alert(1))',
  "[click](https://a.example/x 'onmouseover=alert(1)')",
  '[<img src=x onerror=alert(1)>](https://a.example)',
  "[click](../NOW.md\"onmouseover=\"alert(1))",
  "**<b onclick=alert(1)>bold</b>**",
  "`<script>alert(1)</script>`",
  "```\n</code></pre><script>alert(1)</script>\n```",
  "# <script>alert(1)</script>",
  "| a | <img src=x onerror=alert(1)> |\n|---|---|\n| <script>x</script> | [y](javascript:z) |",
  "> <script>alert(1)</script>",
  "- [x] <img src=x onerror=alert(1)>",
  "\u00010\u0001 \u00000\u0000 <script>",
  "&lt;script&gt; &#60;script&#62; &#x3C;script",
];

function check(html, label) {
  for (const m of html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g)) {
    assert.ok(ALLOWED.has(m[1].toLowerCase()), `${label}: tag <${m[1]}> in ${html}`);
    assert.doesNotMatch(m[2], /\son[a-z]+\s*=/i, `${label}: event handler in ${html}`);
    for (const h of m[2].matchAll(/href="([^"]*)"/g)) assert.match(h[1], /^(https?:\/\/|mailto:|#\/)/i, `${label}: href ${h[1]}`);
  }
  // "javascript:" may show as escaped text; it must never be markup.
  assert.doesNotMatch(html, /<script/i, label);
}

test("no payload becomes markup, an event handler or a script link", () => {
  for (const p of PAYLOADS) check(render(p, link), JSON.stringify(p));
});

test("only http(s), mailto and existing brain pages become links", () => {
  assert.match(render("[a](https://a.example)", link), /href="https:\/\/a\.example"/);
  assert.match(render("[b](b.md)", link), /href="#\/wiki\/b\.md"/);
  assert.match(render("[now](../NOW.md)", link), /href="#\/NOW\.md"/);
  assert.doesNotMatch(render("[gone](missing.md)", link), /<a /);
  assert.doesNotMatch(render("[x](javascript:alert(1))", link), /<a /);
  assert.doesNotMatch(render("[x](data:text/html,hi)", link), /<a /);
  assert.match(render("[a](https://a.example)", link), /rel="noopener noreferrer"/);
});

test("esc covers the characters that break out of text and quoted attributes", () => {
  assert.equal(esc(`<a href="x">&</a>`), "&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
});

test("front matter values reach the page only through esc", () => {
  const { fm } = splitFrontMatter('---\nstatus: "<img src=x onerror=alert(1)>"\n---\nbody');
  assert.equal(fm[0][1], "<img src=x onerror=alert(1)>");
  assert.doesNotMatch(esc(fm[0][1]), /</);
});
