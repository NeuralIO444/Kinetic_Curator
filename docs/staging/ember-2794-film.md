# Staging — ember/2794-film (#2794 FILM)

Issue: "Render: FILM — linear light + filmic curve with chroma held (teamLab foundation)".
Base: origin/main 2319d894. Ships **off**; off is byte-identical (proof below).

## FENCE STOP — RESOLVED (grant: Matt, 2026-12-16, recorded on #2794)

Both granted lines are now applied in `app/src/gl/liveLoop.mjs` (and
nothing else in that file; `liveResolve.mjs` / `particles.js` untouched):
the contract-doc line below, plus `s.film` in the paused-frame
`sceneSignature` (the recon addendum's optional second line — toggling
FILM while paused now re-presents immediately). The live canvas arms
FILM off the same contract the stills use; live == stills. Verification
verdicts are recorded at the end of this report.

## FENCE STOP — one line owed by the liveLoop writer (as first written)

The live contract doc is assembled in the fenced `app/src/gl/liveLoop.mjs`
(buildSceneContract call, doc literal at lines 1455–1515 on this base:
`light: s.light, world: worldNow, …` enumerated key by key). FILM needs
exactly one line in that literal:

```js
film: s.film === true, // #2794 — the render law rides the contract doc
```

Not edited, per the fence. Everything else is wired: the toggle saves,
rides recipes, stamps takes, playback overlays it, stills/exports arm it
(the project doc carries `film` into exportStill/accumStill/candidate),
and the renderer keys every linear path off `contract.film`. Until that
line lands, the **live canvas** does not arm FILM (the toggle is inert
live; stills of the same scene render filmed). One line, then live ==
stills. No fake plumbing was invented around the fence.
(Recon addendum: the paused-frame `sceneSignature` in liveLoop may also
want `s.film` so toggling while paused re-presents immediately; without
it the change lands on the next presented frame. Same grant, optional
second line.)

## What was built

**Toggle plumbing** (castOn/cultureDish precedent throughout):
store `film: false` + `setFilm` (one scene-undo step) in globalSlice;
project serialize-only-when-on, parse both branches (absent/malformed =
off), `DOC_FIELD_CLASS.film = 'scene'`; recipe scene-block key; sceneApply
clears it when a doc omits it; projectWatch watches it; contract key
`film: true` present only while on (off contract/hash unchanged, asserted
in sceneContract); DisplayBlock row "FILM · linear light" + help copy
(scene toggle, writes the store directly — not a per-machine display pref).
Take stamp: recorder option `film`, stamped only when true, malformed
stamp refused fail-closed in checkPerformance; deliberate takes stamp from
PerformanceButton, retro takes via a `filmProvider` sampled where the world
is; playback overlay stands the take's own law up (`out.film`), absent =
off, never the live leftover. takeManifest states the optional key
(derived from a film-stamped finish, like world/motionLaw);
`gl/take.manifest.json` regenerated.

**Part A — linear light.** Decode on read: live-tint ink/accent and baked
atlas texels in QUAD_FS (mask channels stay coverage), pattern textures in
COMPOSITE_FS (`u_srcFilm`), palette/sun/contact/coalesce/soak-ground/
background colours CPU-side before upload. Sun/bevel/spec/pool alpha caps
lifted under FILM so linear HDR specular exceeds alpha. CSS blend modes
convert to sRGB around the blend inside COMPOSITE_FS only (normal blend
never converts; source-over algebra stays linear); HueRotate, matte luma,
EFFECT_FS invert/grain/posterize likewise convert around. Finish chain:
template descriptors opt in with `film: true` (dither, stipple, solarize,
haze, grade, gradientMap, riso) and receive `u_film`; grade skips its
decode/encode pair under FILM and preserves HDR. ACCUM: glow target is
RGBA16F under FILM (RGBA8 off, unchanged), begin/fade backgrounds and glow
tints decode, stipple-gate luma encodes before authored weights. Atlas
mips filter in linear premultiplied when FILM is on (`bakeAtlas`
`linearMips`, glDriver cache key carries it); live mask atlas deliberately
unchanged (coverage is already a linear quantity). Encode to sRGB exactly
once, in the resolve, after the curve, before dither.

