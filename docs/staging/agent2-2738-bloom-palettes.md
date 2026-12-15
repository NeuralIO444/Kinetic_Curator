# Staging report — TL2.3 (#2738): three bloom palette records

Branch `agent2/2738-bloom-palettes`, stacked on `agent2/2737-bloom-loot-law` (3e36a5a). Stack order: TL1.3, TL1.4, TL2.1, TL2.2, this. No PR, no merge.
Spec: issue #2738 (research update 2026-12-09: hexes hand-authored or from first-party photos, never press images, source noted in the record; the darkest swatch is `bg`; KC names, no work titles).

## Built (`data/palettes.js`, appended after `bone-dust`; no existing record edited)
| id | name | bg | swatches (bg last) | brief |
|---|---|---|---|---|
| `bloom-deep-field` | DEEP FIELD | `#031416` | `#e8f4f2` `#ff4a1c` `#3a2fd0` `#1b5f66` `#0a3a40` `#031416` | deep teal-black with white / red-orange / indigo |
| `bloom-lantern` | LANTERN DRIFT | `#050306` | `#ffb02e` `#ff5f8a` `#8a4dff` `#ff8a4a` `#d94fbf` `#050306` | amber-rose-violet light on black |
| `bloom-gilt` | GILT FIELD | `#1a1204` | `#ffc800` `#e8195b` `#ffe27a` `#8a6a14` `#3a2a0a` `#1a1204` | sunflower yellow + cherry pink on dark gold |

- **Source (in each record's `era` and a code comment):** hand-authored hexes. Nothing sampled from press images or any photo.
- `weights` baked with the repo's `scripts/bake-swatch-weights.mjs` (fills only records with none; the 39 hand-set arrays untouched).
- Dealable: they are ordinary catalog records, so the KIN roll pool, the strip and `getCatalogPalette` pick them up with no further wiring. No `leak` (colours hold).
- Suite `data/bloomPalettes.selfcheck.mjs` (5 checks, registered in `selfcheck.manifest`, `selfcheckSystem.manifest.json` regenerated): shape, unique ids and names, hand-authored source noted; darkest swatch is `bg` and is a swatch; each brief's hues are really present (teal-black ground, a white, red-orange, indigo; amber/rose/violet on black; sunflower/cherry on dark gold); at least three lit saturated swatches each (bloom is chroma-gated, a grey record would be mute); in the roll pool, resolvable, weights parallel.
- Re-pinned: `data/palettes.selfcheck` counts 39 -> 42 (cause: these three records; 41/40 -> 44/43 for the user-palette cases).

## Fences and scope
`liveLoop.mjs`, `liveResolve.mjs`, `particles.js` untouched. No Look edited, no `PERFORMANCE_VERSION`, no schema, no take keys, no UI, no captures (the issue calls for none). No `projectDocument.js` row: no new gate. The cost row stays provisional (TL2.1/2.2 carried note); bloom-before-halo from TL2.2 stands.

## Verification
Sandbox, full manifest sweep (962 suites), run sequentially. The sandbox worker restarted once mid-sweep (at suite 671 of 962); the sweep was resumed from that suite (the first resumed suite, `pattern/patternRender`, re-ran and passed), so every suite ran once on this tree.
- Known environment failures, as listed (not chased): `fx/rollSafety` (exit 1, Target crashed) and `gl/stillBakeWait` (timeout, exit 124).
- `gl/bgWhiteScene` passed in this sweep.
- Everything else PASS, including `bloomPalettes`, `palettes`, `swatchWeights`, `curatePalette`, `census`, `ra4`, `midi`, `kcRecordContracts`, `kcContractPin`.
- `npm run lint`: 0 errors (11 pre-existing warnings). `format:check`: clean. `build`: exit 0.


## Choices for Matt
- **Names:** DEEP FIELD / LANTERN DRIFT / GILT FIELD (ids `bloom-deep-field`, `bloom-lantern`, `bloom-gilt`). Rename freely; the id prefix `bloom-` is only a grouping habit.
- **The hexes themselves** are my eye, not a measurement. The issue's standing Choice stands: sample from your own captures if you visit a venue.
- Deep field's "white" is a cool near-white (`#e8f4f2`) and its indigo is bright (`#3a2fd0`) so it carries chroma through bloom; a darker indigo would not glow.
- Era strings read "... · hand-authored" (the catalog's `era` field is the only free text, so the source note lives there).

## Opinion (marked)
- Adding three records raises the chance a KIN press lands a bloom-friendly dark ground, but only 3 of 42 palettes: the roll pool is not skewed toward them, and bloom itself is still dealt at equal odds. If the intent is "bloom shows up on dark grounds", pairing the deal to palette is a separate, larger slice.
- A palette family (the +/-24 degree cousins, #1365) is not generated for these; they are plain catalog records, which is what the issue names.
