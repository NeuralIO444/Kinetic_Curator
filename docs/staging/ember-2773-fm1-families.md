# Staging — ember/2773-fm1-families (#2773 FM1: register scene and figure)

Base: main `41927d35`. Issue: #2773, phase FM1 of the loot spec (`docs/design/loot-gaps-spec.md` §6), for #2417.

## What was built

The `scene` and `figure` families are registered, both empty, exactly as the issue names — with the one
substitution Matt ruled on 2026-12-13 (recorded as a comment on #2773): **scene takes the prefix `sce`;
`scn` stays with its 12 live scanline assets** (`scn01`–`scn12`, family `experimental`). Nothing was
renamed and nothing moved. The issue's original premise (an unused `scn`) was false — the spec's grep
looked for `scn_` ids; the real ids are `scnNN`.

- `app/src/data/assetStyle.js` — `scene` and `figure` join `FAMILIES`; `FAMILY_BY_PREFIX` gains
  `sce: 'scene'` and `fig: 'figure'`; `scn: 'experimental'` is untouched and now carries a comment
  recording the ruling.
- `ASSET_CATEGORIES.md` — a new "Source Families" section registers every family and its prefixes,
  with scene/figure marked registered-empty (FM2/FM3 draft their batches, held undealt until Matt's
  keep/cut) and the `sce`/`scn` ruling noted.
- The census — `assetStyle.selfcheck` check 3 gains the written-reason exemption for the two empty
  families, pinned at exactly 0 assets so the exemption cannot quietly become a leak; the new suite
  (§ below) asserts the census counts directly (`scene` 0, `figure` 0, `experimental` unmoved at 48).
- `rollPool.selfcheck` check 2 — scene/figure leave the roll-reachability census with a #2773 comment,
  following the file's own precedents (riso #2008, letterforms #2150): no asset carries either family
  yet, so no roll can turn one up. The family rejoins the census when its first asset lands.
- New suite `app/src/data/familiesRegistration.selfcheck.mjs`, registered in `app/selfcheck.manifest`
  (system manifest regenerated; the diff there is the new entry plus the mechanical order renumber).

No fenced one-writer file was touched (`liveLoop.mjs`, `liveResolve.mjs`, `particles.js`). No new
record family/schema, so no contract-law regeneration applied — except the docs-borderline contract
below. No taste values exist in this slice to choose: families carry no per-family weights or TASTE
features (the deal picks uniformly among families present in the records), so there are no **Choices
for Matt** in FM1.

## The Done-when, proven — not asserted

While both families are empty, the deal and every golden are byte-identical. Proof is two-layered:

1. **A/B probe against pristine main** (digests measured on `41927d35` before the change, re-measured
   after): the full record table (id → family/category/style/tags), the family census, the mixed deal
   over two seeded streams × 800 rolls, the coherent deal (match + fallback), and all nine chapter
   decks — **every digest identical**. The only deltas were the registration itself: the `FAMILIES`
   list, the prefix map, `sce_*`/`fig_*` resolving to their families instead of `imported`, and the
   Now chapter's `assetFamilies` vocabulary list growing by the two names (its dealt assets are
   digest-identical, since the chapter filter already matches every record by style).
2. **The new suite pins those pre-change digests in the tree** (records table, both deal streams, the
   coherent deal, all nine chapter decks), so the byte-identity is re-proven on every future run, not
   just in this staging pass. It also pins: the 12 scanline assets still resolve to `experimental`,
   both families hold exactly 0 assets, addressable filters read them as empty, and a kit may now name
   them (before registration the kit sanitizer dropped both words as unknown).

## Two re-pins/regenerations, both mechanical, neither a weakening

- `canon.selfcheck` chapter-records hash re-pinned `09890812861018c5` → `ee481e359f163487`, in the
  file's own re-pin format with the cause written in. Verified field-by-field against main first:
  across all nine chapter records the **only** movement is `now.assetFamilies` gaining exactly
  `scene` and `figure`. The deck hash assertion immediately above it in the same suite passed
  **unchanged** — independent confirmation no deck moved. Precedents for this exact re-pin shape:
  #2105, #2107, #2150, #2252.
- `app/scripts/kcDocsBorderline.manifest.json` regenerated (`writeKcDocsBorderline.mjs`): the contract
  tracks borderline-doc line counts, and `ASSET_CATEGORIES.md` grew 133 → 155 lines — the regenerated
  file differs by exactly that one number. This was the one real defect my change caused in the sweep
  (kcDocsBorderline B1 + kcContractPin C7); both suites pass after the regeneration.

## Verification (this branch, firsthand)

- New suite `familiesRegistration`: **ok ×3**.
- Neighbours and every suite that names a touched file (27 suites): assetStyle, rollPool, chapters,
  castChapter, canon, canonBaselines, canon content, assetPool, rollKits, assetDescriptor, testDrive,
  styleLooks, voiceDeck, beastCategory, castCreatureLean, constructAssembler, constructCatalogue,
  creatureMaterial, scanography, wetLab, constructGate, kineticSweep, coverage, censusReadout,
  typeExclusivity, inkPaint — **all pass**.
- `npm run lint`: **0 errors** (11 warnings, all pre-existing in untouched files: App.jsx,
  FavoritesTray, ShelfView, pipeline rows).
- `npm run format:check`: **clean**. `npm run build`: **green**.
- Full selfcheck sweep (all 963 manifest lines, run in chunks): **949 pass**. The 14 failures, each
  dispositioned:
  - `kcDocsBorderline`, `kcContractPin` — mine (above); fixed, both re-run **pass**.
  - `swarmWasm`, `rollSafety`, `accum` — the known sandbox-environmental set, A/B-proven on clean
    main in prior sessions.
  - `retroCapture`, `patternRender`, `stillBakeWait` — **fail identically on clean main `41927d35`**
    (A/B this session); not this change.
  - `accumFreezeClear`, `pausedStillCoalesce`, `quadLean`, `bgWhiteScene`, `wetWarmup` — governor-
    sensitive presented-frame suites that failed under parallel sweep load; **all pass solo**.
  - `pausedRecallPresent` — same signature: failed under load and once in a back-to-back batch,
    **passes solo on this branch and on clean main**.

## Not measured / notes

- No visual surface changes: the registration is data-only and both families are empty, so there is
  nothing to screenshot. The first visual surface arrives with FM2/FM3's draft batches.
- FM2 (#2774) and FM3 (#2775) inherit: `sce`/`fig` prefixes, the NEVER_DEALT shelf for the draft
  batches, and the census re-join note in `rollPool.selfcheck` for when the first asset lands.
