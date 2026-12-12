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

## How the two weights combine (a reading; please confirm)

The ruling fixes the numbers, not the formula. As built: **a candidate pattern gains, for each distinct mood it carries
that at least one standing kind leans to, 0.3 + 0.1 × the number of standing kinds leaning to that mood.** A kind counts
once however many tracks carry it. Worked examples: one calm kind standing gives a calm pattern +0.4; two calm kinds and
one sparse give a calm/sparse pattern +0.5 + 0.4 = +0.9. There's no cap, since none is ruled. Five kinds of one mood
add +0.8, which is a lot next to the room's vibe score (0–2) and tempo fit (0–1).

## Choices for Matt

1. **The default stage leans.** "Standing" is TASTE's reader, so the creature citizen counts as standing whenever the
   pool allows it, and it's on by default (family both). A default stage therefore votes **calm 1 + lift 1** on every
   pick. A stage picks exactly as before only when nothing leanable stands: citizen off, no effect, math or pattern
   track, no WetLab tile. Measured at 120 BPM, 3,200 picks per room:
   - The mix of choices moves by about one candidate. FLOW loses four-floor and gains shuffle, and stays drive-led.
     SEEDLING/AWAY gain half-time and lose glitch. UGLY goes from glitch-only to tick/glitch/pulse. BLOOM is unchanged.
   - Per seed, though, most picks land differently (FLOW 100%, UGLY 66%, STUCK 25%, BLOOM 0%). The dice are the same,
     but they index a reordered top 4.

   If the citizen's allow-switch shouldn't count as "standing" for BEATS, that's a ruling. The code would then need a
   different creature reader than TASTE's.

2. The combination formula above.

## Verified (all on the branch tree)

- `beatsLeans.selfcheck`: **12 checks, green on 5 consecutive runs, identical output.** Covers:
  - the table equals the ruling (42 rows, weights 0.1/0.3), and the drift guard finds nothing unmapped or extra
  - every table mood is one of the shelf's six, and the shelf's moods are exactly those six
  - standing reads: visible tracks, the citizen (on, family-narrowed, off), an assembled tile, a beast tile; hidden
    tracks vote nothing; one kind counts once
  - the weight arithmetic
  - **identity:** an empty stage picks exactly as today across 6 rooms × 6 tempos × 24 seeds × 6 slots × both shelves
    (10,368 picks)
  - every leaned pick comes from the given shelf, and the leans tilt picks over time (weird picks 2,884 → 8,447 with
    five weird kinds standing)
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
- Full selfcheck sweep (continue-on-error manifest loop): **952 / 952 pass on the rebased branch.** See below.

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
