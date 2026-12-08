# STAGING REPORT — #2362 slice 3: stage context on the action record

Branch `agent2/2362-action-context` (stacked on `agent2/2693-type-mute-fixture`). Prose reference to #2362 only — the issue stays open across slices (no `Closes`).

## What changed (rulings 2026-12-07, Q2: extend the record with stage context first)
- `personas/personaActionRecord.mjs`: record v2. A row MAY carry a sixth element, `context` — numerics in the persona's own universe (LOIS: density, compositionPressure, typeCrowding, population; DAVIS: motionContinuity, decay, shimmer). Domain law at the record: foreign keys, non-finite and non-numeric values are dropped; an empty context is no context. v1 takes (five-element rows) still validate; `checkPersonaActionRecord` stays fail-closed (v1 rows may not carry context; v2 context must be in-domain).
- `setPersonaContextProvider`: the take installs a provider read at the moment an act lands; a note that carries its own context keeps it; a throwing provider is dropped.
- `components/PerformanceButton.jsx`: the take's provider supplies LOIS's readings from the store — `density` (layoutParams.density), `population` (layoutParams.count), `typeCrowding` (the standing poem's ink share of the dish, fieldReview.measures.m3).
- Suite `personaActionRecord.selfcheck` 11 checks (was 9): domain law, rounding, provider, copy-not-alias, v1 compatibility, malformations. `take.manifest.json` regenerated (version 2).
- A take with no adjustments still has no section: byte-identical to before.

## Verified
Suite green; lint 0 errors; format clean; all derived manifests regenerated; full selfcheck exit=0.

## Choices for Matt
1. **DAVIS rows carry no context yet.** motionContinuity, decay and shimmer have no live scalar in the tree to read; I did not invent one. His heads' rows will be move-only until Matt names the source for each (or rules them out).
2. **LOIS compositionPressure is unwired** for the same reason (no stage reading by that name). density / population / typeCrowding are wired to the readings above; say if any mapping is wrong (population = dealt count, not the placed-marks count).
3. v2 bump: old takes read as before, but a reader that only knows v1 will refuse a v2 section.
