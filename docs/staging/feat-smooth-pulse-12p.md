# Staging Report — `feat/smooth-pulse-12p`

**Status:** Matt-requested motion feel fix (No issue, Refs `#3060`, `#1144`)

## Summary
Eliminates the short-jitter beat twitch and sets `PULSE` (`beatMetro`) to **OFF by default** so every idle stage breathes smoothly with the 12 Principles of Animation (zero pop, zero jitter, zero skip):

1. **`PULSE` (`beatMetro`) defaults to `false`** (`app/src/state/slices/layoutSlice.js:1144`): fresh launch opens calm with `TRAVEL: flow` + CHOREO breeze until the artist turns `PULSE` on or connects audio.
2. **Native 4-beat bar pace in `beatPulse.mjs`:** Stopped multiplying `beatTime` by `FEEL_BAR_BEATS` (`4×`), so `feel.mjs` `accentAt(beatTime)` runs at its real 4-beat bar pace (2.0 s at 120 BPM: 250 ms anticipation → 125 ms Easy-Ease swell → 1.375 s slow settle with 9% overshoot). Added a 1-bar smooth fade-in (`BEAT_RISE_BEATS = 4`), gentler amplitudes, bar-scaled overlapping action, and continuous bar-long arc sweep.
3. **Zero-pop `metroLiftSmoothed` in `liveLoop.mjs`:** Smoothly eases `PULSE` energy in/out over 420 ms instead of chopping up and down 120 times per minute on staccato metronome blips.
4. **Tests:** Added a 400-frame continuity/zero-jitter assertion to `beatPulse.selfcheck.mjs`, updated `beatClock.selfcheck.mjs` and `e2e/beat-metro.spec.js` for `beatMetro: false` default.

## Checks
- `beatPulse.selfcheck.mjs` (8/8), `beatClock.selfcheck.mjs`, `choreo.selfcheck.mjs` (25/25), `routesStartEmpty.selfcheck.mjs`, `lint`, `format:check`, `build`: all green.
