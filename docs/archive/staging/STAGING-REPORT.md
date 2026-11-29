# A15 (#2493) slice 2 — PENDING MARK on the target tile

**Branch:** `fix/2493-pending-mark`, based on origin/main `577bdb36` (verified by fetch + rev-parse). **Tree note:** the first build pass ran in a pre-existing stale worktree (`kc-2493-build`, slice-1-era branch `feat/2493-layout-late` @ 3a2550b9 — the brief's `git worktree add` had failed with "already exists" and the failure was misread). The lost-commit git proof caught it before handoff: the work was cherry-picked onto a fresh worktree (`kc-2493-build2`) at `577bdb36` — clean apply, no conflicts — the diff vs origin/main is exactly the 8 files below, and the FULL verification (suites, 20× repeats, lint, format:check, build) was re-run on this correct tree. All results below are from this tree. This report lives at `docs/archive/staging/STAGING-REPORT.md` because that is where current main keeps the rolling staging report (git followed the move on cherry-pick). **Coordinator note:** a second stale slice-2 attempt exists locally — branch `feat/2493-pending-mark` @ 5d2bb411 in worktree `kc-2493-fix`, based on Nov-26 main (4a262a6f), never published (no PR references it). It was not touched; reconcile or discard it separately.
**Scope:** the remainder of issue #2493 only — slice 1 (evidence + convergence pin, PR #2540) is NOT redone. No production behaviour changes beyond the new tile indication. Exclusion honoured: no creature files touched (`creatureRig.js`, the creature expansion seam, scene-contract creature fields are not in the diff).

## The ruling, line by line → implementation

Matt's ruling (issue #2493 comment, 2026-11-26): *"option 1 — PENDING MARK on the target tile. While a layout/MOTION dissolve is in flight, the pressed state keeps naming the committed layout (it stays truthful), and the target tile wears a distinct pending treatment until commit; the mark dies naturally on cancel/retarget. Scope as corrected in the QA fix round: layout + MOTION tiles only — voice chips are excluded (their chip already names the target at press via activeVoiceId; only their parameters land at commit)."*

| Ruling line | Implementation |
|---|---|
| "while a layout/MOTION dissolve is in flight" | `app/src/state/pendingTiles.mjs` — a pure derivation from the standing `voiceMix`. A mix is in flight exactly while `voiceMix` stands (auto-advancing or scrub-held); nothing else is consulted. |
| "the pressed state keeps naming the committed layout (it stays truthful)" | No change to pressed derivation anywhere: `TeaMatrix` still computes `const selected = id === value;` / `aria-pressed={selected}`, `CompositionTiles` still receives `value={mode}` = committed `layoutParams.mode`, `MotionShelf` still lights the chip from committed `layoutParams` via `isMotionActive`. The slice-1 pin (`layoutPress`, 13 groups) passes unchanged. |
| "the target tile wears a distinct pending treatment until commit" | `TeaMatrix` gains an optional `pendingId` prop (default `null` — every other matrix in the app is byte-unaffected). The pending tile (never the pressed one) gets class `pending` + `data-pending="true"`. CSS (panels.css): dashed ink outline + a blinking 4px corner mark in the te-dot's seat; ink only (amber never marks a discrete state, DS #1121 r6); under `prefers-reduced-motion` the blink stops and the static mark stands. Layout target = `mix.to.params.mode` when it differs from committed; MOTION target = the `MOTION_MODES` entry exactly active on `mix.to.params` when not active on committed params. |
| "the mark dies naturally on cancel/retarget" | There is no pending state to clear — the mark is derived from the mix itself. Commit (`commitVoiceMix` → `voiceMix: null`, committed = target) kills it as pressed moves; `cancelVoiceMix` (✕) kills it with pressed unmoved; a retargeting press replaces the mix wholesale, so the mark moves to the new target. All three exits are pinned against the real store. |
| "layout + MOTION tiles ONLY — voice chips excluded" | The derivation refuses any mix with `targetVoiceId != null` (a voice's road — `loadVoice` stamps it; `openParamsMix`, the layout/MOTION/preset road, stamps `null`). Voice shelves are not wired at all. A dedicated pin proves a `loadVoice('swarm')` dissolve — whose target params carry a different mode than committed — marks neither a layout nor a MOTION tile. |
| Wiring | `CompositionTiles.jsx` subscribes `useStore((s) => pendingLayoutId(s))`; `MotionShelf.jsx` subscribes `useStore((s) => pendingMotionId(s))` (the MixBar pattern). The selector returns a string/null, stable across `advanceVoiceMix` ticks, so the shelves re-render only when the pending target changes — not per dissolve frame. `BuildPanel.jsx` is untouched (the slice-1 source pin on `mode={layoutParams.mode}` stands as-is). |

## Files

- `app/src/state/pendingTiles.mjs` (new) — `pendingLayoutId` / `pendingMotionId` / `pendingTileTargets`.
- `app/src/panels/build/te/TeaMatrix.jsx` — optional `pendingId`; pending class + `data-pending`; pressed logic untouched.
- `app/src/panels/layout/CompositionTiles.jsx` — feeds `pendingLayoutId` to the layout matrix.
- `app/src/panels/layout/MotionShelf.jsx` — feeds `pendingMotionId` to the MOTION matrix.
- `app/src/styles/panels.css` — `.te-cell.pending` treatment, `te-pending-blink` keyframes, reduced-motion rule (+30 lines, additive only).
- `app/src/state/pendingMark.selfcheck.mjs` (new, 11 groups) + one manifest line after `layoutPress`.

## Pins added (`pendingMark.selfcheck`, 11 groups)

1. Idle: no mix → no mark. 2. Layout press: mark on target, pressed on committed, no MOTION mark. 3. Layout commit: mark clears, pressed moves, same landing. 4. Layout cancel: mark dies, pressed never moved. 5. Layout retarget: mark moves grid→rails, rails lands. 6. Scrub hold: mark stands while held, dies on cancel. 7. MOTION press: mark on target, lit chip on committed, no layout mark. 8. MOTION commit + cancel + retarget: same law. 9. Voice exclusion (above). 10–11. Source pins: TeaMatrix pending rendering never touches `aria-pressed`; both shelves wired; voice shelf carries no `pendingId`; CSS treatment + keyframes present.

## Verification (this tree)

- `pendingMark.selfcheck`: **PASS, 11 groups — 20/20 repeat runs.**
- `layoutPress.selfcheck` (slice-1 pin, unmodified): **PASS, 13 groups — 20/20 repeat runs.**
- Neighbours, all PASS: `stubMix`, `shapeMix`, `useVoiceMixDriver`, `voiceSlice`, `voices`, `modeStops` (11), `chiaroscuro` (10), `runSelfcheck` manifest integrity, plus every Node suite that source-pins the touched files (`colorTribes`, `densityScale`, `helpModal`, `pinkDiscipline`, `rangeRow`, `swayMark`, `candidateTray`, `davisSigil`, `hornFaces`, `roomDither`, `labelCase`, `taxonomy`, `efRackTile`, `invite`, `trackNumeral`, `hornStrip`, `topbarLegibility`, `shelfView`).
- Invariant sweep: grepped ALL selfchecks for `aria-pressed` / `layoutParams.mode` / `commitVoiceMix` and for references to the four touched source files; no standing invariant (persistence biconditional, counter equality, byte-identity) reads the pending derivation — the change adds no store state at all, so take/replay bytes are unaffected.
- `npm run lint`: **0 errors, 11 warnings** (the standing count).
- `npm run format:check`: **PASS** (full tree; two of my files were Prettier-written first — the diff stayed inside my own additions).
- `npm run build`: **PASS** (18.28 s; only the standing INEFFECTIVE_DYNAMIC_IMPORT warnings).

## NOT done / owed

- `src/gl/wetSoak.selfcheck.mjs` was started but its browser section did not complete in this sandbox (frame-starved under the parallel #2568 lane's browser work; killed after ~6 min with 13/19 suites in its batch already PASS). Its only panels.css assertion is `.micro-btn.wet-dim` presence — verified by inspection, unaffected by additive CSS. CI's `selfcheck-browser` job is authoritative for it.
- No live-browser visual check of the blink (generic builder lane has no browser); the coordinator's review lane should eyeball the pending tile on the hosted build — that is also Matt's feel gate for this slice.
- No PR opened (per brief — coordinator publishes). The parent issue (2493) stays open in this PR's prose by design; no closing verb is used next to its number.