**Part B — filmic curve** (`gl/filmCurve.mjs`, single source of truth; JS
mirror generates the GLSL). Sigmoid on OKLCH lightness only:
`x = log2(L / L_MID)`, `g = a·tanh(CONTRAST·x / a)`, `L' = L_MID·2^g`,
with `L_MID = cbrt(0.18) ≈ 0.5646` (18% middle grey), `L_MAX = 0.98`
(film white, never paper white), `A_HI = log2(L_MAX/L_MID) ≈ 0.7955`,
`A_LO = 2.6` (long toe), `CONTRAST = 1.0` (unit slope at the anchor —
mids are authored-true). Hue and chroma kept; out-of-gamut results scale
chroma back along the hue ray (bisection), never per-channel clip, never
desaturate to white. Exposure stays in stops before the curve; dither
stays last; `u_fake` shoulder retired under FILM (contact/wrap keep
working, in linear). Resolve cost row 0.3 → 0.4 ms estimate in the pass
registry + measuredCosts (same one-tap class, no new pass/target,
governor Δ = 0; re-bless on hardware).

**Drive-by fix, disclosed:** `studio/render.mjs` referenced `getPreset`
without importing it (pre-existing on main; every swarm-mode still threw
ReferenceError). One import line added — the captures below needed it.

## Acceptance evidence

- **Off byte-identical:** INK NEBULA project rendered via exportStill on
  this branch vs a fresh detached worktree at origin/main 2319d894:
  identical sha256 `ae4938e7867a7692…`, `cmp` clean. (The Night Migration
  doc cannot render on main at all — the getPreset bug above.)
- **Curve math** (`filmCurve.selfcheck`, 10 checks): 8-bit sRGB→linear→sRGB
  round trip exact, every value; monotonic in L; anchor fixed point, unit
  slope; hue drift ≤1° on saturated sweep 0–10× exposure (float output;
  8-bit ≤1° where chroma ≥0.08 — below that 1 LSB quantization swings the
  angle, measured 1.09° worst at C≥0.05, documented in the suite);
  saturated swatches at +2 EV stay chromatic (C ≥ ~0.054), never white,
  still tinted at 10×; mid swatches ≤1.22 ΔE of authored hex at exposure
  0, sun off; gamut output always inside the cube via hue ray only.
- **Plumbing** (`filmToggle.selfcheck`, 6 checks): store/undo, project
  round trip + malformed-off, recipe carry/clear, contract key only when
  on, take stamp only when on + malformed refused, playback overlay both
  ways.
- **Captures** (`docs/captures-2794-film/`, exportStill readback, 1000×700):
  night-migration-sun-low (PLENUM Clean resolve: SWARM voice + bloom + low
  sun), ink-nebula (+grain), hyperbloom-proof (saturated palette + bloom),
  each film-off vs film-on. FILM-on repeat renders byte-identical
  (stills deterministic; live equality holds now that the fence line has
  landed — same contract, same renderer).
- Suites: see handoff for counts. Lint 0 errors / 11 pre-existing
  warnings; format:check clean.

## teamLab complement (coordinator's added requirement, 2026-12-16)

Verified on this branch (FILM-off byte-identity above covers the off
state; these suites passing is the complement evidence for the on paths
they exercise):

- `src/fx/bloomLootLaw.selfcheck.mjs` (TL2 bloom loot law) — **6 passed**.
- `src/fx/bloom.selfcheck.mjs` (TL2.1 bloom) — **26 checks passed**.
- `src/gl/tintWash.selfcheck.mjs` (TL5 wash) — **17 tests passed**.
- `src/gl/trailMode.selfcheck.mjs` — **7 passed, 0 failed**;
  `src/gl/trailGrid.selfcheck.mjs` — **7 passed, 0 failed**.
