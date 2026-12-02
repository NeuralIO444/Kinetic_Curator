# STAGING REPORT — #2362 slice 1: the attributed action record

Branch `feat/2362-s1-action-record`, based on origin/main `3db1fd3d`. The parent issue (2362) stays open — this is slice 1 of it (the spec's ruling 3, the precondition slice). Records only: no heads, no scoring, no behaviour change.

Note: this file replaces the previous slice's staging report (#2536), which was still tracked at the repo root on main.

## Survey (against this tree, current main)

Read whole before building: issue #2362 (body + all comments), the spec (`per-persona-heads-spec-2026-11-29.md`, five rulings, complete), `docs/AGENT_SOP.md`, repo `AGENTS.md`.

**Where the take is assembled:** `PerformanceButton.jsx` registers named section factories into `startPerformance({ sections })`; a factory may decline (null → section absent) and a recorder that finishes `undefined` leaves the key out of the packed file entirely. `performanceFile.checkPerformance` validates the header/inputs/checkpoints only — there is **no section-key whitelist**, so a new `actions` key rides the perf object through pack/unpack untouched (proven by a round-trip leg in the new suite). Registry shape is source-pinned by the formation/clockRecord suites: entries must be `name: identifier`, with `stress, formation, davis, clock` at the head — the new entry is appended at the end as `actions: actionsSection`.

**Persona adjustment paths that genuinely execute on current main** (the spec's caveat verified: the personas are quiet in a plain driven session — the paths below fire inside deal commits, births, and landed conducting, not continuously):

1. **LOIS's cut** — `layoutSlice.runRound`: `judgeDeal` (gates from `personas.lois.knobs.cutGates`) pans the dealt hand; the executor re-deals via `lookPass` and the commit's `layoutParams` change key by key in the same store update. Previously recorded only in `kineticRound` state, never in a take.
2. **LOIS's review ladder** — `fieldReviewLadder.runReviewLadder` via `bankLadder`, called from `landPoem` and from the CURATE press path: SHRINK/SHIFT/QUIET review-transform steps, one RE-DEAL, or a CUT on janky fresh landings. The transform is `{ scale, dx, dy, quietZone }` on the standing form.
3. **DAVIS's birth shifts** — `davisShift` via `spawnState.observe`: each moth's traits (spread/wing/body/swatch) shifted once at birth from `TRAIT_DEFAULTS`. Already in the take's `davis` section as after-values; the record adds the attributed before (= the defaults).
4. **DAVIS's conducting** — `trioLive`: proposals land at phrase boundaries; spectrum ops call `setMarkParam` with an explicit before/after delta, route ops go through `applyRouteOp` whose delta carries before/after route objects. Already in the take's `mind` conduct log; the record adds the unified attributed form. This path only fires when the Mind lane runs and a proposal passes the gate (dropped proposals are not adjustments and are not recorded).

**Deliberately not recorded:** a fresh deal/pick *creates* the standing value (generation, not adjustment — already in the take's input log verbatim); the Director's room gains are joint LOIS×DAVIS outputs, not one persona's parameter write; the band is opt-in/default-off, writes no stage parameter in these paths, and has its own take section; the restage ladder is a render overlay naming no layout parameter; revision requests are the horn personas' + poem system's machinery (any ladder act on the answering landing is recorded as LOIS's, as for any landing).

No path was found vacuous overall — paths 1–3 fire in ordinary driven deals/births — so the build proceeded (the STOP condition did not trigger).

## What was built

- **`app/src/personas/personaActionRecord.mjs`** (new) — the record: `PERSONA_ACTION_RECORD_VERSION`/`MAX`, `setPersonaActionTap`, `notePersonaAction` (validates before tapping; no-op with no tap; never throws into the act), `createPersonaActionRecorder` (finishes `undefined` when empty → section absent → byte-identical take), `checkPersonaActionRecord` (fail-closed). Rows `[frame, persona, parameter, before, after]`; scalars only; numbers rounded to 6dp; strings bounded.
- **Note sites** (each beside the act it describes, after the act lands):
  - `app/src/state/slices/layoutSlice.js` — the cut's per-key layoutParams diff in `runRound`; `noteLadderActions(form, acted)` helper called at both `bankLadder` sites (`landPoem`, CURATE press).
  - `app/src/curator/spawnState.js` — per-trait notes at the birth/shiftTap site.
  - `app/src/curator/trioLive.js` — landed spectrum moves (`parameter` = the layout param) and landed route ops (`noteRouteAction` off the op delta).
  - `app/src/components/PerformanceButton.jsx` — `actionsSection` factory + `actions: actionsSection` registry entry (appended; pinned head order untouched).
- **`app/src/personas/personaActionRecord.selfcheck.mjs`** (new, 9 checks) + one line in `app/selfcheck.manifest`:
  1. recorder row shape/rounding; 2. empty recorder → no section, and no-change/non-scalar/foreign-persona notes dropped; 3. no-tap no-op, malformed notes never reach the tap, throwing tap swallowed; 4. checker fail-closed on 11 malformations; 5. **take-file round-trip**: the section rides a real `.kcperf` pack/unpack intact and validates, a sectionless take stays sectionless; 6. **byte-identity A/B**: 64 driven deal commits, tap off vs on, land deep-identical store state (`layoutParams`, `fieldReview`, `poemDeal`, `kineticRound`) — dice pinned identically for both runs (the deal dice are live `Math.random`; the pin isolates the tap), run as the process's first two drives because the deal machinery accumulates session state the standard reset does not clear (verified: a third identical drive diverges with no tap ever installed — pre-existing, not this slice); 7. driven deals produce attributed LOIS entries; 8. driven births through the live formation path produce DAVIS trait entries with before = `TRAIT_DEFAULTS`; 9. wiring pins for all note sites + registry + module purity.

## Verification

- New suite: **9 checks passed**, stable across repeated runs.
- Source-pin sweep: every suite that names a touched file was run — 40 suites, all pass after the environment fix below (cultivatePress included).
- `npm run lint`: **0 errors** (11 warnings, none in touched files — pre-existing elsewhere).
- `npm run format:check`: **clean** (prettier applied to the slice's own hunks only).
- `npm run build`: green (via cultivatePress's build step and directly).
- Full manifest sweep (889 lines, continue-on-error manifest loop): **881 pass, 3 fail** — and all 3 failures reproduce on clean main in this sandbox, so none is this slice's:
  - `swarmWasm` — identical assertion on clean main ("the checked-in kernel wasm does not reproduce bit-for-bit from the rust sources"): the sandbox Rust toolchain cannot reproduce the checked-in wasm; the standing environmental suspect.
  - `accum` — identical SIGABRT (exit 134, native crash after the [ok] lines) on clean main: a sandbox crash, not an assertion.
  - `rollSafety` — fails on clean main too (Playwright page "Target crashed" in the GL parity driver under this sandbox).
  The sweep shell itself was OOM-killed by the VM after writing its final tally (881 + 3 = 884 runnable lines; the remaining manifest lines are blanks/comments).

### Environment note (not a code defect)

This worktree initially had **no `app/node_modules` of its own**; module resolution fell through to a sibling worktree's install (`kc263run`), which lacks `@tauri-apps/api`, so `cultivatePress`'s build step failed resolving `@tauri-apps/api/event`. On a fresh detached worktree at origin/main with its own `npm install`, cultivatePress passes; after `npm install` in this worktree it passes here too, build included. The `package-lock.json` churn from that install (one `license` field) was reverted — it is not part of this slice.

## Honest gaps

- The trio conducting note sites are covered by wiring pins, not by a driven leg in the new suite: driving `trioLive` needs the bus/clock/mind harness (its own suite, 37 checks, passes and pins the announce path the notes ride beside). In a session where no proposal lands, the record is honestly absent for that path.
- The record covers the four executing paths above. If a future slice wires another persona act (e.g. the band's movers), it notes through the same tap — the record's shape does not change.
- Frames in rows come from the take's own frame counter via the section factory, like every sibling record.

## Coordinator QA-loop addendum (2026-12-02)

- QA Review (static) found no blocking code issues; its run-based half was execution-blocked, so the coordinator ran the owed verifications firsthand on this head: `personaActionRecord.selfcheck` 9/9 (byte-identity leg included), `npm run lint` 0 errors, `npm run format:check` clean.
- QA note 3 fixed by the coordinator: at the `layoutSlice.runRound` note site, a layout parameter that appears (or is removed) across the cut's re-deal was passed as `undefined` and dropped by the recorder, contradicting the module's documented contract (before null for an appearance, after null for a removal). The site now normalizes both sides with `?? null`. Suite re-run after the fix: 9/9; prettier clean on the touched file. (Unreachable with today's fixed-shape layoutParams; fixed so the record cannot silently miss a parameter's first appearance.)
- QA note 2 fixed in the PR body: the suite has 9 checks, not 8.
