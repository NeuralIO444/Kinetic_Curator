# Staging — teamLab TL1.3 (#2734): motion law speed and turn ceilings, from one table

Branch `agent2/2734-motion-ceilings`, in its own worktree, **stacked on `agent2/2733-motion-transitions`** (TL1.2,
PR #2855, head `a2fa038`, still in Matt's review). Publish happens after #2855 merges and this branch is rebased.
Epic #2717, slice #2718. Spec: `docs/design/teamlab-spec.md` §2 + §11 (the research update wins). This slice makes the
v1 speed and turn ceilings that TL1.1 tabled actually bind.

## Rulings this build follows (Matt, 2026-12-12, both on #2734)

- **One writer:** this PR owns `engine/particles.js` and `gl/liveResolve.mjs`.
- **`liveLoop.mjs`:** fenced, with one line around 1443–1445 unfenced for the renderer's kineme clock. **That line was
  not needed, and `liveLoop.mjs` is untouched** (0 lines). The renderer clock's rate comes from
  `applyKinemeRateAudio(...)` in unfenced `gl/kinemeRateAudio.mjs`, which only the loop calls, so the cap lives there.

## The values as built (TL1.1's v1 rows, not retuned)

| Row                  | v0 (today) | v1 (as built) | Where it binds                                                                             |
| -------------------- | ---------- | ------------- | ------------------------------------------------------------------------------------------ |
| `speed.cloud`        | 8.0        | 4.8           | `particles.js` velocity clamp (was `MAX_SPEED_CLOUD`)                                      |
| `speed.moth`         | 1.65       | 0.99          | `particles.js` velocity clamp (was `MAX_SPEED_MOTH`)                                       |
| `turn.degPerSec`     | 600        | 360           | `particles.js` turn cap (was `MAX_TURN_DEG_PER_SEC`)                                       |
| `speed.swarm`        | 8.0        | 4.8           | GPU swarm kernel `u_maxSpeed` (`gpuSwarmHost` cloud + organism params)                     |
| `speed.cultureSwarm` | 8.0        | 4.8           | CULTURE world JS step and its GPU mirror (`cultureSwarmParamsFor`)                         |
| `speed.kinemeRate`   | 4          | 2.4           | the resolver's driver clock, and the renderer's kineme clock (before the audio multiplier) |
| `speed.beastCrankHz` | 0.18       | 0.108         | the beast roam's crank rate (`LINKAGE_CRANK_HZ × drive`), capped in `creatureRig`          |
| `turn.beastTurnGain` | 0.5        | 0.3           | the beast roam's turn gain, same place                                                     |

## What binds where

- **`engine/particles.js`** (one writer):
  - The three constants (lines 129–131) are gone; the law's v0 rows are those numbers.
  - `update(..., dtSec, law = LAW_V0)` takes the frame's law. A caller that names none gets v0 (absent = v0).
  - The speed pick (line 1307) reads `law.speed.moth` / `law.speed.cloud`, which drives both the velocity clamp and
    the speed-to-colour read.
  - The turn cap (line 1957) reads `law.turn.degPerSec`.
  - The organism GPU-seam context carries `law`.
  - Diff: +10 / −7.
- **`gl/liveResolve.mjs`** (one writer):
  - The frame's law (`frameLaw`) is computed once at the top of `resolveLayers`: `input.motionLaw` when present, which
    is playback, otherwise the resolver's own law. TL1.2's transition block now reuses it.
  - It rides on the per-layer `ctx` into `system.update(..., ctx.dtSec, ctx.law)` (line 975) and into the GPU
    shadow's context.
  - The driver clock's kineme rate is `clampSpeed('kinemeRate', …, frameLaw)` (line 1080).
- **Out-of-fence consumers.** Each takes the law it is handed, and v0 leaves each exactly as it was:
  - **GPU swarm** (`gl/gpuSwarmHost.mjs`): `swarmCoreParams` / `organismCoreParams` set `maxSpeed` from the law's
    `speed.swarm`, which comes from the resolver's context or the particle step's own. With no law it's v0, today's
    8.0. The JS cloud cap and the kernel cap stay equal under both laws, so GPU/CPU parity holds.
  - **CULTURE swarm:**
    - `engine/cultureSwarm.mjs` gains `cultureSwarmParamsFor(law)`. Under v0 it returns the same frozen
      `CULTURE_SWARM_PARAMS` object.
    - `createCultureWorld({ motionLaw })` stamps the law only when it isn't v0.
    - `stepCultureWorld` and the GPU mirror (`cultureSwarmKernelParams`) both read it.
    - The live hook `useCultureWorld` births the dish under the live law.
    - It's off by default (the `cultureDish` gate) and isn't stepped by the resolver, so its law is the one it was
      born with.
  - **The beast:**
    - It's drawn from the scene contract and never replayed.
    - `engine/beastRoamLaw.mjs` (new) caps the roam option's `drive` (crank rate) and `turnGain`.
    - `creatureRig` applies it where the roam is consumed, under `expandCreatureInstances`' new `motionLaw` option.
      That option defaults to the live law; the scene contract passes `doc.motionLaw`, and the live loop's doc names
      none.
    - `beastRoam.js` stays **byte-identical**: `motionCore/rigSources.selfcheck` pins it, and `beastRig.js`, unedited.
  - **The renderer's kineme clock** (`gl/kinemeRateAudio.mjs`): `applyKinemeRateAudio(base, route, law = live)` caps
    the base KINEME RATE with the law before the audio multiplier, matching the driver clock.
- **The replay law (R9):** a take replays under its own stamped law, ceilings included, because the frame's law
  reaches every particle step. Playback on the live resolver names the take's law per frame (TL1.2's wiring), and
  verify builds its resolver under the take's stamp.

