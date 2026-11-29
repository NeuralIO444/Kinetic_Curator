# STAGING REPORT — #2564: DISH LIFE + FERROFLUID both on — Ferrofluid COUPLE slider and MAGNETS clip out of the bar

Branch: `fix/2564-ferrofluid-fit` (from origin/main 577bdb36b39c135274cc96d80aa51db8bcf5f926, verified by `git fetch` + `rev-parse` before branching)
Worktree: `~/workspace/kc-2564-build`
Issue read whole on GitHub before scoping (body; no comments).

## Root cause (verified on the current tree)

- The mechanism exists on current main exactly as the issue describes: `DishLifeChip.jsx` and `FerroFluidChip.jsx` each render three bare `RangeRow`s with class `dish-life-dial`, seated by `.dish-life .dish-life-dial { flex: 0 0 104px; width: 104px; }` in `app/src/styles/layout.css` (the #2504 widening, 72px → 104px).
- Both chips sit in `.master-left` inside `MasterBar.jsx`, beside LOIS/status/meters/budget/undo/CONSTRUCTS.
- `.master-left` was `overflow: hidden` with `flex: 1 1 auto; min-width: 0` (the #2501 B1 fix), and every child is `flex-shrink: 0` / the dish groups are `flex: none` — so when the combined width exceeded the cluster, the hidden overflow silently clipped the tail of the last group (FERROFLUID's COUPLE dial + MAGNETS), while `.master-right` (REC/TAKE/RUN, `flex: 0 0 auto`) stayed on screen right after the second Ferrofluid slider. Exactly the filed symptom.
- Measured on the pre-fix built tree with a Playwright probe (both modes switched on via the store): at a 1280px window the left cluster's scrollWidth was **1558px** against a clientWidth of 933px; the Ferrofluid group laid out at x 1135–1568, entirely past the transport. The both-on single row needs ~1558px + ~327px of transport + padding ≈ 1905px — it cannot fit one row at ordinary desktop widths without shrinking the dials, which the issue forbids as the fix.

## What changed (3 files, all in `app/`)

`src/styles/layout.css` — solve the fit by wrapping, never by shrinking:
- `.master-bar`: `height: 38px` → `min-height: 38px`, plus `flex-wrap: wrap` and `row-gap: 4px`. The bar keeps its 38px floor when everything fits one row and grows taller when it does not.
- `.master-left`: `overflow: hidden` → `overflow: visible`, plus `flex-wrap: wrap`, `row-gap: 4px`, `padding: 4px 0`. Dish groups are `flex: none` wholes, so a group that does not fit moves to the bar's next row entire — nothing inside a group is ever cut.
- `.app` grid: master-bar row `38px` → `auto` (`38px 26px 1fr auto auto 20px`) so the grown bar has a grid row to live in; the canvas row (`1fr`) absorbs the difference.
- The #2504 dial seat is untouched: still `flex: 0 0 104px; width: 104px`, 5px rail, 20×26 thumb.
- Comments in the CSS record the #2564 reconciliation of the #2501 B1 law: B1's goal (transport never pushed off-screen) stands and is still browser-pinned; the clipping mechanism that enforced it is what changed.

`src/styles/truncationOverflow.selfcheck.mjs` — the B1 pins reconciled to the new law (min-height + wrap + auto grid row; cluster wraps instead of clipping), with the reconciliation written into the file header. New browser pin (section B): both modes on at 1280px — all six dials render, each sits fully inside the master bar at exactly 104px wide, MAGNETS sits fully inside the bar, the bar grew past 38px, and the transport's right edge stays inside the window.

`src/components/tinyControls.selfcheck.mjs` — new #2564 source pins beside the B9 dial pins: bar + cluster wrap at a 38px floor, the app grid's master row is auto, and the dish groups / MAGNETS stay `flex: none` wholes so wrapping moves a group entire.

## Verification (all in this worktree, against the built tree)

- `tinyControls.selfcheck`: **OK (10 groups)** — was 8; the 2 new #2564 groups pass, B9's 104px pins unchanged and passing.
- `truncationOverflow.selfcheck`: **18 checks passed, browser section RAN (not skipped)** — includes the new #2564 both-on browser check and the standing B1 transport checks at 1280px and 1100px. Run twice (before and after Prettier formatting), green both times.
- Neighbouring suites: `dishLifeChip.selfcheck` 10 cases passed; `dishFluidChip.selfcheck` ok (4 groups); `dishPins.selfcheck` ok; `doctrineLayout.selfcheck` 25 checks passed.
- `npm run lint`: exit 0 — 0 errors, 11 warnings (pre-existing, in files this change does not touch).
- `npm run format:check`: **All matched files use Prettier code style!** (The two edited selfchecks were Prettier-formatted with `--write` and re-run green afterwards.)
- `npm run build`: succeeded (the truncationOverflow browser section builds the app itself on each run).
- Grep sweep before editing: `e2e/` and all selfchecks were grepped for the touched selectors (`master-bar`, `master-left`, grid rows, dial classes) — the only source-shape pins naming them were in `truncationOverflow.selfcheck.mjs` and `tinyControls.selfcheck.mjs`, both updated above. No e2e spec selects the changed surfaces.

## What I did NOT do

- Did not shrink the #2504 dials (still 104px, browser-asserted), did not touch the panel RangeRow standard, and did not touch any chip JSX — the fix is layout-only.
- Did not touch `creatureRig.js`, the creature expansion seam, or scene-contract creature fields (#2568 exclusion honoured; no creature files in the diff).
- Did not run the full selfcheck manifest sweep — the coordinator's publish ritual owns that; the suites covering this change plus lint/format/build were run here.
- Did not open a PR (per dispatch — the coordinator publishes). A temporary probe script (`app/probe2564.mjs`) was used for the pre-fix measurement and deleted before commit; an `npm install` lockfile touch was reverted, so the diff is exactly the three files above.
