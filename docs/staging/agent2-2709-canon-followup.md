# Staging — #2709 Canon follow-up: effects, beasts and math on file

Branch `agent2/2709-canon-followup`, off main `cc96f9b`. Refs #2709 (the epic stays open).

## What it does
`app/src/data/canon/content.js` gains three rows under part 1's rules. Canon now holds 42 records: 7 patterns, 3 creatures, 19 effects, 1 beast and 12 math ops.

- **Effects (`fx:`)** come from `FX_KIND_VOCAB`, all 19. Names are the catalog's own labels (`FX_EFFECT_DEFS[k].label`). `dealt` comes from `FX_MENU_KINDS` (the add menu and the KINETIC deal): 9 kinds are dealt, including `fx:slice`.
- **Beasts (`beast:strandbeest`)** come from `BEAST_KIND_VOCAB`.
- **Math (`math:`)** comes from `MATH_KIND_VOCAB`, all 12, with names from `MATH_EFFECT_DEFS[k].label`. The math list has no deal flag (the "deal freely" slice isn't built), so math records carry none. Neither do beasts.
- **Drift guard:** every row's descriptors are spelled out, math included, so a new kind on any list fails the build until it gets its own descriptor.

## Lineage: only where the kind's own code names a source
| Record | Tradition | Where the code names it |
| --- | --- | --- |
| `fx:dither` | Ordered (Bayer) dithering, Bryce Bayer, 1973 | `gl/effects/fxShaders.mjs` and `fx/fxFilters.js`: "ordered Bayer" |
| `fx:riso` | Risograph printing, Riso Kagaku, 1986 | `engine/risoFinish.mjs`, and the effect's hint: "Risograph finish" |
| `beast:strandbeest` | Strandbeest (the Jansen linkage), Theo Jansen, 1990 | `engine/jansenMeasures.js`: the Jansen measure genes |

- **References only, no lineage:**
  - `fx:gradientMap` cites "the Photoshop gradient-map move" (`fx/gradientMap.mjs`).
  - `beast:strandbeest` cites its research note (`docs/design/strandbeest-linkage-research-2026-10-29.md`).
- **Everything else is null**, including stipple's halftone screen, sharpen's unsharp mask and halo's bloom: their code names a technique but no single origin to credit.
- **For Matt:** the code names the methods, not the people. The origins are mine (Bryce Bayer 1973, Riso Kagaku 1986, Theo Jansen 1990), as with part 1's MarkovJunior credit. Strike any you'd rather leave null.

## One correction to part 1
Part 1 left every `styles` list empty, saying no Look names a kind. That's no longer true: BLOCK TEAR (group `pixel`) declares its Slicer cut. Membership is now derived from Looks through a per-row `named` reader, as `motion.js` does, so `fx:slice` gets `styles: ['pixel']`. Every other record still has none, and the check pins that exactly.

## Verified
- `data/canon/content.selfcheck.mjs`, extended from 6 to 9 checks:
  - each list, in order, with counts 7 / 3 / 19 / 1 / 12 (42 in all)
  - effect and math names are the catalog labels
  - `dealt` comes from the deal list, and is absent on beasts and math
  - exactly four records carry a lineage (`pattern:REWRITE`, `fx:dither`, `fx:riso`, `beast:strandbeest`), and every math op is null
  - styles are derived (only `fx:slice` → pixel)
  - type is never a record
- The other Canon suites (canon, canonMotion, canonSettings, canonBaselines) pass unchanged.
- Lint 0 errors (11 warnings, the baseline). `format:check` and build pass.
- No new suite, so the selfcheck manifest is unchanged. I did not run the full selfcheck sweep for this handoff.
