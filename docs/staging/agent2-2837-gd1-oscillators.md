# agent2/2837-gd1-oscillators — GARDEN GD1: oscillators on stage (#2837)

**Grant.** Matt, 2026-12-20: the GD1–GD3 resolver hooks are granted per slice; merge if clean. Stacked on BC2c (#2814: GD1 counts clock law v1's `motionBeats`).

**Rulings.**

- Spec G1–G28 (2026-12-11).
- Matt, 2026-12-21:
  - one garden law per family: GD1 = `garden: 1`;
  - goldens re-pinned in the PR;
  - type at half amplitude;
  - the mark's style pool deals and its cast role scales (lead 1, supporting 0.75, ground 0.5);
  - DAVIS deals a seeded note value (½×, 1× or 2× the Canon period) and amplitude (0.6–1.0) per 16-beat phrase;
  - GD1 is oscillators only: multipliers and couplings land in GD5 / GD7.

**One-writer lines.** `gl/liveResolve.mjs` only:

- three imports (the garden law, `applyGarden`, `assetStyle`);
- the resolver's `garden = LIVE_GARDEN_LAW` option and its check;
- per resolve: `frameGarden` (a played frame's own, else the resolver's), `gardenBeats` (the v1 record's `motionBeats`) and `gardenSecPerBeat`;
- one block after the item filter. It runs `applyGarden` on the layer's placed items, before constructs expand (G25), and not in a swarm (physics, C7).

`liveLoop.mjs` and `particles.js` are untouched.

**Change.**

- **New `engine/gardenOscillate.mjs` (pure)**
  - **Waves (G13):** sine, triangle, square and saw. Square and saw edges ease over the record's `edgeBeats`, and every wave is 0 at phase 0.
  - **DAVIS's deal:** seeded on the registered `garden` channel, so it is deterministic.
  - **The pose:** the style pool's Canon oscillator, the role / type amplitude and the record's phase spread (centre distance or index).
    - At each phrase boundary the new deal crossfades in over one beat, so a deal never jumps.
    - The oscillation fades in over the first bar from motion time 0 (the anchor law), so the first frame is the placed picture.
  - **The speed cap (G3):** the peak speed stays under GARDEN's own class in the motion law (Matt, 2026-12-21): `speed.garden` and `turn.gardenDegPerSec`.
    - **Found by the selfcheck:** it uses each wave's peak slope. An eased square edge moves far faster than a sine of the same amplitude, so a sine-based cap let swiss and pixel exceed the ceiling.
  - **`applyGarden(items, …)`:** moves the whole wearer (x, y, rotation, scale, alpha), copies only what it moves, and returns the same array when nothing moves.
  - **Motion Core source `garden:oscillate`** (family `driver`, time base `bars`, cost tier `engine/garden-oscillate`).
- **`engine/motionLaw.mjs`:** a `garden` speed class and a `turn.gardenDegPerSec` row in both law tables (Matt, 2026-12-21). `motionLaw.selfcheck` pins the v0 baseline.
- **`engine/garden.js`:** `GARDEN_LAW_VERSION 1` and `LIVE_GARDEN_LAW 1`. The door accepts a stamped law up to the live one.
- **The take**
  - The recorder stamps `garden: 1`, and an off take carries no key.
  - `verifyPerformance` builds its resolver under the take's garden.
  - Playback names the take's garden on every played frame (and its catch-up frames).
  - `takeManifest` lists the `garden` header key.
- **Projects carry nothing** (G9, G27): GARDEN is on for every project.

**What you will see.**

- Every default stage now moves. Each Canon style's pool ripples out from the centre on its own wave: swiss and pixel tick square, japanese and engraved breathe on long sines, op swells, memphis and marks bounce.
- The deal changes every 16 beats.
- Leads move most, the ground least, and poem marks at half.
- It fades in over the first bar after a start or a restart.

**Proof.** `engine/gardenOscillate.selfcheck.mjs` (8 checks):

- A: waves (0 at 0, bounded, periodic, no cliffs).
- B: the deal.
- C: the pose (rest at 0, the fade-in, no jump across 5 phrases at 120 samples a beat for every style).
- D: role and type amplitude.
- E: the speed cap at any tempo and step, plus each stated peak slope bounding the real one.
- F: the stage function.
- G: through the resolver. Garden 1 moves the marks; garden 0, an off frame and a v0 clock leave them exactly in place. The Motion Core source is registered.
- H: the wiring (before constructs; take, verify and playback).

`engine/garden.selfcheck` F now pins the live law, and `takeManifest.selfcheck` adds the stamp. Locally, 381 / 381 related suites pass (every suite reading liveResolve, the garden, Motion Core, performanceFile, playback, takeManifest, projectDocument, recipes and Canon). `liveLoop.dishFluid` timed out once under load and passes alone in 83 s. Lint and prettier are clean.

**Goldens.** The placement goldens (`goldenPlacement`, `allEraGolden`) are untouched, because the garden runs after placement. Per Matt's ruling (2026-12-21), any pixel captures the browser shards pin to a default stage are re-pinned from this PR's CI artifacts, listed below with before / after.

**Choices for Matt.**

1. **GARDEN's speed class.** v1: `speed.garden` 14.4 px/frame (≈ 864 px/s) and `turn.gardenDegPerSec` 720 °/s. The v0 baseline rows are 3× cloud and 2× the particle turn, which no v0 mover reads; the law's v1 ≤ 0.6× v0 rule holds. Raise either if the fast square styles still read small.
2. **The fade-in:** one bar from motion time 0.
3. **The deal crossfade:** one beat.
4. **Hue is not moved yet.** Motion Core's pose has no colour channel, so a record's `hue` target (no Canon record uses one) waits for a colour slice.

**Next.** GD2 (#2838), follow: the leader path, lag and home spring, as `garden: 2`.
