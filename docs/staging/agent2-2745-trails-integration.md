# TL4.4 (#2745) — trails: integration law — content kind, KINETIC, Canon, TASTE (v5)

Branch `agent2/2745-trails-integration`, based on `agent2/2744-beast-signature-trails` (5d4f325, TL4.3). Pushed for Ember QA; no PR, no merge. Builder: Sonnet 5.5 (QA must be a different model). #2745 has no comments; the 2026-12-09 research update and #2709's rulings are the spec.

## What it does

The trail joins the #2709 surface as **one kind, `trail:line`**, and every system reads that one list.

- **The list.** New `engine/trailKinds.mjs`: `TRAIL_KIND_VOCAB = ['line']`, `trailsAmount(layoutParams)`, `sceneTrailKinds(layoutParams)`. A trail "stands" while the TRAILS dial (`layoutParams.trails`, TL4.2) is above 0. Pure, no imports; it draws and deals nothing.
- **Canon** (`data/canon/content.js`, a sixth family `trail`). The `trail:line` record derives from the list (rule 1: no new list; the existing drift guard bites). Name "Trail line", tradition null, reference null (no code header names a source, so none is invented; no teamLab title or imagery anywhere). 43 -> 44 records.
- **KINETIC** (`state/trailRoll.mjs`, wired in `layoutSlice.js` at the CHAOS roll and the VOICE tap). A *standing* TRAILS amount is re-dealt: CHAOS picks a different stop from the dial's own stops (0.25 / 0.55 / 1), the VOICE tap drifts it up to ±0.1 (kept inside 0.25..1, 2-decimal). The deal **never turns trails on from off** and never lands on 0; a locked TRAILS dial holds. The streams are pure functions of (seed) and (seed, `kineticBirthPress`) like the math deal's, so **no pass die is drawn**: proven below.
- **BEATS** (`curator/beatsLeans.mjs`). `trail:line` has a row in the kind->mood table, so the shelf *reads* it as a mood input (+0.1 per kind, +0.3 per mood, the ruled +0.3 total cap, unchanged). BEATS imports only the kind list; it does not deal, draw, drive or gate on trails (selfchecked, including a frozen-scene read).
- **TASTE** (`curator/contentFeatures.mjs`, `recipeFeatures.js`). New numeric `trail_line` (0/1 presence, the same shape as every other kind), appended **last** so no existing key moves. `liveScene`, `sceneInputs` and `recipeFeatures` carry the dial in. **FEATURES_VERSION stays 5**: no bump, nothing retrained, no value invented. The slot needs no retrain-only value (a 0/1 presence), so nothing is "register the slot and say so"; the first v5 retrain will weigh it.

## Things you should know

- **Timing (research update: "lands before the v5 retrain or waits for v6").** v5 is still held; this adds `trail_line` into the v5 batch. If a v5 taste file has *already* been trained without this key, the feature set changed under it and this needs v6 instead. Merge before the v5 retrain.
- **The BEATS mood is my draft, not a ruling.** Matt's 2026-12-11 map predates the trail kind. The drift guard says an unmapped kind "goes back to Matt, never assigned in code", but the issue asks BEATS to read TRAILS, so I added the row `trail:line -> shift` (a trail is traces of movement, the shift/transition mood) and pinned it *apart* from the transcribed ruling in `beatsLeans.selfcheck` (labelled a draft). **Choice for Matt: rule on the mood, or name another.**
- **KINETIC deals from on only (opinion).** I read the issue's "may deal the TRAILS amount" as the open-door shape #2709 ruled for patterns and creatures (the artist opens the door; the systems move what is through it). Adding trails to a recipe where the dial is off would change every old seed's roll (the math "deal freely" precedent allows it, so it is yours to open). Off is untouched: same object, no key, no die.
- **Where KINETIC deals it.** CHAOS roll and VOICE tap only. The LOOK tap and the CURATOR press are not wired (the dial is not a dice-rollable key, so the CURATOR nudge never reaches it; adding it to `RANDOMIZABLE_KEYS` would change every old roll's stream, so I did not). A LOOK / CURATE wire is one more `rollTrailsParams` call each if you want it.
- **No new gate, so no `projectDocument.js` row.** The dial is the existing TRAILS layout param already saved in the project (TL4.2). No new take key, no `PERFORMANCE_VERSION` bump, no schema.
- **Fences:** `liveLoop.mjs`, `liveResolve.mjs`, `particles.js` untouched, no grant used. `layoutSlice.js` is not a one-writer file.
- **Not verified live:** no app run and no Playwright run (see Verification). The evidence is store-level selfchecks of the real `kineticRoll` / `kineticVoicePass` actions.

## Choices for Matt (provisional)

Deal stops 0.25 / 0.55 / 1 (the TRAILS dial's own, minus off); voice drift ±0.1; the mood `shift`; presence-only TASTE numeric (not the amount); deals from on only; CHAOS and VOICE only.

## Off is the legacy path

TRAILS absent / 0: `rollTrailsParams` returns the same object before drawing anything, so every roll and every old project is byte-identical (selfchecked: a chaos roll and a voice tap with TRAILS on vs off differ in nothing but `layoutParams.trails`, with the same dice). The only changed output for an old scene is the TASTE row gaining `trail_line: 0` (v5 is unreleased; v4 files already read stale).

## Verification

- New: `trailKinds.selfcheck` (6), `trailRoll.selfcheck` (9: module law, off-untouched, stops/drift/lock, store-level chaos and voice, dice-independence). Updated: `content.selfcheck` (44 records, six families), `contentFeatures.selfcheck` (+3: dial reads, scene carriers, off moves nothing else), `beatsLeans.selfcheck` (+2: the trail votes only while on, BEATS only reads). Registered both new selfchecks in `selfcheck.manifest`; regenerated the system, record-index and kc pin manifests.
- Grepped every suite referencing a touched file (`trailKinds`, `contentFeatures`, `recipeFeatures`, Canon content, `beatsLeans`, `trailRoll`, `layoutSlice`, the KINETIC actions, FEATURES_VERSION, content numerics): 89 selfchecks, all covered by the full selfcheck sweep. e2e specs that call `kineticRoll` (asset-kits, roll-scope, stage-creature-figures, startup-chaos) were read, not run: the roll path is byte-identical with TRAILS off, which the store-level selfcheck proves.
- Lint 0 errors / 11 baseline warnings, `format:check` clean, `build` green. Full selfcheck sweep (973 lines): the only failures are the known `rollSafety` (crashes in the sandbox Chromium) and `stillBakeWait` (timeout), plus **`pausedRecallPresent`, which is flaky here, not a regression**: a browser timing suite that waits on presented-frame counts. A/B, solo and alternating, base 5d4f325 vs this branch: base pass (93 s), this branch FAIL ("never showed the recalled scene", 150 s), base TIMEOUT (855 s, a hang), this branch pass (158 s, 18/18). Each side passed once and failed once on the 2-core box, so it is load, not the diff (and the TL4.3 sweep passed it, so it is erratic on the base too). Not re-pinned, not chased.
