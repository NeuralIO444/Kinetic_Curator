# Staging — #2474 the one-dish remainder (branch ember/2474-one-dish)

Three ruled pieces, three commits in dependency order, plus one verification commit.
Base: origin/main f9d1d9d6. No PR — Ember QAs and publishes.

## The pieces

1. **dishMath seam** (7b6c4f6b) — MATH layers act on the marks below. Matt's per-op split
   ruling as data beside the op list (`fx/mathFilters.js` `MATH_OP_ACTIONS`): the eleven
   pointwise ops declare **tone**; their CPU mirrors of the mathShaders live in
   `engine/dishMath.mjs` (chunk-reference twins, clamp for clamp); `gl/dishMath.mjs`
   resolves the nearest MATH layer above with a declared op against the layer's MATH dial
   (`layoutParams.dishMath` — no default key, the riftShear precedent, so no recorded hash
   moves); buildPlacements retints after the dish's own responses. Dial surface mirrors
   RIFT: LayerRows MATH row, layerRows group + hint, agent-UI lpRow.
   **Vignette is NOT declared** — see "Open question" below.
2. **The rift split** (a1967fc2) — a mark whose ink box crosses a band boundary divides at
   the band; pieces tile the extent (fold-invariant fractions), piece 0 keeps the item key,
   each piece takes its own band's shear, split marks skip the centre shear, still-pinned
   marks never split, the Riso field Look never arms it. Expansion runs after the pool
   stash, before the mirror.
3. **Grain weather** (2c0f466d) — `grain-settle` joins the WEATHER registry (fine 1-octave
   speckle, freq 48, tier 1, measured ≈0.35 ms @800 marks); the two weathers resolve
   independently in `gl/dishWeather.mjs` under the one WEATHER dial; buildPlacements thins
   item alpha by `weatherAlphaScale` at both item paths, composing with the mist's thin.
   No colour change, no jitter; the settle creeps at 0.004 z/s (mist: 0.02).

## Open question for Matt (banked, does not block the rest)

**Vignette's dishMath declaration.** It is the catalog's one spatial op, and both readings
are direct: *force* (a centre-pull — its own panel hint says "Pulls the eye to the middle
of the frame") or *tone* (marks retint by the falloff at their own position — the exact
analogue of every other op's reading). The force's magnitude law has no source in the op's
maths, so I did not guess: vignette sits in `MATH_OP_ACTIONS_PENDING`, the seam skips it,
and declaring it later is a one-line change plus its response. **Recommendation: force** —
it is the only op that would give MATH a force at all under the per-op split, and its
falloff already defines a centre-directed field; tone would make it a second,
position-dependent darkening on top of the fold's own vignette.

## One-writer step owed at publish (dishMath only)

The seam is complete and proven at the buildPlacements level (the same level the
weather/rift connectors are suite-proven), but it is **not yet live on stage**:
`gl/liveResolve.mjs` is one-writer and this lane did not edit it. It needs, beside the
rift spread (~line 1693):

```js
import { mathArgs, MATH_KEY } from './dishMath.mjs';
...
...mathArgs({ layers: input.layers, layerId: layer.id, math: layoutParams[MATH_KEY] }),
```

The rift split and grain weather needed no such step — riftArgs/weatherArgs already spread
generically, and both pieces are live through the standing call sites.

## Verification (all on the final tree)

- New/updated suites: engine/dishMath (declarations cover the catalog, per-op maths
  hand-computed from the shaders, chain order, wet blend, gating, buildPlacements parity +
  no compounding), engine/riftShear (live-frame section re-pinned for the split law +
  geometry/expansion sections), gl/dishWeather (§2/§5 re-pins + grain section),
  engine/weatherGrain (thin-verb alphas, field-following, composition, no compounding).
- Culture family: all 20 suites green.
- Full sweep (943 suites, continue-on-error): **936 pass**. The 7 fails, dispositioned:
  - field/registry, kernelTiles, kcContractPin — this build's own roster/manifest pins;
    fixed (below) and re-run green.
  - liveLoop.dishFluid — Playwright screenshot timeout under full-sweep load; re-run on
    the final tree on a quiet box: green (7 groups).
  - swarmWasm (no cargo in the sandbox), accum (SIGABRT, exit 134), rollSafety (headless-GL
    crash) — each reproduced identically on a clean-main checkout in this sandbox:
    environmental, not this build.
- Lint 0 errors (11 warnings, baseline). format:check clean. Build green.

## Loud re-pins (every pin this build moved, each with its reason in-file)

- `engine/riftShear.selfcheck` live-frame section — the split changed the law (an on-frame
  now has more items than the off frame); unsplit marks still assert the slice-1 centre
  shear exactly.
- `gl/dishWeather.selfcheck` §2 (grain-only stack left the gate list — it is active
  weather now) and §5 (roster 1 → 2).
- `engine/kernel/field/registry.selfcheck` weather baseline `['haze-air']` →
  `['haze-air', 'grain-settle']`.
- `panels/kernelTiles.selfcheck` weather row (tiles, faces HAZE/GRAI, counts n: 2).
- `panels/layout/layerRows.selfcheck` (six rows → seven; hint gains the MATH line) and
  `agentUi/uiRegistry.selfcheck` exile pins (dishMath joins riftShear in
  READ_DEFAULTED_KEYS / LP_STOPS_NO_TABLE / LP_RANGE_NO_SPEC).
- `src/agentUi/agentUi.manifest.json` regenerated via `scripts/writeUiManifest.mjs`
  (kcContractPin C7); `app/scripts/selfcheckSystem.manifest.json` regenerated via
  `scripts/writeSelfcheckManifest.mjs` after registering the two new suites.

## Parity statement

Anything no ruling covers is byte-identical: dial-off / no-source shapes return the same
frozen NONE objects; the MATH dial adds no default layout key; a haze-only stack's
weatherArgs keep the exact pre-#2474 shape; grain at rest and the split unarmed leave
buildPlacements' items value-for-value the baseline's (suite-proven); Life is never drawn
by any piece; no one-writer file was touched.
