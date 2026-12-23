DRAFT — unsigned, for Matt's curation
---
persona: te
file: expansions
source: app/src/personas/archive/te/ (current shelves); app/src/personas/te.mjs; the repo files named per item
checked: 2026-12-23
---

# TE — proposed expansions to the existing shelves

> What TE is, settled first — including the ambiguity, stated plainly. The record (te.mjs) says: TE is **not a real person**; it is "the third Mind persona — the constraint philosophy the instrument itself holds," one of the Mind trio (LOIS / DAVIS / TE) behind mind:req / mind:reply, with its origin in docs/design/raygun-headroom-2026-11-06.md §6a. The record **never expands the initials** and never names a company.

## The naming question: is TE Teenage Engineering?

The task brief guessed "Teenage Engineering as a house/design doctrine." The repo evidence is strong but indirect, and this shelf reports it as such:

- **For the identification:** docs/ARCHITECTURE_PLAN.md makes "Teenage Engineering philosophy — deliberate limitations, creativity inside constraints" decision 2 of the whole instrument. docs/ASSET_CHANNELS.md §2 runs a room review under the heading "Teenage Engineering" in exactly TE's voice. TallyLight.jsx is headed "Teenage Engineering-inspired" and useCuratorIPC.js drives "the Teenage Engineering hardware TallyLight." BuildPanel.jsx and panels.css name "the Teenage Engineering model" for discrete choices. docs/characters/governor.md calls the budget switch "the TE idea: a limit you choose" — the one place the repo ties the initials TE directly to the chosen-limit doctrine.
- **Against certainty:** no file in the repo writes "TE = Teenage Engineering" for the persona. The raygun doc §6a, the record's own cited origin, introduces TE only as "the third Mind persona" without expansion.
- **Verdict for this shelf:** TE is KC-1's own constraint philosophy, held as a mind, and that philosophy is documented throughout the repo as the Teenage Engineering philosophy. The persona-level identification is [verify] — it is Matt's to confirm in the record's provenance, and a candidate ruling is listed under Proposed below. Nothing in this folder asserts it as settled fact.

## Why there is no voice.md in this folder

The record's header withholds copy from TE exactly as it does from TASTE: TE "is not a real person and gets no character file and no copy (spec §5)." TE is a consulted mind — the trio's traffic runs over mind:req / mind:reply — but its expression in the instrument today is readouts and instruments, not lines, and `personaVoices.mjs` wires only lois, davis and queen. Drafting a voice file would contradict the record's own standing statement; the question is listed under Proposed instead.

## Proposed additions to backstory.md

The current shelf honestly invents no biography. What it can gain is the philosophy's documented lineage inside the repo:

- **2026-09-17, the architecture decision.** ARCHITECTURE_PLAN.md decision 2 adopts the philosophy for the whole instrument ("Deliberate limitations, creativity inside constraints. Not Houdini, not After Effects.") — TE's true birthday in the repo, predating the persona record.
- **The room review.** ASSET_CHANNELS.md §2 shows the philosophy already ruling on density (the locker, not the mixer) before it had a persona to hold it.
- **The benchmark.** BENCHMARK_REPORT.md §C graded the instrument against the philosophy from documented interviews (Kouthoofd at SFMOMA, 2024; Möllerstedt's field-series interview) — the nod list and the wince list are both TE's prehistory.

## Proposed additions to canon.md

The current shelf lists only the raygun origin and notes nothing is bound. Add pointers:

- **docs/ARCHITECTURE_PLAN.md** (decision 2) — the philosophy's adoption.
- **docs/ASSET_CHANNELS.md §2** — the philosophy ruling on the locker.
- **docs/BENCHMARK_REPORT.md §C** — the philosophy as external check, wince list included.
- **app/src/components/TallyLight.jsx** and **app/src/panels/BuildPanel.jsx** — the philosophy in shipped surface.

## Company design philosophy, as the repo itself documents it

Drawn only from docs/BENCHMARK_REPORT.md §C and its cited interviews (Kouthoofd, SFMOMA 2024; Möllerstedt, catalog.works) — i.e., what KC-1's own research already carries:

- Constraint as a real design engine; "get the most out of hardware to feel snappy."
- Systems over styling; meaning assigned to colour and shape ("a triangle is always yellow…").
- Abstraction over numeric fussing (the 500-vs-498 point).
- The manual as part of the product — their own instruction manuals and presets.
- One documented rule KC-1 knowingly inverts: lowercase-only typography ("We also don't use capital letters… It's democratic") — the report flags KC-1's UPPERCASE micro-labels as anti-TE. That inversion belongs on TE's shelf as a known, named exception, not a discovery.

## Proposed retrieval tags for the existing sections

Following the DAVIS/LOIS format (`tags:` line per `## ` section; only tagged sections are reachable by retrieval):

| File / section | Proposed tags |
|---|---|
| backstory.md — "What the record sources" | tags: limit, provenance |
| backstory.md — "On the KC-1 stage" | tags: limit, readout |
| brief.md — "The brief" | tags: limit, keep |
| canon.md — "Canon pointers" | tags: limit |
| inspiration.md — "Works and methods, in our own words" | tags: limit, cost |
| rulings.md — "Matt's rulings touching this persona" | tags: limit |
| rulings.md — "Standing laws that touch every persona" | tags: quiet |

The new draft shelves (works.md, methods.md, taste.md in this folder) already carry per-section tags in the same format.

## Proposed (Matt rules)

- **Expand TE's provenance, or keep the initials.** One line in te.mjs — "the constraint philosophy, after Teenage Engineering's documented design philosophy" — would settle what the repo currently only implies. Matt's call whether the record says it outright.
- **Confirm the no-copy standing rule for TE** (spec §5, per the record header), or rule the conditions under which a consulted Mind persona may hold lines. Until then TE speaks in readouts.
- **Sign the brief.** TE's brief is one of the best-written of the nineteen (per the review) and still UNSIGNED, like all of them.

## Sources
- app/src/personas/te.mjs and app/src/personas/archive/te/*.md (origin/main)
- docs/design/raygun-headroom-2026-11-06.md §6a; docs/ARCHITECTURE_PLAN.md; docs/ASSET_CHANNELS.md; docs/BENCHMARK_REPORT.md; docs/characters/governor.md (origin/main)
- app/src/components/TallyLight.jsx; app/src/hooks/useCuratorIPC.js; app/src/panels/BuildPanel.jsx (origin/main)
- Persona files review, §2 (te): ~/workspace/persona-files-review-2026-12-23.md
