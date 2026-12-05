# Bespoke numerals — specimen 1

A first exploration of Night Factor's own figures, for Ed to choose from. Not wired into the game.

- `specimen.html` — the specimen: one self-contained page (inline SVG and CSS, no network). Open it in a browser.
- `glyphs.json` — every glyph as SVG path data on a 140-unit-high grid (baseline 128, figures 35 to 128), with its advance width; neon hardware as a separate `hw` path.
- `build.mjs` — draws every glyph from stroke skeletons and writes both files: `node design/numerals/build.mjs`.
- `geom.mjs` — stroke outlining (weight profiles, blade-cut ends, serifs, the blade slice, the wide frame).
- `dir-a.mjs` … `dir-e.mjs` — the five directions' skeletons; `lig.mjs` — direction A and C ligatures (E's are in `dir-e.mjs`).
- `preview.mjs` — a quick contact sheet for drawing: `WIDE=1 node design/numerals/preview.mjs out.html E1 E2`.
- `screenshots/` — the page at 390 and 1440 px, for the pull request.
