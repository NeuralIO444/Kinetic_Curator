# Staging report — TL3.1 (#2739): the pure lifecycle record

Branch `agent2/2739-lifecycle-record`, stacked on `agent2/2738-bloom-palettes` (f8be29a). Stack order: TL1.3 (PR #2860), TL1.4, TL2.1, TL2.2, TL2.3, this. No PR, no merge.
Spec: issue #2739 + `docs/design/teamlab-spec.md` §4 and §11 (the research update wins: six phases including `wither`, state like `gaitBreak`, keyed by cast/citizen id, durations on the loop clock).

## Built: `app/src/engine/lifecycle.mjs` (pure, not wired)
- **Phases** `grow · live · wither · scatter · rest · regrow`, per citizen id, with the phase's **progress in beats**.
  - grow 2 beats -> live (waits for an input).
  - cut (a slow, non-touch cut) -> wither 8 -> rest 4 -> regrow 2 -> live.
  - touch (the performer's contact) -> scatter 2 -> rest 4 -> regrow 2 -> live.
  - A regrow starts a new `generation` of the citizen; `get(id)` returns `{phase, beats, progress, generation, seed}`.
- **Fold modelled on `motionCore/breakTrigger.js`:** event handlers (`deal`, `cut`, `touch`, `release`) never touch time; time arrives only as `advance(pos)`, the loop clock's beat position (`gl/musicalClock.mjs` `pos`: loop time, never audio or wall time). First advance adopts the position; a rewind empties the record (as breakTrigger rests on rewind).
- **Exact carry:** an advance that crosses several phases walks each boundary with the remainder, so the record does not depend on step size (40 beats in one jump = forty 1-beat steps = 160 quarter-beat steps, proven).
- **Determinism:** the record is a pure function of seed + the recorded (advance, event) sequence. The only "randomness" is `lifecycleSeedFor(seed, id, generation)`, a pure hash (reuses `deal/dealKey.mjs` `hash32`), exposed per citizen for the later regrow drift and kind draw. It does not depend on deal order.
- **Snapshot:** `snapshotState()` is `null` when the record is empty (like `gaitBreak`); `restoreState()` is junk-proof and clamps. `active()` is false when every citizen is merely live: that is the early-return test for the wiring (LIFECYCLE off / idle = legacy path, byte for byte).
- **Progress ease:** `progress` runs 0 -> 1 through the motion law's ease (`easeTransition`, the house smootherstep), so the wiring does not add a curve.
- **No one-frame pop:** every timed phase has length (`MIN_PHASE_BEATS` 0.25 floors any override); a dealt citizen starts at progress 0.

## Suite `engine/lifecycle.selfcheck.mjs` (24 checks), registered in `selfcheck.manifest`, `selfcheckSystem.manifest.json` regenerated
Sections: A table; B transitions to the exact beat by each route; C what each input may act on; D carry; E determinism and id-keyed seeds; F no pop and monotone eased progress; G time (adopt, rewind, junk, driven by the real musical clock at 120 and 60 BPM); H snapshot; I not wired + pure (no runtime importer; no clock, `Math.random`, DOM in the source).

## Fences and scope
`liveLoop.mjs`, `liveResolve.mjs`, `particles.js` untouched. No wiring, no toggle, no project/take stamp, no `PERFORMANCE_VERSION`, no `projectDocument.js` row (the LIFECYCLE gate is TL3.2's; this slice adds none). No captures (nothing renders). `motionLaw.mjs` is not edited: its v0 rows are pinned, and the lifecycle beats live in `lifecycle.mjs`.

## Verification
Sandbox, full manifest sweep (963 suites), run sequentially.
- **Mine, fixed (this slice is the cause):** `engine/motionLaw.selfcheck` G1 pins the exact list of runtime importers of `motionLaw.mjs`; `lifecycle.mjs` is a new one (it reads `easeTransition`/`lawFor`), so the list gains `engine/lifecycle.mjs` with a comment. Re-run alone: 14 checks pass.
- **Known environment failures, as listed (not chased):** `gl/stillBakeWait` (timeout; red on clean main's own CI) and `fx/rollSafety` (exit 1 in this sandbox: the Chromium "Target crashed", identical on clean main, A/B from TL2.1). Per your note, `rollSafety` is a real suite in CI since #2857: it touches none of this slice (a pure module nothing imports), but a CI failure on this stack should be read as real. This slice is the only one in the stack whose runtime code does not reach `rollSafety` at all; the TL2.2 slice is the one that edits `rollSafety.js` (a rolled bloom's intensity).
- `gl/bgWhiteScene` passed in this sweep. Everything else PASS.
- `npm run lint`: 0 errors (11 pre-existing warnings). `format:check`: clean. `build`: exit 0.


## Choices for Matt
- Beats: grow 2, scatter 2, rest 4, regrow 2 (the spec's) and **wither 8** (the research update's). All provisional.
- Rule: a **touch may hurry a wither** (a withering citizen scatters, fast); a cut cannot interrupt a scatter or rest. Say if a touch should not reach a wither.
- Rule: a citizen in `rest` or `scatter` ignores further cuts and touches; `deal()` of a standing id is ignored (regrow re-deals the freed slot, not deal()).
- Rule: a rewind of the loop clock empties the record (nothing mid-flight in a restarted take).
- Where the beat table lives: in `lifecycle.mjs`, not in the motion law's table (adding rows there would touch the pinned v0/v1 laws). TL3.2 may move them under law v1 when LIFECYCLE is wired.

## Opinion (marked)
- Wither at 8 beats is long next to scatter at 2: a cut citizen is visibly present for four bars at 120 BPM. That is the spec's "decay as prominent as bloom", but a busy cut will leave many fading citizens at once; TL3.2 should count them against the piece caps.
- Regrow always re-deals; a citizen that should simply leave uses `release()`. Whether a cut ever *releases* instead of regrowing is TL3.2's call.
