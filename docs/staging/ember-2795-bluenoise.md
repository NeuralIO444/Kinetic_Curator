# Staging — #2795 blue-noise dither (branch `ember/2795-bluenoise`, base: FILM head 40979942)

## Grant outcome (Matt, 2026-12-16, recorded on #2795) — all three lines RESOLVED; line 2 landed via the granted resolveTap extension

Matt granted all three lines. Two are landed in this branch's finish
commit; the third cannot be written as specified without breaking a
pinned architectural invariant, so it is **not** landed and **no check
was re-pinned to force it**. Detail:

- **Line 1 (contract doc `dither:` beside `film`) — LANDED.**
  `liveLoop.mjs` +1 line. The live contract now carries the key only
  while `'stbn'` (sceneContract refuses a carried `'bayer'`), so a
  bayer contract — and its hash — is exactly the pre-#2795 shape.
- **Line 3 (`s.dither` in the paused-frame `sceneSignature`, beside
  `s.film`) — LANDED.** `liveLoop.mjs` +1 line. Flipping DITHER while
  paused now re-presents the paused frame on the new dither.
- **Line 2 (the `frame:` entry in the `setResolveOptions` bag) —
  LANDED via the granted extension.** As first specified it was
  blocked: writing it requires the played index, whose only seat is
  `gl/playback.mjs` (`getPlayback()`), but
  `app/src/gl/playback.selfcheck.mjs:224` pins the #1461 seam in
  source: `assert.ok(!/playback/i.test(loop), 'the one-writer live
loop is untouched')` — the live loop's source may not contain the
  word "playback" anywhere (the loop stays playback-agnostic by
  design; `resolveTap` substitutes the take's inputs). No check was
  re-pinned. Matt extended the grant (2026-12-16, recorded on #2795)
  to the proposed route, and it is landed exactly as proposed:
  `gl/resolveTap.mjs` (not a fenced file; it already imports the
  playback module for `playbackStep`) gains one export,
  `takeFrame()`, and the bag's `frame:` line reads
  `takeFrame() ?? (isRecordingPerformance() ? performanceFrames() - 1 : frameCount)`.
  The cursor arithmetic lives inside the tap: the step resolves the
  frame the cursor points at and only then moves on — stepping past
  it (linear play), holding on it (the loop's pause/shed) or sitting
  on it (the end) — so the played index is the cursor's position when
  the step began, which the tap reads off `getPlayback()` immediately
  before calling `playbackStep` (whose own source line stays
  byte-identical under its pin). `takeFrame()` returns that index
  while a take plays, else null. The loop never names the playback
  module — no import, no comment; the seam pin passes unmodified.
  With line 2 in, a live recording and its replay present the same
  frame counter, so the STBN slice matches between them; the interim
  one-slice-apart state described in the previous finish is closed.

**Finish verification (the landed tree: lines 1 + 3 only, +2 lines in
`liveLoop.mjs`, zero edits to `liveResolve.mjs` / `particles.js`):**

- Named suites, all on the landed tree: `ditherToggle` 6/6,
  `stbn` 6/6, `stbnResolve` 15/15, `sceneContract` OK (16 cases),
  `filmCurve` 10/10, `filmToggle` 6/6, `playback` 7/7 (the seam pin
  satisfied again).
- Every suite that references `liveLoop.mjs` (72): **69 pass, 0
  fail**, 3 time out at the 150 s cap in this sandbox —
  `pausedRecallPresent`, `quadLean`, `stillBakeWait` — and all three
  time out identically (rc 124) on the pre-edit tree with the two
  lines stashed: the staging report's documented SwiftShader
  non-finisher family, not this change. (One full sweep was lost to a
  runtime restart mid-run; the set was completed in two passes over
  the identical tree — 38 + 31 passes — with no discrepancy.)
- Byte-identity: no off-state golden moved. The contract carries no
  `dither` key while `'bayer'` (pinned by `sceneContract` /
  `ditherToggle`), and the golden/determinism family in the 72-suite
  set is green.
- Lint: eslint 0 errors on `liveLoop.mjs`; `prettier --check` clean.

**Completion verification (the extension landed: `resolveTap.mjs`
+19/−1, `liveLoop.mjs` +7 on top of the lines-1+3 finish; zero edits
to `liveResolve.mjs` / `particles.js`):**

- Named suites on the landed tree: `playback` 7/7 (the #1461 seam pin
  passes unmodified — `liveLoop.mjs` contains zero occurrences of the
  banned word, and the tap's pinned step line is byte-identical),
  `stbnResolve` 15/15, `ditherToggle` 6/6, `stbn` 6/6,
  `sceneContract` OK, `filmCurve` 10/10, `filmToggle` 6/6.
- `takeFrame()` semantics proven by a throwaway probe (not committed;
  a recorded 121-frame take played through a fresh tap wrapper):
  null before any take plays; linear play returns 0, 1, …; a held
  (slowRender) step returns the cursor's frame and the next live step
  returns it again as it steps past — sequence 0, 1, 2, 2, 3; at and
  past the end it sits on the last frame (120); after a seek it
  returns the seek target (3); null again once the take stops.
- The wider set — every suite referencing `liveLoop.mjs` or
  `resolveTap.mjs` (83): 80 pass, 0 failures attributable to this
  change. The three non-finishers are the documented sandbox
  SwiftShader family, A/B'd identical on the pre-edit tree in this
  session (`liveLoop.dishFluid` fails with the same Playwright
  screenshot TimeoutError; `accumFreezeClear` times out at the same
  150 s cap), plus the previous finish's A/B'd trio
  (`pausedRecallPresent`, `quadLean`, `stillBakeWait`). Two
  timing-ceiling assertions (`retroCapture`, `wetWarmup`) and four
  further timeouts from the parallel pass all pass solo.
- Byte-identity: no off-state golden moved and nothing was re-pinned;
  the determinism family (`stbnResolve`, `performanceFile`,
  `sceneContract`, `ditherToggle`) is green on the landed tree.
- Lint: eslint 0 errors on both touched files; `prettier --check`
  clean on both.

## ⚠ FENCE STOP — the live wiring needs three lines in `app/src/gl/liveLoop.mjs` (read first) — RESOLVED (grant + extension, Matt, 2026-12-16; see the grant outcome above)

Everything below is built, verified, and committed. What is **not** live
yet is the live stage itself: the loop's contract doc, its
resolve-options bag, and its paused-frame signature are the only seats
that can carry the scene's dither and the take/performance frame into
the renderer, and all three live in the fenced `liveLoop.mjs`. Per the
fence rule I stopped there — no fake plumbing. **Pre-grant, live is
100% unchanged**: the live contract never carries `dither`, the live
present falls back to the renderer's own presented-frame counter, and
stills/exports/takes already get the full feature through the unfenced
paths.

The grant needed (FILM's #2794 precedent, same shape, `dither` only):

1. **The contract doc literal, beside film (liveLoop.mjs:1463):**
   ```js
   dither: s.dither === 'stbn' ? 'stbn' : 'bayer', // #2795 — the dither rides the contract doc
   ```
   Without it the live contract never carries the key, so the live
   renderer never selects STBN (FILM-on live presents DO select it —
   that selection reads `contract.film`, which already rides).
2. **The resolve-options bag (liveLoop.mjs:2275, inside `live.setResolveOptions({...})`):**
   ```js
   // #2795: the take/performance frame — the STBN slice follows it
   // (recording: frames since the take's fresh-resolver start; playback:
   // the played index; free play: this loop's frameCount).
   frame: <the frame being presented>,
   ```
   The loop is the only seat that knows all three counters. Without it,
   live presents use the renderer's presentedCount (frame-true and
   deterministic per present, but not the take's own counter, so a live
   recording and its replay could sit one slice apart).
3. **Optional — the paused-frame signature (liveLoop.mjs:1991, beside `s.film`):**
   ```js
   s.dither, // #2795 — toggling DITHER while paused re-presents on the new dither
   ```
   Without it, flipping DITHER while paused doesn't re-present the
   paused frame (the FILM addendum's exact shape).

`liveResolve.mjs` and `particles.js` need **zero** lines — the resolver
already stamps `scene.dither` through the playback overlay, and the
mask lives entirely in the resolve.

## What was built

**The mask (ours, generated, committed).** `app/tools/stbn/generate.mjs`
builds the spatiotemporal blue-noise mask by void-and-cluster ranking
(Wolfe et al. 2022): 64×64 px × 32 slices, R8, fixed seed `0x2795`,
deterministic (two runs → identical PNG sha256
`a059f2daa596a2a8b9c6ed62fd052836478bb77d30d638fd4a1265f63db9c5b1`).
Committed artifacts: `app/src/gl/stbnAtlas.png` (131,436 B — the PNG of
record, slices in an 8×4 grid of 64×64 cells) and
`app/src/gl/stbnData.mjs` (the same bytes base64'd for the runtime —
browsers fetch the `.mjs`, not the PNG; the mask selfcheck proves the
two carry identical bytes). No runtime bake, no third-party file.

- **Kernel note (measured, not assumed):** Wolfe et al.'s isotropic 3D
  Gaussian (σ 1.5 on all axes) measured _weak_ in this ranking — spatial
  low-band energy ≈ 5e-3 of total, temporal ≈ 0.146 (white baselines
  1.2e-2 / 1.9e-1) — because a 3D ball's cross-sections are not blue in
  either plane. The shipped kernel is the Gaussian **factored
  separably**: spatial σ 1.5 within the slice + temporal σ 1.3 within
  the pixel's column, temporal weight λ = 2. A pure-2D void-and-cluster
  reference measured value-field low-frac ≈ 0.0000–0.0002, confirming
  the ranking core before the separable extension.
- **Final mask, measured:** spatial value-field DFT low-band fraction
  (r ≤ 4, excl. DC) mean 2.10e-5, worst slice 3.09e-5; threshold-set
  low-frac 3.7e-4–5.8e-4 across levels 32–224; temporal low-band
  fraction 0.0069; slice-pair correlation lag 1 = −0.566 (temporal
  blue), lag 16 = +0.002 (the TPDF pair is decorrelated); every slice's
  histogram is exactly 16 per byte value (per-slice rank
  normalisation), inside the ±2% acceptance with no slack used.

**The resolve.** `resolveFs.mjs`: three new uniforms (`u_stbn`
sampler, `u_stbnMode`, `u_stbnFrame`); the dither block keeps its
pinned first line (`float b = bayer4(gl_FragCoord.xy) - 0.5;`) and
branches — mode on replaces the value with `stbnTpdf`: texelFetch taps
at (fragCoord mod 64, slice), slice = frame mod 32, TPDF = tap(s) +
tap(s+16) − 1 ∈ [−1, 1], applied **last**, after the curve and after
FILM's sRGB encode (the block already sat there). `resolveBind.mjs`
binds mode/frame with the production defaults (Bayer, frame 0).
`renderer.mjs`: the mask uploads once at init beside the resolve
resources (`gl/stbn.mjs` `createStbnTexture`, R8/NEAREST), bound at
unit 1 by both resolve draws; `renderFrameInto` derives
`stbnOn = filmOn || contract.dither === 'stbn'`; `renderAccumSequence`
resolves its still at the last recorded frame (options bag restored
after); the live present defaults to the presented frame. The bag's
`ditherMode` is the probe/capture override seam (it can ask for Bayer
under FILM — the FILM capture pair uses it).

**The gate, plumbed like FILM.** Store field `dither: 'bayer' | 'stbn'`
(default `'bayer'`) + `setDither` (one undo step, hostile payloads
ignored); project document serializes it **only while `'stbn'`**;
DOC_FIELD_CLASS `scene` (recipe links carry it, a link without it
restores `'bayer'`); autosave watches it; the scene contract carries
the key only while `'stbn'` (a bayer contract — and its hash — is
exactly the pre-#2795 shape) and `assertSceneContract` refuses a
carried `'bayer'`. Takes stamp it like film (recorder + retro ring +
playback overlay stands the take's own dither up; `checkPerformance`
refuses a malformed stamp; the take manifest states the field —
`take.manifest.json` regenerated). Pipeline panel gains a
DITHER · blue noise row (BAYER/STBN) beside FILM, with help copy.
Cost: the resolve's cost row now names the one extra R8 tap; the
estimate stays 0.4 ms, governor Δ ≈ 0 (`measuredCosts` notes it too).

**Suites added:** `gl/stbn.selfcheck` (the mask: PNG == data module,
exact-16 histograms, spatial + temporal DFT fractions vs in-suite
white-noise baselines, TPDF decorrelation), `gl/stbnResolve.selfcheck`
(determinism at probe level and contract level — 15 checks),
`state/ditherToggle.selfcheck` (the FILM-toggle mirror — 6 checks).
All registered in `app/selfcheck.manifest`; the generated contract
manifests were regenerated (`selfcheckSystem`, `kcProjectFormats` +2
lines, `kcRecordContracts` +1 — the dither field, nothing else).
Re-pins, each with its cause written in: `presentOrientation` (the two
resolve bind calls grew stbn/frame), `takeManifest.selfcheck` (the key
universe grew the dither-stamped run), `debug/sweepEffects` (the
resolve uniform audit grew the three uniforms; the sweep still runs
the Bayer resolve).

## Byte-identity proof (dither 'bayer', FILM off)

- The same project exported through `exportStill` on this branch and
  on the clean FILM base 40979942: **identical PNG sha256
  `d39f28c2fda5915a184880ae4c96aa52302e05ccec5c1c96ae1182870feb9512`**.
- `stbnResolve` B-level: a plain contract renders byte-identical to
  itself under the explicit `ditherMode:'bayer'` override.
- The golden/parity family in the sweep below.

## Verification

- Mask suite: 6/6. Determinism suite: 15/15 (Bayer frame-blind; STBN
  frame f == f+32, f != f+1, repeat renders byte-identical; Bayer flat
  field exactly 4-periodic in x, STBN's is not; FILM contract == its
  stbn override, != its bayer override).
- Lock-step FILM suites: filmCurve 10/10, filmToggle 6/6,
  sceneContract 16 cases, resolve ✓, takeManifest 11/11,
  performanceFile ✓, playback 7/7, presentOrientation ✓ (browser half
  included).
- Full sweep: **963/972 passed** (continue-on-error, serial). The 9
  failures were each A/B'd against the untouched FILM base 40979942 in
  the same sandbox: swarmWasm fails identically (0 s, environmental);
  rollSafety fails at the identical call site (selfcheck:250 via
  renderCandidate); accum, pausedRecallPresent, quadLean,
  castRestartStability, bgWhiteScene and stillBakeWait do not finish
  on **either** tree in this sandbox (SwiftShader timeouts/OOM — the
  known load-suspect family; stillBakeWait is red on clean main's own
  CI); pausedStillCoalesce failed once under sweep load and passes
  solo on both trees (52 s mine, 57 s base). **Zero failures are
  attributable to this change.** An earlier 3-worker parallel pass
  produced extra load failures (rebuildHarden, dishFluid, composite,
  retroCapture, canvasSizes, accumFreezeClear, vortex, wetWarmup) —
  every one passed on the serial re-run.
- Lint: 0 errors on all touched files. format:check clean on touched
  files (the generator + data module included; `take.manifest.json` is
  prettier-ignored as generated JSON and regenerated byte-stable).
- Environment note: this sandbox's home-level Playwright (1.49.1,
  chromium-1148) cannot link the renderer's quad program
  (`Too many attributes (gl_InstanceID)`) — the app-pinned 1.64.1
  (chromium-1248, from the FILM worktree's node_modules, symlinked)
  works; the presentOrientation failure under the wrong Playwright was
  A/B-proven identical on the untouched base.

## teamLab complement

- The FILM pair is the complement capture: INK NEBULA under FILM —
  FILM's own STBN selection vs the same contract forced to Bayer
  (`docs/captures-2795-bluenoise/film-*.png`). FILM's suites
  (filmCurve/filmToggle) pass untouched; nothing in the teamLab colour
  family was retuned — the dither sits after every colour decision, in
  both pipelines.
- Captures (`docs/captures-2795-bluenoise/`, with README): the 0→8%
  ramp (Bayer's dot lattice vs STBN's grain in the ×6 crops), the
  ACCUM LEAVE fade into black (checkerboard vs grain in the ghost
  sky), INK NEBULA, and the FILM pair. Pairwise diffs are dither-only:
  identical means, max 2 LSB, ~36–42% of pixels shift by 1.

## Choices for Matt (defaults shipped, NOT decided)

1. **TPDF amplitude:** shipped ±1 LSB (the issue's default). The
   alternative ±0.5 LSB halves the grain but re-admits a whisper of
   banding in the slowest fades.
2. **Default for all projects:** shipped `'bayer'` (every existing
   project and golden untouched). Whether `'stbn'` becomes the
   project default after review is his call — the plumbing makes it a
   one-line change either way.
