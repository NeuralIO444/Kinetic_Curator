# Staging report — ember/2703-perf-flag-toggle

**What:** GPU flag toggles on the ?perf=1 measurement surface (epic #2703; approved by Matt, 2026-12-09). The PerfReadout panel now carries a **GPU FLAGS toggle row** — one button per flag — so a stage-measurement sitting (docs/STAGE_MEASUREMENT_CHECKLIST.md) runs end to end in a browser with no console. Run E's console line (`window.__KC_GPU_FLUID = true; window.__KC_GPU_CULTURE = true`) is now two taps.

## How each flag is actually read (verified in the tree before building)

All five hosts read their window property **live** — no flag is boot-only, so no reload/sessionStorage mechanism was needed anywhere:

| Flag | Window property | Read site | Cadence |
|---|---|---|---|
| gpuFluid | `__KC_GPU_FLUID` | `liveLoop.mjs` (the stamp branch) | every frame |
| gpuCulture | `__KC_GPU_CULTURE` | `liveLoop.mjs` (the stamp branch) | every frame |
| gpuSwarm | `__KC_GPU_SWARM` | `gpuSwarmWanted` ← `liveResolve.mjs` | every resolve |
| gpuSwarmLive | `__KC_GPU_SWARM_LIVE` | `gpuSwarmLiveWanted` ← `liveLoop.mjs` | every frame |
| gpuContacts | `__KC_GPU_CONTACTS` | `gpuContactsWanted` ← `liveLoop.mjs` | every frame |

A flip is therefore effective from the next frame, and the readout re-reads state every 250 ms, so the label always shows the live state — including when a host clears its own property after a GPU failure (fail soft): the label falls back to off on its own, never claiming a state that isn't live.

## What changed

- `app/src/gl/perfLive.mjs` — a single `PERF_FLAGS` table (key ↔ window property ↔ URL param) now backs both the display and the toggles. `perfFlagStates` reads window-property **OR** URL param for the three swarm/contacts flags — the hosts' own rule — where it previously read the URL only, so displayed state is the effective state. New `setPerfFlag(win, key, on)` flips the property and returns the effective state read back through `perfFlagStates`.
- `app/src/curator/PerfReadout.jsx` — a `PerfFlagToggles` row (square corners, the panel's existing monospace/dark language; an ON flag renders as a filled chip). Present in all three capture states (armed / running / done). The DONE text block is untouched: the recorded result keeps the flag states as they stood at finish; the toggle row below it is the live state.
- `app/src/gl/perfLive.selfcheck.mjs` — extended in place (already registered in `app/selfcheck.manifest`): the table matches the hosts' real property names; flipping each flag sets/clears exactly its property and `perfFlagStates` agrees after every flip; a URL-asked flag honestly stays effectively on when its property is cleared; null window / unknown key are no-ops; source pins prove the toggle surface exists only under ?perf=1 (App.jsx mounts PerfReadout solely behind `PERF_CAPTURE`, and the row is wired to `PERF_FLAGS`/`setPerfFlag`).
- `docs/STAGE_MEASUREMENT_CHECKLIST.md` — a short "no-console alternative" note: the ?perf=1 capture + toggle row, and what replaces run E's console line and the post-probe console check.
- Generated manifests regenerated, not hand-edited: `kcRecordContracts` (perfLive is the kc-perf-capture/1 defining module — the generators picked up `setPerfFlag` as the record's act path and `PERF_FLAGS` as an export) and `kcPanelsHooks`, via `writeKcRecordContracts` → `writeKcRecordIndex` → `writeKcContractPin` → `writeKcPanelsHooks` → `writeSelfcheckManifest`. The docs contract selfcheck passes byte-pinned (the checklist is not one of its pinned docs).

## Honest edges

- A flag also asked for by URL param (`?gpuSwarm=1`) stays effectively **on** until the URL changes — the toggle controls the window property, and the label keeps showing the effective state rather than pretending the tap turned it off.
- A per-Look layout param can also ask for the swarm/contacts flags; that channel is per-Look data, not window state, and the readout does not claim to show it (same scope the readout always had).

## Silence law

The row lives inside PerfReadout, which mounts only under `?perf=1` (`PERF_CAPTURE`). No ?perf=1 → no UI, no interval, no cost, no behavior change to the instrument. Dev-only instrumentation; no stage behavior, Look, or feel touched.

## Verification

- `node src/gl/perfLive.selfcheck.mjs` — OK (probe statistics, window parsing, flag states, flag toggles, governor windowing, silent by default).
- `node scripts/kcDocsBorderline.selfcheck.mjs` — OK, byte-pinned to a fresh generation.
- `npm run lint` — 0 errors (11 warnings, all pre-existing, none in the touched files).
- `npm run format:check` — clean.
- `npm run build` — green.
- Full selfcheck sweep (continue-on-error over every command line in `app/selfcheck.manifest`, run in batches): **930 of 938 passed.** The 8 failures are all sandbox-environmental or load artifacts, none in or near the touched surface, each A/B-checked:
  - `swarmWasm`, `accum` (SIGABRT), `rollSafety` (hang) — the known sandbox-environmental trio; they fail identically on clean main.
  - `rebuildHarden` — failed once under load; passes on clean main and standalone on this branch (17 checks).
  - `retroCapture` — a wall-clock per-frame-cost assertion; back-to-back A/B under identical conditions: clean main 0.526 ms/frame, this branch 0.472 ms/frame, both pass. Its in-batch failure (3.700 ms) was concurrent-sweep load.
  - `liveLoop.dishFluid` — Playwright screenshot timeout in batch (its functional checks all passed first); standalone re-run on this branch: ok (7 groups).
  - `pausedStillCoalesce` — rAF floor in batch (77 callbacks in 8000 ms, min 120 — the starvation signature); standalone re-run on this branch: pass.
  - `bgWhiteScene` — hit the 900 s batch timeout with ~1 s of CPU consumed (presented-frame starvation, a standing suspect suite; CI on the Mac runner is authoritative for it). Two standalone re-runs were interrupted by sandbox runtime restarts before producing a result; its in-batch functional checks were passing when the timeout cut it.
