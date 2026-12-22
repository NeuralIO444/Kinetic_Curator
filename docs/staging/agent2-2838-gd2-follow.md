# agent2/2838-gd2-follow — GARDEN GD2: follow (#2838)

**Grant.** Matt, 2026-12-20: the GD1–GD3 resolver hooks are granted per slice; merge if clean. Stacked on GD1 (#2837).

**Rulings.**

- Spec G14 (follow targets: the pool's leader, wandering on a slow path, and each mark's own home) and G15 (analytic, on the beat).
- Matt, 2026-12-21:
  - one garden law per family, so this is `garden: 2` and a GD1 take replays oscillators only;
  - the leader completes its path once per 4 bars (16 motion beats);
  - marks lag 0.5–1.5 beats behind;
  - the home spring follows the Canon follow record.

**One-writer lines.** `gl/liveResolve.mjs` only, one line: `applyGarden` gets `gardenLaw: frameGarden` (the frame's garden law: a played take's own, else the resolver's).

**Change.**

- **New `engine/gardenFollow.mjs` (pure)**
  - **The leader's paths:** `wander` (three seeded harmonics per axis, seeded per pool), `orbit` and `lissajous`. Each starts home at u = 0 and loops exactly once per `FOLLOW_LOOP_BEATS` (16).
  - **`followDelta`:** the leader rides its path in full. A follower copies it `lag` beats late (0.5 beats near the leader, 1.5 at the stage's far side) and by `1 − homeSpring`, and stands home until its lag has passed, so it never jumps.
  - **The speed cap:** follow moves are translation only, and their peak speed is capped by the motion law's GARDEN class. Each path's peak slope is sampled once and cached.
- **`engine/gardenOscillate.mjs`**
  - **`familyFor`:** DAVIS's family deal. Law 1 is always the oscillator; law 2 deals oscillate or follow per style pool per phrase, seeded on the `garden` channel.
  - **`gardenMarkPose`:** the phrase's family, with GD1's one-beat crossfade at every phrase boundary, so a family change never jumps, and GD1's fade-in. Under law 1 it is exactly `gardenOscillatePose`.
  - **`applyGarden`** takes `gardenLaw` (absent = 1, so it is GD1 byte for byte). Under law 2 it picks each style pool's leader: the cast lead, else the first mark by key.
- **`engine/garden.js`:** `GARDEN_LAW_VERSION 2`, `LIVE_GARDEN_LAW 2`. A take recorded now names `garden: 2`; GD1 takes (`garden: 1`) still replay under law 1.

**What you will see.**

- In some phrases a style pool stops oscillating and instead follows its leader: the lead (or first) mark drifts on a slow loop and the rest of the pool trails it, the far marks later and less.
- Which pools follow changes every 16 beats, crossfading over a beat.

**Proof.** `engine/gardenFollow.selfcheck.mjs` (8 checks):

- A: paths (home at 0, one loop per 16 beats, bounded, seeded).
- B: the leader leads; followers copy late and less, from home.
- C: the GARDEN speed cap at 4 tempos for every style.
- D: the family deal (law 1 is oscillators only; law 2 deals both, seeded).
- E: no jump under law 2 across 8 phrases at 120 samples a beat, for every style.
- F: the stage (leader choice; law 1 = GD1; law 2 differs).
- G: through the resolver (garden 2 differs from garden 1 in a follow phrase).
- H: the wiring.

`engine/garden.selfcheck` F pins law 2 live, with law 1 still replayable. GD1's `gardenOscillate.selfcheck` passes unchanged.

Locally, 197 / 197 related suites pass (`liveLoop.dishFluid` timed out once under load and passes alone). Lint and prettier are clean.

**Choices for Matt.**

1. **`FOLLOW_REACH`:** the leader's reach is 0.06 of the stage's shorter side, before the role and deal amplitudes and the speed cap.
2. **The family deal is 50 / 50** between oscillate and follow per pool per phrase.
3. **Follow is translation only.** The oscillator's turn and scale do not run during a follow phrase.

**Next.** GD3 (#2839): layout morphs as `garden: 3` (at most one per 4 phrases, home by the phrase's end, G10–G12).
