# Staging — #2709 (final half): the BEATS mood leans

Branch `agent2/2709-beats-leans`, in its own worktree. It was cut from fresh `origin/main` `4a28fd3`, then rebased onto `bb44425` (#2851) when main moved during the build. Spec: Matt's ruling comment
7641590007 on #2709 (2026-12-11), with the weights already on record (2026-12-09): +0.1 per kind standing, +0.3 per mood
match, as a scored input to the BEATS pick (`choosePattern` in `app/src/curator/setLive.js`).

## What changed

- **`app/src/curator/beatsLeans.mjs`** (new): the ruled kind→mood table, spelled out row by row. It also has the
  reader for what is standing, the mood votes and the lean arithmetic. It's pure: it writes nothing, keeps no state and
  draws no dice. Standing kinds are read through `curator/contentFeatures.mjs` (`contentNumerics`), the same shared
  reader TASTE uses. No new list, no new record family, no schema.
- **`app/src/curator/setLive.js`**: `choosePattern` takes an optional `leans` and adds `leanFor(p.vibes, leans)` to each
  candidate's score. The candidates (the same shelf, and the crate when grown), the band, the top-4 cut and the dice
  (`hashU01(seed, 'dyn', 0x5e7 + slot)`) are unchanged. With no lean, the score expression is literally the old one.
  `createSet` takes `getStage` (defaults to none) and reads it only at the pick. A throwing or empty reader means no lean.
- **`app/src/App.jsx`**: the live set gets `getStage: () => liveScene(useStore.getState())`. That's the standing stack plus
  the pool, read the way TASTE reads it.
- **`app/src/curator/beatSynth.selfcheck.mjs`**: its source pin on the default-pick line now includes `, leans`. It's
  the only assertion touched. The default pick is otherwise unchanged, as that pin intends.
- Selfcheck: `node src/curator/beatsLeans.selfcheck.mjs` is registered right after `setLive.selfcheck` in
  `app/selfcheck.manifest`, and `scripts/selfcheckSystem.manifest.json` is regenerated (that diff is +1 suite and order
  renumbering). The panels, contract, record, UI, head, persona and take regenerators all ran and came back identical.
- Not touched: `liveLoop.mjs`, `liveResolve.mjs`, `particles.js`, any UI surface, any record or schema.

## The table as implemented (diff this against comment 7641590007)

42 kinds. That's every kind on the five shared lists; the drift guard proves the lists and the table cover each other
exactly. ("43" in the brief is TASTE's numeric count: the 42 kinds plus the `beast_legs` measure. A measure isn't a kind
and never votes.)

| Family   | Kind → mood                                                                                                                                                                                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| creature | moth → lift · dish → calm · assembled → weird                                                                                                                                                                                                                                                                                               |
| beast    | strandbeest → drive                                                                                                                                                                                                                                                                                                                         |
| pattern  | QUILT → calm · TIDES → calm · GLYPH → weird · FIELD → sparse · REWRITE → shift · BLOCKS → drive · PICTURE → lift                                                                                                                                                                                                                            |
| math     | gain → drive · contrast → drive · lift → lift · saturate → lift · knee → calm · vignette → calm · threshold → sparse · levelsFixed → sparse · tempTint → shift · hueRotate → shift · quantize → weird · channelMix → weird                                                                                                                  |
| fx       | grade → calm · haze → calm · grain → calm · sharpen → drive · slice → drive · posterize → drive · halo → lift · riso → lift · scanlines → sparse · dither → sparse · stipple → sparse · edge → sparse · displace → shift · gradientMap → shift · tear → shift · rgbSplit → weird · feedbackWarp → weird · invert → weird · solarize → weird |

The suite holds a transcription of the ruling's text and asserts the code equals it, family by family.

## How the two weights combine, and the cap

As built: **a candidate pattern gains, for each distinct mood it carries that at least one standing kind leans to,
0.3 + 0.1 × the number of standing kinds leaning to that mood, and the total it gains is capped at +0.3.** A kind counts
once however many tracks carry it. The cap is `LEAN_CAP` in `beatsLeans.mjs`; the weights are unchanged.

What the cap does in practice: one mood match is already 0.3 + 0.1 = 0.4, so **any matched pattern gains exactly
+0.3**, whatever and however much stands. The per-kind +0.1 never shows on its own. A pattern either leans (+0.3) or
doesn't (0). Before the cap, six weird kinds gave a weird pattern +0.9; now it gets +0.3.

## Rulings (formerly open questions)

1. **Lean cap. RULED by Matt 2026-12-11, #2709 comment 7644059052:** the total lean is capped at +0.3, "a nudge, never a
   takeover". The per-kind and per-mood weights are unchanged. Built in this amendment.
2. **Standing semantics. RULED by Matt 2026-12-11, #2709 comment 7644054338:** enabled counts as standing. The leans
   keep TASTE's reader as built, so the moth and dish vote whenever the creature citizen is enabled (on by default), and
   the default stage carries a constant calm + lift lean. Ember's alternative (vote only when actually dealt) was not
   taken. No code change.

   Measured with the cap on the default stage (calm 1 + lift 1), 120 BPM, 3,200 picks per room:
   - FLOW: same four patterns (drop, broken, four-floor, eighths) in a reshuffled order; 75% of seeds land differently.
   - SEEDLING: glitch gives way to half-time; 100% of seeds land differently.
   - STUCK: glitch gives way to half-time; 25% differ.
   - UGLY: from glitch only to glitch/tick, about half each; 50% differ.
   - BLOOM: unchanged.

   The dice are the same throughout; they index a reordered top 4.

## Verified (all on the branch tree)

- `beatsLeans.selfcheck`: **13 checks, green on 5 consecutive runs, identical output** (after the cap amendment). Covers:
  - the table equals the ruling (42 rows, weights 0.1/0.3), and the drift guard finds nothing unmapped or extra
  - every table mood is one of the shelf's six, and the shelf's moods are exactly those six
  - standing reads: visible tracks, the citizen (on, family-narrowed, off), an assembled tile, a beast tile; hidden
    tracks vote nothing; one kind counts once
  - the weight arithmetic with the cap: uncapped 0.4/0.5/0.9 all hold at 0.3, and no shelf pattern exceeds +0.3 even
    with every kind standing
  - **the cap:** a stage stacked with one mood (six weird kinds) adds exactly +0.3 to every weird pattern, not the
    uncapped +0.9. Over the full grid it picks identically to a stage with one weird kind (10,368 picks). A mutation
    check confirms this proof fails if the cap is removed.
  - **identity:** an empty stage picks exactly as today across 6 rooms × 6 tempos × 24 seeds × 6 slots × both shelves
    (10,368 picks)
  - every leaned pick comes from the given shelf, and the leans tilt picks over time (weird picks 2,884 → 4,605 with
    five weird kinds standing, capped)
  - purity: a deep-frozen stage is read without change
  - **replay law, two ways:**
    - the pure pick: a JSON-recorded stage is re-read fresh, 5 independent runs over the full grid, identical
      sequences
    - end to end: two `createSet` instances fed the same recorded stage and world, 6 hold slots, 5 runs, the identical
      pattern sequence
  - a throwing or null stage reader leaves the pick unchanged, and a source pin confirms App.jsx hands the set
    `liveScene`
- Neighbours green: setLive (6), beatSynth (13), beatLibrary (3), beatPlayer (6), sourceArbiter (6), rhythmSection (25),
  leanLive (7), paceLive (5), roundTable (14), roundWiring (5), curate, contentFeatures (10), canon content (9).
- `npm run lint`: 0 errors (11 warnings; the 3 in App.jsx are identical on clean main). `npm run format:check`: clean.
  `npm run build`: green.
- Full selfcheck sweep (continue-on-error manifest loop): **952 / 952 pass on the rebased branch** before the cap
  amendment; see below. The amendment changes only `beatsLeans.mjs` and its own suite.
  The only other suites that reach that module (through `setLive.js`) are `setLive` and `beatSynth`; both were rerun.
  After the amendment I also reran the new suite ×5, the other neighbours above plus `creatureKinds`, the manifest
  regenerator (no diff), lint, format:check and build. All are green.

## Captures

None are owed as a still. The visible effect is a bias in which beat the Queen's shelf picks over many 16-bar slots,
not a single frame. Nothing on screen changes, and the set stays silent unless the audible DEV layer is on. To see it:
leave the stage idle with no audio, stand a few kinds of one mood (say grain + haze + a QUILT track for calm), and over
several slots the set leans to calm patterns. With the band on, the audible layer makes it hearable.

## Full sweep

Continue-on-error loop over every line of `app/selfcheck.manifest` (300 s per suite).

| Tree                                             | Suites                   | Pass | Fail                                             |
| ------------------------------------------------ | ------------------------ | ---- | ------------------------------------------------ |
| **branch, rebased on `bb44425`** (final)         | 952 (951 + `beatsLeans`) | 952  | **none**                                         |
| branch on `4a28fd3` (before the rebase)          | 951                      | 951  | none                                             |
| clean main `4a28fd3` (comparison, run alongside) | 950                      | 949  | `src/engine/kernel/bake/swarmWasm.selfcheck.mjs` |

- **Fail list on the final branch: empty.**
- The one clean-main failure, `swarmWasm`, was a single failure under parallel load: rerun alone it passes 3/3 on main
  and passes on the branch. The branch doesn't touch it.

## The rebase onto `bb44425`

#2851 landed on main mid-build and touched both selfcheck manifests. `app/selfcheck.manifest` merged cleanly.
`scripts/selfcheckSystem.manifest.json` was resolved mechanically under the staging convention: take main's,
regenerate, amend. After the rebase I reran all the regenerators (no diff), the new suite ×5, the neighbours plus
`creatureKinds` and `dishCreature`, lint (0 errors), format:check, build and the full sweep. All are green.
