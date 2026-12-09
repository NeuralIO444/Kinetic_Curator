# STAGING REPORT — #2362 remainder: the per-persona adjust heads, chain-proven

Local staging only. Not pushed, no PR opened, nothing merged. Coordinator QAs and publishes.

- **Issue:** #2362 — "Per-persona gradient-boosted heads for LOIS and DAVIS (spec: per-persona-heads-spec-2026-11-29.md)"
- **Branch:** `ember/2362-heads-trainer-live`, off origin/main `b5a6c9a1`.
- **Step 0 (as run):** branch `ember/2362-heads-trainer-live`; `git status --short` clean; log head `b5a6c9a1` (#2710) / `1a890a4c` (#2708) / `cf260d07` (#2705).

## Headline

The premise check found the brief's Slice A **already built**: the offline trainer
(`studio/train_persona_adjust_head.py`, 558 lines) landed with slice 2 (PR #2672) and already
meets every requirement in the brief — one head per persona on that persona's rows only,
by-take held-out split, per-head Spearman, earn-in ≥200 rows AND ≥0.3 per head, the bounded
artifact form (≤512 trees, depth ≤6) distilled through curator.py's own conversion functions,
the `adjust` section written into the store taste artifact only for a head that earns in, and
an honest no-corpus refusal at zero rows. Slices 3–4 landed the ruling join after it
(`studio/personaAdjustRows.mjs`). What was actually missing, and what this build adds:

1. **The two halves had never been run against each other.** Each side was pinned with
   hand-built fixtures plus a source-text parity check on format constants. New suite
   `studio/personaAdjustChain.selfcheck.mjs` runs the real chain end to end (below).
2. **Two stale honesty comments** claimed the ruling join "has no extractor yet" — one in the
   trainer's header, one in `tasteHead.js`'s row-contract comment. Both now state the landed
   truth (join built in slice 4; zero real rows exist yet).
3. **Slice B (live wiring) is STOPPED at a ruling only Matt can make** — see the question at
   the end. No live behavior changed in this build.

## Premise check — findings

**How the existing heads train (surveyed, not rebuilt):**

| Head | Trainer | Artifact | Clock |
|---|---|---|---|
| Shared taste head | `studio/curator.py` | taste.json main head | studio pipeline |
| Governor cost head | `studio/train_cost_head.py` | own file `studio/cost-head-model.json` | by hand |
| Culture forecast | `studio/train_culture_forecast_head.py` | own model/report files | by hand |
| A-series adapters (decision/chemistry/queen/voice) | `studio/train_persona_heads.py` | taste.json `personas`/`relations`/`queenTiming`/`voice` | `personaNightly.sh` + boot bridge |
| Poem-fit | `studio/train_poem_fit_head.py` | taste.json `poemfit` | by hand |
| Restage | `studio/train_restage_head.py` | taste.json `restage` | by hand |
| **#2362 adjust** | **`studio/train_persona_adjust_head.py` (exists)** | **taste.json `adjust`** | **by hand** |

**Nightly decision (the brief delegated this call):** the adjust trainer does **not** join
`personaNightly.sh`, deliberately. The nightly's chain is #2396-ruled for the A-series adapter
family only; the adjust trainer's closest siblings (poem-fit, restage) also run off-nightly and
deliver through the same taste-file import path. Adding a stage would be an operational change
to a ruled artifact and buys nothing for correctness: the trainer rides the existing rails
(curator.py's conversion/scoring functions, the taste `adjust` section, the store-beside-taste
pattern). A shipped `adjust` section reaches the app today via taste import
(`validateTaste` dispatches `validateAdjustSection`); the boot bridge carries only the
nightly's four sections — consistent precedent, not a gap this build papers over.

**The join↔trainer seam:** never run end to end before this build (finding 1 above).

**DAVIS can never accrue rows under current rulings — a ruled consequence, not a bug.**
`personaAdjustRows.mjs`'s join skips every DAVIS move (counted `notLois`) under Matt's
2026-12-07 conservative label ruling: only LOIS's layout-family parameters are joinable by
name; `review.*`/`fieldForm.*`/`route:*`/`trait.*` moves produce no rows. So DAVIS's corpus is
empty by law and his head cannot earn in unless that ruling changes. This build documents it
(in the chain suite and the head-family contract) and does not "fix" it.

**Slice B premise:** `rankPersonaAdjustments` is called by nothing live (grep-verified), and
every live persona-adjustment site is single-path — there is no candidate list anywhere for a
ranker to bind to:

- LOIS cut re-deal (`layoutSlice.js`): `lookPass` returns ONE re-deal, applied wholesale.
- LOIS review ladder (`fieldReviewLadder.mjs` `runReviewLadder`): a real walk, but its own
  recorded law (#2006 spec §3.7/§3.8, in the module header) fixes the rung order to the rules
  table and refuses model ordering inside the replay-derived commit — and its moves
  (`review.*`/`fieldForm.*`) are excluded from the label join by the 2026-12-07 ruling, so no
  head could ever train on them.
- DAVIS birth shifts (`davisShift.js` via `spawnState.js`): every trait rolled from the seed,
  all apply; order has no effect.
- DAVIS conducting (`trioLive.js` / `mindConduct.js`): one proposal held at a time, one edit
  per phrase — the conductor's ruled design.

## What was built

- **`studio/personaAdjustChain.selfcheck.mjs`** (new, registered in `app/selfcheck.manifest`
  after the personaAdjustRows line) — three legs through the production code, no test hooks
  added to the trainer:
  - **ZERO** — a take with no actions section → the real join CLI emits an empty artifact →
    the **real trainer CLI** reports `no-corpus` for both personas, `shipped: false`, the taste
    file byte-unchanged, and no store directory created. (At zero rows no fit is ever invoked,
    so this leg needs no xgboost.)
  - **FLOOR** — 3 takes → 15 joined rows → verdict `heldout-floor`, nothing ships, taste
    untouched.
  - **SHIP** — 50 takes × 5 LOIS layout moves (ledger keeps + in-window locks exercising the
    join's precedence rule: 150 kept / 100 overridden; 50 DAVIS moves counted `notLois`, zero
    DAVIS rows) → the trainer module with an injected fixture fit (the trainer selfcheck's
    established pattern; the fit internals are curator.py's separately pinned functions) ships
    LOIS's head at held-out Spearman 1.0 with `labeledRows: 250` (all rows, Q6). The app then
    reads the written taste back through its own doors: `validateAdjustSection` accepts the
    section exactly as written, the gate opens for LOIS only, `rankPersonaAdjustments` works a
    raise ahead of a lower for LOIS, keeps rules order for DAVIS, and keeps rules order under a
    taste with no `adjust` section (today's behavior, unchanged).
- **Honesty-comment corrections** (wording only): the trainer header's HONEST STATE paragraph
  and `tasteHead.js`'s row-contract comment now name the landed join and the zero-row truth.
- **Head-family contract** (`studio/headManifest.mjs` + regenerated `studio/heads.manifest.json`):
  the persona-adjust family's verify list gains the chain suite with a note stating what it
  proves, including the DAVIS no-corpus law.
- **Regenerated** `app/scripts/selfcheckSystem.manifest.json` after the manifest addition.

No production behavior changed anywhere: no live file's logic was touched (the two comment
edits are prose inside comments).

## Verification

Base (untouched tree, before any edit): personaAdjustHeads 28/28 ·
personaAdjustGateEquivalence 4/4 · personaAdjustRows 12 ok · headManifest 11/11 ·
personaHeadsBridge 11/11 · tasteHead OK · train_persona_adjust_head_selfcheck.py 9/9.

Final tree:

- **New suite:** `personaAdjustChain.selfcheck` — 3/3 (ZERO / FLOOR / SHIP legs, above).
- **Family + contract suites:** personaAdjustRows 12 ok · trainer py selfcheck 9/9 ·
  headManifest 11/11 · kcContractPin OK · kcRecordContracts OK · kcPanelsHooks OK ·
  selfcheckManifest OK (both regenerated manifests byte-consistent).
- **Lint:** 0 errors (11 warnings, all pre-existing react-hooks notes in files this build
  did not touch). **format:check:** clean. **Build:** green.
- **Full selfcheck sweep** (continue-on-error over all 933 manifest suites): **929 pass,
  4 fail** —
  - `swarmWasm`, `rollSafety`, `accum` (SIGABRT): the standing sandbox-environmental trio,
    A/B-proven to fail identically on clean main; not this build.
  - `livingMotion`: failed once mid-sweep under cumulative load (the sweep run itself was
    ultimately OOM-killed by the sandbox); re-run standalone on this final tree it passes
    3/3, and this build's diff touches no file under `app/src/gl/`. Environmental, not a
    defect of this build.

## Open question — Slice B's binding site (needs Matt's ruling)

`rankPersonaAdjustments` has no live consumer, and the premise check shows no live candidate
list exists for it to bind to. Options:

1. **Bind at the LOIS review ladder** — blocked by two of Matt's own recorded rulings: the
   ladder's §3.7/§3.8 law (rung order is the rules table; a landed poem must re-derive
   identically on replay) and the 2026-12-07 join exclusion (ladder moves can never become
   training rows, so the head would rank a domain it can never learn).
2. **RECOMMENDED — ship the delivery/chain completeness (this build) and bind the ranker when
   a candidate-generating surface exists** (the #2461 persona-interface program is where the
   personas get a real surface into KC-1). Forcing the ranker into the replay-critical commit
   path now buys risk with zero possible benefit while the corpus is zero rows; the
   gate-equivalence proof already pins that a closed gate is behavior-identical to today.
3. **Bind at DAVIS conducting** — contradicts the conductor's ruled one-edit-per-phrase design,
   and DAVIS has no possible corpus under the current join ruling.

Nothing about live behavior changes in this build either way; the question is only where the
ranker binds when a head can first exist.
