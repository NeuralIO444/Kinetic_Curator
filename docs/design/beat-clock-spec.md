# Beat clock: one clock for everything that moves (spec)

Status: **spec**, 2026-12-11. Matt's rulings are in §1. Nothing here is built. New issues are filed `queue:todo` with a model label; Matt moves them to `queue:now`.

Source: the motion audit of `main` @ `32aafba` (2026-12-11) and Matt's grill session the same morning. The audit re-checked the Motion Core P0 map (`docs/design/motion-map.md`, #2110) against current main.

## 1. Rulings (Matt, 2026-12-11)

| #   | Question                                | Ruling                                                                                                                                                                                         |
| --- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | Which clock does ambient motion follow? | **The beat is master.** Gaits, GPU kinemes, CPU drivers, rig creatures and beasts all count in beats from the one musical clock.                                                               |
| C2  | How do kineme periods convert?          | **Snap to note values**: ¼, ½, 1, 2, 4, 8 beats. Goldens re-baseline once under the new clock law.                                                                                             |
| C3  | What does the kinemeRate dial become?   | **Musical steps**: ¼×, ½×, ⅔×, 1×, 2×, 4×. The audio route moves between steps on the next bar, never mid-beat.                                                                                |
| C4  | Who may change the BPM during a set?    | **Your tap wins; the QUEEN nudges.** A tap sets tempo outright. The QUEEN may follow live audio by small glides (about ±3% per bar). No other persona sets tempo.                              |
| C5  | Does a tap set phase too?               | **Yes, aligned over one beat.** Tempo and phase follow the taps; the clock bends into phase over one beat, so nothing snaps.                                                                   |
| C6  | How do old takes replay?                | **As recorded.** A `clockLaw` stamp rides the project and the take; absent means v0, today's clocks, kept frozen as a reference path.                                                          |
| C7  | Does tempo change physics speed?        | **No.** Physics (swarm, DISH LIFE, ferrofluid, CULTURE) steps on loop seconds at a fixed rate and stops on HOLD. The beat reaches it as events (accents, strokes, field pulses), not as speed. |
| C8  | Swarm step?                             | **Fixed 60 Hz** for new takes (Matt, 2026-12-22; it was 120 Hz) (same scheduler shape as CULTURE). Old takes keep variable dt. Swarm goldens re-captured once.                                 |

Related rulings from the same session (filed as their own issues, see §4): kineme table → 256-slot data texture; Motion Core is law for new movers and existing ones migrate one per PR; the feel layer lands on gaits first; CULTURE takes over creature kinds one at a time (dish creature first) after replay-exact + stage budget + a review PR Matt merges; ROTATE spin carries rig parts with the body; `createBeastBuilder` is deleted and `dWobble` stays parked; one-writer files split by concern, starting with this clock.

