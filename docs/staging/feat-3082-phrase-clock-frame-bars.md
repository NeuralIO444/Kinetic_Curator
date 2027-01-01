# Staging report — #3082 ONE COUNT: phrase clock reads the frame clock's bars

Branch: `feat/3082-phrase-clock-frame-bars` · Issue: #3082 (CHOREO fold-in sweep §2.4) · Base: `origin/main` `277baf5f`

## What was built

Folds the store-side phrase bar/beat count onto the frame clock's recorded beat/bar record so "next phrase" in band law and "next bar" in CHOREO are the same line even under tempo-authority glides:

- `app/src/state/phraseTick.js` — extracts shared `wrapPhrase` semantics (`phraseWrapGen`, `phraseOriginSeed`, `cycle-seed`, `step-ca`, `home`), preserves `tickPhraseBeat(state, hooks)` verbatim for AUDIO mic attacks (`beatArbiter.js`), EUCLID hits, and replay of takes recorded under the metro count, and adds `frameBeatIndex`, `tickPhraseFromFrameClock`, and `createPhraseFrameCursor`.
- `app/src/state/slices/davisSlice.js` — extends `tickPhraseBeat(clockTick?)` to dispatch to `tickPhraseFromFrameClock` when handed a frame-clock tick and keep `tickPhraseBeat` when called without one.
- `app/src/hooks/usePhraseLoop.js` — replaces the second `requestAnimationFrame` + `loopIntervalTick(loopClock.ms, 60000 / beatBpm)` counter in both METRO and EUCLID modes with subscriptions to `Events.CLOCK_BEAT` and `Events.CLOCK_RESTART` (published by `clockLive.js` from `gl/frameClock.mjs`), preserving `#458` freeze gates (`metroTickGated`).
- `app/src/state/phraseTick.selfcheck.mjs`, `app/src/hooks/usePhraseLoop.selfcheck.mjs`, `app/src/gl/clock.evolve.selfcheck.mjs` — pins exact 2-bar phrase wraps on the real `createFrameClock()` under a law-3 QUEEN tempo glide (90 → 140 BPM), duplicate-beat dedupe, `CLOCK_RESTART` re-anchor without spurious wraps, freeze-gate parity, and absence of a second rAF/interval counter.

## Verification

- `node src/state/phraseTick.selfcheck.mjs` — OK
- `node src/hooks/usePhraseLoop.selfcheck.mjs` — OK
- `node src/gl/clock.evolve.selfcheck.mjs` — 5/5 tests passed
- `node src/state/beatArbiter.selfcheck.mjs` — OK
- `node src/state/euclid.selfcheck.mjs` — OK
- `npm run lint` — clean
- `npm run format:check` — clean
- `npm run build` — clean

## Not done (by design)

- Phrase modes (`cycle-seed`, `step-ca`, `home`), AUDIO attack routing (`beatArbiter.js`), and the metro attack pulse remain untouched.
- No merge — waits on Matt's review and CI.
