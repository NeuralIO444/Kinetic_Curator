# Staging: CHROME, the metal fill (#2767) — paused, not ready

Paused on 2026-12-24: Matt put the creatures on stage first (#2828 to #2830), loot waits.

Done: the dial (`chrome`, `chromeHorizon`), `engine/chromeBody.mjs` (stops, ramp, shader, still gradient), the material slot's code, the contract key,
the panel row, the selfcheck.

Open:
- In the running app every chrome mark is one flat dark grey: `u_chrome` seems to reach the shader as zeros. Look at the variant programs' uniform upload first.
- `washBody` and `stippleBody` selfchecks pin the old decode text of `a_plate`.
- A contract check in `chromeBody.selfcheck.mjs`, the manifest, CH2 (which marks, by tag) and CH3 (Y2K proof).
