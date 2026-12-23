# The lint knows an undefined name in the engine

No issue. `.mjs` files, which are most of the engine, were linted for determinism only. A forgotten import passed lint, the build and every node check, and stopped the stage: it happened twice this week and was caught only by filming the app.

- `no-undef` is on for `src`, `scripts` and `e2e` `.mjs` files, with browser, worker and Node names known.
- It found one leftover: an unused helper in `castLean.selfcheck.mjs` that named something never defined. Removed; the check itself is unchanged.
- No behavior changes.
