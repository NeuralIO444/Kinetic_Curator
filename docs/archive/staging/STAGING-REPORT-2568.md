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

---

## Slice 2 — Hierarchy grading

### What changed

- `app/src/engine/creatureRig.js` only (plus tests):
  - Named grading constants: `PART_FILL_HEAD = 2.1`, `PART_FILL_ROOT = 1.9`,
    `PART_FILL_TAPER = 0.25`, `PART_FILL_TIP_MIN = 1.4`, and `partFillFor(role, depth)` —
    head → 2.1; a limb bone → max(1.4, 1.9 − 0.25 × depth): root 1.9, depth 1 → 1.65,
    depth 2 → 1.4 (the floor; chains are at most 3 bones, so the floor is exactly the tip).
  - `placePart` gains a `fill` parameter defaulting to the flat `PART_FILL = 1.7`. The beast
    path (`expandBeast`) and the trace marks call it exactly as before — byte-identical.
  - In the tree-creature branch, a figure-gated tile (slice 1's `look` gate — palette or none)
    places each part with `partFillFor(role, depth)`; an ungated tile passes no fill and keeps
    the flat constant. Grading resizes parts on their bones: positions, rotations, assets and
    draw order are untouched, and nothing is drawn between parts (bones stay invisible).
  - `frozen` still poses the exact rest pose (graded sizes included); `collapsed` still drops
    the parts to the body alone (the collapsed path returns before any placement).

### Test evidence

- `node src/engine/creatureRig.selfcheck.mjs` — **18 checks passed** (16 + 2 new): the graded
  sequence read back off a direct expansion for every bone of the fixture rig (head 2.1 >
  roots 1.9 > 1.65 > 1.4, steady taper on both chains), positions/rotations/assets identical
  to the ungated expansion, ungated fills all exactly 1.7, ink + grading composing on one
  gate, frozen = exact rest pose, collapsed = body alone. The slice-1 goldens (tree gate-off,
  beast, mobile) still reproduce byte for byte.
- The full neighbouring sweep was re-run after this slice (28 suites): all pass EXCEPT the
  two golden suites named in the blocker below. Passing includes cultivate 62,
  genomeTimeline 20, creatureAssembler 11, creatureBreed 10, creatureInjection 13,
  creatureKin 6, creatureMoods 5, creaturePaint 7, kineticBirths 21, wetLab ok,
  wetLabDeal 9, stageKineticDeal 10, sceneContract OK (15), figurePartKineme OK (7),
  mobileFigure 10 groups, dishFluidPull 9 groups, beastRig / beastRoam / beastTrace /
  beastTile ok, constructAssembler 9, kineticSweep ok, rollPool ok, overlay OK,
  overlayRoundtrip OK, creatureGait 10.

### ⚠ BLOCKER — two pre-existing golden suites go red under grading; stopped per instructions

- `app/src/engine/creatureRole.selfcheck.mjs` fails at "no fitOf: the whole expansion is
  main's" (pinned SHA `e58c8d21…`), and `app/src/gl/creatureRepipe.selfcheck.mjs` fails at
  "creature-t0: the expansion is the pre-re-pipe expansion" (JSON goldens in
  `app/src/gl/fixtures/creatureRepipe.expansions.json`).
- Cause, proven: both suites build their creature fixtures with
  `sanitizeOverlay([creatureTile(...)])`. Since slice 1 those fixture tiles carry the `look`
  gate, so slice 2's grading is ON in the fixtures and whole-expansion goldens move — the
  exact case the build instructions name ("an existing golden legitimately changes because
  gated behaviour is on in that fixture → stop and report"). No golden was weakened or
  re-pinned, and those suites were not edited.
- Proof the gate-off path is untouched: replicating creatureRole's exact scenario with the
  gate field stripped from the fixture record reproduces its pinned SHA `e58c8d21…` exactly
  (gated fixture: `664071fb…`). creatureRepipe's beast fixture is unaffected (beasts carry
  no gate); only its creature scenarios move, by the same mechanism.
- Recommended resolution (coordinator's call): strip `look` from the fixture tile records in
  those two suites (one line each, e.g. `delete rec.look` after the door, with a comment
  saying the suite pins the ungated expansion) — their goldens then stand untouched and the
  suites keep pinning exactly what they always pinned. The alternative — regenerating the
  goldens with grading on — would silently re-purpose both suites and is NOT recommended.

### Full-runner note

- `node app/scripts/runSelfcheck.mjs` stops at manifest line 93, `swarmWasm.selfcheck.mjs` —
  the documented environmental first failure in this sandbox (AGENTS.md: the runner "stops at
  the first failure (environmental swarmWasm usually first)"), long before any suite this stage
  touches (creatureRig is line 471). All touched and neighbouring suites were therefore run
  directly, as reported above.
- `npm run lint` (after both slices): 0 errors, 11 pre-existing warnings in untouched files;
  eslint on every touched file is silent. `npm run format:check` cannot run in this worktree
  (its `prettier` binary is missing from `node_modules/.bin` here); `npx prettier --check` over
  every touched file passes.

### Not done in this stage

- Slices 3–6 and the WetLab construct-shelf surfacing (later stages). No PR, no merge.