## Things the build found that Matt should know

1. **The v0 kineme-rate row is the dial's maximum, not today's effective maximum.** With an audio route the drawn
   kineme clock can run at dial × audio = up to 16 today. The law caps the **dial** (the base, before audio), so under
   v1 the dial tops out at 2.4 and audio still multiplies on top, up to 9.6.
2. **The v0 beast rows are the ruled default, not today's maximum.** `drive` ranges 0.25–2, so a `beastRoam` override
   could run the crank at up to 0.36 Hz today. Under v0, `lawRoamOpt` would cap such an override at 0.18 Hz.
   - This never shows on stage: the beast is drawn under the live law (v1), and no v0 beast is ever replayed.
   - The only v0 beast frames are the pinned goldens, which use the ruled tuning, so they're unchanged.
3. **The cap lands where the beast is posed, not in the scene contract.** Capping in the contract moved
   `creatureRepipe`'s pinned contract hash even with no beast on stage, so the cap now applies at consumption and the
   contract's bytes are unchanged.
   - `creatureRepipe`'s pre-re-pipe goldens (expansions and the contract hash) are law-v0 goldens, pinned to
     `motionLaw: 0`: "old goldens run at law v0".
4. **Walk-in-place is not capped.** With roaming switched off (`beastRoam: false`, the A/B switch), the beast's legs
   cycle at the linkage's own crank rate, outside the roam. That path is unchanged.

## Captures (`docs/captures-2734-motion-ceilings/`)

These are **frames of the live stage**: the built app in headless Chromium with software GL, each image the app's
presented frame, captured with the #2781 rig's machinery. They are not resolver renders and not canvas scrapes.

- **Before:** the TL1.2 build (`a2fa038`): the same live law, but today's (v0) ceilings.
- **After:** this branch.
- **The only difference between them is the ceilings.**

`README.md` there declares the sandbox limits and `capture.mjs` is the script. The committed images (3.2 MB) are:

- a contact sheet per case: frames 0, 4, 8, 30, 60 at 1/5 scale, top row before, bottom row after
- a **trail** per case and build: the mean of nine consecutive frames, so a mark's streak length reads as its speed

