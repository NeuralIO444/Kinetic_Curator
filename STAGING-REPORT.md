# STAGING REPORT — #2466: SLICER, audio first (review lane: stage-visible)

Branch `agent2/2466-slicer`, off main `817e0e0`. Prose reference to #2466 (no `Closes`: dish heat and persona drivers are not built).

## Q2 amendment (Matt, 2026-12-08: "audio first")
The ruling bound the strips to audio, dish heat and persona moves. No live dish-heat or persona-move level exists in the tree, so this slice runs on the beat drive only.

## What it does
- New EF-2 effect **Slicer** on the FX stratum. In the add menu and dealt by KINETIC (integration slice below).
- Strips move with the beat and settle back to rest when it drops. The strip clock advances only on drive. Silence, no audio and OS reduced motion all read as rest.
- Count and range are the two controls. A Look may declare `slicer: { slices, range, orientation, reorder }`; it then wins and the tile says "this Look sets the cut".
- Strips swap bands only at peak drive, and only where the Look arms reorder.
- Takes: driven from the recorded beat and frame delta; mid-settle state rides the resolver snapshot (optional key). No new input stream.
- Three presets in the effect's definition. Documents without a Slicer build the same contract and snapshot as before.

States: `docs/research/slicer-2466/states.png` (the real shader, run headless over the #2408 Neo-Swiss proof; not a capture of the app UI).

## Integration slice (loot law, 2026-12-08)
PR #2701 had already merged (2026-12-09T00:18Z) when this was asked, so this commit needs a follow-up PR.

| Surface | State |
| --- | --- |
| KINETIC | Done. `slice` is in `FX_MENU_KINDS`: add menu and the dice deal, default params (12 / 60). |
| Canon | Already on file through BLOCK TEAR's declared cut. |
| CURATOR | **Needs a ruling.** The curator pass nudges layout params only. It never picks any FX kind. Personas can add `slice` through the `build.layer-fx-add` control, which existed already. |
| TASTE | **Needs a ruling.** The taste features read layout params only; the keep context counts FX layers, not kinds. The restage head counts FX kinds generically, if a scene hands it a list. No effect is visible to TASTE individually. |

The two open rows are gaps for every effect, not only the Slicer. Closing them is a new system: it changes what CURATOR chooses and what TASTE learns from.

Recommendation: rule that the law's CURATOR and TASTE clauses mean one shared "FX kinds" surface, built once as its own issue.

A dealt Slicer shows nothing until there is a beat (silence is rest), so on a silent set one of the dealt FX slots looks empty. Adding a kind also changes which effects a given roll seed deals.

## Choices for Matt
1. Presets: Venetian 36/18, Shutter 12/60, Slabs 5/140 (slices/range). **These are my starter values, not settings from your sessions** (Q5 asks for real experiments). Swap in yours.
2. Only BLOCK TEAR declares constants: grid, 8, range 70, reorder armed. No Look declares vertical; without a declaring Look the cut is horizontal.
3. Feel: release 0.6 s, strip rate 1.2 cycles/s at full drive, swap at drive 0.8.
4. Strips wrap around the canvas edge (no gaps).
5. Still exports and print show the strips at rest: those paths have no beat.

## Verified
- `fx/slicer.selfcheck.mjs`: 14 checks, including snapshot restore continuing identically.
- GPU shader against the CPU reference: 2,312 probes, worst error 1 texel of 256.
- `selfcheck:sweep` (GPU, SwiftShader): `fx/slice` 5 cases including the rest no-op.
- Canon re-pin in three suites: only BLOCK TEAR changed, only by the `slicer` field (stripping it gives the old hash).
- `npm run selfcheck` exit 0 with the browser hidden, as in earlier batches. Lint 0 errors (11 warnings). `format:check` clean. Build OK.

## Limits
- With headless Chromium installed, `fx/rollSafety.selfcheck.mjs` crashes the browser tab here, on untouched main too. The final sweep therefore skips browser suites.
- Not tried in the running app with a live mic; the preset buttons have no browser test.
- Slicer's cost entry is an estimate, not a measurement.
