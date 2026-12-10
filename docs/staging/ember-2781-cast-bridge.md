# Staging report — ember/2781-cast-bridge

**What:** agent-UI bridge controls for CAST (issue #2781). Unblocks the capture rig's acceptance demo: the rig must re-capture the owed #2606 CAST captures — phone width, CAST on, one cast dealt, cast counts reading nonzero — driving the app through `window.__KC_UI__` only. The bridge had **zero** cast controls: it could not turn CAST on, and no read path exposed the standing cast, so a recipe could neither deal nor verify (the #2606 captures showed counts at 0 because no cast was dealt in that session).

## The gap (verified on current main)

- `app/src/agentUi/uiRegistry.mjs` had no cast control at all (the only "CAST" in the file was a note on another row).
- The CAST chip (`app/src/panels/layout/CastList.jsx`, top of BUILD ② CAST) flips the gate by emitting `Events.CAST_TOGGLE`; its counts are derived by `castListRows` (`app/src/panels/layout/castList.mjs`) from two module getters — `getCastBase()` / `getCastMarks()` in `app/src/curator/castTasteLive.js` — plus the store's `castHand`. That module state is the counts' home: the live loop hands the resolver's standing casts to it every frame (`setCastBase(getLastCasts(), getLastCastMarks())`, `app/src/gl/liveLoop.mjs`), and hands `null` while CAST is off. It is **not** store state and not render-only state — so the read is registered as a module read, the registry's established form for module-held state (`module:<module>#<export>`), not as an invented store mirror.

## What changed

- `app/src/agentUi/uiRegistry.mjs` — two new controls at the top of BUILD ② CAST (build panel count 99 → 101; 336 → 338 controls overall):
  - `build.cast` (toggle) — channel `bus('CAST_TOGGLE', '$toggle')`, reads `castOn`, source `panels/layout/CastList.jsx`.
    - **Channel choice, stated plainly:** the brief named the store's `setCastOn` with a `$toggle` channel. The performed control does not call `setCastOn` — no performed component does; the chip emits `CAST_TOGGLE` and the dispatch lands on `setCastOn` (`app/src/state/applyAction.js`: `case 'CAST_TOGGLE': return store.setCastOn(payload)`). The registry's own law is that a channel is the exact channel the control itself calls, and its source pin requires the source component to name the channel literal — a store channel sourced to `CastList.jsx` would fail that pin, because the file names `Events.CAST_TOGGLE`, not `setCastOn`. So the bridge actuates the chip's own emit, which reaches `setCastOn` through the app's own dispatch — the same endpoint, through the lawful path. Bus `$toggle` toggles are the standing form for this (`LIGHT_SET`, `AUDIO_TOGGLE`, `AUDIO_MONITOR`).
    - Because the channel is the performer's own flip, the loop's deal-on-enable (#2728, PR #2782) counts a bridge flip exactly as a performer's: off→on deals exactly one cast. Nothing about the deal was reimplemented here.
  - `build.cast-list` (readout, no channel) — reads `module:curator/castTasteLive.js#getCastBase` and `module:curator/castTasteLive.js#getCastMarks`: the same two getters the panel reads, so a recipe verifies a deal the way the chip counts it (`castListRows` / `rowCount` over the cast's heroes; MARKS from the stage). While CAST is off the hand-off is null and every count is 0 — the undealt state. Registering the reads also adds both paths to the bridge `state()` allowlist (derived from the registry's read surface).
- `app/src/agentUi/uiBridge.mjs` — the two `MODULE_READS` entries those reads resolve through (`curator/castTasteLive.js#getCastBase` / `#getCastMarks`) plus the module import. This is bridge wiring, the counterpart every module read in the registry has; no casting machinery was touched.
- `app/src/agentUi/uiRegistry.selfcheck.mjs` — extended in place (already registered in `app/selfcheck.manifest`; no new suite file). New behavioural section:
  - pins the entries' shapes (bus `CAST_TOGGLE` with `$toggle` payload; `castOn` read on the toggle; the readout channel-less with both module reads) and the three paths' presence in `STATE_READ_PATHS`;
  - wires the bus exactly as the app boots it (`wireEventBus(applyAction)`) and drives the **real** bridge `act()`/`read()`/`state()` against the **real** store;
  - off is the undealt state, and `act('build.cast', false)` while off is a no-op success — no flip, no undo step, no cast on the read (the CAST-off path is otherwise untouched);
  - off→on flips `castOn` through the real chain (emit → dispatch → `setCastOn`) with exactly one undo step, and the `act()` readback shows it;
  - the deal: one frame through the **real** resolver under the loop's discipline (the `liveResolve.castDeal` fixture — the seed never moves, the counted deal rides the input as `castDeal: 1`), then the loop's own hand-off `setCastBase(getLastCasts(), getLastCastMarks())`; after it, the registered read reports the dealt cast and the chip's own row math (`castListRows`) counts **nonzero heroes**; `state(['module:curator/castTasteLive.js#getCastBase'])` returns the same standing cast;
  - on→off (a bare toggle act) flips the gate back, and the loop's off hand-off (`null`) returns the read to the undealt state — no cast standing, every row counting 0;
  - the section leaves the store at its initial state and the module hand-off null when it finishes.
- `app/src/agentUi/agentUi.manifest.json` — regenerated with the repo's own generator (`node scripts/writeUiManifest.mjs`), never hand-edited. The diff is exactly the two new controls, their read paths in the capability list, and the build panel count.

## What did not change

- No changes to the casting machinery: `castLive`, `liveResolve`, and the `globalSlice` actions are untouched; the deal-on-enable behaviour shipped in PR #2782 is used as it stands.
- The performer's CAST chip path is untouched (`CastList.jsx` unmodified) — the bridge performs the chip's own emit, not a parallel write path.
- No new suite registration in `app/selfcheck.manifest`; the extended suite was already registered.

## Verification

- `node src/agentUi/uiRegistry.selfcheck.mjs` — OK (338 controls, 14 panels; manifest correspondence + channels + reads + sources pinned, including the new behavioural section).
- `node src/agentUi/uiManifest.selfcheck.mjs` — 11 checks passed (committed manifest byte-identical to a fresh generation).
- `node src/state/castToggle.selfcheck.mjs` — 8 ok (the gate itself, unchanged).
- `node src/gl/liveResolve.castDeal.selfcheck.mjs` — 5 checks ok (the deal-on-enable the bridge flip now triggers).
- `node src/panels/layout/castList.selfcheck.mjs` — 4 checks ok (the row math the verification read feeds).
- `npm run lint` — 0 errors (11 warnings, all pre-existing, none in the touched files).
- `npm run format:check` — clean (the one flagged file was the extended selfcheck; fixed with `prettier --write` on that file only, suite re-run green).
- `npm run build` — green (exit 0).
- Full selfcheck sweep (continue-on-error over all 946 command lines in `app/selfcheck.manifest`): **942 passed, 4 failed** — and of the 4, three are the known sandbox-environmental trio and the fourth passes alone:
  - `src/engine/kernel/bake/swarmWasm.selfcheck.mjs`, `src/fx/rollSafety.selfcheck.mjs` (headless-browser crash), `src/gl/accum.selfcheck.mjs` (SIGABRT) — all fail identically on clean main in this sandbox (standing A/B-proven record); nothing in this diff is near them (this diff touches only the agentUi registry, the bridge's module-read table, its selfcheck, and the generated manifest).
  - `src/loot/lootScan.selfcheck.mjs` — its "5,000 files plan in well under 200 ms" wall-clock check measured **207 ms** while two other sweeps ran concurrently on the shared sandbox CPU; re-run alone it passes (15 checks). A load flake, not a regression.
  - Sweep mechanics, for the record: a sandbox runtime restart killed the first pass at 319/946 recorded (the per-command log lives in `~/workspace`, so nothing was lost); the remainder was resumed from the log, skipping recorded commands. The resume wrapper was OOM-killed near the end, but only after every one of the 946 commands had its result recorded in the log — 942 PASS + 4 FAIL lines, each manifest command accounted for exactly once. `bgWhiteScene` (the governor-sensitive suite that stalled under load in an earlier lane's sweep) passed inside this sweep.
