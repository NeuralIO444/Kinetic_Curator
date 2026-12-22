# agent2/2841-gd5-couplings — GARDEN GD5: world couplings (#2841)

**State.** Pure and **not wired**: nothing on stage changes until the hook below is granted. Stacked on GD1
(`agent2/2837-gd1-oscillators`, 6b0ff38).

## Rulings

- Spec G5 (lifecycle scales, waves set phase, flow carries), G16 (a wake pushes only other pools), G17 (water read
  one frame behind), G3 (the motion law caps the sum). The QUEEN owns the water's strength.
- WEAVE W9 / CLAUDE task: one centre front. It is `engine/wave.mjs` (stage centre, hop rank under motion law v1),
  which the WASH ripple and the STATE choreography already use. WEAVE WV0's `depthKey.wavefront` is a different thing
  (distance from the list's centroid, for sleight's morph) and is not used here.

## Change

- **New `engine/gardenCouplings.mjs` (pure).** `gardenCouplingFrame(state, …)` returns what `applyGarden` takes as
  `couplings`, or null (= GD1) when no input is present and nothing is still settling.
  - Waves: a passed wave adds its arrival time to the pool's phase spread, crossfaded over 1 beat. Ranks are held per wave.
  - Water: a carry eases toward the flow at the mark (own wake masked), bounded, and eases home without water.
  - Lifecycle: grow / regrow = progress, live = 1, wither / scatter = 1 − progress, rest = 0; the factor slews over
    1 beat. `amp` takes season / damp / swell / relax in spec order.
  - Speed: while coupled, the summed position offset moves at most `speed.garden` per 60 fps frame.
  - State is plain JSON, with snapshot and restore.
- `engine/gardenOscillate.mjs`: two small lines of seam (`shiftBeats`, `couplings`).
- `gl/vortex.mjs`: marks may carry a `wakeTag`; vortons keep it; each tagged pool's own velocity is solved beside the
  field (`sampleCarry` subtracts it). Untagged sessions are unchanged, and tags never change the field.
- `engine/lifecycleStage.mjs`: `stateOf(id)`, read-only.

## Wired (2026-12-21)

- **Law.** `garden: 5`, by landing order (GD4 = 4). `COUPLE_GARDEN_LAW` is 5, and `GARDEN_LAW_VERSION` and `LIVE_GARDEN_LAW` are 5. GD1–GD4 takes replay without couplings.
- **Centre waves and lifecycle are wired in `gl/liveResolve.mjs`.** The imports, the coupling state and wave list, `gardenCouplingFrame` before `applyGarden` (passed as `couplings`), `pushGardenWave` where a STATE wave starts, plus reset, snapshot (an optional `gardenCouple` key) and restore.
- **Water carry is not wired (`water: null`).** The vortex field isn't on the recorded input and `verifyPerformance` has no loop, so a take with water carry would not replay. It waits until the field is recorded, and so do its `liveLoop.mjs` lines.
- **The couplings wrap whichever pose a mark runs** (`pose(it, style, t, args, poseFn)`), so follow phrases, morphs and the QUEEN's swell are re-phased and lifecycle-scaled too. `gardenMarkPose` takes the same `shiftBeats`.
- **Proof.** `gardenCouplings.selfcheck` adds a resolver check: law 5 couples and law 4 does not; a steady stage (every mark live, no wave) is law 4 byte for byte; no water is fed.

## Hook as designed (agent's original, kept for reference)

Line numbers are at GD1 6b0ff38. **Decide the stamp first** (Choice 1): `COUPLE` below is that law number.

### `gl/liveResolve.mjs`

1. Imports (~183):
   ```js
   import {
     gardenCouplingFrame,
     gardenWaterFrom,
     pushGardenWave,
     createGardenCouplingState,
     snapshotGardenCouplings,
     restoreGardenCouplings,
   } from "../engine/gardenCouplings.mjs";
   ```
2. Beside `setLiveWetSampler` (~563):
   ```js
   let liveGardenWater = null;
   export function setLiveGardenWater(fn) {
     liveGardenWater = typeof fn === "function" ? fn : null;
   }
   ```
3. Resolver state, beside `lifecycleStage` (~606):
   ```js
   let gardenCoupling = createGardenCouplingState();
   let gardenWaves = [];
   ```
4. Per resolve, after `gardenSecPerBeat` (~1106):
   ```js
   const coupled = gardenBeats !== null && frameGarden >= COUPLE;
   const gw = coupled && liveGardenWater ? liveGardenWater() : null;
   const gardenWater = gw
     ? gardenWaterFrom(gw.field, { gain: gw.gain, strength: 1 })
     : null; // strength: the QUEEN's
   ```
