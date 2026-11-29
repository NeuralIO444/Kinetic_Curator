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

---

# STAGING REPORT — 2568 creature presentation (Stage B: step 0 + slices 3–4)

Branch `ember/2568-creature-presentation`, on top of Stage A's verified head 264238a1.
Scope of this stage: STEP 0 (the coordinator-approved fixture fix for Stage A's blocker),
SLICE 3 (figure ground) and SLICE 4 (ornament density), one commit each. Slices 5–6
(birth beat, hero scale) and the WetLab construct-shelf surfacing are NOT in this stage.
No PR opened, nothing merged — the coordinator takes it from here.

Commits: `4c19667f` (step 0), `1c7ff283` (slice 3), `604fa7f9` (slice 4).

---

## Step 0 — the approved fixture fix

Exactly the coordinator's ruling on Stage A's blocker, nothing else:

- `app/src/engine/creatureRole.selfcheck.mjs` — both fixture sites: `delete rec.look;` after the
  door builds the tile, with a comment stating the suite pins the ungated expansion.
- `app/src/gl/creatureRepipe.selfcheck.mjs` — the same one line on each creature fixture record
  (`creatureTileRec`, `founderTileRec`); the beast fixture carries no gate and was untouched.

Verification: creatureRole passes (`ok`), creatureRepipe passes (13 groups), creatureRig still
passes 18, and `git diff` on `app/src/gl/fixtures/` is empty — the pinned goldens (`e58c8d21…`
and the repipe JSON fixtures) are untouched, byte for byte.

---

## Slice 3 — Figure ground

### What changed

- `app/src/engine/creatureRig.js`
  - `GROUND_HALO = 1.14` (the moth-halo proportion, creatures-spec §4) and
    `figureFootprintRadius(rig)` — the farthest rest-pose joint/tip from the tile centre,
    floored at the body's own radius (27.5 tile units), read off a zero-gait rest pose so a
    gait that reaches wider for a frame never makes the field breathe.
  - `placeGround` — the ground instance: asset `BEAST_TRACE_MARK` (`geo_circle_01`, the house's
    plain ellipse, the trace-mark precedent), key `${it.key}#ground`, centred on the tile,
    turned with the tile's own transform like a part.
  - The expansion gains opts `figureStage` (default false) and `figureGroundShed` (default
    false). In the tree-creature branch, a figure-gated tile with a palette bg emits its ground
    BEFORE its limb parts — beneath the whole figure. Beasts and mobiles never reach the branch.
- `app/src/gl/sceneContract.js`
  - New exported Governor predicates in the house family: `figureOrnamentShed(doc)` (the
    shallower rung, slice 4's) and `figureGroundShed(doc)` (the deeper rung, this slice's).
  - The seam sets `figureStage: true` and hands both shed flags to the expansion.
- Tests: creatureRig.selfcheck 18 → 20 checks; sceneContract.selfcheck 15 → 16 cases.

### The caller opt (why the miniature does not change)

Ground (and slice 4's ornament) ride the explicit `figureStage` opt, which ONLY the contract
seam sets. The WetLab miniature path (`sketchInstancesAt`) never sets it, so the miniature keeps
exactly its Stage A behaviour — per spec §3 device 3, the ground gives the stage figure what the
miniature already gets from its dark frame; giving the miniature a second ground would double it.

### Geometry and opacity choices

- Geometry: a disc of diameter `2 × footprint × 1.14` centred on the tile (the figure's centre),
  where footprint is the rest-pose reach above. It turns with the tile's transform exactly as a
  part does (same rotation, same scale frame).
- Opacity: the tile's FULL opacity (no shimmer, no fade). The mechanism is negative space — the
  miniature reads because its frame is a solid dark field. A translucent disc would let the
  stage's marks ghost through and carve nothing; solid is the only version of this device that
  does its job. It is a field, not a part: the Queen's gait wear never moves it, and a frozen
  frame keeps it (it is not motion).

### How the ground composes with the contract's contact shadow

They are different mechanisms and neither touches the other. `contractShadow` is a per-LAYER
field on the contract: the renderer lays the layer's blurred silhouette, in the palette's darkest
swatch at ≤ 0.8 × the layer's groundShadow knob, over the composite BELOW the layer. The figure
ground is an ordinary INSTANCE inside the layer: it is painted in the palette bg at full opacity
in instance draw order, and it participates in its layer's shadow pass exactly like any other
mark of that layer — no more, no less. The shadow field itself is unchanged (same key, same
amount, same colour derivation), and there is no double-darkening at the figure's base beyond
what every mark on a shadowed layer already receives: the shadow darkens what is UNDER the
layer; the ground recolours what is under the FIGURE.

### The shed rungs (truth table pinned in sceneContract.selfcheck)

> **SUPERSEDED (Stage C, Step 0):** the two shed definitions in this Stage B passage are the OLD
> ladder and no longer describe the code. Stage C re-laddered both predicates — see
> "Step 0 — the shed re-ladder" in the Stage C section below (~L416), whose definitions and truth
> table are the current ones. This passage is kept as the Stage B record, unrewritten.

- `figureOrnamentShed(doc)` = `doc.perfTier1 && doc.quality === 'performance'` — the
  contactShadowShed shape (the SHALLOWER rung).
- `figureGroundShed(doc)` = `figureOrnamentShed(doc) && (doc.assetThin || doc.perfClamp ||
  doc.slowRender)` — the regionCollapseShed shape (the DEEPER rung). Ornament therefore always
  sheds before the ground, per the ruled order.
- Exports/stills docs carry no governor state, so both predicates are false there and the
  devices stand. Under `frozen`, ground and ornament stand (they are not motion). Under
  `collapsed` the expansion returns the body alone before any device is reached — body alone
  means body alone.
- Honest note: because the deeper rung mirrors regionCollapseShed exactly, at the contract seam
  a shed ground coincides with the collapsed body-alone rung. The `figureGroundShed` flag still
  independently governs the expansion for any caller that expands without collapsing, and the
  selfcheck pins that path directly (ground gone, figure standing on ink + grading).

### Test evidence (slice 3)

- `node src/engine/creatureRig.selfcheck.mjs` — 20 checks: one ground per figure, bg tint,
  halo scale read back off the instance, draw order beneath body + parts, no opt → no ground,
  ungated + figure-stage → the pre-#2568 golden byte for byte, no palette bg → no ground, the
  deeper shed removes the ground while every part stands dressed, frozen keeps it, and the seam
  wiring (shallow rung: ground stands; deep rung: body alone).
- `node src/gl/sceneContract.selfcheck.mjs` — 16 cases, including the two predicates' truth
  table over the doc governor fields.
- One Stage A check needed a one-line accommodation, at full strength: the figure-ink contract
  check iterates the figure's `#`-prefixed instances and asserts role swatches; the ground now
  rides that prefix, so the loop skips `a#ground` explicitly (it is not a part; its bg tint is
  pinned in the ground checks). Every part is still asserted.

---

## Slice 4 — Ornament density

### What changed

- `app/src/engine/creatureRig.js`
  - The count channel: `sanitizeFigureOrnament` (bounded non-negative integer, ≤
    `ORNAMENT_PER_FIGURE_MAX = 12`, else null), `ornamentCountForGenome(genome)` and
    `figureOrnamentCount(record)` — the derivation (below).
  - `ORNAMENT_FILL = 0.55` — a satellite's size along its bone, well below the tip fill
    (`PART_FILL_TIP_MIN` 1.4). Caps: `ORNAMENT_PER_FIGURE_MAX = 12`, `ORNAMENT_STAGE_MAX = 96`.
  - The expansion gains opt `figureOrnamentShed` (default false) and a per-stage ornament
    counter spent in instance order. Satellites are emitted with the limb parts (beneath the
    body); head-bone satellites ride with the head part (in front of the body), like their part.
- `app/src/engine/creatureAssembler.js` — `creatureTile` stamps `ornament` beside `look`, from
  the record's genome, written only when the genome yields a count.
- `app/src/assets/overlay.js` — `sanitizeOverlay` carries `ornament` for creature/wetlab tiles
  only, re-validated via `sanitizeFigureOrnament`, written only when set — the `look` pattern.
- Tests: creatureRig.selfcheck 20 → 25 checks.

### The derivation (the count is hereditary, per ruling 4)

A pure function of the record's GENOME — never the record id, never a seed alone: the canonical
genome text (every gene's `family.id=value@source`, in record order) is hashed with the house
`u01` and binned into the ruled band **[2, 10]** (`ORNAMENT_COUNT_MIN`–`ORNAMENT_COUNT_MAX`).
Bred and mutated records carry different genomes from their founders, so they carry their own
density; two records with the same genome always carry the same count. The channel belongs to
the figure gate: the expansion reads the count only on a tile that also carries `look` — a
half-stamped tile (channel without gate) is ungated for every device, pinned byte-identical to
the pre-#2568 golden in the selfcheck.

### Census evidence (pinned in the selfcheck)

- 30 assembled founders (seeds 1–30, one body/points set): every count in [2, 10], **9 distinct
  values** — the whole band occurs (observed sequence includes 2, 3, 4, 5, 6, 7, 8, 9, 10).
- Deterministic: re-assembling the same seed reproduces the same count for all 30.
- Bred: parents with counts 4, 3, 3 (seeds 101–103) breed a child (seed 7) with count **6** —
  its own density, in band, deterministic across re-breeds of the same trio + seed.

### Placement and deal

The count is spread over the figure's bones in rig order (even split, remainder to the earlier
bones). Each satellite sits at a seeded fraction along its bone (`fig-orn-f|<hand>|<bone>|<j>`,
jittered ±0.3 of its slot) with a small seeded lateral offset (±0.22 × bone length,
`fig-orn-l|…`), is dealt from the same stage pile through the same `dealPart` machinery under
its own hand (`${hand}|orn` with a running index, so the deal is stable per creature + stage),
wears the limb role's ink (tint = outfit limb, accent = outfit body; without an outfit it
inherits exactly as a part does), and is keyed `${it.key}#<boneId>s<i>` — unique and stable.
When the stage cap (96) is spent, later figures get fewer, then none — deterministic in
instance order. Ornaments are placed from the figure's own pose; like the ground, they are not
re-posed by the Queen's gait wear (the parts are; the field and its satellites are the figure's
standing dress).

### Shed order (pinned in the selfcheck, all four flag combinations)

- Ornament shed only → no ornament, the ground stands.
- Ground shed only → ornament stands at full count, no ground.
- Both → neither. Frozen → ornament stands. No figure-stage opt → none. Channel absent →
  ground but no ornament. Gate absent → the golden, byte for byte.

### Test evidence (slice 4)

- `node src/engine/creatureRig.selfcheck.mjs` — **25 checks passed**: channel stamping + door
  validation (bounds, non-integer, ordinary-import exclusion), the census above, satellites in
  the stamped count dealt from the pile wearing limb ink at ORNAMENT_FILL read back off the
  instances, unique keys, draw order, the miniature unchanged (no ground, no ornament in the
  sketch), all shed combinations, the per-stage cap reached exactly (60 figures → exactly 96,
  first figure full count, last figure none), and a contract-level full hand of twelve
  (ornaments within cap, ≥ the band floor per figure, exactly one ground per figure). All
  Stage A gate-off goldens (tree `98ba7983…`, beast `b6bbde31…`, mobile `bde78f78…`) still
  reproduce byte for byte.
- Neighbouring sweep (all passing): cultivate 62, genomeTimeline 20, overlay OK,
  overlayRoundtrip OK, creatureAssembler 11, creatureBreed 10, creatureRole ok (step 0),
  creatureRepipe 13 groups (step 0), creatureKin 6, creatureMoods 5, creaturePaint 7,
  creatureGait 10, creatureInjection 13, kineticBirths 21, dishFluidPull 9 groups,
  constructAssembler 9, beastRig / beastRoam / beastTrace / beastTile ok, mobileFigure 10
  groups, figurePartKineme OK (7), creatureGate ok, sceneContract OK (16), wetLab ok,
  wetLabDeal 9, stageKineticDeal OK (10), rollPool ok, kineticSweep ok,
  performanceCreatures PASS, liveResolve.gait PASS.
- Two adjustments inside creatureRig.selfcheck itself, both at full strength and commented with
  their cause: the suite's `partsOf` helper now matches the exact part-key grammar
  (`<tile>#<boneId>` — it previously caught the ground/ornament keys on the same prefix), and
  the soloed-creature count now includes the fixture's stamped ornament (the solo figure deals
  its satellites from its own body shape, asserted as such).

