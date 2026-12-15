# Staging report — TL3.2 (#2740): lifecycle stage wiring — STOPPED AT THE FENCE, no code written

Branch `agent2/2740-lifecycle-wiring`, stacked on `agent2/2739-lifecycle-record` (783becb). **This branch carries only this report.** No code, no toggle, no sweep (nothing to sweep: the tree equals TL3.1's).
Dispatch rule applied: *"liveLoop.mjs, liveResolve.mjs, particles.js — if the wiring seems to need them, stop and report the exact lines instead of editing; Ember will rule or bridge."* The issue itself names it: **"One-writer `gl/liveResolve.mjs`."** The slice is the fence; nothing in it can land without it, and a stub on the non-fenced side would be dead state with no behaviour to prove (the issue's done-when is behavioural: no citizen appears or vanishes in one frame with LIFECYCLE on).

## Exact lines the wiring needs (all at 783becb)

### `app/src/gl/liveResolve.mjs` (3062 lines)
| need | where | what |
|---|---|---|
| record state | l.584 (`const gaitBreak = createGaitBreakup();`) | `createLifecycle({ seed })` beside it; reset where l.2567 resets `gaitBreak` |
| frame law / beat | l.1065-1069 (`frameLaw`, once per resolve) | fold: `lifecycle.advance(beatPos)` from the frame's recorded loop beat position; events (deal/cut/touch) arrive as recorded inputs, never read off a wall clock |
| grow-in | l.2140-2175 (`morphState` / `blendItems(tr.fromItems, e.items, morphEase(raw), tr.plan)` then `lastShown.set`, `e.items = shown`, l.2173-2174) | joiners already arrive through the itemMorph joiner envelope (#564 `planMorph`); the issue says grow-in REUSES it, slowed by the law (floor from `lawMixSeconds`). A joiner's scale/alpha from 0 is `blendItems`' own, so grow may need NO new code for plain marks; it needs the LIFECYCLE gate to choose the slowed duration at l.2147-2150 (`dur: lawSqueezedSeconds(...)`) |
| decay (wither) | same block | a CUT today gives leavers that vanish with the morph; LIFECYCLE-on needs leavers to persist for `wither` beats (8) and fade, i.e. the shown list must keep withering citizens past `raw >= 1` (l.2160, `morphState.delete`). This is the one real change to the morph: the leaver is held, not dropped |
| construct scatter (M4 pieces) | l.1925-1962 (`input.constructPieces`, `stageOpts.moving` / `stageOpts.pose` calling `gaitBreak.pose(k, ...)`) and l.2003 (`gaitBreak.sweep`) | a scattering/withering construct must report `moving(it) === true` and pose through `gaitBreak` so its pieces fly; the piece budget there is `taken` (l.1362 `creatureTaken`) — "piece caps shared with gait/creatures" means counting scatter pieces and withering citizens into that same `taken` |
| plain-mark scatter | the kineme path (`scatter` / `assemble` kinemes, `data/kinemes.js`; assemble read via `motionCore/breakTrigger.js`) | plain marks have no pieces; scatter is a kineme stamp on the kineme clock. Needs an input the resolver reads next to `breakSeq` |
| regrow near the freed slot | item placement (seeded drift within one slot spacing, `lifecycleSeedFor(seed, id, generation)`) | the freed slot's pose must be remembered while `rest` runs |
| snapshot / restore | l.2597 (`gaitBreak.snapshot()`), l.2633 (`...(gaitBreakSnap ? { gaitBreak: gaitBreakSnap } : {})`), l.2745 (`gaitBreak.restore(snap.gaitBreak)`) | add `lifecycle` as an OPTIONAL snapshot key, null when empty (`snapshotState()` already is) |

### `app/src/gl/liveLoop.mjs`
The resolver input is assembled at l.1300 (`...(s.constructLead === true && !s.constructCollapse ? { constructPieces: true } : {})`). The LIFECYCLE gate, the beat position and the deal/cut/touch events must be stamped onto that input there (and recorded into the take: optional take keys, no `PERFORMANCE_VERSION` bump, as the issue says). `liveLoop.mjs` is fenced too. Note: unlike `motionLaw`, there is no non-fenced route for an input field: `liveLoop` is the only writer of resolver input.

### `app/src/engine/particles.js`
Not obviously needed by this slice; scatter of marks goes through the kineme clock, not the particle sim. Reported for completeness: I found no line in it I would need.

## What is NOT fenced and could land in a bridge slice, if you want it split (Ember's call)
- the toggle (`lifecycle` in the project: `state/projectDocument.js` scene/rig row, per the issue's all-phases rule; a store flag; the take stamp via `gl/performanceFile.mjs` as an optional key, written only when on);
- a pure stage-side helper `engine/lifecycleStage.mjs` that turns a lifecycle `get(id)` into `{scale, alpha, scatter, pieceCount}` and counts withering/scattering citizens against the shared cap, so the fenced edit is a handful of call sites, not logic;
- the selfchecks for both.
I did not build these: they would be unreachable until the fenced calls exist, and the issue's behavioural done-when could not be shown. If you rule "build the non-fenced half now", say so and I will.

## Questions for Ember (the rulings the wiring needs)
1. **Bridge or edit?** Allow a scoped `liveResolve.mjs` + `liveLoop.mjs` edit for TL3.2, or bridge it by a different writer.
2. **What is a "citizen"?** TL3.1 keys by cast/citizen id, but a `liveResolve` layer's items carry `it.key` (used as `${layer.id}|${it.key}` for `gaitBreak`), not cast ids. The wiring must say which one LIFECYCLE keys on. My recommendation: the same `layerId|item.key` the M4 break-up uses (one id for pieces and lifecycle); cast ids only if the cast stage adopts them.
3. **Events source.** deal = the item enters `e.items`; cut = it leaves (non-touch); touch = a recorded contact (`R4`). Cut/deal are derivable inside the resolver from `prevShown` vs `e.items` (no new input); touch needs an input from the loop.
4. **Wither vs MIX.** Today a CUT is leavers with a MIX-length glide. LIFECYCLE wants decay as long as the grow. Confirm leavers are held for `wither` beats (8) and that their count enters the piece cap, as the TL3.1 report flagged.

## Carried (unchanged)
Bloom cost row provisional; bloom-before-halo; TL3.1's lifecycle beats provisional. Known env failures not chased: `stillBakeWait`, `rollSafety` (sandbox), `bgWhiteScene` (under load).
