# FILL: a layout that fills a shape (part of #2980)

**What it does.** A new layout, `fill`, behind MORE ▸ ("fill a shape"). The marks fill the outline of one mark: one in three walks the outline at even steps, turned along it, so the shape reads; the rest are an even scatter kept inside, off the edge and out of the holes. Marks are drawn small enough for their gaps, never larger than they were. HYPE's HShapeLayout, credited in `data/canon/motion.js`.

**Which shape.** Matt's ruling (2026-12-22): uploaded marks first, letters second and only the poem system's own.
- Nothing chosen: the newest uploaded mark, even when it is switched off in the pool (the usual case: the shape holds, other marks fill it).
- Nothing uploaded: a mark of the pool with a clear inside, dealt by the seed.
- SHAPE in BUILD picks one: the uploads first, then the marks that are switched on. A chosen mark stays the shape when it is switched off.
- A line drawing is filled inside its line. A mark with no inside (a stroke, a dash) is not offered.
- Letters (the poem system's glyphs) are the next step and are not in this change.

**Where.** `engine/fillShape.mjs` (which mark, its outline), `engine/kernel/sample/fill.js` (the places), `rebuildDecompose.js` `svgOutlines`, wired through `placement.js`, `buildPlacements.js`, `castLive.js`, `liveResolve.mjs`; `panels/layout/FillShapeButton.jsx`.

**Old scenes.** `fillShape` has no default, so older projects, takes and links keep their hash. DAVIS can now deal the layout (loose family), so the curator's seeded mode chain is re-pinned, as when streamlines came in.

**Choice for Matt.** One mark in three on the outline (`EDGE_EVERY`); the shape takes 86 percent of the stage (`FILL_SPAN`); a mark takes 95 percent of its gap (`MARK_FILL`); DAVIS may deal it.

**Checks.** `engine/kernel/sample/fill.selfcheck.mjs` (6), the layout, canon, curator and registry suites, and the running app: upload, tile, SHAPE picker, a pressed tile.
