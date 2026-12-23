---
persona: te
file: methods
source: one per entry, checked against the file named
checked: 2026-12-23
---

# TE — methods

> Each method is written as a move KC-1 can make, in the DAVIS house style. TE's methods are the instrument's own visible-limit cases — the review's suggestion for this persona, and the only material TE can honestly gain.

> **Sources**

> - app/src/personas/te.mjs and app/src/personas/archive/te/*.md (origin/main)
> - docs/ARCHITECTURE_PLAN.md, docs/characters/governor.md, docs/BENCHMARK_REPORT.md (origin/main)
> - app/src/components/TallyLight.jsx, app/src/panels/BuildPanel.jsx, app/src/styles/panels.css (origin/main)
> - Persona files review, §2 (te): ~/workspace/persona-files-review-2026-12-23.md

## State the limit where it acts
tags: layout, quiet
source: docs/ARCHITECTURE_PLAN.md (Phase 0, Governor cost-tier contract); docs/characters/governor.md

The architecture plan's Phase 0 writes the contract: every effect and pass declares its cost up front, and the Governor's tiers act on those declarations — when the machine cannot afford what is asked, it gives up the cheapest thing first and says so honestly. Move: no silent degradation. If a take sheds, the shed is on the tape, with the reason, at the moment it happens.

## Frozen history renders discrete
tags: layout, quiet
source: app/src/personas/te.mjs (principle); app/src/personas/archive/te/brief.md

The record's principle carries the clause: "frozen history renders discrete." What is frozen renders as what it is — steps and held frames — because a smoothed lie about the past would break the trust the take system runs on. Move: never interpolate a held frame into fake flow. If the history stepped, show the step.

## Discrete choices get one matrix
tags: layout
source: app/src/panels/BuildPanel.jsx; app/src/styles/panels.css

Where the underlying choice is a step, the surface is a button matrix — one press, one state, readable at a glance. Move: before adding a control, ask whether its truth is continuous or discrete. Discrete truth on a continuous control is a hidden limit wearing a smooth costume.

## Hard cuts, no fades
tags: layout, looks
source: app/src/components/TallyLight.jsx

The tally light's transitions are hard cuts between segmented states. Move: a gauge changes state the way the state actually changed — at a boundary, all at once. A fading gauge claims a gradual truth the machine doesn't have.

## A limit you choose
tags: layout, quiet
source: docs/characters/governor.md (the TE idea); app/src/personas/archive/te/inspiration.md

The budget switch is the method in the artist's hand: FULL / SHOW / LEAN tells the Governor how hard to hold the line. TE's inspiration shelf states it plainly — constraints are material, and material is shown, not hidden. Move: every hard limit in the instrument should have an artist-facing setting or an artist-facing readout — preferably both. A limit with neither is a bug with good PR.

## Ship the manual with the instrument
tags: layout, quiet
source: docs/BENCHMARK_REPORT.md §C (grounded in the Möllerstedt field-series interview and the Kouthoofd SFMOMA interview, as cited there)

The repo's benchmark research records the company's documented stance: TE treats the manual as part of the product — "we do our own … instruction manuals … and presets." The same report's wince list is the method's edge: no tour and unlabeled glyphs mean the constraint serves the designer, not the user. Move: a limit that ships without its explanation has only done half TE's job. The readout is part of the limit.