- `src/engine/colorMode.selfcheck.mjs` — **does not exist on this base**:
  it ships with TL5.2 on Claude's stacked branch (b222a534), not on
  origin/main 2319d894. Nothing to run here; when TL5.2 publishes, its
  suite runs against a main that may already carry FILM — flagged, not
  tuned from the render lane.

**Cross-lane capture — the #2414 Hyperbloom proof scene**
(`docs/captures-2794-film/hyperbloom-proof-film-{off,on}.png`): FILM-off,
bloom highlights roll off through ACES on encoded values and the hottest
cores wash toward white. FILM-on, the same bloom is added in linear light
and the resolve curve holds the hue ray: cores stay saturated
(orange/magenta stay orange/magenta), the shoulder compresses lightness
only, and nothing in the frame reaches paper white. That is the visible
FILM × bloom interaction Matt should judge in the PR — it is a real look
change on bloom-heavy scenes, by design (#2414's "full chroma, never
white" law, now enforced end-to-end). No teamLab behaviour was tuned from
this lane.

## Full-sweep verdicts (969 suites)

Serial pass to suite 403, then the remainder in parallel (3 workers) with
serial re-runs of every failure. Final tally: **960 passed**. Remaining
failures, each A/B-checked: `swarmWasm`, `accum` (SIGABRT), `rollSafety`
(Chromium crash) — the known sandbox-environmental set, identical on
clean main. Browser suites `pausedRecallPresent`, `castRestartStability`,
`quadLean`, `bgWhiteScene` time out identically on clean main in this
sandbox (150 s cap) — environmental here, CI is authoritative;
`accumFreezeClear` passed on re-run alone. `stillBakeWait` fails on clean
main too (pre-existing, the #2867 A/B). Suites this change broke and were
re-pinned with cause in-suite: glassBevel/glassCaustic/glassStriation and
light (the FILM-gated alpha cap), presentOrientation (resolve bind shape),
fxShaders solarize (chunk use), takeManifest (film key universe). The
debug sweep's uniform audit now sets `u_film: 0` for resolve/silhouette/
glow (sweepEffects.mjs) — debug.selfcheck 121 cases pass.

## Choices for Matt (defaults shipped, not decided)

1. **Curve contrast** — shipped 1.0 (unit slope at middle grey; between
   AgX base and punchy in feel). One constant: `FILM_CONTRAST`.
2. **Middle-grey anchor** — shipped 18% (`L_MID = cbrt(0.18)`), film white
   at L 0.98 (authored white renders sRGB ≈0.827 vs ACES ≈0.804).
3. **Default-on for new projects** — shipped off everywhere.
4. Saturated colour at high exposure goes pastel/salmon, never white
   (gamut slice at film-white lightness is small) — that is the
   chroma-held law; the captures show it. Worth his eyes.

## Disclosed divergences (intentional, not hidden)

- Spectrum ink/accent mix in vertex shaders still mixes encoded, decoded
  after; live-atlas base grey `t.b` not decoded (white/black exact,
  mid-grey approximate); pattern texture hardware filtering interpolates
  encoded bytes before composite decode.
- CSS blend / HueRotate / invert etc. clamp HDR into the encoded domain
  the op is defined in.
- Tier-2 finish effects (edge, sharpen, halo, math ops, scanlines) run on
  linear values with encoded-tuned constants under FILM; bloom becomes
  _more_ correct (it already treated the buffer as linear). Wet-look
  ground decodes; its saturation/skew math now runs linear.
- ACCUM soft-ceiling constants (knee 1.0 / ceiling 2.5), age/stats
  thresholds unchanged — their meaning shifts in linear. ACCUM CPU mirror
  remains the encoded-space reference. Toggling FILM mid-session leaves
  held trails in the old space until fade/reseed (the loop owns reseeds).
- Scanography feedback not converted (RGBA8 ring stays encoded).
- Grade preserves HDR under FILM instead of clamping to [0,1].

## Fence-line verification (2026-12-16, after the grant landed)

The two liveLoop lines were applied exactly as granted; `git diff` on the
file is +2 lines, 0 changed, and the fenced neighbours
(`liveResolve.mjs`, `particles.js`) carry no edits.

- `sceneContract.selfcheck` — **OK (16 cases)**; `filmCurve.selfcheck` —
  **10 checks passed**; `filmToggle.selfcheck` — **6 checks passed**,
  including "the contract: film key present only while on". FILM-off
  byte-identity still holds: no off-state golden moved and **no suite
  needed a re-pin** for the contract line.
- Every suite that references `liveLoop.mjs` was run (72 suites):
  **68 pass**. The remaining four — `accumFreezeClear`,
  `pausedRecallPresent`, `quadLean`, `stillBakeWait` — time out at the
  150 s cap in this sandbox on the edited tree **and identically on the
  pre-edit tree** (A/B with the two lines stashed), matching this
  report's earlier full-sweep findings: sandbox-environmental, not
  caused by the fence lines. CI is authoritative for those four.
  (`wetSoak` and `wetWarmup` also needed the 150 s cap and pass there.)
- Lint on `liveLoop.mjs`: eslint 0 errors; `prettier --check` clean.

## Addendum — Claude, 2026-12-19: FILM-off is free on software GL (e2e-smoke fix)
Matt lifted the FILM hold on 2026-12-19 (14:44 PT) and asked Claude to clear and merge the open PRs.

- **Cause.** With FILM off, e2e-smoke ran 13.7 min with 9 UI specs timing out, against main's 7.1 min. SwiftShader,
  the software GL on every CI runner, runs a fragment shader as masked SIMD and executes every branch body whether
  it is taken or not (the #2645 note in `shaders.mjs`). So FILM's runtime `u_film` tests cost every fragment of
  every frame, even with FILM off. Proof, as a local A/B on the two specs that failed (`routes-matrix` and
  `slider-tones`, one worker):
  - main passes in 1.7 min;
  - FILM fails both;
  - FILM with every `u_film` test folded to a constant passes in 1.7 min;
  - folding only QUAD still fails;
  - folding QUAD, COMPOSITE and RESOLVE passes in 1.8 min.
- **Fix.** FILM-off frames now draw with **lean stages**: each `u_film` test is read as the constant it gives at
  `u_film = 0` (`u_film > 0.5` becomes `false`, `u_film < 0.5` becomes `true`). The lean stage is therefore the
  full stage at FILM off, exactly, and FILM-on frames keep the full stages.
  - QUAD: a new `film` bit in #2645's lean-variant system (appended last, so earlier bits are unchanged), with 7
    pinned token tests; `quadFeatureMask(…, filmOn)`.
  - COMPOSITE and RESOLVE: `COMPOSITE_FS_LEAN` and `RESOLVE_FS_LEAN`, built with the new `gl/filmFold.mjs`. Its
    test counts are pinned, so a FILM edit that moves a test refuses to build rather than being silently skipped.
    The renderer builds both through the checked build and audit, picks the pair per frame (`selectFilmProgs`,
    right after `filmOn` is set), and falls back to the full program if a lean build fails. The playback
    composite-uniform table re-keys when the program swaps.
- **Not folded.** EFFECT_FS, GLOW_FS and the contact shadow run only when those layers or effects stand, and the A/B
  didn't need them.
- **Verified:**
  - new `gl/filmLean.selfcheck.mjs` (5 checks);
  - `quadLean.selfcheck`'s GPU pixel A/B passes with the film bit;
  - 366 suites touching shaders, renderer, quad, film, composite, goldens, parity, the registry and costs: 364
    passed, and 2 heavy browser suites (`castRestartStability`, `stillBakeWait`) were left to CI because they
    exceed the 2-core sandbox;
  - lint and prettier clean;
  - the local e2e A/B above.
