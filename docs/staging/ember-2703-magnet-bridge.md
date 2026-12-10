# Staging report — ember/2703-magnet-bridge

**What:** agent-UI bridge controls for placing ferrofluid magnets (epic #2703). Unblocks the bench magnets micro-job: the pinned bench scene (SWARM BOIDS, BONE DUST, seed d3bc97b4) needs magnets so the snapshot can see DISH LIFE and FERROFLUID, and the recipe sets every scene field through `window.__KC_UI__` — but magnets could not be placed or read back through the bridge.

## The gap (verified live on current main by the agent2 lane)

- `act('transport.ferro-magnets', true)` only **arms** placement mode (`setDishFluidMagnetArm`); each magnet is then placed by a stage tap/drag (`app/src/gl/dishFluidMagnetsDom.mjs`).
- No registered control wrote the magnet list, and `state(['dishFluidMagnets'])` refused with `unregistered read path: dishFluidMagnets`.
- A keep record (`shelf.load`) does not carry magnets either, so there was no lawful bridge path at all.

## What changed

- `app/src/agentUi/uiRegistry.mjs` — one new control, `transport.ferro-magnet-place` (transport panel, beside the MAGNETS arm toggle):
  - channel: `store('placeDishFluidMagnet', ['$param.x', '$param.y'])` — the store's existing placement action (`app/src/state/slices/globalSlice.js`), fed by the two `$param.a.b` templates the registry header already documents (the same form `assets.tile-option` and `transport.hit-recall` use). **No DSL extension was needed and none was made** — the bridge's `resolveTemplate` already resolves `$param.x`/`$param.y` from the act's param object.
  - `act('transport.ferro-magnet-place', undefined, { x, y })` takes dish coordinates (0..1, y down) — the same coordinates the stage gesture passes.
  - reads: `dishFluidMagnets` — registering the read on the control is what adds the path to the bridge's `state()` allowlist (the allowlist is derived from the registry's read surface), so a recipe can verify count and coordinates after placing.
  - `source: 'gl/dishFluidMagnetsDom.mjs'` — the file that performs the placement on the performed surface and names the action literal (the registry's source pin).
  - stress: `probe` (the standing script reads only; the param is an object, the same posture as `transport.hit-recall`).
- `app/src/agentUi/uiRegistry.selfcheck.mjs` — extended in place (already registered in `app/selfcheck.manifest`; no new suite file). New behavioural section driving the **real** bridge `act()`/`read()`/`state()` against the **real** store:
  - the entry's channel is exactly the store `placeDishFluidMagnet` action with args `['$param.x', '$param.y']`, and `dishFluidMagnets` is on its reads and in `STATE_READ_PATHS`;
  - placing via the control appends the magnet, and the `act()` before/after readback shows it;
  - sanitization rides the store action (no second sanitizer in the bridge): `{x: 1.4, y: -0.2}` lands as `{x: 1, y: 0}`, a `NaN` point is dropped;
  - `read()` and `state(['dishFluidMagnets'])` return the live list;
  - the `MAX_MAGNETS` cap (8, `engine/dishFluid.mjs`) holds through the control — placing past the cap is a no-op, exactly as a tap on a full dish is;
  - the section leaves the store's magnet list empty when it finishes.
- `app/src/agentUi/agentUi.manifest.json` — regenerated with the repo's own generator (`node scripts/writeUiManifest.mjs`), never hand-edited. The diff is exactly the new control, its read path in the capability list, and the transport panel count 23 → 24.

## What did not change

- No changes to `globalSlice.js` — the existing `placeDishFluidMagnet` / `setDishFluidMagnets` actions are used as they stand.
- The performer's stage gesture path is untouched (`dishFluidMagnetsDom.mjs` unmodified); arming (`transport.ferro-magnets`) still works exactly as before. The bridge performs the placement **act**, not the gesture, and arming is not required for the control — stated on the registry entry itself.
- No other app behaviour changes; no new suite registration in `app/selfcheck.manifest`.

## Verification

- `node src/agentUi/uiRegistry.selfcheck.mjs` — OK (336 controls, 14 panels; manifest correspondence + channels + reads + sources pinned, including the new behavioural section).
- `node src/agentUi/uiManifest.selfcheck.mjs` — 11 checks passed (committed manifest byte-identical to a fresh generation).
- `node src/gl/dishFluidMagnets.selfcheck.mjs` — ok (4 groups).
- `npm run lint` — 0 errors (11 warnings, all pre-existing, none in the touched files).
- `npm run format:check` — clean (the one flagged file was the extended selfcheck; fixed with `prettier --write` on that file only, suite re-run green).
- `npm run build` — green (exit 0).
- Full selfcheck sweep (continue-on-error over all 946 command lines in `app/selfcheck.manifest`): **943 passed, 3 failed** — and the 3 failures are the known sandbox-environmental trio, none in or near the touched surface (this diff touches only the agentUi registry, its selfcheck, and the generated manifest):
  - `src/engine/kernel/bake/swarmWasm.selfcheck.mjs` — fails in this sandbox.
  - `src/fx/rollSafety.selfcheck.mjs` — headless-browser crash in this sandbox.
  - `src/gl/accum.selfcheck.mjs` — SIGABRT (exit 134) in this sandbox.
  All three fail identically on clean main in this sandbox (standing A/B-proven record); CI is authoritative for them. Every other suite — including all three targeted suites above and the neighbouring dish/fluid suites (`dishFluidMagnets`, `liveLoop.dishFluid` family, gpuCultureHost) — passed.
  - Sweep mechanics, for the record: the run was split by a sandbox runtime restart that wiped `/tmp` mid-sweep. The first 449 commands' results were observed live before the wipe (446 pass + the 3 environmental failures above); the remaining 497 commands were re-run from a persistent log and passed 497/497. 446 + 497 = 943, and every one of the 946 manifest commands is accounted for.
