# GARDEN: stacked waves (part of #2980)

**What changed.** A mark in GARDEN used to swing on one plain wave. A Canon style may now wear a second wave on top of it (`engine/gardenStack.mjs`, HYPE's oscillator amplifiers and clipping):

- **swell**: a slow wave, one 16-beat phrase long, brings the swing up and lets it go again. Japanese, engraved, organic and op (down to a fifth, up to 1.5 or 1.6 times), grunge and techno (down to two fifths, up to 1.25 times).
- **flat**: the wave is cut at the top, so the mark travels, rests, travels back and rests. A cut wave is steeper, so it runs at half time and keeps about 85 percent of its travel. Memphis and marks.
- Swiss, bauhaus and pixel stay as they were: their square wave already rests.

DAVIS deals it, seeded: two phrases of three wear the stack, the third runs plain. The one-beat crossfade between phrases carries the change.

**What stays.** The speed ceiling counts the steeper slope and the higher peak. Garden law 11 turns it on; a take recorded under laws 1 to 10 replays as it moved.

**Choice for Matt.** Which styles wear which wave, how far each goes, and how often (two phrases of three). All of it is data in `data/canon/garden.js` (`CANON_STACKS`) and `STACK_SHARE`.

**Checks.** `engine/gardenStack.selfcheck.mjs` (6; TASTE reads the stacked wave too), the garden suites, and a before and after film from the running app.
