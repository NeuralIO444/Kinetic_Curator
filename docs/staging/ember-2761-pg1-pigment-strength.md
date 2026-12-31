# Staging report — PG1: PIGMENT_STRENGTH and the pure paint mix

Branch: `ember/2761-pg1-pigment-strength` · Issue: the PG1 slice of the pigment program (Refs: the PG spec) · Base: current `origin/main` 19617cc (rebased cleanly from 38117e6; no conflicts — the two manifest files were regenerated mechanically on the new base, see below)

## What was built

- `app/src/gl/pigmentPaint.mjs` (new, 130 lines) — foundation only, wired into no live rendering site (PG2 wires the proof site):
  - `PIGMENT_STRENGTH = 1.0` — the house pigment strength, in one constants place.
  - `PIGMENT_STRENGTH_BY_STYLE` — a frozen, data-only per-style downward-override table. Empty by design in PG1: no style has a ruled override yet. `pigmentStrengthForStyle(styleId, table?)` resolves an override and clamps it to `[0, PIGMENT_STRENGTH]`; non-finite values fall back to the house default. Mind/MegaMind propose through the constants; no code path writes the table.
  - `mixPaint(a, b, t, strength)` — a pure, deterministic paint mix over `gl/pigmentKM.mjs` (`mixturePigmentColor`, the R∞ pigment identity). Endpoints return the input string exactly as passed; `t` clamps to `[0, 1]`; strength clamps downward-only to `[0, PIGMENT_STRENGTH]`. Between the endpoints the result is the channel-wise blend of the old RGB lerp and the KM colour by strength.
  - **Strength 0 equals the old lerp exactly**: per-channel `a + (b − a) · t` in 0..255 space via the canonical `engine/colorHex.mjs` parser/encoder — byte-for-byte the output `applyLean` produces today, pinned in the selfcheck against `applyLean` itself over 6 colour pairs × 7 t values.
- `app/src/gl/pigmentPaint.selfcheck.mjs` (new) — 9 checks, all passing: the constant and the frozen downward-only canon-keyed table; override resolution and clamping; the reference pair (below); strength 0 == old lerp byte-for-byte; endpoints and t clamping; mid-strength channel-wise blend (±1 rounding); single-pigment R∞ round-trip ≤5/255 per channel; purity/determinism; and the PG1 scope line (mixPaint is not wired into any live site yet — PG2 re-pins that check when it wires the proof site).
- `app/selfcheck.manifest` (+1 line, at its sorted position after `pigmentKM`) and `app/scripts/selfcheckSystem.manifest.json` (regenerated with `node scripts/writeSelfcheckManifest.mjs` on the rebased tree; `src/gl` suites 237 → 238). No golden hash was weakened; no existing pin was changed.

## Reference pair — result and delta

Blue `#002185` + yellow `#FCD200` at equal factors:

