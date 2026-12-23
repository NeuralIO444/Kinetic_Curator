# #2707 step 1: the training pool deals what a scene carries

`studio/pool_recipes.mjs` rolled layouts only, so every image in a taste pool carried the base project's own effects,
patterns and math. A retrain on that pool could not learn anything about them, and CURATE's effect swap (step 2) needs a
head that has.

Each recipe now also deals, from streams of its own:

- 0 to 3 effects, by the chaos roll's rules (`fx/rollSafety.js`: never INVERT, a gentle HAZE; the glow goes under the halo), without the slicer, which a still cannot show;
- the pattern track by `rollPatternLayers`, and one on a quarter of the recipes when the base has none;
- the math track by `rollMathLayers`, with its own one-in-four chance.

The layouts and seeds of a given `--seed` are the ones it always gave. `--layout-only` writes the old pool.

Choice for Matt: KINETIC itself never adds a pattern track (his ruling of 2026-10-08). The pool does, on a quarter of its
recipes, because the head cannot weigh what it never sees. It changes nothing on stage.

Checks: `studio/pool_recipes.selfcheck.mjs`. The retrain itself is Matt's, on the Mac Studio (docs/MLX_CURATOR_RUNBOOK.md).

Fixed on the way: `studio/render.mjs` did not know a MATH track and drew it as a second copy of the marks, so every still of a
project with one was wrong. It is now the grade the live stage draws.

Also fixed on the way: a roll deals a softer THRESHOLD (`fx/rollSafety.js`, cause 5). At its default it cuts at half
brightness, and a dark scene has almost nothing above that: GLITCH and MEGACITY rolls came out black (coverage 0.01 to 0.04).
A rolled one starts at level 0.3 with softness 0.5. One added by hand still starts at its default.

Choice for Matt: that softened THRESHOLD.
