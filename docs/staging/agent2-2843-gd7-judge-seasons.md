# agent2/2843-gd7-judge-seasons — GARDEN GD7: TASTE judge, LOIS damp, seasons, "still" (#2843)

**Stacked on GD2** (`agent2/2838-gd2-follow`, unmerged). Pure modules only: **nothing on stage changes until the hook below lands.**

## Rulings

- Spec G22, G23 (seasons), G24 (TASTE judges, LOIS acts), G28 ("still"), G26 (no UI), §3 multiplier order.
- Matt, 2026-12-21: if no input source exists for "still", build the minimal recorded input field, no UI.
- Matt, 2026-12-20: GD4–GD8 `liveResolve` hooks are granted per slice. This one waits its turn.

## Change

- **New `engine/gardenAmp.mjs`:** `AMP_ORDER` (lifecycle → season → LOIS damp → QUEEN swell → governor relax) and `gardenAmpScale`. GD4 applies the swell inside the pose and GD5 has the same two names in `gardenCouplings.mjs`; both slot in (GD5 can import these).
- **New `engine/gardenSeasons.mjs`:** `gardenSeason(phase)` → amplitude, families, share of pools moving, trail linger. The phase is TL7's recorded `input.season.phase`.
- **New `engine/gardenStill.mjs`:** `requestGardenStill()` and `gardenStillInput(motionBeats)` → `{}` or `{ gardenStill: [phrase, …] }`.
- **New `engine/gardenJudge.mjs`:** once per phrase per layer: season sample, TASTE reading of the phrase just ended, LOIS notch step (the gait M6 functions from `cultureGait.mjs`, −25%, floor 25%), "still". `snapshotState` / `restoreState`. `scoreGardenMotion` is exported for WEAVE WV3.
- **`engine/gardenOscillate.mjs`:** `applyGarden` takes an optional `judge`; the two pose functions take an optional `shape(phrase)`. Absent = GD2. The shape is read per phrase, so every change (season, damp, still) crossfades over the phrase's first beat with the deal.
- **TASTE features:** the "next batched version bump" is `FEATURES_VERSION` in `curator/recipeFeatures.js` (5 today; the next is 6, shared with WEAVE #2901). `gardenTasteNumerics` is staged behind `GARDEN_TASTE_FEATURES_ON = false`; nothing is registered, so no trained taste file goes stale.

## How "still" is set

Nothing in the app can say "still" yet: the room is audio levels and persona codes, with no command channel. `requestGardenStill()` is the whole door, and **nothing calls it**. The pools stand down for the next 16-beat phrase and ease back over the first beat after it. Asking again during that phrase holds the next one too.

## Hook (granted; to wire at its turn)

`gl/liveResolve.mjs`:

1. After the `applyGarden` import:

```js
import { createGardenJudge, JUDGE_GARDEN_LAW } from "../engine/gardenJudge.mjs"; // GARDEN GD7 (#2843)
```

2. Directly before `function resolveLayers(input) {`:

```js
const gardenJudge = createGardenJudge(); // GARDEN GD7: TASTE / LOIS / season / still, owned by this resolver
```

3. In `resolveLayers`, after `let gardenStyleOf = null;`:

```js
const gardenJudged =
  gardenBeats !== null && frameGarden >= JUDGE_GARDEN_LAW
    ? gardenJudge.frame({
        t: gardenBeats,
        season: input.season,
        still: input.gardenStill,
      })
    : null; // GARDEN GD7
```

4. In the `applyGarden(items, { … })` call, after `law: frameLaw,`:

```js
          judge: gardenJudged ? gardenJudged.layer(layer.id) : null, // GARDEN GD7
```

5. In `snapshotState`, after `const patternDisturbanceSnap = …`, and in the returned object after `spawn:`:

```js
    const gardenJudgeSnap = gardenJudge.snapshotState(); // GARDEN GD7
      ...(gardenJudgeSnap ? { gardenJudge: gardenJudgeSnap } : {}), // GARDEN GD7 — OPTIONAL key: absent until the judge runs
```

6. In `restoreState`, after `patternDisturbance.restore(snap.patternDisturbance);`:

```js
gardenJudge.restoreState(snap.gardenJudge); // GARDEN GD7 — absent = nothing judged yet
```

**⚠ `gl/liveLoop.mjs` — NOT covered by the grant (needs Matt's word).** Without it, "still" never reaches the input; seasons and TASTE work without it.

- With the imports:

```js
import { gardenStillInput } from "../engine/gardenStill.mjs"; // GARDEN GD7 (#2843)
import { motionBeatsOf } from "../engine/clockLaw.mjs"; // only if not already imported
```

- In the frame input, after `...seasonInput(s, loopTimeMs),`:

```js
      ...gardenStillInput(motionBeatsOf(clockRec)), // GARDEN GD7 (G28): {} unless the room said "still"
```

**Same commit, not one-writer:**

- `engine/gardenJudge.mjs`: set `JUDGE_GARDEN_LAW` to the next free law (6 is a placeholder past GD3–GD6).
- `engine/garden.js`: `GARDEN_LAW_VERSION` and `LIVE_GARDEN_LAW` to the same number. Older takes then replay without the judge.
- Update the live-law pins in `garden.selfcheck` F and `gardenFollow.selfcheck`, and check J of `gardenJudge.selfcheck` (it asserts "not wired").
- `applyGarden` and `familyFor` treat any law ≥ 2 as follow; GD3's law-3 change there merges beside this one.

## Proof

- `engine/gardenJudge.selfcheck.mjs`, 10 checks: A reading, B damp / floor / recovery / lock, C seasons, D SET off, E multiplier order, F "still", G GD2 parity, H no jumps, I determinism and mid-run snapshot, J unwired and features unregistered.
- Hook rehearsal in a throwaway copy (law set to 6, `liveResolve` hooks 1–6, not committed), 398 frames:
  - law 2 with season-at-rest and "still" in the input: 0 mismatches against law 2 without;
  - law 6, SET off, against law 2 on that 24-mark scene: 0 mismatches (TASTE never failed it);
  - law 6 with "still": 33 frames differ (the one phrase);
  - snapshot mid-run restored into a fresh resolver: 0 mismatches.
- Related suites: 226 / 228 manifest suites mentioning garden, taste, lois, season, motionLaw or selfcheckManifest pass. The two browser still suites `gl/stillBakeWait` and `gl/castRestartStability` time out in this sandbox (software GL); `stillBakeWait` times out the same way on the GD2 base, `castRestartStability` was not run there. ESLint and prettier clean.
- Not run: browser pixel suites, a real recorded take, the `liveLoop` line.

## Choices for Matt

1. **TASTE clutter:** a mark is busy at 0.075 of the short side peak travel; more than half busy fails.
2. **TASTE hierarchy:** fails when the ground's mean travel is over the lead's. LOIS damps the busiest pool even then, as ruled.
3. **M6 recovery can see-saw:** a stage that is only just too busy may damp one phrase and recover the next. The crossfade makes it a slow breathe.
4. **Early season:** amplitude 0.5 (opening to 1 between phase 0.25 and ⅓), oscillators only, half of the pools per phrase (at least one).
5. **Late season:** amplitude falls to 0.35, no new morphs, trail linger up to 1.5× (GD6 has to read it).
6. **SET off** adds nothing: DAVIS's per-phrase deal is the "gentle cycle".
7. **Phase 0 reads as SET off**, because LIFECYCLE records a season at rest.
8. **"Still" waits for the next phrase** boundary (up to 16 beats) rather than cutting in at once.
9. **A pool that appears mid-phrase** (a new deal) moves at once, even in a sparse early phrase; it is shaped from the next phrase.

## Next

- **What says "still"?** A voice command, a key, MIDI, or a DEV console hook. All of them call `requestGardenStill()`.
- Wire at its turn after GD3–GD6; WEAVE WV3 (#2901) reuses `scoreGardenMotion` and `cultureDampStep`.

## Wired (2026-12-21)

The hook above is in. Matt granted it per slice: `liveResolve.mjs` for GD4–GD8, and `liveLoop.mjs` for GD5, GD7 and GD8.

- **Law.** `JUDGE_GARDEN_LAW = 7`, and the live garden law is now 7.
- **Merge with GD4/GD5.** `gardenOscillate` keeps both sides.
  - GD7's phrase shape scales the amplitude that goes into GD4's `oscillatorAmp`, so the tap swell still applies.
  - GD5's coupling wraps the pose, and a stood-down mark returns placed.
- **Recording.** `liveLoop` spreads `gardenStillInput(motionBeatsOf(clockRec))` into the frame input, so the input log records it with the take.
- **The "still" key.** "." is DEV-only, in `Shell.jsx` beside the backtick and `u` keys. It calls `requestGardenStill()`. There is no UI (G26).
- **Proof.** `gardenJudge.selfcheck` J is now the wired check:
  - it pins the hooks;
  - it runs the resolver: inside a stilled phrase, the marks travel less from their placed spots than under law 6;
  - it shows the run is deterministic.

Choices for Matt:

1. **The "still" key is "."** (a full stop). The keys already taken are 1–4, f, s, backtick and u.
2. **A layout morph keeps going under "still".** Spec G28 stands the pools down, and the GD3 morph is stage-wide. Making "still" also hold morphs would be a later one-line gate in `applyGarden`.
