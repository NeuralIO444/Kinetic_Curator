# Staging — #2709 / #2707: the batched TASTE features (v5, one retrain)

Branch `agent2/2709-taste-batch`, off main `ecb0cdb`. Refs #2709 and #2707 (both stay open).

## One bump, one retrain
- `FEATURES_VERSION` stays **5**. #2707 bumped it for effects. No v5 taste file was trained (the live one is v4), so this batch joins v5 and Matt retrains exactly once, on a fresh pool.
- **Before merge:** if a v5 `taste.json` has been trained since #2708, it lacks these keys and must be retrained too. I don't know whether one exists.
- v4 files stay refused whole, as before.

## What TASTE now reads
`app/src/curator/contentFeatures.mjs` reads each family from its shared list (never a copy) and adds 43 numerics. All are 0/1 presence flags except `beast_legs`:

| Keys | From | Count |
| --- | --- | --- |
| `fx_<kind>` | `fx/fxKinds.mjs` (#2707, unchanged) | 19 |
| `pt_<MODE>` | `pattern/patternKinds.mjs`, the visible pattern tracks | 7 |
| `cr_moth`, `cr_dish`, `cr_assembled` | `engine/creatureKinds.mjs`, the pool: citizen switch, family option, WetLab tiles | 3 |
| `beast_strandbeest` | `engine/beastKinds.mjs`, an enabled beast tile | 1 |
| `beast_legs` | the standing beasts' mean leg count over the ruled 6–12, scaled to 0–1 | 1 |
| `math_<op>` | `fx/mathKinds.mjs`, the visible math tracks | 12 |

- Persona-head and cost-head feature lists are unchanged. They strip every content key (`withoutContentNumerics`).
- A tree head's reason can now say "quilt pattern", "no moths", "strandbeest", "more than 9 legs" or "no gain". Studio's linear-head words match.

## The live side
A trained curator scores each CURATE / KINETIC-tap candidate with the **standing scene**: the stack plus the pool (`liveScene(state)`). The scene is the same for every candidate of a press. #2707's bare-stack call shape still reads.

## Keeps and the training side
- **A keep records two small facts its cast can't carry** (`config.creatureFamily`, `config.beasts`):
  - the creature family option, only when one is set, since absent is the default
  - each enabled beast's measures, capped at 8. A beast tile's id is the hash of its measures, so the measures are the tile.
  
  `sanitizeFavorite` keeps a measure set only if it's whole; a scrap is never filled in as the wild type.
- **Ledger and HITS rows** carry `trackLayers`: every effect, math and pattern track in stack order. They also carry the two pool facts. `fxLayers` stays for #2707's readers.
- **`hits_bridge.py`** re-renders a keep with its own tracks, never the base project's, in the app's fixed strata order: patterns, content, effects, math. It also writes the family option, and the beasts as `keptBeasts`.
- **`studio/render.mjs`** mints `keptBeasts` back into the pool *before* parsing. The parse drops cast ids missing from the pool, so minting after it would lose the beast. The sidecar features and the pool rig read the pool for creatures and beasts.
- **Pattern keeps teach TASTE:** they ride the ledger and HITS with their pattern tracks like any keep. **DAVIS's exclusion stands:** `director.pullKeeps` still drops them, and a check pins both together.

## Older keeps
They train without the new facts. Zeros are never invented into facts:
- A keep with a stack still reads its patterns and math.
- A cast still says the creature switch was on (default family) and names its beasts.
- A beast kept before this records no measures, so `beast_legs` reads 0 and the beast doesn't render in its re-render. That's a gap that existed before this PR.
- A ledger row from #2707 carries effects only. An older row carries no tracks.

## Verified
- New `curator/contentFeatures.selfcheck.mjs`, 10 checks:
  - the key set is read from the five lists, in order (43 keys), and stays v5
  - each family reads present and absent
  - legs scale over 6–12 as a mean
  - persona and cost heads stay content-free
  - a tree head weighs a pattern, says so, and a live CURATE pick flips with the standing scene
  - a real `captureFavorite` records the family and beasts through sanitize, the ledger and HITS, with all tracks in stack order
  - the ledger row and the HITS row read the same content
  - legacy keeps read zeros
  - DAVIS's pull still drops pattern keeps while TASTE sees them
- New `studio/keptBeasts.selfcheck.mjs`, 3 cases: a kept beast is minted before the parse and stays enabled with its legs read; no field, no beast; scraps mint nothing.
- `hits_bridge.py selfcheck` gains a case for tracks in strata order, the family option and the beasts, and a row without them leaves none behind.
- **Re-pins:**
  - `recipeFeatures` (18 + 43 numerics)
  - `canonSettings`, which pins the CURATE call text
  - the four kind-list suites: their "TASTE untouched yet" checks now pin that TASTE reads each list
- **Version-fixture sweep:** I grepped all 69 e2e specs. One pins a version: `taste-experimental.spec.js`, at `featuresVersion: 5`, still correct; only its comment changed. The other fixture is `personaAdjustGateEquivalence` (featuresVersion 5), also unchanged. No spec pins a feature key list.
- Lint 0 errors (11 warnings, the baseline). `format:check` and build pass. The full `npm run selfcheck` result is in the handoff.
- **Not mine:** `studio/curator.py selfcheck` still fails at `_selfcheck_taste_train` on main, as it did before #2707.

## For Matt
1. **`beast_legs` is the mean of the standing beasts.** It's a modest choice: one number that stays 0 without a beast. Max or count would also work.
2. **Older keeps with beasts read legs 0 and re-render without their beast.** Recording measures fixes this for every keep from here on.
