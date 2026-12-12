# Staging — #2168 spawning families on the rig: the dish creature becomes pure rig

Branch `agent2/2168-rig-families`, off main `4a28fd3`. Refs #2168.

## Premise verdict: (c), then ruled — build the dish conversion
The first pass (against main `80bda8b`) stopped at outcome **(c)**:
- **The moth half shipped.** PR #2585 merged on 2026-11-30, and the stage moth is a pure rig (`engine/mothRig.mjs`, reached through `creature.js`).
- **The prerequisites are closed.** #2119 closed 2026-11-15 and #2178 closed 2026-12-01, both completed.
- **The dish creature was a real remainder.** `engine/dishCreature.js` still drew its slime discs as the visible skin.
- **But CULTURE takeover 1 (#2828) replaces that creature.** It retires `dishCreature.js`'s posed path, and two rulings conflicted:
  - the dealt-body look against CULTURE's own marks;
  - this issue's ruling 6 (the new look rewrites old takes) against #2828's replay-as-recorded bar.
- **#2828 can't start yet.** It is blocked on BC6 (#2818).

**Ruling (Matt, 2026-12-11, on #2168, comment 7638842029): convert the legacy dish creature now anyway.** The build follows rulings 2, 3 and 5 (the body is dealt stage assets; nothing of the creature's own remains but the rig) and ruling 6 (the new look rewrites old takes). Matt made the call knowing #2828 retires this path later. The take-bar conflict is deferred to #2828's build, and #2828's scope is unchanged. The moth half is not touched.

## What it does
- **The physics is the rig, unchanged and now invisible.** The disc chain, the limbs, the XPBD solver, the hover steering, the lag, the ALife policy, bounds and facing all stay. The disc bodies hash **exactly** as before the conversion: 300 frames in three scenes (plain, a limb at full pressure, banded), plus the same motion on a dressed stage.
- **The slime skin is gone.** That means the rim / body / gloss-core trio on every disc, and the eye. Each live disc now wears **one dealt stage part**:
  - it rides the disc rigidly, its "up" along the link that carries it (the head's along its heading);
  - its box is the disc's diameter × `DISH_RIG.partFill` (1.15), so the parts taper with the discs;
  - the keys are `dish:<pin>:<disc>` and `dish:<pin>:limb<j>:<disc>`.
- **Davis deals the parts** (the moth's #2585 deal: `creatureRig.js` `dealPart` / `dealBodyPart`, role fit, the memoized fit lookup):
  - **The pile** is the top layer's own placed shapes. Creatures are excluded, so the moths never feed it. It is distinct and sorted (the creature expansion's pile rule). An empty layer deals the pilot disc (`org_blob_01`), so a dish creature alone still appears.
  - **The head** is dealt by head fit.
  - **The spine is the body**, dealt by body fit as one chain: each disc down the trunk is its own draw and never repeats a part while the pile allows.
  - **Each limb** is its own chain (`dealDishOutfit`).
  - **The outfit is cached** by (seed, pin, pile, limb count), so a standing stage is dealt once and a new stage redresses the creature.
- **Colour is the stage-colour law** (#2568 `figureInkFamily`, as the rig moth wears it), replacing the slime's vividness ranks:
  - the family comes from the palette by the creature's pin and its birth-stamped swatch trait;
  - the head wears the accent swatch over the body swatch, limbs the mid tone over body, the body the darkest over head.
  - The band's material still plumps or starves the parts (pose bodyScale) and dries their colour toward the ink. An ALife creature still dims while hatching.
- **The Governor's rungs stand on the rig** (`dishRigShed`, the moth's input read):
  - `trimmed`: each limb sheds its discs from depth 3 down;
  - `frozen`: the limbs shed, head and body stand;
  - `collapsed`: the head alone.
- **The piece-cap bound** (`dishCreatureItemBound`) is now one part per disc (5 + 5 per limb). It was 16 + 15 per limb.
- **Ruling 6:** there is no gate. Any take that hosts a dish creature draws the rig, including the oldest input shape.
- **Untouched:**
  - the one-writer files (`liveLoop.mjs`, `liveResolve.mjs`, `particles.js`): the builder already receives the resolver's placed marks;
  - the moth (`creature.js`, `mothRig.mjs`) and CULTURE (`cultureBody.mjs` still reads `DISH_CREATURE` values, which are unchanged);
  - no new record family or schema, and no new creature kind.
- **Files:** `engine/dishCreature.js` (the conversion); the new suite `engine/dishRig.selfcheck.mjs`; re-pinned suites `engine/dishCreature`, `engine/dishCreatureLoot`, `engine/finishingLook` and `gl/liveResolve.constructCap` selfchecks; the fixture `gl/fixtures/creatureRepipe.kcperf` and its provenance (checkpoint-only refresh); `selfcheck.manifest` and the regenerated system manifest.

## Re-pins (ruling 6: the new look rewrites old takes)
- **`dishCreature.selfcheck`:**
  - item counts are one per disc;
  - keys lose `:body` / `:rim` / `:core` / `:eye`;
  - the swatch trait asserts the stage-colour family;
  - the gloss-core checks are retired with the gloss;
  - three goldens are re-pinned (`8d9b2ac8`, `933b8be2`, `56188b2a`).
- **`dishCreatureLoot.selfcheck`:** the eye is retired, so facing is read from the head part's rotation, hatching from the parts dimmed toward the ink (they brighten on waking), and rebirth from the body re-sprouting (the head alone).
- **`finishingLook.selfcheck`:** F2's "accent = ink" is restated as "accent is the outfit's partner swatch". F2's purpose is unchanged and still pinned: the accent is split from the fill, so detail renders. That check caught a real bug in the first draft: limbs wore the head swatch as accent, which equalled their fill. Now fixed to the moth's pairing.
- **`liveResolve.constructCap.selfcheck`:** the fixture's dish bound is 5 (was 16), so a full cap is one pin later (134).
- **`creatureRepipe.kcperf`, a checkpoint-only refresh** through `scripts/refreshFixtureCheckpoints.mjs --write`:
  - 15 of 16 checkpoint hashes changed (checkpoint 0 stands);
  - recorded inputs are byte-identical, and `nonCheckpointDiffs` is `[]`;
  - deterministic: the tool's two-run check;
  - sha256 `42ea7667…` → `2b4dd051…`.
  - Control: the same tool on the clean tree (my change stashed) reports `originalVerifies: true` and nothing to refresh.
  - Recorded in `creatureRepipe.PROVENANCE.md`.

## Captures — `docs/captures-2168-rig-families/`
The stage is the creature-gate fixture (`creatureRepipe.kcperf`): a recorded 15 s take that hosts a dish creature from about frame 150, beside rig moths. Its own recorded inputs were replayed through each tree's real resolver (`createLiveResolver`, main `4a28fd3` vs this branch) to the frame. Every resolved item is drawn with its asset art, tinted by the atlas's own rule (`var(--ink)` → colour, `var(--accent)` → accent).

This is the resolver's actual output, not a GL still. The live stage only hosts a dish creature after formation decides it, which a capture-rig recipe cannot force.

- `dish-before-f600.png` / `dish-after-f600.png` (and `-f300`): a 3× close-up of the same 240 px around the creature.
  - Before: five glossy orange slime discs and the eye.
  - After: the same chain in the same place, wearing five dealt stage marks (a yellow head glyph, a half-disc, a pixel bar, a hexagon, a rhombus) in the outfit's colours.
- `stage-before-f600.png` / `stage-after-f600.png` (and `-f300`): the full 1000 × 700 stage. Everything else on the stage, the rig moths included, is identical in both (327 items before, 316 after: the slime's 16 became 5 parts).
- Phone width: the creature is a stage-space builder with no responsive layout, so there is no separate phone state.

## Verified (all on the branch tree)
- **New suite `engine/dishRig.selfcheck.mjs`, 11 checks**, green on 3 runs in a row. It is registered in `app/selfcheck.manifest` beside `dishCreatureLoot`, and the system manifest is regenerated. The `kcPanelsHooks` / `kcToolingBelt` contracts regenerate unchanged. It checks:
  - the physics hashes to the pre-conversion pins;
  - no trio and no eye, one part per disc;
  - the deal comes from the stage pile, with creatures excluded and the pilot on an empty layer;
  - the parts ride their discs, "up" along the link;
  - the colour law, including a paletteless layer wearing the ink;
  - the outfit is dealt once and redealt when the stage changes;
  - the four rungs;
  - the bound is never below what is appended;
  - replay, and snapshot → restore into a fresh builder continuing exactly;
  - ruling 6 on the oldest input shape.
- **Touched and neighbouring suites are green:**
  - `curator/formation`, `curator/spawnState`;
  - `engine/beastDraw`, `dishCreature` (3× runs), `dishCreatureLoot`, `dishDensity`, `finishingLook`, `kernel/creatureCost`, `mothRig`, `creature`, `cultureBody`;
  - `gl/creatureGate`, `liveResolve.constructCap`, `performanceCreatures`, `resolverSnapshot`, `selfcheckManifest`;
  - `state/poolCitizenship`, `scripts/kcContractPin`.
- `npm run lint`: 0 errors (11 warnings, the baseline).
- `npm run format:check`: clean.
- `npm run build`: green.
- Full selfcheck sweep (continue-on-error manifest loop): 956 lines, a 300 s cap per suite. **2 failures, both identical on clean main `4a28fd3` and neither touching a creature** (neither suite mentions a creature or the dish):
  - **`fx/rollSafety`** (sandbox-environmental). It passes its five pure checks, then the headless GL page crashes ("page.evaluate: Target crashed"). Run alone, it does the same on the branch and on main.
  - **`gl/stillBakeWait`** (the sweep's 300 s cap). Run alone under the same cap, it is killed mid-load on both trees ("browserContext.close: Target page, context or browser has been closed"). Main got through load 1 of 5 before the cut, the branch was still settling load 1. Its own staging report (`ember-2703-bake-wait.md`) puts a settle round at ~10 minutes in this sandbox and its budgets at 1500 s, so the cap, not the code, ends it.
  - Every other line passes, including `kcContractPin`, `kcPanelsHooks`, `kcToolingBelt`, `selfcheckManifest`, `creatureGate` and `replayGate`.

## Choices for Matt (taste calls, modest values)
1. **The spine is a body-fit chain** (a different body-shaped mark down each disc), not one body part repeated. The other reading of ruling 2 is one body mark worn by every spine disc.
2. **No figure-ground disc.** The rig moth stands on one (the #2568 figure law), but ruling 2 says nothing of the creature's own remains, so the dish creature has none. On a dense stage it reads as part of the stage's material and is hard to pick out (see `stage-after-f600.png`). Adding the moth's ground disc is a one-line follow-up if you want the separation.
3. **Part size:** each part spans its disc's diameter × 1.15.
4. **The rungs:** `trimmed` sheds limb discs at depth 3+, `frozen` sheds the limbs, `collapsed` is the head alone.
5. **The band still dries the parts toward the ink** (the slime's material reaction, kept as a colour response).

## Not done (out of this slice)
- The moth (shipped in #2585).
- CULTURE takeover 1 (#2828, which will retire this path and rule its own take bar).
- The teamLab lifecycles (slice 2720: growing citizens in, not popping them).
