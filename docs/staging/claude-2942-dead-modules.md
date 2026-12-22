# Delete the unused modules (#2942)

Matt's ruling, 2026-12-21: delete all three.

- **Removed:** `components/DavisSigil.jsx`, `engine/herdingLean.js`, and the `components/sliderBounds.mjs` +
  `hooks/useSliderBounds.js` pair. Nothing imported them.
- **Kept:** `curator/davisSigil.js`, because `roomDither.js` draws Davis from it. The `.davis-sigil` CSS stays too: it is
  now unused, but a test reads it, and removing it is a separate change.
- **Tests:** two suites read the deleted component as text. Those lines are gone; the checks on the live module stay.
- **The app does not change:** a build before and after has the same output, apart from source maps.
- **History note:** `docs/research/motion-systems-audit-2026-11-19.md` lists the herding lean as "built & live". It was
  never wired. That audit is dated, so it is left as written.