5. GARDEN block (~1946), before `applyGarden`, and pass `couplings` in its options:
   ```js
   const couplings = coupled
     ? gardenCouplingFrame(gardenCoupling, {
         t: gardenBeats,
         layerId: layer.id,
         items,
         W,
         H,
         law: frameLaw,
         secPerBeat: gardenSecPerBeat,
         waves: gardenWaves,
         water: gardenWater,
         lifecycle: lifecycleOn ? lifecycleStage.stateOf : null,
       })
     : null;
   ```
   `lifecycleStage.begin` (~1411) has already run for the frame. Lifecycle records come from the last `apply`.
6. Wave source, after `morphState.set(e.id, …)` (~2264–2293):
   ```js
   if (coupled && input.stateWave === true && gardenSecPerBeat > 0)
     gardenWaves = pushGardenWave(
       gardenWaves,
       gardenBeats,
       (morphState.get(e.id).dur * law.wash.wave) / gardenSecPerBeat,
     );
   ```
7. Reset (~2724): `gardenCoupling = createGardenCouplingState(); gardenWaves = [];`
8. Snapshot (~2756 / ~2795):
   ```js
   const gardenSnap = snapshotGardenCouplings(gardenCoupling);
   // in the object:
   ...(gardenSnap || gardenWaves.length ? { garden: { state: gardenSnap, waves: gardenWaves } } : {}),
   ```
9. Restore (~2909):
   ```js
   gardenCoupling = restoreGardenCouplings(snap.garden?.state);
   gardenWaves = Array.isArray(snap.garden?.waves)
     ? snap.garden.waves.slice()
     : [];
   ```

### `gl/liveLoop.mjs`

1. Imports: `setLiveGardenWater`, `gardenWakeTag`, `assetStyle`.
2. Beside `setLiveWetSampler(…)` (~503), and `setLiveGardenWater(null)` at teardown:
   ```js
   let gardenWet = null; // the last served frame's live water
   setLiveGardenWater(() =>
     gardenWet ? { field: wetFrame.field(), gain: gardenWet } : null,
   );
   ```
3. Before `wetFrame.frame` (~1680), tag the wakes (`byId`: the frame's asset pool by id, as `getPool` builds it):
   ```js
   for (const inst of contract.instances)
     inst.wakeTag = gardenWakeTag(
       assetStyle(byId.get(inst.asset.replace(/^rb:(.+)#\d+$/, "$1"))),
     );
   ```
4. In its `consumers`: `garden: layoutParams.accumulationWetness > 0`. No `degradedOk` for it.
5. After it (~1698): `gardenWet = wet.wetMode === 'live' ? wet.wetAmount : null;`

The resolve runs before `wetFrame.frame`, so the field it samples is last frame's (G17). `particles.js` is untouched.

## Proof

- `engine/gardenCouplings.selfcheck.mjs`, 11 checks: shared front; GD1 parity; lifecycle by stage; stage records; wave
  re-phase and held ranks; water carry and return to exact GD1; one frame behind; own-wake mask and linearity;
  no-jump / speed cap at three tempos; the cap binding; determinism, snapshot resume and seek.
- 51 / 51 related suites pass. ESLint and Prettier are clean.
- Not proven: anything on stage (no hook), and no pixels.

**Cost (sandbox, 110 moving marks).** The vortex step goes from 1.5 ms with no tags to 3.2 ms with 1 pool, 7.8 ms with
4 and 18.5 ms with 11. That is one extra solve per pool, paid only when water is on and marks shed wakes.

## Choices for Matt

1. **Stamp.** Wiring this under `garden: 1` would change how GD1 takes replay. Recommended: the couplings get the next
   free garden law number (GD2 takes 2).
2. **Water and replay.** The vortex field is not recorded, and `verifyPerformance` has no loop, so a take replays
   without the carry (or with a rebuilt field). Recommended: hook waves and lifecycle first (both come from recorded
   input), and settle how water records before hooking it.
3. **Wake cost.** Recommended: cap the mask to the 4 largest pools before wiring water (not built), or shed it at GD8.
4. **Waves only under WASH.** `stateWave` is set only in the WASH colour mode, so a default (FADE) stage gets no waves.
   A palette wash that changes no layer state lives in `liveLoop` and pushes no wave.
5. **Feel values.** Wave blend 1 beat; carry = 30 steps of flow, at most 6% of the short side, ease 1 beat;
   amplitude slew 1 beat.

## Known limits

- "Decaying slows" is done as amplitude only: the period is not stretched. A cut mark's ghost holds its last pose.
- Lifecycle records are looked up by the wearer's `layerId|item.key`; a key that exists only after construct expansion
  reads as live.
- Wakes exist only where marks have velocity, which today is under ACCUM. Otherwise the water is ambient only.
- Rotated strata: the water is sampled at the layer's own coordinates.
- GD1, seen while reading (not changed here): `applyGarden` adds `dAlpha` (0..1) to item alpha, which the contract reads
  as 0..100. No Canon record uses alpha today.

## Next

The hook, once granted. GD4's swell goes in `amp.swell`.