- Source reference (loot-gaps-spec §2): green `#3D933E`.
- What `pigmentKM` actually produces through `mixPaint`: **`#045f1f`** — the same green hue family (green channel dominant) but darker and more saturated.
- Per-channel delta against the source reference: **(−57, −52, −31)**.
- The selfcheck pins the measured KM result `#045f1f` AND asserts the delta exactly, so the difference is on record and cannot drift silently. It is not the RGB average (the old lerp's midpoint is olive).

## Publish ritual (run firsthand on the rebased tree, in `app/`)

- `npm run lint` — clean (exit 0, no errors; no warnings in the new files).
- `npm run format:check` — clean ("All matched files use Prettier code style!").
- New suite: `node src/gl/pigmentPaint.selfcheck.mjs` — **9/9 checks passed**.
- Full selfcheck manifest sweep (continue-on-error loop over every manifest line): **TOTAL=1098, PASS=1084, FAIL=14**. Every failing suite was A/B'd against a fresh detached worktree at clean `origin/main` (19617cc) with identical `node_modules`; verdicts below. None of the 14 is a defect in this slice — `pigmentPaint` is imported by no live path, and every failure reproduces identically (or passes on re-run) without it.
  - Note on the earlier lost run: a previous sweep on the old base reported TOTAL=1098, PASS=1093, FAIL=5 without itemizing the 5. This run's sweep is on the new base and under heavier sandbox load (the sweep and the A/B runs shared one 1.5-CPU sandbox); the browser-section failures below are load-sensitive, which is why the count differs. Each one is individually proven below, not waved at as a group.

### Itemized sweep failures with A/B verdicts

All A/B runs are against clean `origin/main` 19617cc in a fresh detached worktree.

1. `src/engine/kernel/bake/swarmWasm.selfcheck.mjs` — **environmental (known trio)**. Fails identically on clean main: `build-wasm.sh --verify` cannot run, `cargo` is not on PATH in the sandbox.
2. `src/gl/accum.selfcheck.mjs` — **environmental (known trio)**. Native SIGABRT with a byte-identical crash-stack tail on clean main.
3. `src/fx/rollSafety.selfcheck.mjs` — **environmental (known trio)**. Identical failure on clean main: `page.evaluate: Target page, context or browser has been closed` at `gl/parity/glDriver.mjs:132`, then hang/timeout.
4. `src/gl/liveLoop.dishFluid.selfcheck.mjs` — **environmental**. Identical on clean main: `page.evaluate: Target page, context or browser has been closed` in the presented-frames section (`liveLoop.dishFluid.selfcheck.mjs:155/161`), then hang.
5. `src/gl/composite.selfcheck.mjs` — **environmental**. Identical on clean main: `page.evaluate … has been closed` at `glDriver.mjs:141`.
6. `src/gl/scanoGround.selfcheck.mjs` — **environmental**. Identical on clean main: `page.evaluate … has been closed` at `scanoGround.selfcheck.mjs:119`.
7. `src/gl/accumFreezeClear.selfcheck.mjs` — **environmental**. Identical on clean main: `page.evaluate … has been closed`, timeout.
8. `src/gl/pausedRecallPresent.selfcheck.mjs` — **environmental** (a named governor-sensitive presented-frame suspect). Identical on clean main: `page.evaluate … has been closed`, timeout.
9. `src/gl/castRestartStability.selfcheck.mjs` — **environmental**. Identical on clean main: `page.evaluate … has been closed`, timeout.
10. `src/gl/quadLean.selfcheck.mjs` — **environmental**. Identical on clean main: `page.evaluate … has been closed`, timeout.
11. `src/gl/bgWhiteScene.selfcheck.mjs` — **environmental** (a named governor-sensitive presented-frame suspect). Identical on clean main: `page.evaluate … has been closed`, timeout.
12. `src/gl/stillBakeWait.selfcheck.mjs` — **environmental**. Both trees stall after the same first 2 checks (the browser section never completes in this sandbox) and die the same way; a branch re-run at low load reproduced the identical stall.
13. `src/gl/vortex.selfcheck.mjs` — **load flake, proven by re-run**. In-sweep failure was a timing assertion (`step 6.395 ms exceeds the loose budget`) under parallel load. Re-run on this branch: **39/39 passed**. Clean main: **39/39 passed**.
14. `src/gl/wetSoak.selfcheck.mjs` — **load flake, proven by re-run**. In-sweep run printed 29 checks then the browser hung at close and was force-killed by the 120 s timeout. Re-run on this branch: **31/31 passed, exit 0**. Clean main: **31/31 passed, exit 0**.

## Choices for Matt

- **House default `PIGMENT_STRENGTH = 1.0`** (full spectral mixing) — as ruled in the spec; not a builder invention.
- **Per-style overrides: none.** The table ships empty — no style has a ruled override, and inventing per-style taste values is a ruling for Matt, not a builder default. Candidate styles for a downward override (e.g. a style that should stay closer to the RGB lerp) can be proposed through the constants process; each entry must be a canon style id with a value in `[0, 1.0]`, and the selfcheck pins that shape.
- **Reference-pair delta accepted as documented**: the shipped KM green is `#045f1f`, not the source reference `#3D933E` (delta −57, −52, −31). PG1 records the delta rather than tuning `pigmentKM` — retuning the KM basis is a separate, ruled decision.

## Not done (by design)

- No live wiring: `applyLean` and every other mix site are untouched; PG2 wires the proof site. Nothing about how the instrument renders today changes.
- No merge, no auto-merge armed — the coordinator verifies CI firsthand.
