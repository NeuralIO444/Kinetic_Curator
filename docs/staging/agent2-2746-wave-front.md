# TL5.1 (#2746) — propagation: the pure wave front

Branch `agent2/2746-wave-front`, based on `agent2/2745-trails-integration` (39eef17, TL4.4). Pushed for Ember QA; no PR, no merge. Builder: Sonnet 5.5 (QA must be a different model). #2746 has no comments; the 2026-12-09 research update, spec §6/§11 and R1–R11 are the spec.

## What it does

New `app/src/engine/wave.mjs`, pure (no imports, no clock, no randomness, no GL, no store). It is the front's model as numbers; nothing reads it yet (TL5.2 / TL5.3 wire it).

- **Origin** is always the stage centre (R6): (500, 350) in scene units, the same centre `tintWash.waveRank` uses.
- **Rank** = hop count along a nearest-neighbour chain from the item nearest the centre, normalised 0..1 (`hopCounts`, `waveRanks` -> `{ rank, source: 'hop' }`). `branch` 1 is a single chain through every item; `branch` 2 has each reached item recruit its two nearest unreached items, so it reaches all items in fewer hops. Ties break by (distance, x, y, index), so the rank does not depend on input order. The chain is walked and thrown away: only a hop count per item leaves the module, never an edge or path (selfchecked; **never drawn**).
- **Fallback:** with fewer than 2 usable items, or more than `MAX_CHAIN_ITEMS` (4096, the chain is O(n²) on every palette press), `waveRanks` returns `source: 'euclid'` with `euclidRank`, which equals `tintWash.waveRank` bit for bit (pinned over a grid, junk inputs included). Items with non-finite positions are left out of the chain and rank 0.5, like `waveRank`.
- **Arrival** (`waveArrivals`) = `t0 + dist/speed + jitter`, per the original spec, which the update does not override. The default speed crosses the stage (origin to corner, 861 units) in `mixSeconds`. The jitter is seeded (its own hash stream, salt `0x77a4e1`) and *neighbour* jitter: at most `JITTER_K` (0.5) of the item's own nearest-neighbour gap, divided by the speed. So it never swaps items that are further apart than their gaps allow, and an item with no neighbour has none. `mixSeconds <= 0` (d = 0) is an early return: every item arrives at `t0`.

## Things you should know

- **Module name vs spec §6.** Spec §6 says the rank belongs beside `tintWash.waveRank` ("a sibling `waveRank.mjs`, not a parallel `wave.mjs` with its own schedule"); your dispatch and the issue name `engine/wave.mjs`. I followed the dispatch. `wave.mjs` has **no schedule**: it returns a rank in the exact shape `tintWash`'s `adoptionDelay(gi, seed, rank, mode)` already takes, so TL5.2 passes `waveRanks(...).rank[i]` in place of `waveRank(x, y)` and the spans stay `tintWash`'s. I did not edit `tintWash.mjs`.
- **Arrival and rank are two numbers, not one.** The rank is hop-based (update). The arrival's `dist` stays Euclidean (the original spec, not overridden), so the two can order close items differently. TL5.2/TL5.3 decide which one they read; the wash schedule reads the rank. Say so if you want the arrival derived from hops instead.
- **Branch 1 is not distance-ordered.** A single nearest-neighbour chain wanders, so a far item can be hop-ranked before a nearer one the chain skipped. That is the "hop by hop" look the update asks for; the Euclidean fallback is the ring.
- **No take key, no projectDocument row, no `PERFORMANCE_VERSION` bump here:** nothing is stored or gated yet. The all-phases law lands in TL5.2 (the WASH/`colorMode` project field and its take stamp). Off / d = 0 is the early return above. No old golden can move: no existing source file is touched.
- **Fences:** `liveLoop.mjs`, `liveResolve.mjs`, `particles.js` untouched, no grant needed.
- **Not wired, not run live.** It is selfchecked only.

## Choices for Matt (provisional, not decided)

- **Default speed:** the front crosses the stage in `mixSeconds` (origin to corner = `mixSeconds`). An explicit `speed` option overrides.
- **Branching factor:** default 1 (one chain). 2 is teamLab's lamps; either is one option away (`{ branch: 2 }`).
- Also modest defaults: `JITTER_K` 0.5 of the neighbour gap; `MAX_CHAIN_ITEMS` 4096.

## Verification

`wave.selfcheck` (14): fallback is `tintWash.waveRank` bit for bit; chain starts at the item nearest the centre; rank is the normalised hop count; branch 2 is shallower; deterministic and input-order independent; a tied grid; fallback cases; junk items; the chain is never exposed and the module imports nothing; arrival monotone in distance (no jitter) and linear; default crosses the stage in `mixSeconds`; jitter deterministic; spread bounded by the neighbour gap (and no swap beyond it); d = 0 early return. Registered in `selfcheck.manifest`; the system manifest regenerated (the kc record pins did not move). Ran the 21 suites that reference the manifests, `tintWash` or `wave`: all pass. Lint 0 errors / 11 baseline warnings, `format:check` clean, `build` green. I did **not** run the full 50-minute sweep: no existing source file changed, only two new files and the manifest.
