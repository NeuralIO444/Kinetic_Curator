# TL5.2 (#2747) captures — palette press, WASH ripple vs FADE default

`node docs/captures-2747-wash-ripple/capture.mjs` (repo root; app deps installed). Real `createLiveResolver` + real `tintWash`
(update/applyWash), 120-cell grid, press at 1 s, MIX 3 s. Stills are rendered from the resolver's own positions and the
wash-adjusted colours.

- `ripple-strips.png` — three rows, five columns each (before, then wash t = 0.15, 0.35, 0.55, 0.8):
  1. **FADE default** — every item blends together; no front.
  2. **WASH, law v1 (hop rank)** — the new palette spreads outward from the centre; mid-press (0.35 / 0.55) old, mid-blend and new items sit side by side.
  3. **WASH, law v0 (Euclidean rank)** — today's wash, for comparison.
- `timeline.json` — per shot, items still old / mid-blend / new (WASH t=0.55 law v1: 23 old, 32 mid, 34 new; FADE t=0.55: 0 old, 89 mid, 0 new).
- `strip.html` — the page that was screenshotted.

Resolver-level, not a screen recording of the built app: no GPU in the build sandbox. Ember's review lane can repeat it live by setting COLOR to WASH and pressing a palette.
