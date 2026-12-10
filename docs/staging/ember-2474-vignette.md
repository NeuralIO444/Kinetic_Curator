# Staging — #2474 follow-up: vignette declared FORCE (branch ember/2474-vignette)

One commit, stacked on `origin/ember/2474-one-dish` @ ae773488 (PR #2785, still open).
Publishes only after #2785 merges, rebased onto main then. No PR — Ember QAs and publishes.

## The ruling

Matt's ruling 4 on #2474 (2026-12-09): **Vignette = FORCE** — it pulls marks toward centre.
It was the one op held out of #2785's declarations (`MATH_OP_ACTIONS_PENDING`) because both
readings were defensible; this build declares it and implements the pull.

## The magnitude law — grounded in the op's own maths

The #2785 builder flagged that a force magnitude law had no source in the op's maths. It does:
`MATH_VIGNETTE_FS` (gl/effects/mathShaders.mjs) computes at every point of the frame the
multiplier

    v = 1 − amount · smoothstep(0.6, 1.4, dist),   dist = length of the centred,
        roundness-shaped offset ((uv − 0.5) · 2, x squashed by mix(1, 0.75, roundness))

— the fraction of light the op lets a point keep. The pull applies the op's own multiplier to
the other thing a mark has at that point, its distance from centre: at seam strength `s` the
mark's radial offset scales by `1 − s · falloff`, so at full strength a mark keeps exactly the
fraction `v` of its centre-distance that the shader lets the light at its position keep. The
dial wet-blends the pull in the same form it wet-blends the tone. Every number in the law
(amount, the 0.75 roundness squash, the 0.6/1.4 edges) is the op's own; no constant was
invented. Had this reading not existed, the brief's stop rule applied — it does, so the build
proceeded.

## What shipped

- `fx/mathFilters.js` — `vignette: 'force'` in `MATH_OP_ACTIONS` (in catalog order);
  `MATH_OP_ACTIONS_PENDING` is now `[]` (the export stays: it is the seam's holding list for
  any future genuinely ambiguous op). Comments updated to record ruling 4.
- `engine/dishMath.mjs` — the force response: `hasMathForce`, `mathVignetteFalloff` (the CPU
  mirror of the shader field), and `applyMathPull` — an applyRiftShear-shaped position pass:
  force ops act in chain order, each at the position the previous left; still-pinned marks are
  exempt; the returned undo restores the cached SoA positions, so the geometry cache never
  sees the pull; an inactive pull (no force op / strength 0 / degenerate frame / nothing in
  the field's reach) returns null and never touches the SoA. Cost registered as
  `math/dish-force`, tier 1, measured ≈0.15 ms @800 marks (median of 25 runs).
- `engine/buildPlacements.js` — the pull runs as a position pass right after the rift shear
  (the MATH stratum sits above FX, so it has the last strata word on position; transport then
  treats the pulled position as home, exactly as it treats the sheared one), undone in reverse
  order with the other passes. Import + param doc updated.
- `gl/dishMath.mjs` — comments only: the seam's shape is unchanged (`{ ops, strength }` rides
  whole; buildPlacements applies each op by its declaration), so **no liveResolve edit is
  owed** — a vignette-only MATH layer simply becomes a seam source, like any declared chain.

## Parity

Anything outside vignette's new reach is byte-identical: the 11 tone declarations and their
maths are untouched; a chain with no force op never runs the pull (the tone-only seam produces
the same SoA as #2785 — suite-proven in dishMath §6/§8); strength 0 is the baseline value for
value; no default layout key was added; no manifest moved (no new suite, no new control — the
dishMath suite was extended in place and prettier-formatted). No pin outside the dishMath
suite moved; inside it, the pins that recorded the pending state (§1 pending list, §5
vignette-is-not-a-source, the declared-subset expectations) were re-pinned to the ruled state
with the reason stated in the section comments.

## Verification (final tree)

- `engine/dishMath.selfcheck` — extended: §1 declarations under ruling 4 (all twelve declared,
  pending empty, responses match declarations); §5 the seam (a vignette-only layer is now a
  source; ops ride whole in chain order; the action filter narrows both ways); new §7 the
  falloff hand-computed from the shader (centre/dead-zone/edge/corner, roundness squash,
  descriptor defaults) and the pull (grounded amounts at strength 1 and 0.5, the undo, still
  pins, inactive shapes, two-vignette composition = sequential application); new §8
  buildPlacements (positions pulled by the field at each base position, colours/scales/alphas
  the baseline's, strength 0 identical, pooled second build does not compound). **ok.**
- Culture family (109 suites: culture*/dish*/weather*/rift*/math + buildPlacements, kineme,
  travel, costRegistry, parity sims): **all green.** One environment note: the six browser
  suites (gl/kineme*, gl/liveLoop.dishFluid) failed on the first pass with a Playwright
  `ProgramLinkError` — the fresh worktree had no `app/node_modules`; after `npm install` all
  six pass, and they also pass on the unmodified parent tree (ae773488). Not a code failure.
- Lint: 0 errors (11 warnings, baseline). format:check clean. Build green.
