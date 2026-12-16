# Staging report: teamLab TL5.3 (#2751), state changes start per item at the wave

Branch `agent2/2751-wave-state`, stacked on `agent2/2747-wash-ripple` (b222a534). Builder: agent2 (Opus 5.5); QA must be a different model. The first commit on this branch (a3794b6) was the stop report; Matt's fence grant and law ruling are recorded on #2751 (2026-12-16).

## What it does

With WASH on, a state change travels outward. Each mark starts its move when the front reaches it, ranked by TL5.1's wave rank from the stage centre, instead of by distance from the hero. Starts spread over WASH's span (0.55 of the transition; hero-first uses 0.375).

- **Ripples:** mode, behave, asset set, mirror, symmetry. That includes a CURATOR press on a settled board.
- **Stays hero-first:** any change of seed (the ruling: a seed change is a deal), even when the mode changes with it. So KINETIC, SHUFFLE, EVOLVE's seed steps and manual seed edits.
- **WASH off:** byte-identical to a3794b6.
- **Under the hood:** the rank is the hop chain under motion law v1 and Euclidean under v0, the same choice WASH makes.

## Fenced edits (the grant, nothing else)

- `gl/liveLoop.mjs`: `...(s.colorMode === 'WASH' ? { stateWave: true } : {}),` after `mixSeconds` in the resolver input.
- `gl/liveResolve.mjs`: the `planMorph` call passes `input.stateWave === true ? { law, from: prevShown.sig, to: e.morphSig } : null`. Prettier wraps that one statement over six lines.
- `particles.js`: zero diff.

## Unfenced edits

- `engine/kernel/beatChoreo.mjs`: `isDealChange` (reads the seed out of the two signatures; anything unreadable counts as a deal), `transitionPlan` (hero-first plan, plus per-item `delays` when it ripples), `waveWindow`, `WAVE_HERO_LEADS`.
- `engine/kernel/itemMorph.mjs`: `planMorph` takes an optional fourth argument and the windows read `delays` when present. On a ripple, every joiner starts at the wave's arrival, so there is one front and not two. Leavers keep their law (they borrow a joiner's window).
- The poem review morph (`planMorphByKey`) is untouched.

No new take key: `stateWave` is part of the recorded per-frame input, so takes replay as played. Older takes, including TL5.2 WASH takes, carry no flag and stay hero-first. `PERFORMANCE_VERSION` is not bumped, and there is no new project field (`colorMode` is the gate).

## How it is pinned

`gl/stateWave.selfcheck.mjs` (14 checks), registered after `motionTransitions` in `app/selfcheck.manifest`; `selfcheckSystem.manifest.json` regenerated. The record-contract, contract-pin and take manifests were regenerated too and did not change.

| asked for                                  | pinned by                                                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `stateWave` recorded only while WASH is on | A runs the loop's own line for WASH / FADE / INJECT / absent; E1 finds the flag in a WASH take's inputs and nowhere in another take                    |
| WASH off byte-identical                    | B1: frame-chain hashes of four transitions under both laws, captured on a3794b6 before any edit                                                        |
| a seed change stays hero-first             | C: seed alone and seed + mode, wave on, give the same pre-slice hashes                                                                                 |
| a non-seed morph ripples                   | D1: mode, behave, asset set, mirror, symmetry and the CURATOR combination through the real resolver; D3: each mark holds until its arrival, then moves |

Also pinned: the signature's field order, windows close by t = 1, the ripple lands on the same stage as hero-first, and a snapshot taken mid-ripple restores onto the same frames.

Four deliberate breaks each fail the suite: the flag on for INJECT, the wave always on, the deal test removed, the ripple removed.

## Choices for Matt

1. **Hero on slot 0: ruled no, the centre leads** (Matt, 2026-12-16). `WAVE_HERO_LEADS` is now `false`: the mark nearest the stage centre starts first, and the hero takes its ranked delay like every other mark. 1e39c73 had it `true`. Check D2 pins the ruling. Hero-first deals (seed changes) and WASH off are not affected.
2. **One chain per layer.** WASH ranks all layers in one chain, so with several layers, colour and movement can reach a mark at different moments.
3. **Span 0.55.** The last marks get a 0.45 window, shorter than the hero-first minimum of 0.5.

## Limitations

- Not played on the live canvas and no capture: this is pinned at resolver level. The look needs Matt's eyes.
- Morph progress is eased before the windows are read and WASH's is not, so the two fronts are close but not frame-locked.
- The CURATOR case is tested as its resolver input (mode + mirror + symmetry, same seed), not by pressing CURATOR on a settled board.
- Planning cost, once per transition, best of 5 on the build sandbox: 600 marks 1.1 → 7.3 ms, 4,096 marks 10.8 → 23.7 ms.

## Checks

- 199 suites run, 199 pass: every selfcheck that references the live loop, the resolver, the morph planner, the wave, the motion law or `tintWash`, plus every `app/scripts` suite (manifest and contract pins). The full sweep was not run.
- Lint 0 errors (11 baseline warnings), `format:check` clean, `npm run build` green.
