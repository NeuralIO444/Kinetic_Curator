# Known limitations & open bugs (0.9.x)

Living list of intentional limits and residual issues. Prefer filing GitHub issues for regressions.

## Intentional / by design

| Topic | Notes |
|-------|--------|
| **Seed ≠ bit-identical still** | Quality caps change placement count and PRNG consumption. Use **project JSON** for reproducibility. |
| **ACCUM live buffer size** | Live buffer is **1000×700**. In-app high-res export still upscales that snapshot. **True-res trails:** `studio.py render --accum --steps N --res 4`. |
| **ACCUM vs BATCH** | Batch walks seeds through the GPU stills path (`studio.py batch`); disabled while ACCUM is on — trails would bleed across seeds. |
| **Gloss LOD** | Second `<use>` skipped under PERF or when node count > 280. |
| **Batch downloads** | Browser must allow multiple downloads; max **48** editions per run. |
| **Audio / LFO / Evolve** | Live-only; not encoded in deterministic stills or project still fidelity. |
| **WETNESS** | Stills carry the field by warm-up (#1815): the export rehearses the wet-frame service for a fixed K=90 steps over the project's instances and renders with the field that builds — deterministic from (seed, instances, K), readout "wet: warm-up K=90". Not a gesture-history replay; WETNESS = 0 exports unchanged. SVG fallback: mask absent → static blend (signed divergence, parity corpus). |
| **Quality caps are per layer** | Each layer clamps against the quality preset independently, so N layers can draw N x `maxCount`. Deliberate: `usePerformanceGovernor` already steps quality down on FPS drop, and a shared budget would thin every layer as you add more. Decided in #93. |
| **Evolve targets the active layer** | Evolve/morph act on whichever layer is selected, not the whole stack. The TARGET chips (seed/layout/palette/all) choose *what* jumps; the jump still writes the selected layer's state. |
| **Life audio is global, breath is layered** | Audio ballistics (`scaleMul`/`alphaBoost`/glow) are computed once per frame in the GL loop from the canvas meters plus the active layer's mod amounts, then applied to every layer. Breath is per-agent since spine C — phase from `seedOffset`, amplitude from each layer's own `breath` param × the agent's energy — and ambient drift (jitter/displacement/noiseSpeed) has been per-layer since #425. |
| **FX filters excluded from determinism** | `feTurbulence` differs between browsers (live canvas) and the GPU noise differs again (finals) — the exact grain/displace/tear pattern varies subtly across renderers. Effect structure (kinds, order, params) is deterministic and round-trips exactly. See `docs/FX_LAYERS.md`. |
| **FX filter region is the viewport** | Displacement pushing pixels outside the canvas is clipped. Unbounded filter regions are a silent frame-rate killer, so this is a clamp, not a tier. |

## Residual / watch

| Topic | Notes |
|-------|--------|
| **package-lock + Playwright** | CI uses `npm install` so `@playwright/test` can resolve without a fully regenerated lock after 0.8. Prefer regenerating lock when convenient. |
| **First-run overlay** | Smoke tests set `kc:first-run-seen`; real users see Play Me once. |
| **WEBM + ACCUM** | In-app REC/CAPTURE records the **live GL canvas** via `captureStream` — ACCUM trails included, what plays is what exports (e2e `accum-recording.spec` asserts the trail differential). The old SVG-sampling caveat is retired; `--accum` stills stay the trail-honest stills (#90). |
| **Machine-scoped selfcheck failures (#422)** | On at least one machine `gl/accum` (stipple gate Δ0.012) and `gl/debug` (gpuTimer/tapPoints `INVALID_ENUM`) fail and halt the `&&` chain in `npm run selfcheck`. All 77 other suites pass (full-disk sweep 2026-09-22). ~~Open.~~ **Closed — issue #422 closed; verified 2026-10-03.** |
| **Legacy folder stubs** | Empty or residual paths may remain on disk history; active app is **`app/`** only. |
| **Offline swarm needs a bake** | `studio/` replays swarm deterministically (#63). The live canvas keeps its RAF loop for pointer response, so the two agree only for the same seed and step count. |
| **`plus-lighter` in finals** | The GL backend maps `plus-lighter` → `screen` and records the substitution in the sidecar (#96). The old resvg path (which couldn't do it at all) is retired. |

## Closed in the 2026-10-13 sweep

| Item | Resolution |
|------|-----------|
| **Worker path lacks resolver inputs** (17 live inputs never reached `renderWorker.js`) | **Retired** (#1447). The opt-in OffscreenCanvas path (`renderWorker.js`, `workerLiveLoop.js`) is removed; KC-1 runs on the single in-thread loop. The kernel worker (iPad probe) is separate and stays. |
| **Noto icon module unwired and not valid JS** | **Deleted** (#1448). Icons stay Matt-only (#346). |
| **Unreferenced modules** | **Partial** (#1448). Deleted `AssetSpriteSheet.jsx` and `TemplateEffectControls.mjs`. Kept `gl/shapeDither.mjs`, `data/firstLight.js`, `data/cellKinemes.js` for future wiring. |
| **Rust advisory scanning** | **Added** (advisory-audit CI job): `npm audit --omit=dev` and `cargo audit` on the Rust crates. Informational, not a required check. |
| **Four moths can overlap at count 4** | **Accepted as intentional.** No code change. |

## Closed in the 2026-11-04 sweep

| Item | Resolution |
|------|------------|
| **ACCUM never engaged** | `liveLoop` `tick()` read `trailSteerLive` off the frame — a build-local variable out of scope — and threw on every accum frame since PR #1878. Accumulation silently never ran. Fixed with a scope guard (#1914, PR #1915). |
| **Band-pair closer (#1635)** | Closed on session evidence: Relax kept at 0.28, Tighten retuned 0.72 → 0.52 (PR #1934). |

## Closed in the 2026-11-11 sweep

| Item | Resolution |
|------|------------|
| **Desktop recording produces no `.kcperf` file (#1938)** | **Closed** — issue closed 2026-11-05. |
| **kineticSweep selfcheck flake (#1822)** | **Closed** — issue closed 2026-11-10. |
| **DEV panel graph reaches @resvg (#2081)** | A Node-only chain (`censusReport` → `@resvg/resvg-js`) was dragged into the DEV panel's module graph by an eager import and broke release builds. Fixed by moving the gate into the light core (PR #2082); the panel graph pin walks 640 modules with no Node-only chain reachable. |
| **ACCUM sticks across Looks (#2102)** | A look that declares no accum kept the previous look's trails. Fixed — ACCUM resets on a new Look (PR #2121). |
| **Trio / Director batch (2026-11-11)** | Intensity latch's reset held closed (#2090); beat confidence never expired (#2091); a clock restart stranded the held proposal, phrase ledger and cooldown (#2093); one take-recorder throw nulled the conduct tap (#2096); `SET_LAYOUT_PARAMS` coalesced by type only (#2097); older wireEventBus handlers destructured undefended payloads (#2098); eventBus `once()` dropped the meta envelope and could not be cancelled (#2101); kc-neighbor `build_grid` had no cell cap — one outlier source could overflow the wasm instance (#2099). All fixed and merged 2026-11-11. |

## Closed in the 2026-12-01 sweep

| Item | Resolution |
|------|------------|
| **Embeddings cache evicts its own keeps (#2086)** | **Fixed** — export guarantees keeps: cache-evicted keeps re-embed before writing (PR #2164). Issue closed. |
| **e2e `topbar-expand` "KIN cools by gliding"** | Made robust to runner load (PR #2231: the spec runs on a paused clock), and specs that don't drive the stage now share one boot helper that pauses it (#2627; PR #2637). The paused-stage cost it exposed is tracked separately below (#2638, #2645). |

## Open

| Item | Status |
|------|--------|
| **A paused stage costs more than a live one (#2638)** | APPLY and a CURATOR roll block the main thread for seconds on a paused stage. Fix in flight (PR #2644: a paused stage presents one still per change and skips no-op rebakes). |
| **Paused boot still is one expensive frame (#2645)** | A paused still of the boot population costs a full frame's work, so the roll-flash specs can't move to the paused boot yet. Open. |
| **e2e `wetlab-construct` hang (#2591)** | The spec hangs after reload on a crawling stage (self-hosted runner). Open; standing suspect alongside the pausedRecallPresent history. |
| **Dev-dependency advisories** (`@babel/core`, `browserslist`, `nanoid`, ...) | Low. `npm audit fix` when convenient; not applied to avoid lockfile churn. `npm audit --omit=dev` is clean. |
| **Deferred seam** (`panels/pipeline/syphonDeferred.js`) | Intentional; waits on #608. (`midi/learnDeferred.mjs` was un-deferred into `midi/learn.mjs` by the #617 learn build; #617 itself was deferred by Matt 2026-10-21 — hardware acceptance and the iPad BLE-MIDI ruling wait on his FM-1 arrival-day session.) |

## Fixed in 0.8.0 (reference)

- Pure `buildPlacements` shared live/final (#32)
- RENDER FINAL + UNCAPPED (#24)
- Project JSON + autosave (#33)
- Weight / category mix (#34)
- Setlist + morph-to-favorite (#35)
- Stable keys, symbol budget, gloss LOD (#36)
- Batch edition (#29)
- Accumulation trails (#28)
- CI selfcheck + golden hash + Playwright smoke (#37)
- Legacy UI/sketch/handoff cleanup (#38)

## Fixed in 0.9.x (reference)

- Multi-layer compositing, CI green + never-run e2e, dead mouse attractor (#89)
- Kernel K3 scalar fields (#62), K4 particle bake (#63), K5 colour channel (#64)
- Colour: paletteShift in UI (#54), project round-trip (#53), user library (#55), harmony (#56)
- Studio tier: render farm (#74), Curator (#75), geometry blend (#76), gated generation (#77)
- Overlay ingest + media manager (#113 / #123)
- Offline ACCUM at target resolution (#90)
- Spine A–G landed and reviewed (#387–#392); FX layer 4-cap (#341 / PR #412); tape lane (#342 / PR #383)
- Review sweep: dead `useCanvasLife` path (#418 / PR #429), plan-once itemMorph (#419 / PR #430), `hexToRgb` memo (#420 / PR #433), life-clock rollback on rejected frames (#421 / PR #434)
- Chip-stutter pair: continuous life-drift phase (#431 / PR #435), integrated warp phase (#432 / PR #436)
- Unwired selfcheck suites now in manifest: `evalContext`, `itemMorph`, `feedLive` (#438)

*Last updated: 2026-12-01 — maintenance sweep.*