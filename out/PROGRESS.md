# R3b progress (fuad24k.com, round 3)

Branch `alex/round3`. This file is the hand-over: what is done, what is open, where the evidence is.
Screenshots live in `out/shots/` (kept local, not committed).

## Roadmap, in order

| # | Stage | End point | State |
|---|-------|-----------|-------|
| 1 | Exhaust (new item, and note 7) | Plume and glow anchored in every nozzle, hidden by the airframe from the front, checked from five sides | done, locally verified |
| 2 | Note 3: number 24 on the lead | 24 reads on the SR-71's fins and upper surface | done, locally verified |
| 3 | Note 4: the break before the dark frame | Lead flies straight, four wingmen peel off, no empty black frame | done, locally verified |
| 4 | Note 5: Fuad's photo in the Reach card | Web-sized, graded to the dark palette, face unaltered | done, locally verified |
| 5 | Note 6: themed image per ecosystem card | Six images made for the six cards | done, locally verified |
| 6 | Note 8: every screen size | 22 sizes correct, globe whole on phones | open |
| 7 | Note 2: detailing on all jets | Reviewed on screen (code and 40 checks came with the WIP commit) | open |
| 8 | Error sweep, desktop and 390x844 | Every defect found is listed and fixed | open |
| 9 | Checks | build, tests, fps against 744e17e | open |

## Starting state (21 Dec 2026, HEAD 42ad844)

- Note 1 done in 605ca37.
- Note 2: code in the WIP commit 42ad844; its checks pass (13 unit, 12 jets on screen, 40 detail on screen); not yet looked at.
- Notes 3 to 8 and the new exhaust item: not started.
- Baseline screenshots of this state: `out/shots/r3b-0/`.

## Log

### Stage 1: exhaust (21 Dec 2026)

What was wrong on 42ad844 (measured by `tools/tests/browser/exhaust.mjs`, 15 of 43 checks passed):
- the "crossed" plume was two flat quads in the same plane: from the side there was no flame at all;
- a round glow sprite sat on every nozzle and spilled over the airframe (F-22: 13922 pixels, up to 20 cm outside);
- duct glow plus bloom burned out to a white disc (rgb about 254 251 244);
- the SR-71's fin roots and wing fairings took the duct's glow (orange patches on the outside, also seen from ahead);
- the Governance camera looked 4 degrees off the tail axis: flames were bare discs, tails read as noses.

What it is now:
- `src/exhaust.ts`: one flame per engine, a volume that starts at the lip of its own nozzle (position and size from
  the spec, which `tools/tests/models.test.mjs` holds to the mesh). Depth is the scene's own depth test, so the
  airframe hides it from the front. Emission with absorption: looking up an engine shows fire, not a white lamp.
- `src/detail.ts`: the glow inside the duct stops at the duct's own wall (`nozzleWall` per model, measured on the
  mesh) and is decided by the face's own normal, so nothing spills around a lip.
- `src/pose.ts`: Governance is seen from high on the flight's six; the end of the chapter too.

Checks: `exhaust.mjs` 50 of 50, `detail.mjs` 40 of 40, `jets.mjs` 12 of 12, unit tests 15 of 15, `tsc` clean.
Pictures: `out/shots/exhaust-check-before/` (old), `out/shots/exhaust-check/` (new, per side),
`out/shots/closeup-sr71/`, `out/shots/closeup-f22/`, `out/shots/gov-1/` (Governance beat),
`out/shots/r3b-1/` (all 19 scenes, desktop and phone).

### Stage 2: note 3, number 24 (21 Dec 2026)

- The lead's spec carries `number: 24`: one stencil numeral on each inner wing (2.7 m tall, either side of the
  fuselage), 24 over TGK on both fins, tail code TGK 24 in the left walkway (was TGK 01). The cockpit gate's eyebrow
  says TGK 24 too. The large numerals are a shade greyer than the fine lettering, so they do not glow under the bloom.
- Checks: `livery.test.mjs` (number on level skin of both inner wings), `detail.mjs` 43 of 43 (three new).
- Pictures: `out/shots/n3-2/` (Architect and Prove from above), `out/shots/n3-1/crops/build-fin.png` (fins).

### Stage 3: note 4, the break before the bench (21 Dec 2026)

