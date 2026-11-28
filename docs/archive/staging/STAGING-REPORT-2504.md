# STAGING REPORT — #2504: tiny and unlabelled controls (bottom-bar sliders, exact-editor squares, hit delete)

**Branch:** feat/2504-tiny-unlabelled-controls · **Base:** d5b52698 (current main, UX #2503) · **Verdict: BUILT — all three filed findings answered; QA round 2 CLEAN; the three sweep failures are each proven sandbox-environmental from their own logs.**

Issue #2504 (verbatim title: "Stress UX: tiny and unlabelled controls (bottom-bar sliders, exact-editor squares, hit delete)") bundles three findings from Ember's 2026-11-24 live stress session (B9, B15, B22; full text in `goals/kinetic-curator-generative-art-instrument/hidden_files/stress-session-2026-11-24.md`). It has no comments; the body is the whole spec. No earlier PR references the issue (`gh pr list --search 2504` is empty). Built under Matt's full-auto grant as extended to the UX eight (2026-11-28: "Merge it — UX eight goes full-auto too").

## 1. What was built, per finding

- **B9 (Dish-life and Ferrofluid footer dials are ~20px white squares) — fixed.** The dials are `RangeRow` bare seats (`.dish-life-dial`, three in `DishLifeChip.jsx`, three in `FerroFluidChip.jsx`): 72px of travel behind the standard 14×18 thumb on a 3px, near-invisible rail — what reads on the dark bar is the thumb alone, a ~20px white square, and a 0–100 range compressed into 72px drags coarsely. Scoped to the dial seat in `layout.css`: the seat is now 104px wide, the rail is 5px at a visible 0.28 white, and the grab square is 20×26 (webkit + moz, thumb centred on the rail). The panel RangeRow standard in `controls.css` (14×18 thumb, 3px rail) is untouched — the suite pins that it stays untouched, so this is not a second slider feel, it is the footer seat made grabbable.
- **B15 (the exact-editor button is a small unlabelled square; its function is only in its tooltip) — fixed, with the diagnosis stated plainly.** On the current tree the small square beside each mode value is the **lock pip** (`.te-lock`, '▫'/'▪'); the exact editor actually opens by tapping the readout (`ModeRow.jsx` shelf + block seats, `ValueButton.jsx`), a gesture carried only by the readout's tooltip — which is why the pip read as the editor button live. The fix answers both halves: every readout now wears a visible **✎ cue** (`.te-edit-cue`, dim — never the value's amber, DS r5) so the tap-to-edit gesture is on the surface, and the pip itself is widened 26px → 32px at the readout's own 30px height with a larger glyph. No gesture changed: the readout still opens the editor, the pip still toggles the drift lock.
- **B22 (hit duplicate/delete are tiny icons; delete removes immediately, no confirmation, the keep stays) — fixed.** `.hit-pill-act` grows 32px → 40px with a larger glyph (both actions). Delete now confirms first, through the tray's own established pattern (CLEAR already confirms via `window.confirm` + `hitsCopy.mjs`): the new pure helper `confirmRemoveHitMessage(name)` names the hit and states the stake — "Remove GORSE from the setlist? The keep stays." — with a generic fallback for an unnamed hit. Duplicate and the keeps ledger are untouched.

## 2. The pin

`app/src/components/tinyControls.selfcheck.mjs` — 8 groups, registered in `app/selfcheck.manifest`. It pins, per finding: the dial seat's 104px width; the 5px rail and 20×26 thumb in both engine rules; both chips still seating three dials each and the panel thumb standard unchanged; the edit cue's presence in all three readout seats and its dim styling; the lock pip's 32px/30px seat; the remove-confirm copy's exact strings (named, empty, null, whitespace); the confirm-before-emit ordering inside the delete handler itself; and the pill actions' 40px seat.

Discrimination, verified firsthand by both QA rounds: on a detached base worktree at d5b52698 with only the suite and the pure helper copied in, the suite fails at the first B9 assertion ("the dial track is long enough to drag precisely" — base is 72px), exit 1. It fails for the filed reason, not for a missing file.

## 3. What did not change

