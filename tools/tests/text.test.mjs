// The page's own characters, checked in the source (no browser).
//   node --test tools/tests/text.test.mjs
// Fuad, round 4: on his iPhone the cards' ↗ showed as a blue emoji tile; on the desktop it was a thin arrow. A
// symbol the site's fonts lack falls back to the system's fonts, and on an iPhone that is Apple's colour emoji for
// any character that has an emoji form. Arrows and marks like it are drawn (svg.ne) instead.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./mesh.mjs";

// Characters with an emoji form that text fonts often lack (© ® ™ are in the site's fonts and stay text), and
// everything in the emoji planes. A character followed by U+FE0E (text form) is allowed.
const EMOJI_PRONE = /([\u203C\u2049\u2194-\u2199\u21A9\u21AA\u231A\u231B\u2328\u23CF\u23E9-\u23F3\u23F8-\u23FA\u24C2\u25AA\u25AB\u25B6\u25C0\u25FB-\u25FE\u2600-\u26FF\u2702\u2705\u2708-\u270D\u270F\u2712\u2714\u2716\u271D\u2721\u2728\u2733\u2734\u2744\u2747\u274C\u274E\u2753-\u2755\u2757\u2763\u2764\u2795-\u2797\u27A1\u27B0\u27BF\u2934\u2935\u2B05-\u2B07\u2B1B\u2B1C\u2B50\u2B55\u3030\u303D\u3297\u3299]|[\u{1F000}-\u{1FAFF}])(?!\uFE0E)/u;
const FILES = ["index.html", "src/main.ts", "src/content.ts"];

test("no character on the page is one an iPhone draws as a coloured emoji", () => {
  const found = [];
  for (const f of FILES) {
    fs.readFileSync(path.join(ROOT, f), "utf8").split(/\r?\n/).forEach((line, i) => {
      // comments are not shown on the page
      const shown = line.replace(/^\s*(\/\/|\*|\/\*).*$/, "").replace(/<!--.*?-->/g, "");
      const m = EMOJI_PRONE.exec(shown);
      if (m) found.push(`${f}:${i + 1} U+${m[1].codePointAt(0).toString(16).toUpperCase()} "${m[1]}"`);
    });
  }
  assert.deepEqual(found, [], `characters with an emoji form: ${found.join(", ")}`);
});
