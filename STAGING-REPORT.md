# STAGING REPORT — issue #2507 (fix/2507-labels-scales)

Issue (verbatim title): "Stress UX: labels and scales that do not explain themselves (KERNEL abbreviations, STIMULI route depths)". Read whole on GitHub before building: body only, no comments. Base: origin/main 577bdb36b39c135274cc96d80aa51db8bcf5f926 (verified by `git fetch` + `rev-parse` in a fresh dedicated worktree, `kc-2507-build`).

## Verified on the current tree before building

- **B4 (KERNEL):** `app/src/panels/KernelPanel.jsx` rendered one `te-cell` button per registry module showing only the ≤4-char face (`tileFace(id)` in `kernelTiles.mjs`: constant→CONS, ca→CA, noise→NOIS, scent→SCEN, quadtree→QUAD, attractor→ATTR, nodes→NODE) plus `T<tier>`. The full id appeared only in the post-tap probe/detail line (`declLine`) and in hover/accessibility attributes — not visibly on the button.
- **B14 (STIMULI):** route depths are in each target's natural units (`gl/audioRoutes.mjs`: alpha clamp 60, hue ±180°, accum 0…40 in hundredths of trail keep per `gl/accum.mjs`, scale added to 1×). `STARTER_DEPTH` (gl/stimuliAuto.mjs) holds alpha 16 / accum 6 exactly as filed; the filed hue depth 20 is the conductor's route (curator/mindConduct.js). The effective gain (depth × target master modifier × master DEPTH — the `audioMatrixRows` convention) appeared **only in the depth control's tooltip**. Filed numbers reproduce under the typical masters {depth 0.65, scaleMod 0.45, alphaMod 0.25}: alpha 16 → ×2.600, hue 20 → ×13.0, accum 6 → ×3.9.

## What changed (labeling/explanation only — no gains, depths, or routing behavior touched)

1. `app/src/panels/kernelTiles.mjs` — tile descriptors now carry `name` (the full module id) alongside the unchanged `face`.
2. `app/src/panels/KernelPanel.jsx` — every tile button now renders the full name visibly on the button itself (a `kernel-tile-name` label span under the face, above the tier), widened min-width 52→76px; title and aria-label lead with the full name. Faces, tiers, probe behavior unchanged.
3. `app/src/panels/stimulus/routeDepthExplain.mjs` (new, pure) — per-target unit phrases for every `ROUTE_TARGETS` id, `effectiveGain(route, masters)` implementing exactly the `audioMatrixRows` gain formula, and `routeDepthExplanation()` producing "unit · range −… · effective gain ×… after the DEPTH / SCALE / ALPHA masters" from the control's own range (`routeDepthRange`).
4. `app/src/panels/stimulus/ModMatrix.jsx` — each route row now shows a visible gain line at the depth control (`eff ×<gain> · <target unit>`, class `stim-route-gain`); the depth tooltip carries the full helper explanation; a matrix note above the rows states depths are in each target's own units and what the eff line means. Masters are passed to rows from the panel's existing props.
5. `app/src/styles/panels.css` — `.stim-route-depth` wraps; new `.stim-route-gain` and `.stim-matrix-note` styles (dim, small, no new colors).
6. Exclusion honored: no creature files (`creatureRig.js`, creature expansion seam, scene-contract creature fields) touched; no STIMULI values retuned (a pin holds the shipped starter/new-route depths).

## Pins added / updated

- `app/src/panels/kernelTiles.selfcheck.mjs` — new #2507 group: every tile carries `name === id`; the seven filed modules keep their exact faces while their button names are the full ids; source pin that the KernelPanel button itself renders `{t.name}` (and its aria-label carries it).
- `app/src/panels/stimulus/routeDepthExplain.selfcheck.mjs` (new, registered in `app/selfcheck.manifest`) — 5 groups: (1) a unit phrase + range text for every route target; (2) helper effective gain equals `audioMatrixRows`' rendered gain for the filed routes and a target/input sweep, with the filed values ×2.600 / ×13.0 / ×3.9 exact; (3) explanation text names unit, control range, and effective gain per filed route; (4) panel-source pins for the visible gain line, the matrix note, and the helper wiring; (5) no-retune pins on `STARTER_DEPTH` / `NEW_ROUTE_DEPTH`.
- `app/e2e/routes-matrix.spec.js` — after RESET to the default table: the matrix note reads "own units", and route 1's visible gain line reads `eff ×0.111` (0.38 × SCALE 0.45 × DEPTH 0.65) with "size change, added to 1×". (Added, not run in this sandbox — e2e is the coordinator's/CI's lane; the same numbers are pinned in node by the selfcheck above.)
- Greps per discipline: all of `app/e2e/` for the old abbreviations/tooltip text — no e2e pin referenced them, and no displayed string was renamed (faces and the "depth" header are unchanged), so no re-pins were owed. Selfchecks naming every touched file were grepped and run (below).

## Verification results

- Change-covering suites, all PASS: kernelTiles, routeDepthExplain (5 groups), modMatrixDepth (5 groups), gl/audioRoutes, data/audioRoutes, gl/stimuliAuto, gl/masterGain, gl/routesStartEmpty, gl/patternAudio (7), gl/bandFeed, curator/trioLive (37), panels/loisLines (8), components/casingInCss, components/colorTribes (5), components/tinyControls (8 groups), components/feedbackVisibility (11 groups), data/labelCase, styles/truncationOverflow (17 checks — includes a full production build + browser section, so `vite build` is proven on this tree).
- `npm run lint`: PASS — 0 errors, 11 warnings, all pre-existing in untouched files (ShelfView.jsx, pipeline/DataExportRow.jsx, pipeline/LootRow.jsx).
- `npm run format:check`: PASS — "All matched files use Prettier code style!"
- Full manifest sweep (continue-on-error loop over all 859 manifest lines): ran ~65 minutes and was **interrupted by a runtime restart** before finishing; its /tmp logs were lost with the restart. At interruption it had progressed well past every suite covering this change with exactly two failures recorded, both environmental and both base-proven (next bullet). The coordinator's publish ritual should re-run the full sweep.
- Environmental failures, base-identical proof:
  - `src/engine/kernel/bake/swarmWasm.selfcheck.mjs` — fails with "cargo not found on PATH" (`which cargo`/`rustc`: absent in this sandbox). Tree-independent: its verify step shells out to a Rust toolchain that does not exist here.
  - `src/fx/rollSafety.selfcheck.mjs` — all pure-logic groups pass on both trees; the headless-GL browser section dies in this sandbox on both: on this branch "page.evaluate: Target crashed" (in-sweep) and an OOM kill standalone (6 GB sandbox); on a fresh detached worktree at clean origin/main 577bdb36 with identical node_modules it reached the identical point and never finished the GL section (killed at a 500 s timeout). No fx/GL/wasm file is touched by this diff. CI is authoritative for this suite.
  - One earlier batch-run failure of styles/truncationOverflow under concurrent load did not reproduce: standalone re-run passed 17/17.

## What was NOT done

- No PR opened (per dispatch — the coordinator publishes). No issue closure language used.
- The new e2e assertions were not executed in this sandbox (no live-browser lane for this builder); they are pinned equivalently in node selfchecks.
- The full manifest sweep did not complete in this lane (runtime restart, above) — remaining tail suites past the interruption point were not individually re-run; none of them reference the touched files (grep-verified list above was run in full).
- No retuning, no gain/depth/routing changes, no creature work (#2568 lane untouched), no #2069 STIMULI tuning.
