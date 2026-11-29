# STAGING REPORT — #2570 poem-fit head (gate-closed rails)

Branch: `feat/2570-poem-fit-head`, base `577bdb36` (origin/main at build start).
Issue: "XGBoost: poem fit head for LOIS/DAVIS revision requests (expansion #3,
gate-closed rails)" — no comments on the issue; the body is the spec, plus draft #3 in
`files/design/xgboost-expansion-drafts-2026-11-27.md`. Pattern mirrored: the shipped
K-deal ordering head (#2551 / PR #2560).

## What shipped, per acceptance item

1. **Feature module** — `app/src/curator/poemFitFeatures.mjs` (new). The poem-fit
   universe, declared and bound in the house pattern (`POEMFIT_FEATURES_VERSION = 1`,
   `poemFitFeatureNames()`): the voice discipline's categoricals (poet = voice family,
   register, layout, script, doctrine) extended with the draft's stage-context numerics
   (lines/words/chars/density/stamps from the piece and form; stagePopulation,
   populationRatio = poem length vs stage population, dwellMs, typeAreaShare, aspect).
   `poemFitFeatures(pairing)` is the one extractor both sides compute identically (A2).
2. **Scorer + bands** — additive `poemfit` section in `app/src/curator/tasteHead.js`:
   `validatePoemFitSection` (head bound to the poem-fit universe via the shared
   `validateTreeHeadFor`; artifact bounds ≤512 trees / depth ≤6 / ≤20000 nodes ride it),
   `makePoemFitScorer` (fit score in [0,1] over the pairing's own features),
   `poemFitBandRead` (below low = 'empty', above high = 'crowded', between incl. edges =
   no request; bands are the artifact's, fixed at training time), and `poemFitRequest` —
   the only door a future wiring may call. The head only scores; the request remains the
   personas' act; nothing edits, swaps, or re-deals a poem.
3. **Collection path** — `studio/poemFitRows.mjs` (new): banked records → `kc-poemfit-rows`
   rows on the fit line (0 empty / 0.5 fits / 1 crowded). Seeds from the poem-deal review
   history exactly as banked today: `fieldRevision` answered → revise labeled by its read;
   silenced (user's hand overrode) → accept; `poemKeeps` KEEP → accept; `fieldReview`
   coverage-gate jank → reject by pole. Non-rulings (no-stock, pending, clean, other-gate
   jank, unknown piece) are counted, never encoded. Emits zero rows honestly until rulings
   accrue. CLI: `--sessions <file-or-dir> [--out]`.
4. **Offline trainer** — `studio/train_poem_fit_head.py` (new), train_persona_heads.py's
   discipline: live-true rows only; deterministic by-pairing held-out split (~80/20,
   floor 30); held-out Spearman vs the label weights; bands derived at training time as
   label-group-mean midpoints on the train slice (a missing label group refuses to ship);
   first head ships only at Spearman ≥ 0.3, incumbents fall only to a strict beat on the
   same slice; watermark + versioned store (`poemfit-heads/`) + history; xgboost imported
   only inside the fit step; conversion/calibration/walk/Spearman are curator.py's own
   functions. Emits the bounded artifact into taste.json's `poemfit` section plus a
   `kc-poemfit-train-report` (rows used, held-out Spearman, bands, verdict). CLI smoke
   run on an empty corpus: verdict `no-corpus`, taste untouched — no fabricated model.
5. **Loader + earn-in gate** — the taste-file trust boundary above: gate opens only at
   ≥200 labeled rows AND held-out Spearman ≥ 0.3 (`POEMFIT_MIN_LABELED_ROWS`,
   `poemFitHeadEarnedIn`). Gate closed (today: no trained head) the live path is
   byte-identical: this slice does NOT touch `fieldRevision.mjs` / `fieldRevisionLive.js`
   or any live wiring.
6. **Selfchecks** — `app/src/curator/poemFit.selfcheck.mjs` (8 checks: universe binding,
   extractor, validation, bounds incl. band law/depth/tree-count, gate at both edges —
   199 rows and 0.29 shut, 200 at 0.30 open — scorer contract, band behavior, gate-closed
   byte-identity of `judgeStandingPoem`/`classifyTempo` output across no-head /
   below-gate / earned tastes + source proof the live path never names the head);
   `studio/poemFitRows.selfcheck.mjs` (3 checks); `studio/train_poem_fit_head_selfcheck.py`
   (6 checks, stdlib, injected fixture fits). Both node suites registered in
   `app/selfcheck.manifest` beside their pattern suites (kDealOrder, voiceRows).

## Verification (this sandbox)

- New suites: poemFit 8/8, poemFitRows 3/3, train_poem_fit_head (py) 6/6 — all OK.
- Neighbours, all OK: tasteHead, kDealOrder (9), voice (9), voiceRows (4),
  fieldRevision (17 cases), fieldReview (18), fieldReviewLadder (21), fieldReviewVoice
  (34), poemRegister (5 cases), poemRow (16), poemLife (12), personaAdapters (19),
  callsignSweep (20), queenChannel (13), queenDeniability (15 — pins tasteHead.js source
  shape; the additive section passes it).
- `npm run lint`: exit 0 (0 errors; 11 warnings, all pre-existing, none in touched
  files — touched app files lint clean individually).
- `npm run format:check`: "All matched files use Prettier code style!"
- Manifest sweep, run by me in chunks over lines 1–490 of 855: **486 pass**. Failures,
  all environmental with signatures, none in this change's blast radius:
  - `swarmWasm.selfcheck` — `build-wasm.sh --verify` cannot reproduce the checked-in
    kernel wasm bit-for-bit in this sandbox (the AGENTS.md-noted usual suspect).
  - `rollSafety.selfcheck` — pure sections pass; the GL section dies with
    `page.evaluate: Target crashed` (headless Chromium under memory pressure).
  - `gl/composite.selfcheck` — failed inside the contended chunk; **passes individually
    at full count (15 cases)**.
  - `gl/accum.selfcheck` — Node heap OOM inside the suite process after 69 ok checks.
  - Lines 491–855 were NOT run by me: a second agent's sweep (`/tmp/sweep-chunk.sh`)
    was concurrently running the same manifest in this VM — the contention behind the
    OOMs above (the first full-sweep attempt was also OOM-killed at ~96 min and its
    /tmp log lost in a VM restart). CI is authoritative for the remainder.

## Boundaries kept

Type exclusivity untouched (no glyph routing changes); authorship stays with the poets;
the live revision-request path is not rewired; no model fabricated; `package-lock.json`
install churn reverted (not part of this change).