| Case                                                                        | Mean pixel change per frame, before → after | What to look at                                                                                                                  |
| --------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `swarm-fast`: swarm boids, 400 marks, controls at their fast end            | 10.983 → 14.959 (×1.362)                    | **The trails.** Before: long streaks in two tight flocks. After: visibly shorter streaks. (The number is confounded; see below.) |
| `moth-fast`: moth·hype, same controls, the pointer hovering (the attractor) | 25.298 → 20.832 (×0.823)                    | The number and the trails. The field is too dense to read speed off the sheet.                                                   |
| `kineme-rate`: fibonacci, KINEME RATE 4                                     | 3.633 → 2.85 (×0.784)                       | The drawn kineme clock at 2.4 instead of 4. The same ratio came out of two separate runs.                                        |

There were 0 page errors on any page.

**Honest limits.**

- **Pixel change per frame is a proxy, not a speed.** It also counts colour, alpha and wing animation the ceilings
  don't govern, and it saturates once a mark travels further than its own size in a frame.
- **The swarm number is unusable.** Its two runs disagreed: ×0.635 on the first capture and ×1.362 on this one. The
  swarm's state when the fixed-step still begins depends on wall-clock time before it, and in this run the v1 flock had
  spread over more of the stage (more pixels changing even at lower speed). **The trails are the evidence for the
  swarm**, and the exact measurements are `motionCeilings.selfcheck` B1/B2, which read the particle system's own
  velocities and rotations: cloud 8.000 → 4.800, moth 1.650 → 0.990, turn 10° → 6° per frame.
