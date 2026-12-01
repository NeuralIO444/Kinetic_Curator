# Stage reachability audit — creatures, beasts, constructs, type and the asset library (2026-11-30)

Matt's report: "I am still not seeing compelling creatures and beasts rolled to stage. Only simple assets and type."
Measured at `93ee442` by running the real store presses headless (`useStore` → `kineticRoll` /
`kineticLookPass` / …), then `buildPlacements`, then `buildSceneContract` — the live call chain, not a unit.

## 1. Reachability — what a press actually puts on the stage

| Thing | Dealt into the pool? | Placed? | Drawn as itself? | Verdict |
|---|---|---|---|---|
| **Creatures** (stage deal, #2544) | yes — 6 per CHAOS roll / LOOK pass | yes — often ½ the marks (e.g. 98 of 175, 167 of 278) | **no** — flat body tile only | **broken (R1)** |
| **Beasts** | **no** — not a stratum of the stage deal; a banked beast is never enabled by any press (0/40) | — | — | **unreachable (R2)** |
| **Constructs** — stage deal | only when the WetLab SHAPE shelf has kept shapes; a fresh session deals 0 | — | — | **gated by the shelf (R3)** |
| **Constructs** — CONSTRUCTS chip | on: 2.5 house constructs per press (20/20); off (default): 0/20 | yes | flat tile at rest (ruled) | works as ruled |
| **Type** (FIELD poem) | 4/20 CHAOS rolls, ~1/3 LOOK passes | yes | yes | works |
| CURATOR / VOICE / OPEN passes | deal no creatures (0 births over 5 presses each) | — | — | as ruled in #2544 (LOOK + CHAOS only) |

### R1 — stage-born creatures never expand (the main bug)

`gl/liveLoop.mjs:1139` hands the **resolver** `customAssets: stagePool(s)` (overlay + stage births + banked
constructs), so creature tiles are placed. But `gl/liveLoop.mjs:1344` hands **`buildSceneContract`**
`customAssets: s.customAssets` — the overlay alone. The rig expansion in `gl/sceneContract.js` (~:797) runs only
`if (overlay && overlay.some((a) => a && a.rig))`, so a stage-born creature's rig is never found and it draws as
its **body tile** — which is a single library asset (`frg01` = 1 shape, `rad_orbit_02` = 3, `dot_field_01` = 16).
On stage it is indistinguishable from an ordinary simple mark. That is exactly what Matt sees.

Measured on one CHAOS roll (bio-reef, dla):

```
live today   (doc.customAssets = s.customAssets): 175 instances — 98 creature tiles, 0 creature parts
with fix     (doc.customAssets = stagePool(s))  : 940 instances — 98 creature tiles, 765 creature parts
```

No e2e covers a stage-dealt creature drawing its parts (the two creature e2e specs are WetLab-only).
Note the size: 98 creatures × ~8 parts. The fix will hit the frame budget without the casting cap
(`docs/design/casting-spec.md`, C2–C4) — the governor's collapse rung (body alone) is the stopgap.

### R2 — beasts have no road to the stage

`state/stageKineticDeal.mjs` deals two strata, creatures and constructs. Beasts are banked only from the WetLab
(ASSEMBLE A BEAST, beast KIN/CUR, `state/slices/globalSlice.js` `bankDealtBeast` / `assembleBeast`) into the
overlay, and no stage press ever enables a banked beast tile (0/20 LOOK+CHAOS presses, 0/20 CURATOR). The deal
adapter already exists (`deal/beastAdapter.mjs`).

### R3 — the stage construct deal needs the WetLab shelf

The construct stratum's context is `state.shapeShelf` (WetLab SHAPE rung, #2280; `[]` on a fresh session). No
shelf → no style in play → empty hand (the adapter's floor law). So constructs reach the stage only through the
CONSTRUCTS chip (default off) or after the artist has kept shapes in the WetLab.

### R4 — stage births grow without bound

Every roll adds 6 records to `state.stageBirths`; only the newest 6 stay enabled. After 60 rolls: 362 births,
~1.5 MB of records, all merged into `stagePool(s)` every frame and recorded with the take (#2037 records the
merged list). Nothing caps or drops the unenabled ones (`engine/kineticBirths.mjs` has no cap).

### R5 — stills and exports never see creatures, constructs, beasts or imports

`studio/render.mjs` `resolveLayers` places from `ASSETS` only (`:202`) — no overlay, no stage births, no banked
constructs. A Studio still or batch export of a stage with creatures renders them as missing.

## 2. The asset library (1,155 records)

Shape count = drawn elements or path subpaths (the library-cut measure, 2026-11-17 ruling: 4+ = complex).

| Slice | Count | Notes |
|---|---|---|
| Type glyphs (`typ_*`) | 788 (68%) | kanji 126, torn/xerox/bitmap 104 each, kana 163, serif/Fraunces/lowercase/punct/ornament — poem stamps, not marks |
| House constructs | 66 | all 9+ shapes (median 57 kit pieces) |
| Creature citizen | 1 | |
| **Marks** | **300** | simple (1–3 shapes) **142** · complex (4+) **158** |

The marks pool is small: 300 of 1,155. Of the Canon's 43 style primitives, 11 are themselves complex (4–20
shapes: `org_blob_01`, `line_hatch_02`, `flora_sprig_01`, `flora_branch_01`, `rad_rings_03`, `rad_target_01`,
`frg04`, `hae_diatom_02`, `hae_tendril_01`, `hae_kelp_01`, `mrk_tally_01`) — so today's constructs are partly
built from complex pieces.

## 3. Rebuilding the complex marks from simple shapes

Prototype: `studio/assetRebuild/decompose.mjs` turns any asset into a recipe from an 8-piece kit —
**dot, ring, oval, ovalRing, block, frame, bar, tri** — each a parametric simple shape (`{k, x, y, r…, ink}`),
with group transforms, curves (C/Q/T/A flattened then simplified), dashed rings and filled paths (ear-clipped)
handled. `studio/assetRebuild/score.mjs` rebuilds and scores alpha IoU at 128 px.

| Set | ≥ 0.97 | 0.90–0.97 | 0.75–0.90 | < 0.75 | Median pieces |
|---|---|---|---|---|---|
| **158 complex marks** | **129** | 18 | 11 | **0** | 16 |
| 66 house constructs | 23 | 21 | 8 | 14 | 57 |

Contact sheet (original · rebuilt, each piece tinted · pieces pulled apart): `assets-rebuild/rebuild-sheet.png`.
Per-asset scores: `assets-rebuild/score-complex.json`.

**147 of 158 complex marks (93%) rebuild at ≥ 0.90 from eight simple shapes.** The pulled-apart column is the
break-up the field and gait already want (one-system ruling, 11-16): a rebuilt mark *is* its pieces.

Gaps the prototype shows:
- **Piece count.** 72 of 158 need more than 16 pieces (curvy fills → many triangles; curves → bar chains).
  A `petal`/`lens` piece (filled two-arc shape) and an `arc` piece would cut organic counts sharply.
- **Dashes on lines and paths** (`bio07`) — rings are handled, lines/paths not yet.
- **Thin slivers** (`geo_burst_02`, IoU 0.76) lose at the raster threshold — a scoring artefact more than a gap.
- **Text stamps** (`stamp_glyph_*`, `<text>`) can't be rebuilt — they belong to the type system.

**Conflict with the construct rulings.** A `kc-construct/1` record is 12–16 pieces, from **one style's**
vocabulary, at **uniform** scale ≤ 1, with no stroke width. The rebuilds need non-uniform pieces (ovals, bars of
any length at a fixed stroke), any count, and one shared kit across styles. This needs Matt's call (issue R6):
a separate record kind for library rebuilds, or widening constructs.

## 4. Issues filed

R1 #2612 · R2 #2613 · R3 #2614 (needs call) · R4 #2615 · R5 #2616 · R6 #2617 (needs call).
