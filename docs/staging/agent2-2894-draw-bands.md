# Staging — WEAVE DO0 (#2894): drawBands + the drawLaw take stamp

Branch `agent2/2894-draw-bands`, off main `ea7973b`. Closes #2894. Epic #2903, spec `docs/design/weave-spec.md` §3.

## Rulings
- **W1–W4:** the stage paints a flat plane in authored bands, FLOOR → MARKS → TYPE → HEROES → LEAD. The lead paints
  last; mirror copies are peers of their originals; traces and grounds share the floor.
- **C-A:** the change rides a `drawLaw` take stamp, absent = today's order.
- **C-D:** a standing plate is the LEAD band.

## What it does
- **New pure module `engine/drawBands.mjs`:**
  - `BANDS`;
  - `bandOf(item, ctx)`: an explicit `band` field wins (DO3 tags the floor). Otherwise `castLead` gives LEAD,
    `castSlot` gives HEROES, and a poem stamp (`field-…` key, mirror copies included) gives LEAD when the poem leads
    or is a standing plate (`ctx`), otherwise TYPE. Everything else is MARKS. Items keep their shape, because the band
    is read off fields the stage already carries.
  - `drawBands(items, ctx)`: a stable partition.
- **The drawLaw stamp**, in the motionLaw pattern:
  - `DRAW_LAW_VERSION = 1`;
  - `LIVE_DRAW_LAW = 0`, which DO1 (#2895) moves to 1 when the stage actually paints in bands, so no take ever claims
    an order its frames were not painted in;
  - `drawLawStamp` / `checkDrawLawStamp`, fail-closed.
- **`gl/performanceFile.mjs`:** a recorder option `drawLaw` (default live), stamped only when not 0, and checked in
  `checkPerformance`.
- **`gl/takeManifest.mjs`:** the field note and source for `drawLaw`, plus `drawLaw` in the all-stamps run.
  `take.manifest.json` was regenerated. In `takeManifest.selfcheck`, a draw-stamped run joins the key universe and
  `engine/drawBands.mjs` joins the format-module imports.
- **Nothing on stage calls `drawBands` yet**, so every frame, take and golden is unchanged.

## Verified (branch tree)
- New `engine/drawBands.selfcheck.mjs`, 8 checks:
  - the band law;
  - the lead paints last;
  - stability inside every band, with the bands contiguous;
  - purity;
  - mirror copies stay with their source band, right after the original;
  - the stamp door;
  - an absent stamp is the default take byte for byte, and a law-1 take validates while junk is refused.
- The 69 suites touching the performance file, playback, the take manifest, verify and the retro capture all pass.
- The manifest and contract checks pass: selfcheck, kcContractPin, kcRecordContracts, kcProjectFormats and the take
  manifest.
- Lint and prettier are clean.

## Choices for Matt
None. All of the W and C rulings in play here are settled.
