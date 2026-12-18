# teamLab TL7.1 (#2749): seasons, the pure arc

Branch `agent2/2749-seasons-arc`, stacked on 8d19490 (TL6.3). No PR, no merge. Epic #2717, slice #2724. Nothing is wired: TL7.2 (#2750) owns the SET dial and the performing.

## What was built

`app/src/engine/seasons.mjs`, pure. SET length (off / 20 / 40 / 60 / 90 minutes) and loop time go in; a season phase 0..1 and four bounded leans come out.

| lean        | follows                            | cap   | applied by                                                                                                 |
| ----------- | ---------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------- |
| temperature | the year: warm half, cool half     | ±20 % | `leanSwatchWeights`: a warm swatch's weight gains what a cool one loses; neutral stays                     |
| density     | the year                           | ±12 % | `leanCount`: a whole number inside the caller's `[min, max]` (cast range or governor cap)                  |
| bloom       | the year, only if bloom is stacked | ±20 % | `leanBloom`: a lit bloom's intensity, inside 0..2; an unlit one stays unlit                                |
| content     | one swell, peak at the middle      | +50 % | `seasonDealWeight`: the deal weight of the standing chapter's own styles and families; all else stays at 1 |

Every lean is 0 at the start and at the end of the set. `seasonChapter` reads where the phase falls along the chapter order; it is a reading only and lands nothing.

**One refactor.** The per-swatch warmth formula was private to `curator/keepContext.js`, which imports the audio tap. It moved unchanged to `data/swatchWeights.js` as `swatchWarmth`, so `paletteWarmth` and the seasons share one formula. `paletteWarmth` was compared before and after for every library palette: identical.

## Proofs

`src/engine/seasons.selfcheck.mjs`, 23 checks, against the real palettes, chapters, governor tiers and bloom range.

- **Bounded (C1, C2, E1 to E4).** Each lean reaches its cap exactly and goes no further over 4,001 phases. A caller passing more is held at the cap. Counts stay inside every chapter's cast range, `CAST_MAX` and every governor tier.
- **Look untouched (D1 to D4).** Every library palette was deep-frozen and leaned: no write, no hex out, records byte-equal after. No swatch that carries weight is silenced.
- **Off is zero exactly (B1, B2).** SET off returns one frozen `NO_SEASON` before any arithmetic, and a zero lean returns every value as it came.
- **Loop clock only (A4, G1).** Same inputs, same season, in any order. No clock or dice in the source; nothing imports the module.

22 deliberate breaks were tried. 19 were caught at first; the other 3 were gaps in the checks (an aliased weights array, the count floor, a family-only claim). Those were closed and all 22 are now caught.

No take key is stamped, because nothing is performed yet. `PERFORMANCE_VERSION` is unchanged.

## Suites

- 222 related suites run: 221 pass, 1 fails. This covers the palette, swatch-weight, cast, bloom, chapter, kits, quality, easing and pattern lanes, and every `scripts/*.selfcheck.mjs`.
- The failure is `src/fx/rollSafety.selfcheck.mjs` ("bloom keeps its defaults": intensity 1, expected 0). It is **pre-existing**: it was rerun with this work stashed and fails there too.
- The other suites in the manifest (960 in all) were not run.
- `npm run lint`: 0 errors, the 11 baseline warnings. `format:check` clean. Build green.
- `liveLoop.mjs`, `liveResolve.mjs`, `particles.js`: zero diff.

## For TL7.2, found while building

1. **Swatch weights have almost no readers.** Only PATTERN GLYPH (`pattern/engine.js` `glyphRoles`) and the curator's `hitBands.js` read them. Marks, swarm and cast pick swatches without weights, so wiring the temperature lean as specified would show in GLYPH alone.
2. **GLYPH ranks the weights.** A slow lean would appear there as colours swapping places at a moment, not as a drift.
3. **The density lean hardly moves a cast.** On 1 to 5 heroes, ±12 % rounds back to the same number except 5 → 4. It mostly acts on mark and particle counts. Whole numbers also step, so TL7.2 should apply them at a deal.

## Choices for Matt

1. **End of SET: hold (default) or cycle.** Both are built; `hold` is only the default, not a decision. Because the leans end at 0, holding means the season is over and the Look stands as you set it. Cycling begins the year again with no step.
2. **Lean amounts:** temperature 20 %, density 12 %, bloom 20 %, content 50 %.
3. **The shape of the year:** warm, full and bright first, then cool, sparse and dim. It could run the other way, or end on the cool phase instead of coming home.
4. **Where the content lean peaks:** the middle of the set. It could instead grow to the end.