### Sibling-suite note (flagged for the coordinator)

Four neighbouring suites extracted "parts" from a contract with the same loose
`startsWith('<key>#')` prefix Stage A's suites used, so the two new gated devices (whose keys
ride that prefix by design) polluted their part lists: creatureKin (kin resemblance compared
ornament deals, which legitimately differ per genome), creatureMoods (BLOOM distinctness
counted satellites), figurePartKineme ("one instance per bone" counted ground + satellites),
wetLab (preview ≡ contract deal compared the contract's stage-only devices against the
miniature, which by spec does not carry them). Each got the identical minimal fix applied
inside creatureRig.selfcheck: the extraction now matches the exact part-key grammar, with a
#2568 cause comment. No assertion was weakened and no golden was touched — each check still
asserts exactly what it asserted about parts, and all four suites pass in full (creatureKin 6,
creatureMoods 5, figurePartKineme 7, wetLab ok). If the coordinator prefers the step-0 pattern
for these instead (strip the gate from their fixtures), the sharpening is a four-file,
easily-reverted change — but note wetLab's check exists to compare the LIVE contract deal
against the preview, which fixture-stripping would silently stop covering.

### Environment note

- `src/gl/contactShadow.selfcheck.mjs` and `src/gl/regionPlayback.selfcheck.mjs` fail in this
  sandbox at their BROWSER sections: the headless Chromium dies linking the quad program
  (`ProgramLinkError: Too many attributes (gl_InstanceID)`) — the documented sandbox WebGL
  failure class. This stage's diff touches no renderer, shader, or parity file
  (`git diff 264238a1 --stat` over `app/src/gl/renderer.mjs` + `app/src/gl/parity/` is empty);
  their pure-logic sections pass. CI's browser job is authoritative for those two.
