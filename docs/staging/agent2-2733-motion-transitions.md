# Staging — teamLab TL1.2 (#2733): motion law transitions — SHUFFLE dissolves, MIX floor, squeeze floor

Branch `agent2/2733-motion-transitions`, in its own worktree, cut from fresh `origin/main` `3c4613f` (#2854, TL1.1
merged). Epic #2717, slice #2718. Spec: `docs/design/teamlab-spec.md` §2 + §11 (the research update wins where they
disagree). This slice **activates** the v1 motion law that TL1.1 tabled. It is feel work, built for Matt's review lane.

## Rulings this build follows (Matt, 2026-12-12, all on #2733)

- **One writer:** this slice owns `gl/liveResolve.mjs` for this PR. `particles.js` stays fenced.
- **Beat field:** `liveLoop.mjs` is unfenced for **one line**. The resolver input always carries
  `beatMs: 60000 / BPM`, recorded in takes as an ordinary input field. No schema change.
- **MIX floor:** under v1 the floor is a hard minimum of the stored value, and the resolver also enforces it at play.
- **Stored values:** the floor applies at play only. Nothing is rewritten on load.
- **BEAT glitch zone:** retired (R1). A fast BEAT gives the shortest legal dissolve, never a cut.

## The v1 values as built (provisional; not retuned)

`engine/motionLaw.mjs` is unchanged from TL1.1 except that **`LIVE_MOTION_LAW` is now 1** and the transition helpers
below were added. The rows this slice wires:

| Row                    | v0 (today)   | v1 (as built)    | Where it binds                                               |
| ---------------------- | ------------ | ---------------- | ------------------------------------------------------------ |
| `mixFloorBeats`        | 0            | 1                | resolver item morph; MIX setter; BEAT clock                  |
| `mixFloorSeconds`      | 0            | 0.75             | same: the floor is max(1 beat, 0.75 s)                       |
| `glitchCeilingSeconds` | 0.75         | 0 (zone retired) | BEAT clock (`setBeatBpm`)                                    |
| `squeeze.factor/floor` | 0.65 / 0.5   | 0.65 / 0.5       | resolver: the #951 literals now read from the law            |
| `squeezeFloorBeats`    | 0            | 1                | resolver: a mashed transition is never < 1 beat              |
| `ease`                 | smootherstep | smootherstep     | unchanged (the kernel `morphEase` the resolver already used) |

The speed/turn rows (TL1.3) and `relaxBeats` / `driftFloor` (TL1.4) are still read by nothing.

## What binds where

- **`engine/motionLaw.mjs`:** `LIVE_MOTION_LAW = 1`. New pure helpers, so the floor is one piece of arithmetic
  everywhere:
  - `beatSecondsOf(beatMs)`
  - `mixFloorSecondsFor(law, beatMs)` = max(mixFloorBeats × beat, mixFloorSeconds)
  - `lawMixSeconds(law, mix, beatMs)`
  - `lawSqueezedSeconds(law, mix, squeeze, beatMs)`
  - `lawBeatHardCut(law, seconds)`

  Under v0 each is today's arithmetic exactly (pinned bit for bit in check A1), so every v0 take replays
  byte-identical.

