# agent2/2897-shared-floor — WEAVE DO3: beast trace + figure ground on the shared FLOOR (#2897)

**Grant.** Matt, 2026-12-20: ONE line in `gl/liveLoop.mjs` (`drawLaw` on the contract's doc), plus band tags in `creatureRig.js` and a FLOOR pass in `sceneContract`. Merge if clean.

**Change.**

- `engine/creatureRig.js`: `expandCreatureInstances({ drawLaw })` takes a draw law (default 0). Under 1, `placeGround` (the figure ground) and `expandBeast`'s trace marks carry `band: 'floor'`, set where they are made (spec §3). The "behind everything" comment is corrected: today the trace paints at the beast's slot, over earlier marks (D6).
- `gl/sceneContract.js`: `contractDrawLaw(doc)` returns a known `doc.drawLaw`, else the live law, the same default the resolver's placements already take for every caller. `floorFirst()` moves each layer's floor items under that layer's other instances, stable, after figure expansion. Law 0, or no floor item, returns the very array.
- `gl/playback.mjs`: the view overlay lays the take's `drawLaw` (as it does `motionLaw`).
- `gl/liveLoop.mjs`, one line: `drawLaw: s.drawLaw` on the contract doc. Live it is undefined, so the live law applies; on replay it is the take's.

**Proof.** `gl/drawLawFloor.selfcheck.mjs` (7 checks), on two layers with marks, a founder figure with its ground, and a roaming beast with its trace:

- law 0 has no tag and no move, and the ground paints over earlier marks;
- under law 1 the floor items sit first in each layer, in their order, with the rest in its order;
- law 1 only reorders and tags;
- `contractDrawLaw` defaults (absent and junk give the live law);
- `floorFirst` unit cases;
- the playback and loop wiring are pinned.

Re-pins: `creatureAssembler`'s list of stage-side readers adds the new suite. The live-loop line avoids the word that `playback.selfcheck` forbids in `liveLoop`. 89 contract, creature and playback node suites pass, as does `trails` (browser). Lint has 0 errors.

**Choices for Matt.** Is S5b's beast trace redundant next to TL4.3's signature trails? They differ today: TL4.3 (#2744) is the CULTURE dish's beasts writing `kc-trail/1` records while the TRAILS dial is up, and S5b is the stage beast tile's own fading foot trace in the contract. Both now sit on the floor. Keep both (as built), or retire S5b for a stage `kc-trail/1` deposit?