- `npm run lint` — 0 errors, 11 warnings (the same pre-existing warnings Stage A reported;
  eslint on every touched file is silent). `npm run format:check` cannot run in this worktree
  (prettier binary missing from `node_modules/.bin`, as Stage A found); `npx prettier --check`
  over every touched file passes after `--write` on the five files it flagged (formatting-only
  re-wraps inside this stage's own hunks).

### Not done in this stage

- Slices 5–6 (birth beat, hero scale) and the WetLab construct-shelf surfacing (later stages).
  The browser-observable acceptance for slices 3–4 (a dealt creature's visible negative-space
  field on a busy LOOK stage; the forced-shed screenshot) is the coordinator's feel-gate pass —
  no screenshot is claimed here. No PR, no merge.

---

# STAGING REPORT — 2568 creature presentation (Stage C: step 0 + slices 5–6 + Q6)

Branch `ember/2568-creature-presentation`, on top of Stage B's verified head b2d94a73.
Scope of this stage: STEP 0 (the coordinator-ordered shed re-ladder), SLICE 5 (birth beat),
SLICE 6 (hero scale) and the Q6 WetLab construct-shelf surfacing, one commit each, plus a
prettier pass over the stage's own hunks and a reader-census allowlist line (both named as such).
No PR opened, nothing merged — the coordinator takes it from here.

Commits: `aed9d4de` (step 0), `c326d63a` (slice 5), `6d0603d5` (slice 6), `fecc66b9` (Q6),
`2e412402` (prettier, formatting only), `6ccca86e` (reader census).

---

## Step 0 — the shed re-ladder (coordinator's correction)

Stage B set `figureGroundShed` ≡ `regionCollapseShed`, so at the seam the ground could only shed
once the figure had ALREADY collapsed to body-alone — slice 3's acceptance ("under a forced shed
the ground is gone and the figure still stands") could never occur live. The two predicates in
`app/src/gl/sceneContract.js` are re-laddered using only the existing governor doc fields:

- `figureOrnamentShed(doc)` := `!!doc.perfTier1` — the first governor cut (the dishCoalesceShed
  shape). Ornament is pure decoration; it sheds first.
- `figureGroundShed(doc)` := `!!doc.perfTier1 && String(doc.quality||'') === 'performance'` — the
  tier-2 shape (the current contactShadowShed body).
- `regionCollapseShed` is untouched — the deeper rung below both.

The new live ladder, as pinned in sceneContract.selfcheck's corrected truth table:

| doc governor state | ornament | ground | figure |
|---|---|---|---|
| (none — exports/stills) | stands | stands | stands |
| `perfTier1` | **shed** | stands | dressed figure stands |
| `perfTier1` + quality `performance` | shed | **shed** | dressed graded figure stands on ink + grading |
| + `assetThin`/`perfClamp`/`slowRender` (region collapse) | shed | shed | body alone |

Pin corrections, all for predicates introduced on this branch in Stage B and all at full strength:
the sceneContract truth table (rewritten to the new ladder), and the seam-wiring block in
creatureRig.selfcheck, which previously asserted "shallow rung (perfTier1 + performance): the
ground stands" — that doc shape is the new rung 2. The block now pins all three rungs through the
real seam (rung 1: ornament gone, ground + every part stand; rung 2: ground gone, every part
stands; deep rung: body alone). The expansion's flag-level pins (all four shed-flag combinations)
pass unchanged, exactly as the step required. No other suite's pin moved: the full neighbouring
sweep below is green.

## Slice 5 — Birth beat (ruling Q5)

### The channel (the hard requirement)

The beat is a pure function of the recorded frame input, hosted where BOTH the live loop and a
replay derive it identically — the resolver, following the house's own two precedents:

- **The fold** (`app/src/engine/figureBirths.mjs`, the gaitBlend shape): `createFigureBirths`
  holds { tile instance key → driver time of its first standing frame }. A tile's birth is the
  first frame whose RESOLVED stage has it standing — a placed item whose pool record is a
  figure-gated creature tile (category creature, source wetlab, valid rig, valid `look` gate;
  the gate read is cached per customAssets identity, the overlayRevs pattern). While the tile
  stands continuously the stamp never moves; a tile that leaves loses its entry, so a re-deal
  gathers again. The fold steps once per `resolveLayers` call in `liveResolve.mjs`, AFTER the
  frame is built, reading the finished output and never writing to it — live frames, replayed
  frames and seek catch-up frames all step it, exactly like the gait fold. It publishes per frame
  through `getLastFigureBirths()` (the getLastDishFluidPlan pattern); `liveLoop` stamps it on the
  contract doc only while non-null (the fluidPull pattern); the seam hands it to the expansion as
  the `figureBirths` opt. It never lands on the contract.
- **The clock**: births are stamped in the resolver's DRIVER time (`driverTimeSec` over the
  frame's recorded `loopTimeMs` at the frame's `kinemeRate` — the same anchored kineme-clock
  construction the contract's `t` is built from, folded from recorded inputs), and the publication
  carries that time with it, as `gaitWorn` carries `driverSec`. The contract doc's `kinemeTime`
  was NOT used for the stamp: it is a loop-local clock that anchors when the loop starts and
  accumulates real frame pacing, so a replay does not reproduce it — stamping in it would have
  made the beat the one device that replays differently. This is the one place the build refines
  the brief's parenthetical, in favour of the brief's own hard requirement.
- **Snapshot**: the fold rides the resolver snapshot as an OPTIONAL key (`figureBirths`, the
  gaitBlend terms — present only while a gated tile stands), validated by
  `checkFigureBirthsSnapshot` in the snapshot checker; pre-slice snapshots restore empty.

### The gather (creatureRig.js)

For a figure-gated tile under the figure-stage opt with a birth entry and not frozen:
age = channel time − birth; envelope `e = 1 − smootherstep(age / BEAT_SECONDS)`, `BEAT_SECONDS =
0.45` (named, feel-gate tuning), exactly 0 at age ≥ BEAT_SECONDS. Each part (limb + head) and its
bone's satellites are translated by a seeded per-part offset — direction and magnitude from
`u01('fig-beat-a|…' / 'fig-beat-m|…' of the tile's hand + bone id)`, bounded by `BEAT_REACH = 26`
tile units — × e, applied to the posed bone before placement (joint and tip translate together),
so parts converge onto the exact posed position. The body and the ground never offset (the body
is the anchor; the ground is its field). Frozen (which at the seam already includes
reducedMotion) ⇒ no offsets, the exact rest pose. No birth entry (old takes, stills/exports, the
miniature — which also never sets figureStage) ⇒ no beat. Past the window ⇒ byte-identical.

### Replay proof (new suite `app/src/gl/figureBirths.selfcheck.mjs`, 7 checks, in the manifest)

- Fold law: first standing stamps; continuous standing holds; leaving drops; returning re-stamps;
  snapshot/restore round-trips; junk snapshots fail closed; the 256 cap holds.
- Resolver session (the kineticBirths input pattern; the tile joins the pool at frame 30 of 100):
  publication null before, birth = the first standing frame's driver time, stamps stable while
  standing. The same input sequence resolved twice yields identical publications AND identical
  contracts, frame for frame.
- Recorded take: a session recorded through the performance taps replays (via `replayInputs`)
  with the beat landing on the same frames; past the window the contract is the unbeaten one.
  (The take carries a checkpoint-terminated prefix of the session — the performance format's own
  law — long enough to cover the deal and the whole beat window.)
- Snapshot/restore mid-beat (frame firstStanding+3) continues with identical publications.
- Frozen at a birth frame = the exact rest pose (contract with the channel ≡ without it, under
  the frozen doc); an ungated tile (rig, no `look`) stands but never births.
- Expansion level (creatureRig 27 → the beat checks): convergence sampled at t = birth, +0.15,
  +0.30, +0.44 — offsets shrink monotonically to exactly 0; body and ground instances are
  deep-equal across the window; satellites gather with their bones; the channel door validates.
- Pre-change takes: the fold never writes resolver outputs, and the standing pre-change fixture
  suites replay green on this tree — creatureGate (901-frame pre-repipe fixture) and
  performanceCreatures both pass.

One maintenance consequence: creatureAssembler.selfcheck's reader census (any file mentioning
creature records must be allowlisted with cause) caught the new suite, which assembles its
fixture tile through the assembler. It is allowlisted with a #2568 comment in the census's own
pattern (commit `6ccca86e`) — a test, not a stage reader.

