# agent2/2812-gait-beatpos — Beat clock BC0: gaits read the integrated beat (#2812)

**Grant.** Matt, 2026-12-20: BC0 may touch the one-writer files `gl/liveLoop.mjs` / `gl/liveResolve.mjs` for this fix only. Used: `gl/liveResolve.mjs` only (one call, `gaitStageOptionsFor(gaitWorn, {...})` near line 2024, now also passing `beatPos: input.frameClock?.beatPos`). `liveLoop.mjs` is untouched (BC1 already puts the record on the input); `particles.js` untouched.

**Change.**

- `gaitBeatTime` already took `beatPos`; the live path never passed it. Now the integrated musical position (`input.frameClock.beatPos`, BC1) is passed:
  - `engine/gaitStage.js` `gaitStageOptionsFor` takes `beatPos` (constructs);
  - `engine/creatureGait.mjs`: `gaitContractFields` carries `input.frameClock.beatPos` in `gaitWorn`, `sanitizeGaitWorn` passes it, `wearCreatureGait` uses it (creatures, beasts, glyphs wearing gaits);
  - CULTURE (`engine/cultureGait.mjs`) needed no change: it never used `driverSec × bpm / 60` for the pose. It already integrates `g.beats += bpm/60 × step` and poses on `g.beats`; its `driverSec` at 542 is a fixed-tempo clock for the fade only. The selfcheck pins this.
- Beat→seconds scale: `poseConstruct` converts beat time to driver seconds with `60 / bpm`. On the integrated beat, that scale is the fixed `GAIT_DEFAULT_BPM` (else a tap re-scales the drivers' time and jumps the pose anyway). Without a `beatPos` it is the wearer's own bpm, as before.
- Old takes: no `frameClock` record or no finite `beatPos` ⇒ `gaitBeatTime` falls back to `driverSec × bpm / 60`, scale = the wearer's bpm — identical to before. `PERFORMANCE_VERSION` not bumped. New takes carry `frameClock` on their recorded inputs (BC1), so they replay the integrated beat.
- Fades (`gaitBlend.js`) are untouched: they count their own beats from `driverSec` at the stamped tempo and still ease over one beat.

**Proof.** `engine/gaitTempo.selfcheck.mjs` (7 checks): the issue's jump (≈20 beats) vs the integrated beat; gaitStage and creatureGait poses at a 120→122 tap at 601 s are within 5% of the steady-tempo frame step, while the old path jumps (>1.4×, a long-cascade gait); cultureGait pose is continuous; seam wiring; old-take fallback equality; fades unchanged. Related suites: 237/237 pass (incl. `clock.inventory`, `playback`, `creatureAssembler`, `frameClock`, `performanceFile`). Manifests regenerated (only `selfcheckSystem.manifest.json` changed).

**Choices for Matt.**

1. Steady-state feel changes on the new path: gait drivers now run at `beatPos × 0.5 s` — they follow the tempo (90 BPM = 0.75× speed) and no longer scale with `kinemeRate`. Before, they ran on `driverSec` regardless of tempo. At 120 BPM, rate 1 it is identical. Alternative (keeps old speed but cannot be integrated): not available without a second clock.
2. The gait break-up (`gaitBreakup.js`) still counts `driverSec × its own fixed bpm`; self-consistent per entry, so no jump. Left alone.

**Next.** BC2 (#2814).

**Rulings (Matt, 2026-12-21, on review).**

1. **Gait speed follows tempo on the integrated beat** (`beatPos × 0.5 s`; identical at 120 BPM). Accepted as C1, "the beat is master".
2. **The `kinemeRate` dial no longer changes gait speed until BC2a** restores it as musical rate steps on `motionBeats`. The gap is accepted.
3. **Takes recorded between BC1 and BC0 replay their gaits on the integrated beat.** No take in that window needs protecting, so it ships.
