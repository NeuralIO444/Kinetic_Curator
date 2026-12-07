# STAGING REPORT — #2675: Type off toggle beside the type tools (RAY GUN row)

**Branch:** `feat/2675-type-off-toggle`, off origin/main `ea66ef22`.
**Status:** LOCAL COMMITS ONLY — no push, no PR. This slice publishes in order after PR #2677 (#2674 camera button), which is ahead of it in Matt's review lane.
(This file replaces the #2252 staging report in the worktree, per the per-slice convention; the #2252 report already landed with its own PR.)

## What it does (plain language)

A new **TYPE OFF** chip sits at the end of the poem row, beside HAIKU / RAY GUN / KEEP / HOLD / WHISPER. Tap it and all type disappears from the stage — in every mode, mirrored or not, plate or plain poem. Tap it again and the poem comes back exactly as it stands at that moment.

It is a display mute only:

- The poem system keeps running underneath exactly as before — poems still deal, HOLD / KEEP / WHISPER / RAY GUN and the review loop all behave as today, and a poem dealt while muted stands ready, unseen, and shows the moment the mute lifts.
- It writes nothing to the poem record, takes, or presets. The recon's claim was verified in the tree: the take format carries no display-mute precedent for type (project serialization is an explicit allowlist and take scene keys are a fixed list; neither carries this flag), so per the issue's scope the mute stays session/display state, out of the take.
- One honest recording note: while muted, the live loop stamps `typeMuted: true` on the resolver's frame input (the hand/dish precedent — the key rides only while the condition stands). A take recorded while muted therefore replays with no type, as it was shown; an unmuted frame's input is byte-identical to the pre-slice shape.

## How it works

- **State + action** (`app/src/state/slices/layoutSlice.js`): session-only `typeMuted: false` beside the other poem session fields (`poemDeal`, `fieldVariety` discipline — never serialized, never undo-managed), with `toggleTypeMute` and the aimed `setTypeMuted`. Unlike WHISPER it is deliberately NOT a register on the form: it writes no `layoutParams`, pushes no undo step, and lands whether or not a poem stands (the mute is the stage's, not one poem's).
- **Gate** (`app/src/engine/buildPlacements.js`): a new ephemeral per-frame input `typeMuted = false` (never in `geometrySignature`, the cultureScale deal). While it stands, the FIELD block — the one production point for type glyphs, verified in the tree — reads the form as no form, so no field items are made and neither the plate room nor the quiet room is measured. The stored form is never altered. Every other caller (stills, bakes, suites) omits the flag and runs the pre-#2675 pipeline exactly.
- **Plumbing**: `app/src/gl/liveResolve.mjs` passes `input.typeMuted === true` into `buildPlacements`; `app/src/gl/liveLoop.mjs` stamps it from the store only while muted.
- **Chip** (`app/src/components/PoemRow.jsx`): `type off` chip after WHISPER, `active` while muted, `aria-pressed`, plain-language titles both ways. The row still renders while muted (the mute gates stage glyphs, not the row), so the performer can lift it. Note: the row itself only exists while a poem stands (the row's standing silence law), so the toggle is reachable whenever type could be on stage.
- **No agent-UI registry entry**: verified that PoemRow's existing chips (KEEP / HOLD / WHISPER / RAY GUN) are not registered in `agentUi/uiRegistry.mjs`, so the new chip follows the row's own precedent — unlike #2674's canvas button, which was a new surface and was registered. The selfcheck-system contract manifest was regenerated with its write script (`scripts/writeSelfcheckManifest.mjs`) for the new suite and is byte-consistent (its selfcheck passes in the sweep).

## The pin

New suite `app/src/poets/typeMute.selfcheck.mjs` (11 checks, added to `app/selfcheck.manifest`), measured on the real store, the real `buildPlacements`, and the real live resolver:

- store: defaults off; toggle flips and touches nothing else (no `layoutParams` write, no undo step); aimed setter's no-op write does not land; the mute lands with no poem standing;
- takes/documents: `typeMuted` is in neither `SCENE_KEYS` nor the serialized project; the poem record serializes untouched;
- gate: unmuted, every stamp of the standing form reaches the stage; muted, **zero `field-` items** and every non-type item is exactly the unmuted build's; the mute holds across modes (grid / scatter / radial / phyllo / spiral) and under `xy` mirroring (no originals, no reflections); a real plate form (Whittier dealt under the plate discipline) is muted too, with no plate room measured;
- underneath: a poem dealt while muted lands fresh, renders zero glyphs while muted, and shows exactly when the mute lifts;
- live resolver: `input.typeMuted` renders zero type glyphs through the real stage path; without it the poem stands;
- source pin: PoemRow.jsx carries the chip wired to `toggleTypeMute` / `typeMuted` with `aria-pressed`.

## Verification (this tree, fresh off origin/main ea66ef22)

- `node src/poets/typeMute.selfcheck.mjs` — **11 checks passed**.
- `npm run lint` — **0 errors** (11 warnings, all pre-existing, none in touched files).
- `npm run format:check` — **all files pass**.
- `npm run build` — **green** (built in 3.71s).
- Full selfcheck sweep (continue-on-error manifest loop, 905 suites, Playwright chromium installed first): **902 passed, 3 failed** — and the 3 are exactly the sandbox-environmental trio: `swarmWasm`, `rollSafety`, `accum` (SIGABRT).
- Trio A/B proof: the same three suites run on a fresh detached worktree at clean origin/main (ea66ef22) fail identically — swarmWasm exit 1, rollSafety exit 1, accum exit 134 (SIGABRT). Not defects of this branch.
- Grep pass before verification was called complete: selfchecks and `e2e/` were grepped for every touched file (PoemRow.jsx, layoutSlice.js, buildPlacements.js, liveResolve.mjs, liveLoop.mjs) and for the affected surface words (`whisper`, `type off`); every suite naming them is in the manifest sweep above and passed (poemRow, treatmentBus, rayGun family, fieldSilence, liveResolve family, resolveTap, liveLoopScope, buildPlacements, evalContext, contract-pin and selfcheck-manifest suites among them). No e2e spec names the poem row's chips.

## Recon verification

Every claim in the issue's coordinator recon (2026-12-07T15:20:29Z) was checked in the tree and survived: PoemRow's chip order and store actions; `buildPlacements` line ~984 as the one field-item production point; the `sessionOnly.mjs` correction (it is the persist-refusal latch, not a gate — not used here); WHISPER / plate precedents scale alpha and never remove glyphs; no take display-mute precedent. One recon framing refined: the flag is carried as an ephemeral `buildPlacements` input stamped by the live loop (the resolver path the recon named), not through `layoutParams`.

## Banked question

None. No genuine ruling was needed: label, placement (end of the poem row), and behaviour all follow the issue text and the row's standing precedents.

## Files changed

- `app/src/components/PoemRow.jsx` — the TYPE OFF chip.
- `app/src/state/slices/layoutSlice.js` — `typeMuted` state + `toggleTypeMute` / `setTypeMuted`.
- `app/src/engine/buildPlacements.js` — the gate at the field block.
- `app/src/gl/liveResolve.mjs`, `app/src/gl/liveLoop.mjs` — the per-frame plumbing.
- `app/src/poets/typeMute.selfcheck.mjs` — new pin suite (11 checks).
- `app/selfcheck.manifest`, `app/scripts/selfcheckSystem.manifest.json` — suite registered + contract manifest regenerated.
- `STAGING-REPORT.md` — this report.