## Slice 6 — Hero scale (ruling Q3)

- Mechanism (`creatureRig.js`): `HERO_CREATURE_SCALE = 1.6` (named, the starting factor for the
  feel gate). Under the figure-stage opt, a figure-gated tile's instance is scaled by the factor
  about its own centre BEFORE the figure is built (`heroIt`), so body, parts, ground and ornament
  — and the ferrofluid pull sampler, which converts through the tile transform — all derive from
  the scaled transform. Verified in code, not assumed: placePart, placeGround and placeOrnament
  all read the tile instance's scale/rotation, and the ground's footprint is in tile units, so the
  disc grows with the figure. The no-pile fallback (nothing to deal from) keeps the unscaled tile,
  as before.
- A/B switch (the beastRoam pattern): the seam stamps `figureHeroScale` from the doc —
  `doc.creatureHeroScale === false` or `window.__KC_CREATURE_HERO_OFF === true` ⇒ 0 (off); a
  positive number overrides the factor; unstamped ⇒ the 1.6 default for gated tiles. The expansion
  resolves it through its door (junk ⇒ off). The miniature never grows: no figure-stage opt ⇒ the
  factor is inert, pinned byte-identical.
- Pins (creatureRig 28): body instance scale ratio ≈ 1.6 with centre held; parts' spread ratio
  ≈ 1.6; ground ratio ≈ 1.6; stamped factor 2 wins; false/junk ⇒ off; gate-off + figure-stage ⇒
  the pre-#2568 golden byte for byte; seam default on, doc 0 off, window override off.