- **`gl/liveResolve.mjs`** (one writer, per the ruling): `createLiveResolver({ motionLaw })` defaults to the live law.
  Each frame's law is `input.motionLaw` when present (playback), otherwise the resolver's own.
  - The item-morph block reads `lawMixSeconds(...)` instead of `Math.max(0, mixSeconds)`, so under v1 MIX 0, a fast
    BEAT and a SHUFFLE all start a transition.
  - The squeeze reads `law.squeeze.*` (the #951 0.5 / 0.65 literals moved into the table) and the duration is
    `lawSqueezedSeconds(...)`.
  - Diff: +18 / −6.
- **`gl/liveLoop.mjs`:** exactly one line, `beatMs: s.beatBpm > 0 ? 60000 / s.beatBpm : null`, next to `mixSeconds`
  in the resolver input. Diff: +1 / −0.
- **SHUFFLE:** needs no code of its own. The seed has ridden the morph signature since #471, so a re-roll already
  dissolved whenever MIX > 0 and cut only at MIX 0. The v1 MIX floor removes the MIX 0 case.
  - On stage the seed re-roll is **NEW SEED** (`directors.new-seed` → `bumpSeed`).
  - The palette SHUFFLE (`topbar.palette-shuffle`) is a colour change, kept out of the signature by #622, and is not
    in this slice.
- **The store:**
  - `gl/paletteMix.mjs` gains `lawStoredMixSeconds(v, beatBpm, law)`: sanitize to 0–8 s, then floor.
  - Both `setPaletteMixSeconds` definitions use it; the palette-library slice's is the live one, since it spreads last
    in `state/store.js`.
  - `setBeatBpm` writes `lawBeatHardCut(...) ? 0 : lawStoredMixSeconds(2 beats)`, so the glitch zone is gone under v1.
- **The replay law (R9), both ways:**
  - `verifyPerformance` builds its resolver under the take's stamp: `resolverFactory({ motionLaw })`, absent = v0.
  - `playback.mjs` sets `motionLaw` on every played frame **and** every seek catch-up frame, so a take played back on
    the live (v1) resolver moves under its own law.
  - Two take writers needed the same treatment, and the suites caught both:
    1. **`retroCapture.mjs`** builds its own take header and never stamped the law. A v1 window would then verify
       under v0 and fail; the ring now stamps the live law.
    2. **`scripts/refreshFixtureCheckpoints.mjs`** re-recorded fixtures under the build's live law. It now
       re-records under the take's own stamp.
- **Contracts:**
  - `takeManifest.mjs` derives `motionLaw` against a law-v0 baseline, since the live law now stamps every default
    take but the key is still optional (every v0 take lacks it). Only its note text changed in
    `gl/take.manifest.json`.
  - Project files saved by this build carry `motionLaw: 1`. TL1.1 wired that already; it switched on with the live
    law.

## Things the build found that Matt should know

1. **There is no on-screen MIX-seconds slider.** Nothing in the UI emits `SET_PALETTE_MIX`; the only visible control
   of the transition length is BEAT.
   - Ruling 2 binds at the store setter, which the action and agent surfaces call. The law is not visible as a slider
     minimum because no slider exists, and adding one would be a new control, outside this slice's fence.
2. **`paletteMixSeconds` is session-only** (outside the project document by design), so no saved project carries a
   MIX 0. Ruling 3 holds trivially: nothing stored is rewritten, and the resolver floors at play.
3. **Layout and motion chips never met the floor.** They ride the voice-MIX road, a fixed 2-second blend
   (`openParamsMix`, `blendSeconds: 2`), so they dissolved under v0 too. The law's floor governs the `paletteMixSeconds`
   road: seed re-rolls, asset-set edits, mirror and symmetry, rolls.
4. **With BEAT driving MIX, the v1 one-beat squeeze floor can never bind.**
   - BEAT sets MIX = max(2 beats, 0.75 s), and the squeeze's own relative floor is ×0.5, so a mash already bottoms out
     at ≥ 1 beat.
   - The beat floor binds only when MIX is shorter than 2 beats: a value set through `SET_PALETTE_MIX`, or a voice MIX
     shorter than 2 beats.
   - The resolver proof (B3) and the squeeze capture use exactly that: MIX set to 0 at 120 BPM, where the floor gives
     0.75 s and the mash squeezes to max(0.375, one beat = 0.5 s).
5. **Five existing suites were law-v0 goldens and are now pinned to v0** (`createLiveResolver({ motionLaw: 0 })`, the
   spec's "old goldens run at law v0"):
   - `liveResolve.selfcheck`: six tests on a 0.5 s MIX timeline.
   - `figureBirths.selfcheck`: a tile dealt at MIX 0 now eases in over the floor, so its first standing frame moves.
   - `dishLifeControls`, `dishLifePatterns`, `dishLifeReseed`: a reseed during a seed change now seeds from the
     dissolving stage, not a fresh resolver's instant layout.

   Each was proven to fail **only** because of the law: with `LIVE_MOTION_LAW` flipped back to 0, all five passed
   unchanged. The v1 behaviour each one pinned is covered in `motionTransitions.selfcheck`.

## Captures (`docs/captures-2733-motion-transitions/`)

These are **frames of the live stage**: the built app in headless Chromium with software GL, each image the app's
presented frame read through its own presented-frame path, using the #2781 capture rig's machinery. They are not
resolver renders and not canvas scrapes.

- **Before:** `main` at `c52f472`, the commit this branch sits on (live law 0).
- **After:** this branch (live law 1).
- Both builds ran the same scripted, fixed-step session (`capture.mjs` in the folder; `README.md` explains every image).
- They are stills, not video, so they show _what_ is presented frame by frame, not the 60 fps feel on a real GPU.

The mean per-channel change between consecutive grabs (0–255; one large jump = a cut, spread over several grabs = a
dissolve):

| Case                                                        | Before (v0, MIX as stored)                                | After (v1, MIX as stored)                                                            |
| ----------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| SHUFFLE: NEW SEED at BEAT 300                               | MIX 0 → **18.6 at frame 1**, then ~2 (a cut)              | MIX 0.75 → 3.5, 1.9, 3.1, **15.5, 13.5**, 3.2 (a dissolve)                           |
| MIX at the floor: MIRROR x at BEAT 300                      | MIX 0 → **15.7 in one step** (grabs 1→6), then ~3         | MIX 0.75 → 1.5, 1.7, **12.3, 12.4**, 4.4 (a dissolve)                                |
| Squeeze: 4× NEW SEED, 6 frames apart, 120 BPM, MIX set to 0 | **24.1, 25.4, 22.2, 21.7**: four cuts, four layouts flash | 4.3, 2.7, 2.6, 2.0, 7.1, **21.5**, 5.4: one squeezed transition, floored at one beat |

There were 0 page errors on either build. The folder is 4.4 MB: three contact sheets (all grabbed frames, top row v0,
bottom row v1) and six half-scale mid-transition stills. The full-resolution frames' sha256 hashes are in
`capture.json`.

One honest limit: in the squeeze case MIX is set to 0 through `setPaletteMixSeconds`, the store setter the
`SET_PALETTE_MIX` action calls. No on-screen control sets MIX directly (finding 1), and from BEAT alone the beat floor
cannot bind (finding 4).

## Verified (all on the branch tree)

- **New suite, `src/gl/motionTransitions.selfcheck.mjs`: 14/14, green on all 10 runs** across the pre- and post-rebase
  trees (about 1 s a run). It runs one scripted session through a v0 and a v1 resolver side by side, and measures every
  landing to the frame:
  - **A1:** under v0 the arithmetic is today's, bit for bit, over a sweep of values. **A2:** the v1 floors.
  - **B1:** a chip click at MIX 0. v0 cuts on the click frame; v1 holds the old stage, then dissolves for the floor's
    0.75 s at 120 BPM and lands on the law's frame.
  - **B2:** a SHUFFLE (seed) at MIX 0, the same.
  - **B3:** four presses at MIX 1 s, 60 BPM. v0 lands 0.5 s after the last press (today's ×0.5); v1 lands **one beat
    (1 s)** after it.
  - **C1, the replay law both ways:** the same inputs are recorded under v0 and under v1. Each take verifies under its
    own stamp, and each **fails** when relabelled with the other (the v0 take relabelled v1 parts at the first
    checkpoint after the click). **The stamp, not the build, decides.**
  - **C2:** playback of both takes on the live (v1) resolver reaches every checkpoint under each take's own law.
  - **C3:** a seek's catch-up frames carry the law.
  - **C4:** the retro ring stamps the law and its take verifies.
  - **C5:** the fixture refresher reproduces both takes.
  - **D1/D2:** the real store. BEAT 30…300 never writes 0 (160 / 200 / 300 BPM give 0.75 s); the MIX setter floors at
    max(1 beat, 0.75 s) and leaves values above the floor alone.
  - **E1:** the loop's one line is pinned.
- **`motionLaw.selfcheck` (TL1.1's suite) updated to TL1.2's state: 14/14.**
  - E1: the live law is 1. D2: the default stamp is `{ motionLaw: 1 }`. F1: projects stamp the live law. G1: the
    exact runtime readers. B2: the squeeze now reads the law's rows.
  - The standing v4 fixtures are re-recorded under their own law (v0) and land on their committed checkpoints (E2/E3).
- **Neighbouring suites:** every suite touching the resolver, MIX, BEAT, playback, the take/project formats or the
  replay tools (179 suites) was run before the fixes.
  - Four failures were real gaps or bookkeeping, and are fixed: the retro ring's missing stamp, the fixture refresher
    re-recording under the wrong law, the take-manifest note and baseline, and TL1.1's own suite.
  - Five were law-v0 goldens, pinned to v0 (finding 5). Each was proven to fail only because of the law by flipping
    `LIVE_MOTION_LAW` back to 0, which made all five pass unchanged.
- `npm run lint`: **0 errors** (11 warnings, none in a touched file; `eslint` on every touched file is clean).
- `npm run format:check`: **clean**. `npm run build`: **green**.
- **Full selfcheck sweep** on the rebased tree (continue-on-error loop over all 957 lines of `app/selfcheck.manifest`,
  `timeout 600` each, sequential): **955 PASS, 2 FAIL. Both failures are base-identical on clean main `c52f472` in this
  sandbox:**
  - `src/fx/rollSafety.selfcheck.mjs`: `page.evaluate: Target crashed` at line 215 on both trees. The headless
    browser's renderer dies under the sandbox memory limit (the kernel OOM-killed a worker during both runs).
  - `src/gl/stillBakeWait.selfcheck.mjs`: hits the 600 s timeout on both trees.

  Both are on the sandbox-environmental list the #2852 coordinator recorded. CI is the arbiter for them.

- `liveLoop.mjs` diff: **+1 / −0**, exactly the ruled line. `particles.js`: untouched. No new record family or schema;
  `PERFORMANCE_VERSION` untouched. The only new input field is `beatMs`, plus the playback-only per-frame `motionLaw`,
  which is never recorded (recording is refused while a take plays).
- **Rebase:** the branch was cut from `3c4613f` and moved onto `c52f472` (#2852 merged mid-build, touching
  `layoutSlice.js`). The only conflict was the generated selfcheck-system manifest, resolved the house way (take main's,
  regenerate). Every check above ran on the rebased tree, and the captures were re-taken on it.

## If it were my call (opinion, for Matt's review; none of this is built)

- **The 0.75 s seconds floor dominates from 80 BPM up.** At 120 BPM, 1 beat is 0.5 s, so the floor is 0.75 s rather
  than a beat, and the "1 beat" row only shows below 80 BPM. If you want the floor to feel tied to the tempo, a
  smaller seconds term (0.5 s) would let the beat lead at ordinary tempos. As built it reads as a steady minimum,
  which suits "always slow and organic".
- **`squeezeFloorBeats` = 1 is redundant while BEAT drives MIX** (finding 4). I would keep it as the guard for agent-
  and voice-set MIX, but it won't be felt from the top bar.
- **Make the floor visible.** Today the law has no surface: BEAT is the only visible tempo, and its readout doesn't
  say that 300 BPM now means 0.75 s transitions. A one-line note under the BEAT control would make it legible. That's
  a new surface, though, so it's your call.
