# Staging report — ember/2770-ov1-overprint (issue #2770, OV1)

Base: origin/main 41927d35 (#2855). Slice: the `overlapMode` Look field
(`alpha` default, `overprint`) and the multiply content draw. OV2 (#2771,
arming a Look) and OV3 (#2772, the loot law) are NOT built here — a suite
check pins that no shipped Look carries the mode yet.

## What was built

- `app/src/data/layout-modes.js` — `OVERLAP_MODES = ['alpha', 'overprint']`
  exported beside `BLEND_MODES`; `overlapMode` added to `ENUM_SPEC`
  (structural validation: a bogus value is rejected by
  `validateLayoutParams`, not clamped); `normalizeLayoutParams`
  canonicalizes the key to ABSENT unless it is exactly `'overprint'`.
  No `DEFAULT_LAYOUT_PARAMS` entry — the #1804 rule (a new default key
  diverges every recorded take's hash). Because the param lives inside
  the existing `layoutParams` doc field (already one scene-class field
  in `projectDocument.js`), no new projectDocument row or
  recipeSceneKeys entry is needed.
- `app/src/gl/sceneContract.js` — the content-layer branch carries
  `overlapMode: 'overprint'` only while the resolved layer's
  layoutParams say exactly `'overprint'` (the wetSoak carried-only-
  while-on rule: an unflagged scene's contract, and its hash, are
  byte-identical to before). `assertSceneContract` fails closed on an
  overlap mode on a non-content layer or any carried value other than
  `'overprint'`.
- `app/src/gl/renderer.mjs` — in `compositeLayerTo`, an overprint
  content layer prints its marks one at a time straight onto the
  accumulation below (ground first), each composited with multiply
  through the existing COMP shader, in stacking order; the layer's
  opacity, matte, hueRotate and soak ride every print; the field body
  keeps its seat after the marks under the layer's own blend; an even
  print count copy-backs into `dWrite` (the isolateDraw idiom). The
  layer's own blend is superseded for its marks (multiply IS its
  compositing now). No one-writer file touched.
- `app/src/gl/overlapMode.selfcheck.mjs` — new suite (11 checks),
  registered in `app/selfcheck.manifest` after `wetSoak.selfcheck`;
  `app/scripts/selfcheckSystem.manifest.json` regenerated with
  `node scripts/writeSelfcheckManifest.mjs`.

## Documented interactions (deliberate, not silent)

- Coalescence and the contact shadow do NOT run on an overprint layer:
  both rewrite the layer as one texture first, and overprint is
  precisely the marks never being one texture. A Look that arms
  overprint in OV2 accepts this.
- Perf cost: one scratch render + one fullscreen composite per mark
  (the isolated per-item blend path's known price), paid only by layers
  a Look arms. Fine for poster-style proof builds; heavy for a dense
  live layer; the governor is the backstop.

## Measured print semantics (suite browser section, rawResolve)

Ground #e8e8e8; marks are solid geo_square_01 squares.
Alpha: white (255,255,255), black (0,0,0), red-only (255,32,32),
crossing = top mark blue (0,128,255) exactly.
Overprint: white = the ground (232,232,232) — prints nothing; black
(0,0,0) — prints full; red-only (232,29,29) = ground×red; blue-only
(0,116,232) = ground×blue; crossing (0,15,29) = ground×red×blue,
darker than either mark alone. Replay: both contracts render
byte-identical pixels twice; no-param and 'alpha' renders are
byte-identical to each other; the two contracts are byte-identical JSON.

## Verification

- New suite: 11/11 passed, 5 separate runs (incl. after prettier and
  after a sandbox restart).
- `npm run lint`: 0 errors (11 warnings, pre-existing, untouched files).
- `npm run format:check`: clean (after `prettier --write` on the three
  touched files).
- `npm run build`: green.
- Full sweep: 674 of 958 manifest suites executed in this sandbox
  (620 in the main pass, 54 in a tail pass stopped to end CPU
  contention with parallel lanes), 666 pass, 8 fail — every failure
  A/B'd against clean main 41927d35:
  - rebuildHarden — passes standalone on BOTH trees (17 checks); its
    sweep failure coincided with concurrent lint/build load.
  - swarmWasm — crashes identically on clean main (documented
    sandbox-environmental).
  - liveLoop.dishFluid — ok (7 groups) standalone on BOTH trees.
  - rollSafety — crashes identically on clean main (documented
    sandbox-environmental).
  - accum — times out at the identical check on BOTH trees under load
    (documented sandbox-environmental family).
  - pausedRecallPresent — ok (18 groups) standalone on BOTH trees.
  - pausedStillCoalesce — ok (7 groups) on clean main; on the branch
    one exit-0 run, and under peak load BOTH trees fail the same
    rAF-throughput floor (branch 91, main 112, floor 120 callbacks in
    8000 ms — CPU starvation, not behaviour).
  - wetWarmup — 21 checks passed standalone on the branch (full count).
- Source-shape pin suites for the touched files, run standalone:
  sceneContract ✓, wetSoak ✓, wetLook ✓, accum.seam ✓, fxUniforms ✓,
  quadLean ✓, world ✓, normalize ✓, recipeUrls.v3 ✓, projectDocument ✓,
  grainFinish ✓ (4 checks), spectrumMarks ✓, styleLooks ✓ (83 looks).
  patternRender: cannot finish within 280 s on EITHER tree in this
  sandbox (the branch run progressed further than main's); its
  renderer pins are pattern-texture assertions this change does not
  touch, and its early sections passed in both runs.
- Not run: the remaining ~284 tail manifest suites (mostly
  scripts/state/panels suites far from this change) and the e2e specs.
  CI is the authority for the full sweep.
- Not measured: real-GPU frame cost of an overprint layer (this
  sandbox is SwiftShader only); the per-mark cost model is stated
  above, not benchmarked.

No PR opened, no merge — coordinator QAs and publishes.
