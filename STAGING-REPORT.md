# STAGING REPORT — #2675: Type off toggle beside the type tools (RAY GUN row)

**Branch:** `feat/2675-type-off-toggle`, off origin/main `ea66ef22`.
**Status:** LOCAL COMMITS ONLY — no push, no PR. This slice publishes in order after PR #2677 (#2674 camera button), which is ahead of it in Matt's review lane.
(This file replaces the #2252 staging report in the worktree, per the per-slice convention; the #2252 report already landed with its own PR.)

## What it does (plain language)

A new **TYPE OFF** chip sits at the end of the poem row, beside HAIKU / RAY GUN / KEEP / HOLD / WHISPER. Tap it and all type disappears from the stage — in every mode, mirrored or not, plate or plain poem. Tap it again and the poem comes back exactly as it stands at that moment.

It is a display mute only:

- The poem system keeps running underneath exactly as before — poems still deal, HOLD / KEEP / WHISPER / RAY GUN and the review loop all behave as today, and a poem dealt while muted stands ready, unseen, and shows the moment the mute lifts.
- It writes nothing to the poem record, takes, or presets. The recon's claim was verified in the tree: the take format carries no display-mute precedent for type (project serialization is an explicit allowlist and take scene keys are a fixed list; neither carries this flag), so per the issue's scope the mute stays session/display state, out of the take.
- Recording, stated plainly (this corrects the first build — see the QA-fix note below): the mute never rides the resolver's frame input, and that input object is exactly what the input log / performance file records. A take recorded while muted therefore carries no trace of the mute, verifies against its own checkpoints, and replays with its type standing, exactly as the poem record stands — the mute was only ever how the live stage was presented that night, not part of the performance.

## How it works

- **State + action** (`app/src/state/slices/layoutSlice.js`): session-only `typeMuted: false` beside the other poem session fields (`poemDeal`, `fieldVariety` discipline — never serialized, never undo-managed), with `toggleTypeMute` and the aimed `setTypeMuted`. Unlike WHISPER it is deliberately NOT a register on the form: it writes no `layoutParams`, pushes no undo step, and lands whether or not a poem stands (the mute is the stage's, not one poem's).
- **Gate** (`app/src/gl/liveResolve.mjs`, applied by `app/src/gl/liveLoop.mjs`): the presentation filter `withoutStageType`. The resolver always resolves the poem exactly as the record stands; while the mute stands, the live loop filters the resolved layers it is about to present, removing every `field-` item (originals and mirror copies alike — copies keep the `field-` prefix) and passing every other item through as the very object the resolver produced. Layers with no type pass by reference. The gate is on the presentation side of the resolver's output, live stage only: the resolver's own output — what the resolve taps hash into a take's checkpoints — is the unmuted frame, so a muted take's checkpoints verify against its unmuted replay.
- **QA-fix note (2026-12-07)**: the first build gated `buildPlacements` on a `typeMuted` key stamped onto the resolver's frame input by the live loop. QA blocked it: that input object is exactly what the input log / performance file records (`inputLog.js`: "A performance is the sequence of input objects liveLoop hands to resolveLayers"), so a take recorded while muted permanently encoded the mute and replayed typeless even after the performer lifted it — against the issue's scope. The hand/dish stamps cited as precedent are performance inputs, not display-state precedents. The fix removes the stamp and the `buildPlacements` gate entirely (both files are back to their pre-slice shape on this path) and moves the gate to the presentation side, as above. One honest consequence of the move: the poem's secondary stage effects that run inside the resolver (a plate's room quieting, the fluid's lean on the poem) now compute as if the poem stands, because underneath, it does — only its glyphs are not presented. That is the display-mute reading the issue asks for: the poem system keeps running exactly as before; the stage simply shows no type.
- **Chip** (`app/src/components/PoemRow.jsx`): `type off` chip after WHISPER, `active` while muted, `aria-pressed`, plain-language titles both ways. The row still renders while muted (the mute gates stage glyphs, not the row), so the performer can lift it. Note: the row itself only exists while a poem stands (the row's standing silence law), so the toggle is reachable whenever type could be on stage.
- **No agent-UI registry entry**: verified that PoemRow's existing chips (KEEP / HOLD / WHISPER / RAY GUN) are not registered in `agentUi/uiRegistry.mjs`, so the new chip follows the row's own precedent — unlike #2674's canvas button, which was a new surface and was registered. The selfcheck-system contract manifest was regenerated with its write script (`scripts/writeSelfcheckManifest.mjs`) for the new suite and is byte-consistent (its selfcheck passes in the sweep).

## The pin

Suite `app/src/poets/typeMute.selfcheck.mjs` (14 checks, added to `app/selfcheck.manifest`), measured on the real store, the real `buildPlacements`, the real live resolver, and the real take recorder:

- store: defaults off; toggle flips and touches nothing else (no `layoutParams` write, no undo step); aimed setter's no-op write does not land; the mute lands with no poem standing;
- takes/documents: `typeMuted` is in neither `SCENE_KEYS` nor the serialized project; the poem record serializes untouched;
- gate (presentation): unmuted, every stamp of the standing form reaches the stage; presented while muted, **zero `field-` items** and every non-type item is exactly the unmuted build's own object; the mute holds across modes (grid / scatter / radial / phyllo / spiral) and under `xy` mirroring (no originals, no reflections); a real plate form (Whittier dealt under the plate discipline) is muted too;
- underneath: a poem dealt while muted lands fresh, presents zero glyphs while muted, and shows exactly when the mute lifts;
- live path: the resolver's resolved frame carries the poem and the frame input carries no mute key; a source pin holds the loop's shape (the loop applies `withoutStageType` while muted and never stamps `typeMuted: true` on the input);
- **the take (the QA finding's pin)**: frames played while muted record through `createInputLog` and through `createPerformanceRecorder` with no trace of the mute in the recorded stream; the performance file **verifies against its own checkpoints** and replays with type exactly as the poem record stands;
- source pin: PoemRow.jsx carries the chip wired to `toggleTypeMute` / `typeMuted` with `aria-pressed`.

## Verification (this tree, fresh off origin/main ea66ef22)

- `node src/poets/typeMute.selfcheck.mjs` — **14 checks passed** (incl. the recorded-take pins: input log + performance file, verification + replay).
- `npm run lint` — **0 errors** (11 warnings, all pre-existing, none in touched files).
- `npm run format:check` — **all files pass**.
- `npm run build` — **green** (built in 5.00s).
- Touched-file suite set (QA-fix verification): selfchecks were grepped for every file this fix touches (imports of `liveResolve` / `liveLoop` / `buildPlacements`, plus every suite naming `PoemRow.jsx` / `layoutSlice`) — **127 suites, 127 passed, 0 failed** (typeMute, buildPlacements, evalContext, liveResolve family, liveLoopScope / liveLoopSwell / liveLoop.dishFluid, resolveTap, playback, performanceFile / performanceCapture / performanceCreatures / performanceDishLife, retroCapture, poemRow, fieldSilence, rayGun family among them).
- First-build verification, for the record: the full manifest sweep on the first build's tree ran 905 suites — 902 passed, 3 failed, the 3 exactly the sandbox-environmental trio (`swarmWasm`, `rollSafety`, `accum` SIGABRT), A/B-proven failing identically on a fresh detached worktree at clean origin/main (ea66ef22): swarmWasm exit 1, rollSafety exit 1, accum exit 134. Not defects of this branch. The QA fix's own verification is the 127-suite touched-file set above; the trio was not re-chased.
- e2e: no spec names the poem row's chips or the mute; the specs naming touched files (`fx-editor-size`, `recipe-fidelity`, `wetlab-construct`) do not exercise the resolver-input path this fix changes.

## Recon verification

Every claim in the issue's coordinator recon (2026-12-07T15:20:29Z) was checked in the tree and survived: PoemRow's chip order and store actions; `buildPlacements` line ~984 as the one field-item production point; the `sessionOnly.mjs` correction (it is the persist-refusal latch, not a gate — not used here); WHISPER / plate precedents scale alpha and never remove glyphs; no take display-mute precedent. One recon framing superseded by the QA fix: the recon named the resolver/`buildPlacements` path as where the flag would be carried; QA's finding (the recorded input stream) moved the gate to the presentation side of the resolver's output instead — see the QA-fix note above.

## Banked question

None. No genuine ruling was needed: label, placement (end of the poem row), and behaviour all follow the issue text and the row's standing precedents.

## PR notes (for Matt's review)

- Stills/exports taken while muted still show the poem (exports are not muted) — the mute lives only on the live loop's presented frame; the still/export path never passes through it.

## Files changed

- `app/src/components/PoemRow.jsx` — the TYPE OFF chip.
- `app/src/state/slices/layoutSlice.js` — `typeMuted` state + `toggleTypeMute` / `setTypeMuted`.
- `app/src/gl/liveResolve.mjs` — the `withoutStageType` presentation filter (the gate).
- `app/src/gl/liveLoop.mjs` — applies the filter to the resolved frame while muted; stamps nothing on the recorded frame input.
- `app/src/poets/typeMute.selfcheck.mjs` — pin suite (14 checks, incl. the recorded-take pins).
- `app/selfcheck.manifest`, `app/scripts/selfcheckSystem.manifest.json` — suite registered + contract manifest regenerated.
- `STAGING-REPORT.md` — this report.
