# castRestartStability: pin GARDEN out of the CAST measurement

**Failure.** On some CI runners since GARDEN GD6 (#2965), CAST-on pair 2 misses its residue bound: worst channel 0.437
(bound 0.40), mean 0.0050, 2.8% of channels (the 4 cast cells). The numbers repeat exactly: on #2965's first run, on
#2966's re-run (0.406) and on #2972, a test-only PR on main.

**What is known.** In node, the live resolver comes back identical after a clock restart at every garden law, at 120 and
300 BPM, items and trail lines both. So the residue is in the browser draw. The leak is not yet traced (#2976).

**Change (Matt's ruling, 2026-12-21: pin GARDEN out of the suite).**

- `gl/resolveTap.mjs`: a test-only pin. While `window.__KC_EXPOSE_STORE === true`, an integer
  `window.__KC_TEST_GARDEN` is stamped as the live input's `garden` law. It is inert in production (the
  `__kcStill` convention) and is recorded like any input.
- `gl/castRestartStability.selfcheck.mjs`: the init script sets `__KC_TEST_GARDEN = 0`, so the suite measures CAST
  alone, as it was calibrated. The bounds are unchanged.
- `gl/resolveTap.selfcheck.mjs` 5: the pin is inert without the exposed store, stamps the law with it, and leaves the
  input untouched with no pin set.

**Proof.** resolveTap.selfcheck passes. ESLint and Prettier are clean. The browser suite runs past 10 min on this
2-core box, so CI is its proof.

Refs #2976 (the real leak).
