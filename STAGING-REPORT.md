# STAGING REPORT — #2252 scanography (slit-scan drag distortion)

**Branch:** `feat/2252-scanography`, stacked on `feat/2153-finger-painting` tip `90190e82`.
**Status:** LOCAL COMMITS ONLY — no push, no PR (publishing happens in order, after #2153).
Coordinator note (2026-12-06): PR #2673 (#2153) has since merged as squash `2c49078c`;
the coordinator will move these commits onto it with `rebase --onto` and regenerate
shared manifests on the composed tree. Nothing here was rebased by the builder.
(This file replaces the #2153 staging report in the worktree, per the per-slice
convention; the #2153 report already landed with its own PR.)

## The spec, in the issue's own words

"Loot: scanography — slit-scan drag distortion (after finger painting, #2153)".
Looted by Matt 2026-11-16 from Brontë Palmer (@brontepalmer): paper cutouts moved
*while the scanner captures*, line by line — "The distortion is not a filter applied
after; it is the capture process itself (slit-scan)." Cause refined 2026-11-16:
"the smear's cause is the stage's own motion… Fast things smear more; still things
stay sharp." Four rulings (Matt, 2026-11-22):

1. "the Look's recipe holds scanography's three knobs — smear amount, feedback
   length, displacement strength are per-Look recipe values, not DAVIS's to adjust
   and not free-standing performer controls"
2. "a Look arms scanography — the effect is live when a Look carrying it is up"
3. "scanography is a literal slit-scan — a ring buffer of recent frames; different
   parts of the image read from different moments… Palmer's scanner, honestly
   reproduced"
4. "while a scanography Look is up, scanography owns the frame's memory and
   ACCUM stands down. One memory, one mechanism."

Premise cross-check before building: the motion-systems audit
(`docs/research/motion-systems-audit-2026-11-19.md` §60) records scanography as
"not built at all — zero references in code or docs"; the #1804 accum scan
(per-column tap selection inside ACCUM's echo mix) is a different mechanism and
is not this. Nothing shipped or superseded. Spec status: COMPLETE per the issue.

## What was built

- **`app/src/gl/scanography.mjs`** (new) — the chain. A ring buffer of recent
  frames in ONE RGBA8 atlas texture (grid of cells) at half logical size, LINEAR
  with a half-texel cell inset; the composite output is RGBA16F at logical size,
  presented through the same `presentUpscaled` path as the ACCUM pair. The copy
  pass reuses accum's `RESAMPLE_FS` verbatim (one resample derivation for the
  instrument). The delay field is a 1×256 RGBA8 LUT (R = quantised delay in
  frames, G = band-edge feather blend, `SCANO_FEATHER` 0.5) derived by
  `scanoDelayRamp`/`scanoBlendRamp` — one derivation read by both the GPU upload
  and the JS mirror (`mirrorScanoComposite`), the #1804 discipline. The ramp:
  delay 0 at the top edge (v = 1, the present moment) growing toward the bottom
  — the mockup's ramp ("lower bands of the frame older/more-shifted than upper
  bands"); the far edge reads `floor(smear × length)` frames back; delays clamp
  to the oldest frame actually held while the ring fills. Ring depth 2..24.
  Both passes register cost tier 1 (`scano/copy`, `scano/composite`) so the
  governor's perfTier1 shed covers the chain exactly as it covers ACCUM.
  Loop-owned, not contract-owned (the ACCUM precedent): stills and exports
  render the plain frame — a still has no frame history to read.
- **Recipe boundary** — `scanoSmear` / `scanoLength` / `scanoDisplace` in
  `PARAM_SPEC` (`app/src/data/layout-modes.js`) following the Casting C1 pattern:
  no `DEFAULT_LAYOUT_PARAMS` entry (a new default key would diverge every
  recorded take's hash), absent until a Look sets them, clamped when set,
  garbage dropped by normalize. No panel slider, no `PARAM_STOPS` entry
  (ruling 1 forbids free-standing performer controls).
- **The Look** — SLIT SCAN (`slit-scan`, techno group, TRANSIT palette) in
  `app/src/data/styleLooks.js`: `scanoSmear 0.85, scanoLength 18,
  scanoDisplace 0.35`. It is the ONLY Look that arms the effect (pinned).
  Added to `LOOKS_OFF_CREATURE_DICE` (it is a stage-memory Look, not a
  creature deal).
- **Loop wiring** (`app/src/gl/liveLoop.mjs`, `app/src/gl/renderer.mjs`) —
  three-way present: scano branch first (with full ACCUM teardown on entry),
  then ACCUM (with scano teardown on entry), then plain (with both teardowns).
  `accumOn` excludes the armed state (`!scanoKnobs.armed`) — ruling 4 enforced
  in `buildFrame`. Fault handling mirrors the accum path exactly
  (`noteScanoFault`: drop, 2000 ms cooldown, throttled error log) with plain
  rendering as the fallback, so a scanography fault can never freeze the
  canvas. The frozen hold presents the composite only when the ring holds a
  frame (`filled() > 0`), answering the #2480 reseed trap the same way ACCUM
  does. Renderer gains `ensureScanography`/`dropScanography` mirroring
  `ensureAccum`/`dropAccum`.
- **Look-reset law** — the #2102 reset extended to the scano keys on both
  roads: `applyPreset` (`layoutSlice.js`) and the KINETIC `lookPass`
  (`kineticSweep.mjs`) delete undeclared scano keys (they hold no default;
  absent IS the unarmed state), so the next Look stands the ring down.
- **Tests** — `app/src/gl/scanography.selfcheck.mjs` (18 cases, registered in
  `app/selfcheck.manifest`): sanitisers, the arm, the catalogue law (exactly
  one Look arms it), the hash law, ramp shape/monotonicity, the displacement
  bend, the feather, the JS mirror (still scene byte-exact; gray-ramp rows
  read their assigned moments; a moving band stretches; early ring clamps),
  both Look-reset roads at store level, loop-wiring source pins, and three
  GPU checks through `app/src/gl/parity/scanoProbe.html` (still = itself;
  GPU vs mirror row-for-row on a gray-ramp sequence; moving band stretches).
- **Sweep/measurement seats** — `scanoDef` entries in
  `app/src/gl/debug/sweepEffects.mjs` mirror the production setup (real delay
  LUT from the module's own ramps; production-shaped atlas stand-in), so the
  uniform sweep and `npm run measure-costs` cover both passes
  (`debug.selfcheck` sweeps them: 117 cases pass).

## A real bug the cross-check caught

First GPU-vs-mirror run disagreed on a handful of rows. Root cause: in the
composite shader, `lut.r * 255.0` can land a hair ABOVE the integer delay in
float32 (byte/255×255 rounding); `pick()`'s `mod`/`floor` cell math then
selects the neighbouring slot's cell. Fixed by rounding the delay to the
integer it is by construction (`floor(lut.r * 255.0 + 0.5)`) with the hazard
named in a comment. After the fix, GPU and mirror agree on every row across
12/13/20/24-frame sequences.

## The one open point (for Matt, at review)

**What "displacement strength" does.** The knob's name predates the
ring-buffer ruling. Built reading: displacement bends the delay ramp —
delay(t) = maxDelay · t^(1+2·d). At d = 0 the scan is linear; as d grows,
recent moments spread over more of the frame and old moments compress into
the lowest bands, so moving tails stretch where the scan races. Chosen
because the alternatives break settled law: a spatial sample shift would
shear still content (the 2026-11-16 refinement forbids it — "still things
stay sharp"), and a per-instance velocity buffer is a much heavier second
mechanism. Options at review: (A) keep the bend [recommended], (B) spatial
shift, (C) velocity-driven displacement. The module header records the
interpretation and that it is flagged here.

## Verification (publish ritual, this tree)

- New suite: `scanography.selfcheck` — **18/18 OK**, browser section live
  (not skipped) in this sandbox.
- `npm run lint` — **0 errors** (11 warnings, all pre-existing). One
  sanctioned allowlist change: `determinism-allowlist.mjs` liveLoop
  `performance.now` count 15 → 18 with the reason written in (the scano
  fault cooldown — the accum path's mirror; telemetry only).
- `npm run format:check` — **clean**.
- `npm run build` — **succeeds** (two pre-existing
  INEFFECTIVE_DYNAMIC_IMPORT warnings, unrelated).
- Full manifest sweep (continue-on-error, 908 lines): **895 pass, 13 fail**,
  every failure accounted:
  - *Environmental, A/B-proven identical on the clean base `90190e82` in a
    fresh detached worktree:* `swarmWasm` (checked-in kernel wasm does not
    reproduce from rust sources in this sandbox — same assertion both
    trees), `rollSafety` (Playwright target crash in the GL driver — same
    stack both trees), `accum` (SIGABRT exit 134 — identical crash stacks
    and identical 69-check progress both trees).
  - *Load-sensitive:* `pausedRecallPresent` failed inside the sweep,
    passes standalone on this branch.
  - *Real, caused by this change, fixed:* `costTiers` (measurements +
    tier-1 set — see below), `clock.inventory` (wall-clock allow pattern
    for the scano fault path), `canonMotion` + `canonSettings` (catalogue
    hashes + techno basis count), `kineticScope` (deck count),
    `grainFinish` (plain-present count 3 → 5 — the two new presents are
    the scano fault/unavailable fallbacks, both finish-chained),
    `fieldReview` / `fieldReviewLadder` / `fieldReviewQuiet` (census A
    totals on the deal rotation — see re-pin ledger).
  - After the fixes, every one of those suites was re-run green, including
    the full census/contract family (kcContractPin, kcPanelsHooks,
    kcToolingBelt, kcDocsBorderline, kcKernelHosted, kcProjectFormats,
    kcTauriLoot, kcRecordIndex, kcRecordContracts — all PASS) and
    `debug.selfcheck` (117 cases).
- Contract censuses regenerated via their write scripts
  (`writeSelfcheckManifest.mjs`, `writeKcToolingBelt.mjs`) and committed.

### measuredCosts: why two hand-committed rows, not a wholesale re-bless

`npm run measure-costs` was run for real (SwiftShader, wall method):
scano/copy 19.5 ms/draw, scano/composite 19.6, against accum/fade's 19.8
in the same run. But a wholesale commit of that run would DELETE six
standing measurements (`accum/leave`, `beast/trails`, `fx/dither`,
`fx/riso`, `fx/stipple`, `gl/spectrum-marks`) — the current sweep table
produces no entries for them; their rows were hand-committed under the
#560/#1022/#1805 precedents. So, following the #2443 precedent exactly,
the two scano rows are hand-committed at the file's 0.3 floor (the
relative standing the same-run measurement supports, where accum/fade
sits on the reference rig), with the full provenance — including the
deletion hazard — written in the comment above them. A reference-rig
re-bless supersedes.

### Re-pin ledger (each verified per-record before re-pinning)

- `canon.selfcheck`: catalogue 82 → 83; whole-catalogue hash
  `545ab877…` → `cba2158d…` (removing SLIT SCAN reproduces the old hash
  exactly — the ONLY change is the added record, order preserved);
  chapter-deck hash `6e68b51d…` → `2ea4c92d…`; Canon techno row gains
  `slit-scan`.
- `canonMotion`: same catalogue hash re-pin. `canonSettings`: same two
  hashes; techno basis 4 → 5 looks. `chapters`: Now deck looks 82 → 83
  (only `now` moves; verified per chapter). `kineticScope`: MED deck
  looks 81 → 82. `styleLooks.selfcheck`: 82 → 83 presets, 48 → 49 style
  looks (its own pins).
- `fieldReview` census A: 156 → 152 landings, clean 145 → 141 — the
  deck grew, so the look pass deals different looks per seed (the #2107
  mechanism, documented in that suite). Invariants unchanged and
  re-derived: 11 janky, all markCover, all repaired, rung split
  {2: 7, 3: 4}, zero cuts, every pinned margin exact (minM3/maxM3 at
  1e-12), census B untouched, seed 217's drowned set untouched.
- `grainFinish`: plain presents 3 → 5 (above). `costTiers`:
  EXPECTED_TIER1 gains the two scano passes (deliberate re-pin comment
  in the suite's own style).

## Screenshots

`~/workspace/goals/kinetic-curator-generative-art-instrument/hidden_files/2252-shots/`

- `01-slit-scan-a.png`, `02-slit-scan-b.png` — the live stage (vite
  preview + route interception, Playwright bundled chromium,
  `--use-angle=swiftshader`) with SLIT SCAN armed through the store and
  the governor held off via the test-only `__KC_GOVERNOR_OFF` switch
  (SwiftShader frame rates trip tier-1 shed instantly, and tier 1
  stands the chain down by design; a diag run confirmed zero
  scanography faults in the console while armed). Honest limit: at
  sandbox frame rates (~0.3–3 fps with the sim's dt clamp) the stage
  moves in slow motion, so the smear reads subtly in the stills — the
  mechanism's legible proof is the probe visual:
- `04-probe-moving-band.png` — the real GPU chain (parity probe): a
  vertical bar travelling +x comes out as a smooth curved slant (the
  displacement bend in the shear), while a still block stays a sharp
  axis-aligned square. Motion shears; stillness stays sharp.

#2252 is a FEEL item: its eventual PR goes to Matt for review with the
QA verdict — no auto-merge.

## Not done / boundaries held

- No push, no PR, no rebase (coordinator handles the move onto
  `2c49078c`).
- No panel slider or performer control for the knobs (ruling 1).
- Stills/exports do not apply scanography (loop-owned, ACCUM precedent).
- DWARP prior art stayed reference-only; no second mechanism was built.
