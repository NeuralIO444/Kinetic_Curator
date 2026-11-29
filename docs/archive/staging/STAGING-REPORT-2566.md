# STAGING REPORT — #2566: GENOME Replace picker resets to the top and clears the filter after a replace

Branch `ux-2566-replace-picker`, based on origin/main `c906a24b` (PR #2565, the #2505 fix).
Follow-up to the UX eight WetLab work in issue #2505. Scope held to exactly the two filed items:
the GENOME Replace picker's post-replace filter/selection behaviour, and the ASSEMBLE rail HEAD
no-op zero-points wording. Nothing else was touched.

## What shipped

### Primary — the picker holds its place and keeps the filter (Matt's law, 2026-11-28)

- New pure helper `replacePickerAfterReplace({ query, shown, spentKey })` in
  `app/src/components/genomeTimeline.model.mjs`. Given the filtered list as it stood **before** the
  replace and the spent pick's key, it returns the picker state after the replace:
  - `query` — the filter text, unchanged (it survives the replace; the filtered list stays filtered).
  - `choiceKey` — the key of the option that **followed** the spent pick in the filtered list. Once
    the spent pick leaves the offered list (it is the gene's current value), that follower stands
    exactly at the spent pick's old place. When the spent pick was last, the selection clamps to the
    new list end (the option before it). When the spent pick was the only one shown, the key is empty.
- `GenomeTimeline.jsx`'s `doReplace` now routes through that helper: it sets the choice key from the
  helper and re-sets the query to the helper's (unchanged) value, instead of the old
  `setChoiceKey(''); setQuery('')`. The key-held architecture from #2505 is kept; `pickReplaceOption`
  and `filterReplaceOptions` are unchanged.
- Root cause: PR #2565 held the selection by key but, on replace, deliberately reset both pieces of
  picker state — choice key to `''` (so the render fell back to the first option on offer,
  `org_blob_01`) and filter text to `''` (so the full ~1,100-item list returned). The reset, not the
  key-holding, was what moved the picker on its own and lost the user's place.

### Secondary — ASSEMBLE rail HEAD no-op, zero-points wording

- New pure helper `headNoOpNote(points)` in `app/src/panels/wetLabLogic.mjs`: returns `''` when HEAD
  can act (a plain point exists), the existing all-role line when points exist but every one carries
  a role, and a new zero-points line: **"there are no points to step — tap the shape to add one"**
  (modelled on the CLEAR line, "there are no points to clear — tap the shape to add one").
- `WetLab.jsx`'s `toolHead` now speaks through the helper. Wording only — the press still does
  nothing in both no-op cases.

## Tests — pins and discrimination

- `genomeTimeline.selfcheck.mjs` (now **20 checks**, was 19): the old "a spent key falls back to the
  first option" pin was revised out (it encoded the overruled #2565 fallback), and a new #2566 block
  pins, against the real BODY pool list:
  - (a) filter text survives a replace (`geo_hex` in, `geo_hex` out) and the post-replace offered
    list, re-filtered by the surviving text, equals the pre-replace filtered list minus the spent pick;
  - (b) selection lands on the follower at the spent pick's exact index (first, middle, and
    unfiltered cases), is **not** the head of the unfiltered list, clamps to the list end when the
    spent pick was last, and is empty when the spent pick was the only one shown.
- `wetLab.selfcheck.mjs`: a new #2566 block pins (c) — `headNoOpNote([])` differs from the all-role
  line, says "there are no points", does not claim every point carries a role; the all-role line
  keeps its wording; a plain point yields `''` — plus source pins that both components route through
  the pure helpers.
- **Discrimination evidence:**
  - On base (`c906a24b`) sources with the new tests in place, both suites fail at import:
    `replacePickerAfterReplace` / `headNoOpNote` do not exist on base (the helpers are the fix).
  - Behavioural regression check: with the helpers temporarily regressed to the old law
    (`{ query: '', choiceKey: '' }` for the picker; the all-role line returned for zero points),
    `genomeTimeline.selfcheck` fails at "(a) the filter text survives a replace — it is not cleared"
    (`'' !== 'geo_hex'`) and `wetLab.selfcheck` fails at "(c) the zero-points HEAD line differs from
    the all-points-carry-a-role line". Helpers were then restored byte-for-byte and both suites
    re-verified green (genomeTimeline 20/20, wetLab ok).

## Publish ritual

All run in `app/` on the final tree (after `npx playwright install chromium` and
`npx prettier --write` on the two selfcheck files):

- `npm run lint` — **0 errors**, 11 warnings (all pre-existing, none in touched files).
- `npm run format:check` — **clean** ("All matched files use Prettier code style!").
- Full selfcheck manifest sweep, continue-on-error loop over all **853** manifest suites:
  **850 passed, 3 failed — all three proven environmental:**
  - `src/engine/kernel/bake/swarmWasm.selfcheck.mjs` — fails with `build-wasm: cargo not found on
    PATH` (no Rust toolchain in the sandbox). **Base A/B:** identical failure, same message, on
    stashed base sources.
  - `src/fx/rollSafety.selfcheck.mjs` — the pure-helper checks all pass, then the sandbox Chromium
    page crashes (`page.evaluate: Target crashed` in `gl/parity/glDriver.mjs`) during the GL parity
    render; the surrounding process was also OOM-killed on re-run. No touched file is in this path.
  - `src/gl/accum.selfcheck.mjs` — all GPU probes pass, then Node dies with
    `FATAL ERROR: Ineffective mark-compacts near heap limit — JavaScript heap out of memory`
    (~2 GB sandbox heap). No touched file is in this path.
  - The two suites this change touches pass at full counts: `genomeTimeline.selfcheck: 20 checks
    passed`, `wetLab.selfcheck: ok`.

## Acceptance (for the coordinator's hosted-build double-check after merge)

Filter `geo_hex` in the WetLab GENOME BODY Replace picker, replace with `geo_hex_01`: the filter
still reads `geo_hex`, the list stays on the geo_hex family, and the selection stands where
`geo_hex_01` stood (on `geo_hex_02`). In ASSEMBLE with zero points placed, HEAD's status line reads
"there are no points to step — tap the shape to add one".
