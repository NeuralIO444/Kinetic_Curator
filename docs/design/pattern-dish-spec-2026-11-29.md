# PATTERN × dish — two-way interaction (#1796)

Spec session with Matt, 2026-11-29. Rulings recorded on issue #1796; this file is the in-repo copy builders read.
(The session's working copy lived outside the repo, at
`goals/kinetic-curator-generative-art-instrument/files/design/pattern-dish-spec-2026-11-29.md`; this file is rebuilt
from the rulings as recorded on the issue.)

## The idea

Today the dish → pattern interaction is one-way: marks lean toward, rest on, and take the colours of the pattern tile
beneath them, but the pattern never hears anything back. This program makes the pattern a two-way surface: it feels
contact, answers back, and recovers.

## Rulings

1. **Per-mode reactions under one law.** The accounting is shared — sustained contact/pressure comes in through the
   existing contact grid, disturbance state goes out — but each pattern mode answers in its own verb (a GLYPH field and
   a QUILT do not react identically). One universal reaction and yield-only displacement were rejected.
2. **Pattern state joins as one signal among several.** Disturbance tilts fertility, pressure, and the band's material
   reaction — it never dictates an outcome, and there is no trample-veto on formation. (A refusal floor would smuggle a
   second ground law in beside the dead-ground ruling, which lives elsewhere.)
3. **Both clocks.** Disturbance decays continuously once pressure leaves a tile (per-mode recovery rate), and loop wrap
   guarantees a full reset: no disturbance outlives its loop.
4. **Everything that presses counts, hand included.** One accounting for creatures, marks, and the performer's hand.
   The hand is a force in the dish, and a force that presses dents like anything else.

## Carried defaults (the issue's scope guards)

- Interaction between existing systems (PATTERN tracks, the dish contact grid, dish pressure, creature formation), not
  a new physics engine.
- The pattern's read of the dish *field* goes through the display-field path (#2182, closed).
- Seed-deterministic: disturbance is a function of contact history, so takes replay exactly.
- Cost tiers declared at build under the Governor's budgets.
- Per-mode reaction verbs and recovery rates are authored per mode at build time under ruling 1.
- No CULTURE-lane code is in scope.

## Build slices

| Slice | What | Status |
|---|---|---|
| 1 | The disturbance ledger: one press door (bodies via the density field, the hand), per-mode recovery, both clocks, replay hash. Pure, unwired. `app/src/pattern/disturbance.mjs` | this PR |
| 2 | Wire the ledger into the resolve (tile grid from each pattern layer's real geometry, wrap from `phraseWrapGen`, recorded in takes) and give each mode its reaction verb on screen | next |
| 3 | Disturbance joins the dish's signals as one input among several (fertility, pressure, material reaction) — tilts, never vetoes | after 2 |
| 4 | The hand's press, once a live hand source exists on the stage (#2153 builds the hand dish-side) | when the hand lands |

"Loop wrap" in ruling 3 is read as the phrase wrap (`phraseWrapGen`), the stage's existing loop boundary.
