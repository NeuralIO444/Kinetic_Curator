# Staging — the CAST deal-on-enable slice (2728)

Branch `ember/cast-deal-on-on`, off origin/main `ecb0cdba`. Ruled by Matt 2026-12-09: "Yes — deal as soon as CAST turns on."

## What changed

Turning CAST on now deals a cast, immediately — the cast list never sits empty waiting for the first press.

- **`app/src/gl/liveLoop.mjs`** — beside the C6 cast stamp, the loop tracks the gate's last-seen state and a deal count. In `buildFrame`, an off→on transition bumps the count; while CAST is on and a deal stands, the count rides the resolve input as `castDeal` (so a take records the deal it ran with and replays it). The transition is read where every frame's gate is read, so any path that turns CAST on — the toggle, a recipe, an undo — deals exactly once.
- **`app/src/gl/liveResolve.mjs`** — one line: the resolver passes `input.castDeal` through to `castForLayer` as `deal`, beside the C9 epoch line.
- **`app/src/engine/castLive.js`** — `castForLayer` takes `deal` (sanitized like `epoch`). It folds into the cast's seed through the same `castSeedFor` the QUEEN's epoch uses — `castSeedFor(castSeedFor(seed, ep), dl)` — feeding both the geometry draw and `castStage`. Deal 0 is the identity fold, so an undealt cast derives byte-identically to today. The signature gains a `deal` slot only while a deal stands, so the hold breaks exactly once per deal and the standing derivation is untouched otherwise.

No new dealing rules, no new randomness path: the dealt cast is shaped by the chapter stock (`castChapter` clamp + lean), the cast hand (mute/locks), and the take stamp exactly as any cast is. The deal-on-enable does not clear TASTE's steps or restart the QUEEN's recast count — out of scope; it is the deal only.

## Premise finding (verified by probe, resolver + loop discipline, seed 7)

Before this slice the toggle moved **no** cast input: the first off→on derived the standing cast for the current inputs, and re-toggling off→on returned the **identical** cast from the resolver hold (same signature, same cast) — no fresh deal ever happened at turn-on. A press deals today by moving the seed/layout; the deal count gives the toggle the same kind of move, cast-scoped.

## Proof

New suite `app/src/gl/liveResolve.castDeal.selfcheck.mjs` (registered in `app/selfcheck.manifest` after `liveResolve.castTake`; system manifest regenerated) — 5 checks, driving the real resolver under the loop's discipline (transition counted before the input is built; casts stamped onto the next input, C6-style), seed constant 7, **no press anywhere**:

1. off→on deals exactly one cast with no press — a cast with heroes stands on the first on-frame, the next frame stamps it, steady on-frames carry the one stamp (no per-frame re-deal), and the dealt cast differs from the standing derivation of the same inputs without the deal (a fresh cast, not the hold).
2. CAST off unchanged — off inputs carry no gate/deal/stamp, nothing is published, and every off frame (before the first toggle and between toggles) is per-frame identical to a never-on recording. (Per-frame hashes, not the cumulative chain: a chain carries earlier frames, so one dealt cast would mark every later frame.)
3. A take recorded across both toggles replays frame-identical (cumulative chain), and a take that starts mid-session (CAST already on, deal already counted) stands the same casts from the recorded count.
4. Re-toggling off→on deals again — a second, different cast with a moved signature.
5. The deal lives on the input only — never in the scene layout params.

## Verification

- New suite: 5/5. Cast family all green: castType 6, castHand engine 5, castHand store 6, castList 4, castChapter 7, liveResolve.castTake 5, liveResolve.castHand 3, liveResolve.castType 1, liveResolve.castTypeMute 3, liveResolve.castRecast 4, liveResolve.castTaste 4, castLive 6, cast 8, castStage 10, castPlacement 8, castToggle 8, castRecast 5, castTaste 6.
- `npm run lint`: 0 errors (11 warnings, pre-existing — none in the touched files; scoped eslint on the four touched files is silent).
- `npm run format:check`: clean (the new suite was prettier-formatted; the four touched source files pass).
- `npm run build`: green.
- Full sweep: `runSelfcheck.mjs` halts at manifest line 102, `swarmWasm.selfcheck` — the known sandbox-environmental failure (fails identically on clean main; not this slice). The continue-on-error manifest loop then ran all 939 suites: 926 pass. The 13 loop failures are all sandbox-environmental, A/B-verified: the known trio (swarmWasm, accum SIGABRT, rollSafety); four that pass standalone on this branch (truncationOverflow, retroCapture, composite, wetWarmup); and six browser/perf suites that fail standalone on clean main `ecb0cdba` with the same signatures as on this branch (accumFreezeClear, pausedRecallPresent, pausedStillCoalesce — rAF starvation, 114 of 120 callbacks in 8 s; quadLean, bgWhiteScene — headless browser closed/spawn failure mid-run, with quadLean's own checks all passing first; livingMotion — a frame-cost budget, 2.95 ms on this branch vs 3.09 ms on clean main against a 2 ms budget in a shared 1.5-CPU cell). None is a defect of this slice; CI on the Mac runners is authoritative for those suites.
