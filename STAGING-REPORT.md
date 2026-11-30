# STAGING REPORT — #2178 channel 3, kernel half: the decoupled finer fluid grid

Branch: `feat/2178-finer-grid` · Base: `origin/main` @ `92b034db` ("UX #2508 … (#2581)"), fetched fresh for this build.
Issue: "Ferrofluid as a force: bone pull, fragment body, finer grain (queued after P7 step 3.3)" — body + all comments read.
Already shipped before this slice (not rebuilt): bone pull + GPU field-body channel (PR #2190); the one-force-seam re-cut (#2244/#2247/#2251/#2256).
Explicitly NOT built: channel 1 fragment grain — SUPERSEDED (Matt ruled Option B, small whole assets, 2026-11-14; the 2026-11-16 one-system ruling retired the fluid's own body). The coordinator dispositions it separately.

## The grid decision (inherited by the #2186 "native resolution rise" lane)

**The Gray-Scott kernel now runs at 192×108 (`FLUID_KERNEL_COLS × FLUID_KERNEL_ROWS` in `app/src/engine/dishFluid.mjs`), decoupled from the dish grid, which stays 96×54.**

Rationale:

- The issue's channel-3 spec names this size ("the fluid can run 192×108 while the culture stays 96×54, coupling sampled across"), and `docs/K0_TAKE_SEMANTICS.md` already budgets a 192×108 RGBA32F readback (~330 KB) — the tree anticipated it.
- Exactly 2× per axis: every cross-resolution sample is exact — the published density is a clean 2×2 box average, the culture's 96×54 level samples onto the kernel by exact 2× nearest (the kernel's standing nearest-sample law), no fractional ratios anywhere.
- Cost: 4× the cells per step (20,736 vs 5,184). Sandbox probe (best-of-5, throttled shared CPU, full magnet+culture opts): 96×54 ≈ 0.58 ms/step, 144×81 ≈ 1.65 ms/step, **192×108 ≈ 3.9 ms/step**, 256×144 ≈ 6.3 ms/step; bare kernel 0.22 / 0.33 / 0.59 / 1.77 ms/step. The tree's on-hardware figure for a 96×54 step is ≈0.11 ms, so the kernel step is ≈0.45 ms-class on device. The stage still steps at most one grid step per frame (`FLUID_GRID_STEP_DIVISOR` unchanged), so the added cost is bounded per frame.
- 256×144 rejected: 7.1× cells for marginal grain gain past 2×, a fractional 8/3 sampling ratio against the dish grid, and the worst cost on iPad-class frame budgets.
- The kernel's cell-space law is unchanged (same coefficients, same seed deal in cell units): the same field grows, at finer grain — patterns stand at half the dish-relative size, which is the channel's point. The Governor shed ladder is **unchanged** — no new rung: tempo rungs slow the stamp catch-up and the hold rung stops stepping, exactly as before; the channel budget ladder (`FIELD_BODY_BUDGETS`) is likewise unchanged, only its rounds translation now scales by seating-grid cell count so a budget stays denominated in pieces.

## What changed

- `app/src/engine/dishFluid.mjs` — new `FLUID_KERNEL_COLS/ROWS` (192×108) with the decision recorded in the header comment; new `fluidKernelDensity(f)` (the field at kernel resolution, box-sampled, identity for a kernel-grid field). `FLUID_GRID_COLS/ROWS` keep their meaning as the **published / coupling** grid. Kernel arithmetic untouched — no golden field changes at any grid a caller still runs (the culture world's instance is untouched, see below).
- `app/src/engine/dishFluidStage.mjs` — the stage's sim and `fluidSeedState` are created at the kernel grid. `publishedFluid.density` still publishes at the dish grid (box-averaged), and the publication + plan now also carry `densityFine` at `fineCols × fineRows` (192×108) for finer readers; under an external (GPU-host) field `densityFine` is null (the host hands in dish-grid density only). Snapshot/restore ride at the kernel grid.
- `app/src/engine/dishFluidChannel.mjs` — the seating law is grid-parameterized: `packFieldDensity`, `fieldBodyReconDensity`, `fieldBodySeatModel`, `fieldBodyScaleBase`, `fieldBodyRounds`, `fieldBodyDrawCount` all take the grid they operate on, **defaulting to the dish grid so every existing caller (renderer, FIELD_VS transcription, all standing pins) is bit-identical**. New `FIELD_BODY_SEATS_FINE` (186,624). The bedrock byte only packs at the dish grid (bedrock is a dish-grid record; a fine pack never invents one). The live GL draw (renderer texture + FIELD_VS constants) still seats on the published dish grid in this slice — the kernel half; seating the live draw from the fine texture is a renderer/FIELD_VS transcription step that must move together with the texture size, and the law + stage publication it needs are now in place.
- `app/src/gl/gpuFluidHost.mjs` — the GPU backend of the same kernel inherits the grid decision: its sim runs at 192×108 (readback = the K0-budgeted ~330 KB), and `densityFromRGBA` box-averages the readback's V phase down to the dish grid, exactly `fluidDensity`'s sampling, so an external field and the JS kernel publish the same shape. (Before this, the host seeded from `fluidSeedState` at its own grid; the seed state and the sim must share a grid or the seed upload reads the wrong cells.)
- `app/src/gl/liveResolve.mjs` — `checkDishFluidSnapshot` accepts the kernel-sized state rider (see the blocker below — this is the mechanical consequence, not a silent contract change).

Consumers verified correct across the two resolutions, unchanged:

- Culture coupling (`dishFluidCouple.mjs`): reads the published dish-grid density; its length guard (density == culture cells) holds exactly as before. `stepFluid` samples the culture's 96×54 level onto the 192×108 kernel by the standing nearest law.
- Pull / drift / duplicates seams: read the plan's dish-grid density, lengths unchanged.
- The recorded sparse field (`dishFluidCells.mjs`, `input.dishFluidCells`) stays at the dish grid.
- CULTURE world (`engine/cultureWorld.mjs`, `gl/cultureFluidHost.mjs`): **not touched** (hard exclusion). Its fluid instance is created explicitly at the stage grid and its `fluidDensity` publication is identity there, exactly as before.

## Version ruling — RESOLVED at publish: clean break, PERFORMANCE_VERSION 3 → 4

The stage snapshot's state rider now carries **20,736 numbers per phase instead of 5,184** (the kernel field itself rides, at the kernel grid). Resolver snapshots ride inside performance (take) files as `initialState.snapshot`, gated by `PERFORMANCE_VERSION`. The main build flagged this instead of improvising (recorded shape changed; a pre-slice take whose fluid snapshot carries a 96×54 state is **refused by shape** — `checkDishFluidSnapshot` + stage `restore` both fail closed on it; pinned in the suites; recorded *inputs* are unchanged in shape and the recorded-input replay pattern works as before).

**Ruling (coordinator, at publish): publish with a clean break — `PERFORMANCE_VERSION` 3 → 4, no legacy path.** Basis: Matt's direct precedent on this exact subsystem (2026-11-15: "Take handling RULED: clean break — PERFORMANCE_VERSION 2→3; old fluid takes retire, no legacy path"), exercised under his 2026-11-29 KC-1 full-auto grant. The ruling is recorded where the version lives (`performanceFile.mjs`, at the definition).

What the fix build changed:

- `app/src/gl/performanceFile.mjs` — `PERFORMANCE_VERSION` 3 → 4; the version comment now records both breaks. The gate itself is the standing one (`checkPerformance` refuses any version ≠ current, fail-closed), and `retroCapture.mjs` / the recorder write through the constant, so every take written from this build is v4 and every v3 file is refused by the version gate — not silently misread.
- `app/src/gl/performanceFile.selfcheck.mjs` — one added pin: a v3 performance is refused with /unsupported version/ (the retired predecessor, mirroring the generic refusal pin the 2 → 3 break stood on).
- `app/src/curator/megamindRecap.selfcheck.mjs` — the two synthetic-take fixtures re-pinned 3 → 4 (they are built at the current version by construction; the bump is the only thing that invalidated them).
- `app/src/gl/liveResolve.mjs` — comment only: `checkDishFluidSnapshot`'s note now records that the flagged publish ruling landed as the 3 → 4 break.
- **Recorded fixtures migrated, exactly as the 2 → 3 break migrated them** (both takes carry no fluid snapshot; neither is a legacy path — the parser still refuses v3):
  - `replayGate.kcperf` — re-recorded with `scripts/recordReplayGateFixture.mjs` (deterministic, two runs identical): sha256 c958c9f9… → ece53b4d…, 144,315 → 144,394 bytes. Control: all 61 checkpoint hashes and the recorded inputs are byte-identical to the v3 fixture's (read with the pre-bump parser); the only content changes are the envelope version and the sim stamp the current recorder writes (`simLaw: 'js-exact'`, all-JS backends — the v3 fixture predated the stamp; absent was lawful). Provenance updated in `replayGate.PROVENANCE.md` (the recorder regenerates the header and drops the accumulated entries; they were restored verbatim and the migration entry appended).
  - `creatureRepipe.kcperf` — its recorder script is still broken on main (recorded at the 2 → 3 break), so the same one-off re-envelope as that break: unpacked with the pre-bump parser, re-packed with the v4 packer, product code untouched. Result: 17,763 bytes, sha256 0ad7ddd7…; deep-equal to the v3 fixture apart from the version field — all 16 checkpoint hashes byte-identical, recorded inputs unchanged. Provenance entry appended in `creatureRepipe.PROVENANCE.md`.
- Historical mentions of the 2 → 3 break (`dishFluidChannel.mjs` header, the fixtures' earlier provenance entries, `liveLoop.dishFluid.selfcheck.mjs`'s history) were left as written — they record that ruling, not the current version. Grep of `app/e2e/` for take-version pins: no hits.

## Verification (all in `app/`, sandbox; see counts)

- Selfchecks, single runs: dishFluid ✓ · dishFluidStage ✓ · dishFluidChannel ✓ (9 groups, incl. the new fine-grid seating group) · dishFluidCouple ✓ · dishFluidPull ✓ · dishFluidDrift ✓ · dishFluidDuplicates ✓ · dishFluidRender ✓ · dishFluidCells ✓ · dishFluidPoem ✓ · dishFluidMagnets ✓ · dishFluidChip ✓ · governorDishFluid ✓ · gpuFluidHost ✓ · liveResolve.dishFluid ✓ · liveLoop.dishFluid ✓ (7 groups) · fieldBody ✓ (GL, 4 groups) · fieldRecon ✓ · cultureFluid ✓ · parity/fluidSim ✓ · parity/cultureFluidSim ✓ · performanceFile ✓ · resolverSnapshot ✓ · spawnState ✓.
- Repeats (seeded/determinism suites): dishFluid 15/15 · dishFluidChannel 15/15 · liveResolve.dishFluid 15/15 · dishFluidStage 15/15.
- `npm run lint` — 0 errors (11 pre-existing warnings, none in touched files). `npm run format:check` — clean (prettier applied to the 3 touched files that needed it). `npm run build` — green.
- Re-pins: exactly the pins the change invalidates — stage snapshot state length (→ kernel size, via constants), `fluidSeedState` length, the liveResolve snapshot-shape fixture (→ kernel size, plus a new positive pin and a legacy-shape refusal pin), gpuFluidHost readback fixture (→ kernel-sized readback, dish-sized publication). All other 96×54 pins stand, because the published grid did not move. No e2e pins on the fluid grid exist (grepped `app/e2e/` — no hits).
- Environment notes: the fresh worktree needed `npm install` before GL/build suites could run (missing `@tauri-apps/api` + Playwright resolution failures on the bare tree — both suites pass after install, and `fieldBody`'s earlier GL link failure was the same bare-tree environment, not this change). Sandbox wall time for dishFluidStage.selfcheck rose ~4× with the grid (expected; it drives the real stage) — CI on the Mac runner is the authority for suite timing.
- Not verified: the live GL channel draw at the fine texture (deliberately out of this slice, see above); on-device frame cost (sandbox CPU is throttled/shared — the on-hardware estimate is derived from the tree's own 0.11 ms/step figure, not measured on an iPad).

## Verification — the version-bump fix build (on top of the main build's, above)

- Selfchecks, single runs: performanceFile ✓ (incl. the new v3-refusal pin) · resolverSnapshot ✓ (13 scenarios) · replayGate ✓ (the re-recorded v4 fixture verifies) · creatureRepipe ✓ (13 groups; the re-enveloped v4 fixture verifies) · retroCapture ✓ · performanceCapture ✓ · saveTake ✓ · megamindRecap ✓ (12 checks).
- Repeats: dishFluid 15/15 · liveResolve.dishFluid 15/15 · dishFluidStage 15/15.
- `npm run lint` — 0 errors (11 pre-existing warnings, unchanged from the main build, none in touched files). Prettier `--check` on every touched file — clean.

## QA fix build — the stale simBackends pin (QA verdict: FINDINGS, one blocking item)

QA reproduced a CI failure in both selfcheck jobs at `app/src/gl/simBackends.selfcheck.mjs` and pinned the cause exactly; confirmed locally before fixing (group B failed with `replayGate was recorded before the stamp` — actual `'js-exact'`). Group B asserted BOTH committed fixtures were pre-stamp specimens (`simLaw === undefined`). That was true of the v3 fixtures; the version-bump fix build above migrated them, and the migrated `replayGate.kcperf` legitimately carries the stamp the current recorder writes. Fixture state verified firsthand in this build (unpack + verify, no fixture touched): `replayGate` — `simLaw: 'js-exact'`, `simBackends` = the defaults (`js.gs.v1` / `js.life.v1` / `js.swarm.v1`), version 4, verifies, `simUnrunnable` empty; `creatureRepipe` — `simLaw`/`simBackends` undefined (re-enveloped only), version 4, verifies and reads as all-JS. QA's independent deep-diff had already established the stamp + version are the migrated fixture's only content changes.

The re-pin, at full strength (the new pin asserts MORE about replayGate than the old one did — nothing weakened, no fixture edited):

- `app/src/gl/simBackends.selfcheck.mjs` group B is split by fixture reality. **replayGate is now pinned as a STAMPED fixture**: `simLaw === 'js-exact'`, `simBackends` deep-equal `DEFAULT_SIM_BACKENDS` on the unpacked fixture itself, the fixture verifies (`ok`, `simLaw 'js-exact'`, backends deep-equal the defaults), and `simUnrunnable` is empty. **creatureRepipe remains the pre-stamp specimen**: `simLaw === undefined`, verifies, and reads as all-JS (`'js-exact'` + default backends + empty `simUnrunnable`) — the lawful-absence coverage stays alive on the fixture that still exercises it.
- The suite header comment (the old "both committed fixtures (recorded before the stamp existed)") now describes the split accurately.
- One mechanical consequence in group C, same migration, same repair shape: C's fail-closed door cases used `replayGate` as their base, and the two lone-key cases (`simLaw` alone / `simBackends` alone must refuse with /come together/) stopped being lone-key once the base fixture gained a lawful stamp — the patched object was simply a valid stamped performance, so nothing threw (reproduced locally after the B fix). C's base is now the same fixture with its stamp stripped (`const { simLaw, simBackends, ...base }`), restoring the exact pre-migration premise; every C assertion — both lone-key refusals, the unknown-backend refusal, the law/backends mismatch refusal, and the well-formed-stamp pass — is unchanged in text and strength.

Nit (same dispatch, from QA): `app/src/engine/dishFluidStage.selfcheck.mjs` group F (external-field path) now pins what the code already did — under an external field the published `densityFine` is `null` (the external branch of `dishFluidStage.mjs` publishes at the dish grid only) and the plan carries the same null (`plan.densityFine === null`).

Verification (this fix build, all in `app/`):

- `simBackends` green 5× (6 post-fix runs total, all `OK (6 groups)`).
- `dishFluidStage` green 3×.
- Spot set, 1× each: `performanceFile` ✓ · `replayGate` ✓ (fixture replayed green, 61 checkpoints) · `creatureRepipe` ✓ (13 groups).
- ESLint on both touched files — clean; Prettier `--check` on both touched files — clean.
- Note: CI's manifest sweep stops at first failure, so suites after simBackends have not run in CI on this head — the PR's next CI run is the proof for those; locally the two fixed suites plus the spot set above are green.

## Files

Production: `app/src/engine/dishFluid.mjs`, `app/src/engine/dishFluidStage.mjs`, `app/src/engine/dishFluidChannel.mjs`, `app/src/gl/gpuFluidHost.mjs`, `app/src/gl/liveResolve.mjs`.
Selfchecks: `app/src/engine/dishFluid.selfcheck.mjs`, `app/src/engine/dishFluidStage.selfcheck.mjs`, `app/src/engine/dishFluidChannel.selfcheck.mjs`, `app/src/gl/gpuFluidHost.selfcheck.mjs`, `app/src/gl/liveResolve.dishFluid.selfcheck.mjs`.
Fix build (version bump): `app/src/gl/performanceFile.mjs`, `app/src/gl/performanceFile.selfcheck.mjs`, `app/src/curator/megamindRecap.selfcheck.mjs`, `app/src/gl/liveResolve.mjs` (comment), `app/src/gl/fixtures/replayGate.kcperf` + `replayGate.PROVENANCE.md`, `app/src/gl/fixtures/creatureRepipe.kcperf` + `creatureRepipe.PROVENANCE.md`.
QA fix build (simBackends pin): `app/src/gl/simBackends.selfcheck.mjs` (group B re-pin + header comment + group C stamp-free base), `app/src/engine/dishFluidStage.selfcheck.mjs` (group F densityFine pins). No fixtures touched.
No CULTURE-world files, no creature files, no new selfcheck suites (no manifest change needed).
