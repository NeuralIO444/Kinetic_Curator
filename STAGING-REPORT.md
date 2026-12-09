# STAGING REPORT — #2707 slice 1: shared FX-kinds list, TASTE sees effects (features v5)

Branch `agent2/2707-fx-kinds-taste`, off main `b45872d`. Refs #2707 (no `Closes`: the CURATOR half is banked).

## Read first: the cost of the bump
A v4 `taste.json` is now **refused whole**, including every section it carries (Lois, persona, queen timing, voice, K-deal, poem fit). Until a retrain on a fresh pool, the persona curator chooses. Cost accepted in the ruling.

## What it does
- `fx/fxKinds.mjs` is the one list: every kind in `FX_EFFECT_DEFS` (19), not only the dealt menu. It reads a scene's visible FX layers.
- TASTE features gain `num.fx_<kind>` (0 or 1). Linear and tree heads can both weigh them.
- Keeps-ledger rows and HITS rows now carry the scene's effects. The pool rig and render sidecars featurize them.
- `hits_bridge.py` re-renders a keep with its own effects, never the base project's.
- A trained curator scores each CURATE candidate with the standing effects. A tree head's reason can read "slicer" / "no slicer".
- Persona-head and cost-head feature lists are unchanged.

## Retraining
- Render a **fresh** pool. Old sidecars are v4, and pool renders are reused by seed.
- Ledger rows written before this carry no effects, so they re-render without any, even if the keep had them.
- The Slicer sits at rest in stills: TASTE can learn that a scene carries it, but not from how it moves.

## For Matt
1. **A new effect now means another features bump and retrain.** That follows the rule in `recipeFeatures.js`, and `tasteFxKinds.selfcheck.mjs` pins the list so it cannot happen silently. The alternative is to let new effect keys in without a bump.
2. For the banked CURATOR question: only a retrained head gets effect weights. The persona scorers use hand-set weights and have none.

## Verified
- `curator/tasteFxKinds.selfcheck.mjs`: 6 checks, kinds present vs absent, including a curator pick that flips with the Slicer standing.
- `hits_bridge.py selfcheck` OK with new cases. Pool rig, head manifest, persona rows, nightly and xgb head suites OK.
- Re-pins: the gate-closed equivalence fixture differs only in the version stamp (the check now restores both stamps and matches the old baseline).
- `npm run selfcheck` exit 0 with the browser hidden, as in earlier batches. Lint 0 errors (11 warnings). `format:check` clean. Build OK.
- **Not mine:** `studio/curator.py selfcheck` fails at `_selfcheck_taste_train` (chapter memory kind) with and without this change.

No stage capture: nothing on the stage changes while no v5 taste file is loaded.