- Three Stage A/B-era readbacks in creatureRig.selfcheck read geometry at the raw mark scale and
  are re-pinned at full strength against the figure's own (heroed) transform, cause stated in
  each: the contract process geometry (seam scale 3 × 1.6), the ground's halo span (read off the
  body instance's scale), the ornament fill readback (same) — plus slice 5's beat-reach bound,
  same cause. No assertion weakened; each still pins the proportion it always pinned.

### Layout pressure — measured, not assumed

Resolver-level probe (the #2544 census pattern: `resolveStageDeal` over fresh sessions →
`poolWithBirths` → a fresh resolver → contracts hero-on vs hero-off over the SAME resolved
frames; box overlap = AABB overlap of the instances' 100-unit boxes; 8 seeds at the dealt-pool
scope, 4 at the open-library scope). Instance counts never change in any session — the factor
adds no instances, only footprint.

- Creature-dense stage (dealt pool only, count 120 — the hunt's conditions; ~52–67 creature
  bodies placed per session): overlap pairs **4,152 → 7,290** mean (+76%); box-area coverage
  **3.48 → 7.98** (the stage was already stacked >1 deep at baseline; creature-derived instances
  dominate and their area scales ×2.56).
- Ordinary open stage (full library enabled, count 120; 0–5 creature bodies per session):
  overlap pairs **385 → 414** mean (+7%); coverage **1.54 → 1.69**.
