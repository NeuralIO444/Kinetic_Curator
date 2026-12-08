# Casting C10 (#2605) — TASTE hierarchy judge → LOIS / DAVIS steps

Branch `agent2/2605-casting-c10`, stacked on `agent2/2603-casting-c8` (PR #2688, which waits on Matt's yes to its values).

## What changed
- `curator/castTaste.mjs` (pure): `scoreHierarchy(cast)` judges dominance (lead footprint vs the biggest other hero), clearance (hero keep-outs overlap) and type room; `tasteStep` hands ONE step to its owner — LOIS: room +0.05 first, else count −1 (never past the chapter range, a locked dial never touched); DAVIS: a contrast step when the lead does not dominate (capped at 4). `createCastTaste` judges once per phrase boundary, never mid-phrase; a press (KINETIC tap, a Look) clears the steps.
- `curator/castTasteLive.js` (bus driver, started in `App.jsx`): `clock:bar` → verdict. CAST off → no verdict, no step.
- Steps are `{ count, room, contrast }` (counts of steps), stamped on the resolver input as `castSteps` (a recorded input, only once something has stepped). `castForLayer` applies them to the effective count / room (the cast signature sees that) and the supporting scale (`supportStepFor`, new `supportStep` arg on `castStage`; default unchanged).
- Selfchecks `castTaste` (6) and `liveResolve.castTaste` (4), registered.

## Verified
A failing fixture frame earns exactly one step per phrase; none mid-phrase; chapter ranges and locks respected; CAST off → no steps; steps replay frame-identical; all-zero steps / CAST off are byte-identical to C9. Golden placement hash not re-blessed.

## Correction to C7's report
C7's report said `castStage` has no style input. It does: `castStage({ lean })` has taken a style-multiplier map since C2. What is missing is that `castForLayer` never passes `heroStyleWeights` through as `lean`. Not touched here (one fix per PR) — a small follow-up.

## Honest gaps
- The judge has no signal for "negative space and balance" beyond keep-out overlap and lead dominance; with castStage's own spacing a default cast rarely fails, so steps mostly fire after locks, a recast, or user-set dials.
- The driver judges the active layer's (else first layer's) base cast only.
- No screenshots (no GL capture).

## Choices for Matt
1. Dominance pass mark: lead footprint ≥ 1.25× the biggest other hero.
2. Clearance: keep-outs may not overlap (gap ≥ 0).
3. LOIS room step 0.05, then count −1.
4. DAVIS contrast step: supporting scale −0.05 of the lead's per step, max 4 steps (0.70 → 0.50).
5. A press clears the steps.