No files under `state/`, `engine/`, `composition/`, `hooks/`, or `gl/`. No store fields, no event flows (the remove emit is the same event, now behind the confirm), no slider behaviour anywhere outside the footer dial seat's CSS. The B15 cue is `aria-hidden` decoration on buttons whose aria-labels already spoke the gesture; accessible names are unchanged.

## 4. QA

Two rounds, both against the issue and `docs/AGENT_SOP.md`.

- **Round 1 — NOT CLEAN, one blocking finding, fixed.** The ✎ cue changed the block readout's full text, breaking two e2e exact-text assertions the build had missed (Playwright `toHaveText` is a full-text match, not a substring): `pattern-controls.spec.js` (grout readout '—') and `fx-row-opens-editor.spec.js` (wet readout '50%'). QA also verified the other named specs survive by reading their assertions, and confirmed scope, honesty (including the B15 diagnosis), DS discipline, pin discrimination, and 14 neighbouring selfchecks. **Fix (commit 58ddeee6):** both assertions re-pinned to the rendered text ('— ✎' / '50% ✎', reason on the line — the same treatment `hits-pill.spec.js` got for the B22 confirm), and the pin's B22 ordering assertion strengthened to order confirm-before-emit inside the delete handler rather than at the import line (round 1's non-blocking nit N-4).
- **Round 2 — CLEAN.** Fresh reviewer: re-verified both re-pins against the rendered readout text, ran a full e2e grep pass (exact-text, `textContent` equalities, anchored `hasText`) over every surface the diff touches — the two re-pinned assertions were the only exact-text ones; re-ran the load-bearing suites (tinyControls, feedbackVisibility, hitsClear, truncationOverflow, radii, dishLifeChip, dishFluidChip, rangeRow) all green; re-verified base discrimination and the full-diff scope.

Two non-blocking notes carried for Matt's review checklist, not fixed here:

1. **Master-bar fit with both chips on (round 1, N-2).** `.master-left` is `overflow: hidden` with non-shrinking children (#2501 law), and the two chips sit last in it. Each chip, while on, now adds +96px of dial width (+192px with both on). The #2501 law protects the transport absolutely; at narrow window widths the cost would land on the last dials (Ferro's) via clipping. Dials render only while a chip is on, and no pin covers the both-on fit. **Review this:** turn DISH LIFE and FERROFLUID both on at your normal window width and confirm nothing clips.
2. **Hit pills grow ~8px taller (round 1, N-3).** The 40px actions exceed the pill main's 32px min-height, so the HITS row stands slightly taller while hits are present. The tray row is auto-height; nothing fixed is violated. That growth is the filed fix (bigger targets) made visible.

## 5. Verification (this tree)

- `npm run lint` — 0 errors (11 warnings, all pre-existing; the one in `FavoritesTray.jsx` is byte-identical on base).
- `npm run format:check` — all files pass.
- Full manifest sweep — all 853 entries recorded: 850 pass; the three failures are each proven sandbox-environmental from their own logs, none touches this diff:
  - `swarmWasm` — `build-wasm: cargo not found on PATH`; the sandbox has no Rust toolchain. CI has it.
  - `accum` — V8 heap OOM at the sandbox's default limit ("Ineffective mark-compacts near heap limit"); solo re-run with `--max-old-space-size=4096` passes in full (87 cases OK).
  - `rollSafety` — headless Chromium dies at the GL driver (`page.evaluate: Target crashed`); **base-identical**: pristine d5b52698 in a detached worktree fails at the same site with the same signature (and the sandbox OOM-killed a process in each run's group). This diff touches no GL or roll code; CI is authoritative for the suite.
  - The new `tinyControls` suite was strengthened mid-sweep (QA round 1), so its sweep record predates the final text; the final text was re-run solo and by QA round 2: OK (8 groups).
- e2e was not run in the sandbox (headless Chromium here cannot reliably boot the WebGL app); the exposed specs were assertion-checked by both QA rounds, and CI's e2e-smoke is the deciding check for `pattern-controls`, `fx-row-opens-editor`, and `hits-pill`.
- One transient sighting, disclosed: `npm install` churned `app/package-lock.json` once; reverted before the first commit. `git status` at every commit showed only the intended files.