Do not bump `PERFORMANCE_VERSION` (teamLab research note, #2718). The clock law is its own stamp, like `motionLaw`.

## 2. What is wrong today (verified on `32aafba`)

1. **Gaits jump on every tempo change.** `gaitBeatTime` returns `driverSec × bpm / 60` (`engine/gait.js:221`); the live path never passes `beatPos` (`engine/gaitStage.js:152`); the stamp carries `s.beatBpm` (`gl/liveLoop.mjs:1319`). Probe at 601.37 s: 120→122 BPM moves the beat 1202.74 → 1222.79 in one frame; 128→127 jumps the phase 0.98 beat. The musical clock integrates (`gl/musicalClock.mjs`) and does not jump.
2. **Two rate clocks.** `kinemeTime` takes the `kinemeRate` audio route (`gl/liveLoop.mjs:1442`); `driverSec` does not (`gl/liveResolve.mjs:1069`). Rig creatures and GPU kinemes drift from CPU drivers, gaits and the moth hover when the route is on.
3. **Two musical clocks.** `composition/clockLive.js` (bus, personas, QUEEN) and `phraseMusic` (`gl/liveLoop.mjs:231`, kineme phrases).
4. **CULTURE runs on wall time.** `hooks/useCultureWorld.js:59` feeds `advanceCultureWorld` from its own `requestAnimationFrame`; it ignores HOLD, its room inputs come by bus (`curator/cultureRoomLive.js`) and are not on the stamped input, and a 5 s hidden tab returns as 240 steps in one frame (47 ms measured in Node, no GPU).
5. **Swarm on variable dt** (`gl/liveLoop.mjs:2077`, clamped 8–50 ms) while DISH and CULTURE use fixed steps.
6. **float32 kineme time.** `u_kinemeTime` is uploaded raw (`gl/renderer.mjs:1781`): ~8 ms rounding steps after a day, ~62 ms after a week.

## 3. The design

### 3.1 The frame clock record

One module, `app/src/gl/frameClock.mjs`, extracted from `liveLoop.mjs` (the first one-writer split). Called once per frame; its record rides the resolver input, so a take replays it:

```
{ law, loopSec, beatPos, bar, beat, phase, bpm, rateStep, motionBeats }
```

- `beatPos` comes from the ONE musical clock (integrated: a tempo change bends the future, never the past). `clockLive.js` stops owning a clock and reads this record.
- `rateStep` is the kinemeRate step (C3). `motionBeats` is the beat position the movers read: integrated as `beatPos` scaled by the step, re-anchored on a step change so it never jumps.
- `loopSec` stays the physics clock (C7).
- Law v0 = today's values (`kinemeTime`, `driverSec`) computed exactly as now and carried beside the record, so a v0 take is byte-identical.

### 3.2 Who reads what under law v1

| Mover                                           | Reads                                                               |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| GPU kinemes, region and cell kinemes, phrases   | `motionBeats` (period in beats, C2)                                 |
| CPU drivers, rhythm patterns                    | `motionBeats`                                                       |
| Gaits (constructs, creatures, beasts, glyphs)   | `beatPos`-based `motionBeats` passed as `beatPos` to `gaitBeatTime` |
| Assembled rig, beast crank and roam, moth hover | `motionBeats`                                                       |
| Swarm, DISH LIFE, ferrofluid, CULTURE, vortex   | `loopSec` at a fixed step; beat ticks as events                     |
| Personas, bus stamps, QUEEN                     | the record (bar, beat, phase)                                       |

### 3.3 Tempo authority (C4, C5)

- The tap path computes tempo and the tap phase; the clock bends into phase over one beat (a phase-correction term in the integrator, ≤ one beat of correction spread over one beat).
- The QUEEN's nudge is a glide: at most ±3% of the current BPM per bar, applied continuously.
- `applyAction` refuses `setBeatBpm` from any persona except the QUEEN's nudge path.

### 3.4 GPU precision

Upload a per-slot phase origin computed in double on the CPU (`fract(t / period)` wrapped there), so the shader only ever sees small numbers.

## 4. Phases (one PR each)

| Phase   | Model  | What                                                                                                                                              | Notes                                                                       |
| ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **BC0** | sonnet | Gait tempo-jump fix: pass the integrated musical position as `beatPos`. Selfcheck: change BPM mid-take, assert every wearer's pose is continuous. | Standalone, first. Touches `liveLoop.mjs` / `liveResolve.mjs` (one-writer). |
| **BC1** | opus   | `frameClock.mjs` + `clockLaw` stamp; one musical clock; `clockLive` reads the record. No behaviour change (law v0 everywhere).                    | First split out of `liveLoop.mjs`.                                          |
| **BC2** | opus   | Law v1: movers read `motionBeats` per §3.2; kinemeRate becomes musical steps, the audio route steps on the next bar.                              | Captures to Matt's review lane.                                             |
| **BC3** | sonnet | Snap the kineme library periods to note values under v1; re-baseline v1 goldens once; v0 goldens untouched.                                       |                                                                             |
| **BC4** | sonnet | Tempo authority: tap sets tempo + phase aligned over one beat; QUEEN nudge ±3%/bar; persona guard in `applyAction`.                               |                                                                             |
| **BC5** | opus   | Swarm fixed 60 Hz step (C8) under clock law 6; older takes keep variable dt.                                                                      | One-writer `particles.js`.                                                  |
| **BC6** | sonnet | CULTURE on the loop clock: fed the loop delta (stops on HOLD), catch-up capped at 4 steps, room inputs stamped on the resolver input.             | Prerequisite for every CULTURE takeover.                                    |
| **BC7** | haiku  | Kineme time precision: per-slot phase origin in double (§3.4).                                                                                    |                                                                             |

**Done when:** a v1 take holds every mover on one beat (a selfcheck runs a mixed scene — construct gait, rig creature, GPU kineme, phrase — through a tempo change and a kinemeRate step and asserts shared phase), and every v0 take replays byte-identical.

## 5. Not in scope

- GARDEN (the teamLab × Davis behaviour system) — its own spec, `docs/design/garden-spec.md`, builds on BC2.
- The teamLab motion law floors (#2718) — they read beats from this clock once BC2 lands; no change to their plan.