- The "instances in an overlap" share is ~99% in both scopes even with the factor off (random
  layout at this count is dense by design), so pairs and coverage are the informative measures.
  No layout-law change was made — the footprint pressure concentrates exactly where creatures
  dominate the stage, which is the ruled hero intent; whether 1.6 is the right factor on a
  creature-dense stage is the feel gate's call, with the A/B switch above to compare live.

## Q6 — WetLab construct-shelf surfacing (ruling Q6)

- Placement: `WetLabShapeStrip.jsx`, the shelf/status column (beside "shelf · N" and the
  shelf-note line), in the strip's existing status voice (`data-testid="shape-construct-note"`).
- The line: **"constructs are built from this shelf — keep 2 shapes of one style and they can
  deal"** — shown only while `constructStylesInPlay(shelf)` is empty; gone the moment a style is
  in play. The derivation lives in `constructDeal.mjs` as `shelfConstructLine(shelf)` beside
  `TOO_FEW_LINE` (the floor comes from `CONSTRUCT_FLOOR`, never a second literal), and the strip
  renders exactly its result. Nothing else in the strip changes; no seeding; the floor law and
  the stage deal are untouched. WetLab UI chrome only — no stage text.
- Pin: the strip's render is not reachable from a node suite, so the derivation is pinned at the
  model level in constructDeal.selfcheck (8 ok): the exact line text; empty shelf / null / one
  shape / two shapes of different styles → the line; two shapes of one style → null.

