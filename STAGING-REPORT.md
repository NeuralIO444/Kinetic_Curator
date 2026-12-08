# STAGING REPORT — #2186 (K1): the stage checklist now turns the GPU fluid on

Branch `agent2/2186-k1-checklist-ferrofluid`, off main `9acedad`. Docs only. Prose reference to #2186 (no `Closes`).

## Premise check: K1 has no code slice left
- GPU Gray-Scott kernel, resolver seam, host, live-loop wiring (OFF behind `window.__KC_GPU_FLUID`) and the take stamp are on main (`docs/K1_RESOLVER_SEAM.md` §4).
- The S3 field-body draw was superseded (Matt, 2026-11-30).
- Open on #2186: the stage-hardware readback measurement (Matt, on the Mac and iPad), then whether the flag goes on by default.
- #2187 (K2) and #2188 (K3) stay open until the same measurement (Matt, 2026-11-30).

## The fix
`docs/STAGE_MEASUREMENT_CHECKLIST.md` never mentioned FERROFLUID. The GPU fluid runs only while FERROFLUID is on, so runs E and J as written would not have measured K1.
- The test scene now includes FERROFLUID on, with what survives a reload and what does not.
- Added a console check that both GPU paths were still on after the probe (a failing path switches itself off).

## Verified
- On this machine (SwiftShader): `gpuFluidHost.selfcheck` OK; `parity/fluidSim.selfcheck` OK (GPU agrees with JS at 60 steps, same character at 600, 30,000-step soak stable).
- `npm run selfcheck` exit 0 with the browser hidden. Lint 0 errors (11 warnings). `format:check` clean. Build OK.
- The checklist steps were not run in the app or on hardware.

## Noticed, not changed
Section 3 still calls #2295 (2,048 cap) unmerged; the 2026-11-30 ruling says it stays merged.
