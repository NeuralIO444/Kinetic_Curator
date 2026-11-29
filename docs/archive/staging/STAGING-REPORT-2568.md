# STAGING REPORT — 2568 creature presentation (Stage A: slices 1–2)

Branch `ember/2568-creature-presentation`, based at origin/main 577bdb36.
Scope of this stage: Slice 1 (figure ink) and Slice 2 (hierarchy grading) ONLY, one commit
each. Slices 3–6 (figure ground, ornament, birth beat, hero scale) and the WetLab construct-shelf
surfacing are NOT in this stage. No PR opened, nothing merged — the coordinator takes it from here.

Spec: `creature-presentation-spec-2026-11-28.md` §3 devices 1–2, §4 slices 1–2, §5 (what does
not change). Rulings 1–2 of the six recorded on the issue are this stage's scope lines.

---

## Slice 1 — Figure ink

### What changed
- `app/src/engine/creatureRig.js`
  - The figure gate's door: `sanitizeFigureLook` — a LOOK gene value is carried only when it names
    a real COMPOSITION_PRESETS entry, else null (gate shut).
  - The palette door: `sanitizeFigurePalette` — `{ swatches, bg? }` re-validated: #rrggbb only,
    deduped, capped at 32, any swatch equal to the palette's bg dropped. Null when nothing usable.
  - `figureInkFamily(look, family, palette)` — the outfit pick (below).
  - `expandCreatureInstances` gains opts `figurePalette` (single palette) and `figurePalettes`
    (Map<layerId, palette>); a figure-gated tile with a usable palette dresses body + parts.
- `app/src/engine/creatureAssembler.js` — `creatureTile` stamps the record's LOOK gene onto the
  tile entry as `look`, written only when it validates (a record always carries a real Look).
- `app/src/assets/overlay.js` — `sanitizeOverlay` carries `look` for category 'creature' &&
  source 'wetlab' only, re-validated via `sanitizeFigureLook`, written only when set — the
  rig/kin pattern exactly. Save/load round-trips through this door.
- `app/src/gl/sceneContract.js` — `figurePalettesOf(resolvedLayers)`: a small validated reader at
  the seam (the pullFieldOf pattern) building the per-layer palette map from each resolved
  layer's own `palette`, handed to the expansion. Consumed by the expansion only; never lands
  on the contract.
- `app/src/components/cultivate.model.mjs` — `sketchInstancesAt` accepts `palette` and hands it
  to the expansion as `figurePalette`. The tile it builds goes through `sanitizeOverlay`, so the
  gate field flows there exactly as on stage.
- `app/src/components/CreatureMiniature.jsx` — reads the room's standing palette from the store
  (paletteId / paletteOverrides / userPalettes → resolvePalette, the PaletteStrip pattern) and
  hands it to the sketch; an instance carrying figure ink renders its tint/accent through the
  asset drawings' own `--ink` / `--accent` slots (no style at all when no ink — unchanged).

### The gate design
The gate rides the tile entry (`look`), per the house pattern (creatures-spec §10): a tile
without the field — every take recorded before this work — expands byte-identically. The gate
alone also changes nothing: ink applies only when a usable stage palette reaches the expansion
(per-layer from the contract seam; the tile wears its OWN layer's palette). Beasts and mobiles
carry no `look` (their tile builders do not stamp one) and their expansion paths are untouched.

### The ink mapping (figureInkFamily — pure in (LOOK gene, family/hand, stage palette))
- Family pick: a seeded anchor swatch — `u01('fig-ink|<look>|<family>')` over the palette's
  swatches — then the nearest hues join it (circular hue distance; a grey's absent hue coheres
  with everything), at most 3 swatches. Ties break by luminance distance, then hex, so the pick
  is a pure function of its inputs.
- Roles: body = the family's darkest swatch (lowest luminance); head = the most saturated
  remaining swatch (the outfit's accent; ties → the lighter); limbs = the remaining swatch
  nearest the family's median luminance (the mid tone).
- Small palettes: 2 swatches → body darkest, head + limbs share the other; 1 swatch → every
  role wears it. The bg-equal swatch is excluded at the palette door. No colour outside the
  palette is ever produced; no reserved accent slot exists.
- Instance wiring: body instance tint = body swatch, accent = head swatch; each part's tint =
  its role's swatch (head part → head, limb parts → limb), each part's accent = body swatch.
  The gait-wear path (#2475) spreads instances, so a worn figure keeps its outfit.

### Test evidence
- `node src/engine/creatureRig.selfcheck.mjs` — **16 checks passed** (10 pre-existing + 6 new):
  gate stamping + door validation; gate-off / gate-without-palette / palette-without-gate
  expansions byte-identical to a golden SHA-256 captured from the pre-change expansion at
  577bdb36 (`98ba7983…`); family coherence (hues within a 90° arc), role mapping, 1- and
  2-swatch palettes, bg exclusion; contract-level outfit + room marks unchanged + per-layer
  palette; beast golden (`b6bbde31…`) and mobile golden (`bde78f78…`) byte-identical;
  miniature carries the outfit with a palette and is field-for-field unchanged without one.
- Neighbouring suites, all passing: cultivate 62, dishFluidPull 9 groups, sceneContract OK
  (15 cases), figurePartKineme OK (7 cases), overlay OK, overlayRoundtrip OK,
  creatureAssembler 11, beastTile ok, mobileFigure 10 groups, creatureRepipe 13 groups,
  creatureGait 10.
- `src/components/cultivatePress.selfcheck.mjs` FAILS — identically on the clean base
  (verified by stash A/B at 577bdb36): its vite build dies in this sandbox
  (`node:fs/promises` externalized / rolldown resolve), a pre-existing environment failure,
  not this change.
- `npm run lint` — 0 errors (11 warnings, all pre-existing in untouched files); eslint on the
  touched files is silent. Prettier applied to the touched files.

### Not done in this slice
- No grading (slice 2), no ground / ornament / birth beat / hero scale (slices 3–6), no
  WetLab construct-shelf surfacing. The deal, bank, genome, rig data model and WetLab assembly
  are untouched.