- The end of the network chapter no longer fades to black. From progress 0.78 the words leave the frame (title,
  caption, labels on the land, flight log) and the flight breaks as in Fuad's sketch: the lead flies straight up the
  picture, the outer pair turns out first and goes round about 100 degrees, the inner pair follows 45 m later and
  goes round about 55 degrees, each banked into its turn, all at the same pace, nose along the path.
- The story runs on past progress 1 (`exitOf` in `src/main.ts`): while the pinned frame scrolls away the scene keeps
  playing, the camera goes with the lead, and the bench rises over it behind a soft dark edge
  (`#network::after`). No frame is empty or black. The chapter is 460 screen heights long (was 380) to give the
  break its own stretch of scroll.
- A wing that rolls out level on the right of that frame mirrors the sun into the camera and burns out white, so
  the wingmen keep a little bank and go on turning (found on the way, see `out/shots/n4-1/glint/`).
- The ticker keeps the last beat's name to the end of its chapter (it used to fall back to "Network" and "Mission").
- Checks: `pose.test.mjs` 4 of 4 (three new; all three fail on the poses before this change), unit suite 19 of 19,
  `tools/tests/browser/break.mjs` 46 of 46 (desktop 1280x800 and phone 390x844), `tsc` clean.
- Pictures: `out/shots/n4-2/` (twelve points through the break and the hand-over, desktop and phone).

### Stage 4: note 5, the portrait in the contact card (21 Dec 2026)

- The card in the frame Fuad marked (the contact section; its ticker read "Reach" in his screenshot) now shows his
  own photo instead of an SR-71 render. `tools/build-portrait.mjs` makes three WebP files from
  `public/images/al-fuad-original.png`: 640, 960 and 1280 px wide, 29, 42 and 52 KB (the source is 2594 KB).
- Graded to the dark palette: the blue screen and the warm walls behind him go to dark mercury grey with a breath
  of navy where the screen was; the corners fall into the page's ink.
- Face unaltered, literally: inside an outline traced on the photo (forehead, eyes, nose, beard, ear, neck) not one
  pixel is changed by the grade. A first version keyed on colour alone and drained the screen's reflection out of
  his eye and beard; the outline replaced it. Only the outline's last 4 px, where skin and screen blend, lose blue.
  Nothing is mirrored, retouched, sharpened or generated.
- The card is upright (4:5), its column the narrower one; on one-column screens it is capped at 440 px.
- Checks: `portrait.test.mjs` 5 of 5 (outline holds the face, 0 changed pixels inside it, the room dark and
  colourless, files in budget and within 2 of 255 of the photo on his face, the page shows them).
- Pictures: `out/shots/n5-2/` and `out/shots/n5-3/` (desktop 1920 and 1280, phone, tablets, landscape phone).

### Stage 5: note 6, a picture made for each ecosystem card (21 Dec 2026)

- Six still lifes, built in three.js from boxes, tubes and drawn textures (`tools/cards/scenes.js`), nothing
  photographed, bought or copied: Papers a stack of reports with one sheet beside it; Events a month of days with
  the 24th lit; Goodies a box with its lid lifting and light coming out; Partner Program a chain with its middle
  link bright; Inside Ventures runway 24 at night and the line of a climb-out; Our Stars a certificate being read by
  a line of light, a star in front of it. Palette: black, silver, mercury, white (the rim light was periwinkle in
  the first pass and is silver now).
- `tools/build-cards.mjs` renders each in two shapes (upright 880x1000, wide 1640x920) and two sizes: 24 WebP
  files, 328 KB together, in `public/images/cards/`. The page picks by the card's shape with `<picture>`.
- The cards no longer render aircraft while the page boots (six stills less; only the footer's is left).
- Found by the test, fixed in the scenes: white paper and runway markings lay under the card's words (contrast
  1.9 to 1). Every subject now sits above the lower third (a shift-lens `rise` per scene); the words read at 4.8 to
  1 or better on every file. The round arrow got its own dark ground (it sat white on white on two cards).
- Checks: `cards.test.mjs` 7 of 7 (files and sizes, palette, text contrast under the card's veil, arrow contrast,
  subject above the veil, no two alike, the page uses them), `tsc` clean.
- Pictures: `out/shots/n6-1/` (desktop 1280, phone 390, tablet 768, fold 841x673).