## Test evidence (Stage C, final tree)

- `node src/engine/creatureRig.selfcheck.mjs` — **28 checks passed** (25 at Stage B head; +2
  slice 5, +1 slice 6; step-0 seam block and slice-6 readback re-pins inside existing checks).
  Run 5× consecutively — green every time, no intermittents.
- `node src/gl/sceneContract.selfcheck.mjs` — **OK (16 cases)** (truth table corrected in step 0).
- `node src/gl/figureBirths.selfcheck.mjs` — **7 checks passed** (new; in `app/selfcheck.manifest`).
  Run 3× — green every time.
- Neighbouring sweep, all passing on the final tree: creatureKin 6, creatureMoods 5,
  creatureRole ok, creatureRepipe 13 groups, creatureGate ok, figurePartKineme OK (7),
  creatureAssembler 11, creatureBreed 10, creatureGait ok, creatureInjection 13, creaturePaint 7,
  genomeTimeline 20, mobileFigure 10 groups, beastRig / beastRoam / beastTrace / beastTile ok,
  dishFluidPull 9 groups, kineticBirths 21, kineticSweep ok, stageKineticDeal OK (10), rollPool
  ok, overlay OK, overlayRoundtrip OK, cultivate 62, wetLab ok, wetLabDeal 9, shapeShelf 10,
  shapeDeal 8, constructDeal 8, constructAdapter 9, constructAssembler 9, liveResolve 33 pass /
  0 fail, liveResolve.determinism ok, liveResolve.gait 4 ok, liveResolve.gaitEase 4 ok,
  resolverSnapshot ok (13 scenarios), performanceCreatures ok.
- `npm run lint` — 0 errors, 11 warnings (the same pre-existing warnings Stages A/B reported;
  eslint on every touched file is silent). `npm run format:check` cannot run in this worktree
  (the prettier binary is missing from `node_modules/.bin`, as Stages A/B found); `npx prettier
  --check` (3.10.1 via npx; the repo pins ^3.9.10) over every touched file passes after `--write`
  confined to this stage's own hunks (commit `2e412402`).

### Not done in this stage

- The browser-observable acceptance for slices 5–6 and Q6 (the gather visible at a deal, the
  hero figure's read on a busy LOOK stage, the shelf line in the WetLab) is the coordinator's
  feel-gate pass on the hosted build — no screenshot is claimed here.
- The full manifest runner was not run end-to-end (it stops at the documented environmental
  swarmWasm failure in this sandbox, as in Stages A/B); every touched and neighbouring suite was
  run directly, as reported. `cultivatePress.selfcheck` was not re-run (its sandbox vite failure
  is pre-existing from Stage A and this stage touches no cultivate surface). No PR, no merge.