- **The moth case needs a pull.** Without one, moths cruise under 0.99 and the ceiling has nothing to bind, so the rig
  hovers the pointer at a fixed point (a performer's hover) before the settle.
- **Not captured:** the GPU swarm and the CULTURE dish (off by default) and the beast (needs a dealt beast tile).
  Each one's cap is proven in the suite (E1–E3).

## Verified (all on the branch tree, stacked on `a2fa038`)

- **New suite, `src/engine/motionCeilings.selfcheck.mjs`: 14/14, green on all 7 runs** (about 9 s a run, including
  the sweep). It measures on the particle system's own velocities and rotations, not appearances:
  - **A1–A3:** `particles.js` holds no ceiling literal and reads the law's rows; the resolver hands every step the
    frame's law and caps the kineme driver with it; `liveLoop.mjs` is untouched.
  - **B1:** a fast cloud tops out at exactly 8.000 under v0 and 4.800 under v1.
  - **B2:** a moth tops out at 1.650 / 0.990, and its turn step at 10° / 6° a frame (600 / 360 deg/s).
  - **B3:** `update()` with no law named is v0, bit for bit.
  - **C1:** a fast particle layout moves differently under v0 and v1, while a static layout is identical under both.
  - **C2:** under v1 the driver clock at KINEME RATE 4 is identical to 2.4; under v0 they differ.
  - **D1, the replay law both ways:** a fast session recorded under each law verifies under its own stamp and **fails**
    when relabelled with the other.
  - **D2:** the standing v4 fixtures still replay onto every checkpoint (v0).
  - **E1–E4:** the GPU kernel params, the CULTURE world (v0 = the same frozen params object; an explicit-v0 world
    hashes identically; a v1 world's bodies all stay within 4.8), the beast roam cap, and the renderer's kineme clock.
- **TL1.1's `motionLaw.selfcheck` updated: 14/14.** B1 pins the moved constants (the v0 rows are 8.0 / 1.65 / 600, and
  `particles.js` reads the rows); G1 pins the law's exact runtime readers.
- **Goldens pinned to law v0** ("old goldens run at law v0"):
  - `creatureRepipe` (the pre-re-pipe expansions and contract hash)
  - `creatureRig` (`BEAST_GOLDEN` through its `expandDirect` helper)
  - `beastRoam` (the S4 roam mechanics)

  **Proof of cause:** their unmodified `a2fa038` versions all pass with `LIVE_MOTION_LAW` flipped to 0, so the law is
  the only thing they caught. The v1 behaviour each one pinned is covered in `motionCeilings`.

- **`motionCore/rigSources.selfcheck`** pins `beastRig.js` and `beastRoam.js` unedited since the Motion Core adapter
  slice. It stays green: the roam law lives in a new module (`engine/beastRoamLaw.mjs`) and both files are
  byte-identical to main.
- **Neighbouring suites:** every suite touching the resolver, the particle field, the GPU / CULTURE swarm, the beast,
  the kineme clock, the scene contract, the law or the replay tools (225 suites) was run; 222 passed. The three
  failures were `rigSources` (fixed by moving the roam law out of `beastRoam.js`), `motionLaw` (updated) and
  `creatureRepipe` (pinned to v0, as above).
- `npm run lint`: **0 errors** (11 warnings, none in a touched file). `npm run format:check`: **clean**.
  `npm run build`: **green**.
- **Full selfcheck sweep** (continue-on-error loop over all 958 lines of `app/selfcheck.manifest`, `timeout 600` each,
  sequential): **952 PASS, 6 FAIL.**
  - Three were this slice's own and are fixed after the sweep, by test-file edits only; no code changed after the
    sweep began. All three are green now:
    - `creatureRig.selfcheck` and `beastRoam.selfcheck`: law-v0 goldens, pinned as above.
    - `motionLaw.selfcheck`: its importer list was missing `creatureRig.js`.
  - `src/gl/accumFreezeClear.selfcheck.mjs`: **passes alone** (10/10 groups). It failed inside a window where the
    kernel OOM-killed a process (the sandbox memory limit); environmental.
  - `src/fx/rollSafety.selfcheck.mjs`: **`page.evaluate: Target crashed`**, the headless browser's renderer dying under
    the sandbox memory limit, the same failure as on clean main `c52f472`. On main it crashed at line 215; here at
    line 244, a later point in the same suite before the renderer died.
  - `src/gl/stillBakeWait.selfcheck.mjs`: hits the 600 s timeout, as on clean main `c52f472`.

  The last two are on the sandbox-environmental list; CI is the arbiter for them.

- **Fences:**
  - `liveLoop.mjs`: **0 lines**.
  - `particles.js`: +10 / −7. `liveResolve.mjs`: the frame law, the `ctx` law, the update argument and the kineme cap.
  - `beastRoam.js` and `beastRig.js`: byte-identical.
  - No new record family or schema; `PERFORMANCE_VERSION` untouched.
  - The only new state is `motionLaw` on a non-v0 CULTURE world object, the same optional-stamp pattern as the take
    and project.

## If it were my call (opinion, for Matt's review; none of this is built)

- **KINEME RATE gets a dead zone between 2.4 and 4.** The dial still travels to 4, but under v1 everything past 2.4
  does nothing; the selfcheck proves rate 4 ≡ rate 2.4. A dial with dead travel reads as broken. If it were my call, the
  dial would **map** its full travel onto 0–2.4 rather than clip at 2.4. That changes a control's feel, so it's yours.
- **A hard ceiling becomes the look at the fast end.** With the swarm's controls at max, the whole flock sits pinned at
  the ceiling (mean speed 4.73 against a 4.8 cap), so it moves like a conveyor of identical speeds. A soft knee would
  keep variety while still never exceeding the cap: speeds above, say, 70% of the ceiling compress toward it instead of
  clipping. That fits "slow and organic" better than a wall.
- **The moth may lose its flutter.** 0.99 speed together with a 360 deg/s turn cap (6° a frame) is a big change for the
  fastest-reading creature on stage. I'd look at the moth rows first in review; 0.8× there may feel more like a moth.
- **Walk-in-place could take the cap too.** It's a one-line follow-up in `creatureRig` if you want the A/B switch to
  obey the law as well.
