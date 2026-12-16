# Staging report: teamLab TL5.3 (#2751), state changes start per item at the wave

**Status: STOPPED before building. Needs a fence grant and one ruling.** This commit is this report only: no source, selfcheck or manifest change.

Branch `agent2/2751-wave-state`, stacked on `agent2/2747-wash-ripple` at b222a534. Builder: agent2 (Opus 5.5); QA must be a different model. #2751 had no comments when read on 2026-12-16, so its body and the 2026-12-09 research update are the spec.

## Why it stopped

The update asks for this: with WASH on, `choreoPlan` ranks by TL5.1's rank from the stage centre, and the slot spread widens to WASH's span. `choreoPlan` is reached live only through `planMorph`, which `liveResolve.mjs` calls with two item lists and a seed. Two links are missing, and both are in fenced files:

1. **The resolver is never told WASH is on.** `liveLoop.mjs` gives `s.colorMode` to the tint machines (l.1437), not to the resolver input (the `resolveLayers` call ending l.1373). `liveResolve.mjs` does not contain the string `colorMode`.
2. **The resolver has no way to pass it on.** `liveResolve.mjs:2204` is `plan: planMorph(prevShown.items, e.items, e.morphSeed)`.

Neither TL5.2's `liveLoop.mjs` grant (expired with that PR) nor any other recorded grant covers this slice.

**Probe** (real resolver, law v1, MIX 2 s, 170 frames, output hashed):

| change | no `colorMode`   | FADE | WASH |
| ------ | ---------------- | ---- | ---- |
| mode   | 639f795a6d2516de | same | same |
| seed   | 4e08c3b1a195d795 | same | same |

A morph was in flight in both runs, on the hero-first slots. So adding `colorMode` to the input is not enough without the second edit.

**Unfenced route considered and rejected:** a module-level flag that `itemMorph.mjs` reads. It would keep the fence but stay out of the recorded input, so a take would replay under whatever the live setting is that day.

## The two edits needed

**`app/src/gl/liveLoop.mjs`, after l.1371 (`mixSeconds,`), one line:**

```js
...(s.colorMode === 'WASH' ? { stateWave: true } : {}),
```

Stamped only when on, like `lifecycle` and `trails`. FADE / INJECT frames keep today's input shape. The flag is recorded per frame, so takes replay as played; older takes, including TL5.2 WASH takes, lack it and stay hero-first.

**`app/src/gl/liveResolve.mjs:2204`, one line replaced:**

```js
plan: planMorph(prevShown.items, e.items, e.morphSeed, input.stateWave === true ? { law, from: prevShown.sig, to: e.morphSig } : null),
```

`law`, both signatures and `planMorph` are already in scope, so no import changes. `null` is the early return to today's path. The resolver snapshot needs no edit: `snapshotMorphEntry` / `restoreMorphEntry` copy the plan's `choreo` whole.

`particles.js` is not needed. The poem review morph (`planMorphByKey`, l.2284) keeps its own law.

Everything else is outside the fence: `beatChoreo.mjs`, `itemMorph.mjs` and their selfchecks.

## The ruling needed: what counts as a deal

"Deals and cuts keep their law", but one trigger (`liveResolve.mjs:2181`) starts the morph for all of them. It fires when a joined signature changes: mode, behave, seed, asset set, mirror, symmetry.

- KINETIC and SHUFFLE change the **seed**, so they can be told apart from the signature.
- An ordinary **CURATOR** press changes none of those fields (60 presses on the default store: zero), so it starts no morph.
- A **CURATOR press on a settled board** can. From the code (`layoutSlice.js` `curateUnlocked`, the `settledFunnel` branch; not run): it takes `mode`, `mirror` and `symmetry` from a look and leaves the seed alone. To the resolver that looks the same as a mode chip.

| option              | effect                                                                                                           | fenced cost                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **A (recommended)** | a seed change is a deal and stays hero-first; every other change ripples, settled-board CURATOR presses included | the two edits above                                                                            |
| B                   | settled-board CURATOR presses stay hero-first too                                                                | more than the two edits: the press has to be stamped in the input and compared in the resolver |

EVOLVE's seed steps and manual seed edits also stay hero-first under A.

## Choices for Matt (defaults I would build)

1. **Hero on slot 0** (the issue's own choice). Default: no, the centre leads, as the update's "instead of from the hero" reads.
2. **One chain per layer.** `planMorph` sees one layer at a time; WASH ranks all layers in one chain. With several layers, colour and movement can reach an item at different moments. One shared chain would need more edits in `liveResolve.mjs`.
3. **Span.** The latest start moves from 0.375 to 0.55 of the morph (law row `wash.wave`). The last items then get a 0.45 window, under today's 0.5 minimum, and still close by t = 1.

Also note: morph progress is eased before the windows are read, and WASH's is not, so the two fronts will be close but not frame-locked.

## Coordination

#2474 (FX as weather) is closed. Its recorded rulings cover MATH forces/tone, the rift split and grain; none of them schedules item-morph starts, so I see no duplicate mechanism.

## Checks

- On the untouched base, these selfchecks exit 0: beatChoreo, itemMorph, wave, tintWash, motionTransitions, playback, resolverSnapshot. The full sweep was not run, since no code changed.
- No selfcheck was added, so `app/selfcheck.manifest` and the contract manifests were not regenerated.
- `liveLoop.mjs`, `liveResolve.mjs` and `particles.js`: zero diff.
