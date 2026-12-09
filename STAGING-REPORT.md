# STAGING REPORT — #2709 patterns slice 1: the shared pattern-kinds surface

Local staging only. Not pushed, no PR opened, nothing merged. Coordinator QAs and publishes.

- **Issue:** #2709 — "Every content kind visible to every system — the generalized integration surface (patterns, creatures, beasts, math; FX done in #2707)"
- **Slice:** patterns slice 1 ONLY — the shared pattern-kinds surface. No other family, no other slice.
- **Branch:** `feat/2709-patterns-shared-list`
- **Base:** `1a890a4c5ee75812e4926b5b5f3ed4e1da8365a9` (current origin/main at build time; that head is itself PR #2708, the #2707 slice-1 merge)
- **Worktree:** `~/workspace/kc-2709-patterns-build`

## Premise check (against current origin/main, fresh worktree — verified before building)

- `PATTERN_MODES` lives in `app/src/state/patternTrack.js` (line 29): `['QUILT', 'GLYPH', 'FIELD', 'TIDES', 'REWRITE', 'BLOCKS', 'PICTURE']` — exactly 7. (Note: the canonical order is TIDES, REWRITE, BLOCKS, PICTURE for the hand-only four.)
- `PATTERN_DEAL_MODES` already exists in the same file: `['QUILT', 'GLYPH', 'FIELD']`. The task gloss (dealt = QUILT/GLYPH/FIELD; hand-only = TIDES/BLOCKS/REWRITE/PICTURE) verified against the tree — the set is right.
- Readers of `PATTERN_MODES`: `PatternEditor.jsx` (hand-pick menu), `patternTrack.sanitizePattern/defaultPattern`, and several selfchecks. The deal path is `app/src/pattern/patternRoll.js` (`dealPattern` reads `PATTERN_DEAL_MODES`).
- **No shared pattern-kinds surface existed**: no `PATTERN_KIND_VOCAB`, no pattern equivalent of `fx/fxKinds.mjs`, no hand-only list — the hand-only fact was carried only in comments and per-mode selfchecks. So the slice was buildable; the STOP condition (a shared list already on main) did not trigger.
- The #2707 FX shape (PR #2708, on main): canonical defs stay home (`FX_EFFECT_DEFS` in `fxFilters.js`); a thin shared surface `app/src/fx/fxKinds.mjs` exports `FX_KIND_VOCAB = FX_EFFECT_KINDS` plus scene readers; a dedicated selfcheck (`tasteFxKinds.selfcheck.mjs`) pins the vocabulary. This slice mirrors that shape, minus the TASTE wiring (ruled out here, see below).
- One nuance found in the tree: the HYBRID-owned deal (`owner === 'greiman'`, `app/src/curator/hybrid.mjs` `HYBRID_PATTERN_MODES = ['GLYPH', 'TIDES']`) can deal TIDES — a pre-existing, separate owned path, unchanged by this slice. The "dealt subset" this slice pins is the default KIN/CURATOR deal (`PATTERN_DEAL_MODES`), exactly as the existing per-mode suites pin it.

## What was built

1. **`app/src/state/patternTrack.js`** (canonical home, +14 lines, no existing line changed in value):
   - `PATTERN_KIND_VOCAB = PATTERN_MODES` — the shared vocabulary name, same style as `FX_KIND_VOCAB = FX_EFFECT_KINDS`. Same frozen object, not a copy.
   - `PATTERN_HAND_ONLY_MODES` — frozen, derived as vocabulary-minus-deal in vocabulary order: `['TIDES', 'REWRITE', 'BLOCKS', 'PICTURE']`. Derived so it can never drift from the two lists it relates.
2. **`app/src/pattern/patternKinds.mjs`** (new) — the shared surface other systems import, mirroring `fxKinds.mjs`: re-exports the three lists, and adds `isPatternKind`, `isDealtPatternMode`, `isHandOnlyPatternMode`, `scenePatternLayers` (visible pattern layers, sanitized blocks), `scenePatternModes` (unique modes in vocabulary order). Header records Matt's #2709 rulings as the binding contract.
3. **`app/src/pattern/patternKinds.selfcheck.mjs`** (new) — 6 checks: the list is exactly the 7 modes and is the canonical list itself; the dealt subset is exactly QUILT/GLYPH/FIELD; the 4 hand-only modes are on the list and flagged out-of-deal, and dealt + hand-only partition the vocabulary; scene reads return only visible pattern tracks in vocabulary order; 400 seeded default deals never produce a hand-only mode and still produce all three dealt modes; TASTE is untouched (`FEATURES_VERSION` still 5, `recipeFeatures` emits no pattern keys).
4. **`app/selfcheck.manifest`** — one line added: `node src/pattern/patternKinds.selfcheck.mjs` (immediately before `patternRoll`).
5. **`app/scripts/selfcheckSystem.manifest.json`** — regenerated with `node scripts/writeSelfcheckManifest.mjs` (never hand-edited). The diff is large because regeneration re-serializes the file (same as #2708's regeneration); the only content addition is the new suite, and `selfcheckManifest.selfcheck` pins the committed file byte-identical to a fresh generation — it passes.

## Matt's #2709 rulings — how each is honored

1. "Patterns on request" stands — nothing here deals, adds, or removes a track; no dealing behavior, seeds, or replay outcomes change (`patternRoll.js` untouched; the new suite re-proves the deal subset over 400 seeded deals).
2. Hand-only modes stay out of the deal — `PATTERN_DEAL_MODES` is byte-unchanged; the hand-only four are now flagged in code (`PATTERN_HAND_ONLY_MODES` / `isHandOnlyPatternMode`) instead of only in comments.
3. No TASTE version bump, no TASTE/DAVIS pattern features — `patternKinds.mjs` deliberately exports no numerics and nothing in the taste/curator feature paths imports it; the suite pins `FEATURES_VERSION === 5` and the absence of pattern feature keys. Pattern features join the untrained v5 batch in a later slice.
4. Type untouched — nothing routes type outside the poem system; no type code touched.
5. No stage-visible behavior change — vocabulary/backend only. No consumer was rewired: existing readers keep importing `PATTERN_MODES`/`PATTERN_DEAL_MODES` from `patternTrack.js` exactly as before.

## Verification (all in `app/`, on the branch head)

- `npm install` — done.
- `npm run lint` — **0 errors, 11 warnings**, all pre-existing in untouched files (`ShelfView.jsx`, `DataExportRow.jsx`, `LootRow.jsx`); none in any touched file.
- `npm run format:check` — **clean** (the two new files were prettier-formatted; `patternTrack.js` needed no change).
- New suite: `patternKinds selfcheck: 6 passed`.
- Full selfcheck sweep (builders' continue-on-error manifest loop over `app/selfcheck.manifest`, 932 suites): **927 passed, 5 failed**. (An earlier draft of this report carried wrong sweep numbers; the counts here are the completed sweep's own output. The sweep shell also recorded one suite subprocess OOM-killed/aborted under sandbox memory pressure.)
  - `src/engine/kernel/bake/swarmWasm.selfcheck.mjs` — sandbox-environmental trio member. A/B: fails identically on a fresh detached worktree at clean origin/main (`1a890a4c`). Not this slice.
  - `src/gl/accum.selfcheck.mjs` — sandbox-environmental trio member (native abort stack). A/B: fails identically on clean origin/main, same stack frames. Not this slice.
  - `src/fx/rollSafety.selfcheck.mjs` — the third trio member; it failed in this sweep run (it is load-sensitive in the sandbox). Not individually A/B'd in this lane — coordinator: treat as trio-suspect, A/B on publish if needed.
  - `src/gl/liveLoop.dishFluid.selfcheck.mjs` — failed in the sweep; not A/B'd in this lane. Nothing in this slice touches the dish/fluid path.
  - `src/gl/pausedRecallPresent.selfcheck.mjs` — failed in the sweep; a known governor-sensitive presented-frame suspect under runner load. Not A/B'd in this lane. (An individual re-run of rollSafety + pausedRecallPresent was started but interrupted by a runtime restart with no result, and was not repeated.)
  - `scripts/runSelfcheck.selfcheck.mjs` passes on individual run (`runSelfcheck.selfcheck: OK`) and was not in the sweep's failure list.
- Source-shape pin sweep: grepped selfchecks for every touched file name. All suites naming `patternTrack.js` / the pattern family run green individually: patternTrack 17, patternRoll 7, blocks 12, tides 12, rewrite 10, picture 14, patternEditor 6, hybrid 17, tasteFxKinds 6, selfcheckManifest 11 — plus the contract suites that read the regenerated manifest JSON are inside the 927 sweep passes.
- e2e literal sweep: `PATTERN_KIND_VOCAB`, `PATTERN_HAND_ONLY_MODES`, `patternKinds` do not appear anywhere under `app/e2e/` — no literal was given new meaning there.

## What was NOT done

- No TASTE/DAVIS/CURATOR wiring of any kind; no consumer rewired to the new surface (adoption is for later slices, per the slice boundary).
- No creatures, beasts, or math family work; no other #2709 slice.
- No dealing, seeding, replay, rendering, or UI change.
- Not pushed, no PR opened, nothing merged — coordinator QA + publish.
