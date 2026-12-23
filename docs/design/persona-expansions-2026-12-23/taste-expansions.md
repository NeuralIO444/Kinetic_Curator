DRAFT — unsigned, for Matt's curation
---
persona: taste
file: expansions
source: app/src/personas/archive/taste/ (current shelves); the files named per item
checked: 2026-12-23
---

# TASTE — proposed expansions to the existing shelves

> What TASTE is, settled first: not a person and not a house — the taste system itself (curator/taste.js, curator/tasteGate.js), recorded as kind `judge` so the band table can address it. Its record's own header states the constraint this whole folder obeys: TASTE "is not a person and gets no character file and no copy (spec §5)."

## Why there is no voice.md in this folder

A voice file is copy — words a model reads in a persona's person. The record withholds copy from TASTE by design (spec §5, per the record header): TASTE never speaks, holds no lexicon slot, and `personaVoices.mjs` wires only lois, davis and queen. A judge who is a measure has readouts, not lines. If Matt ever wants TASTE to speak, that is a spec change, not a research task — it is listed under Proposed below rather than drafted around.

## Proposed additions to backstory.md

The current shelf is two short sections. The system's own history is documented in its files and can be carried honestly:

- **The interim admission.** The scorer is an interim: the MLX taste model has not been trained (docs/MLX_CURATOR_RUNBOOK.md not yet run), and taste.js says so in its header. The backstory shelf is where that standing fact belongs, so any reader knows the measure's current shape is deliberate, not final.
- **The gate's birthday.** The experimental taste switch is dated in its file: Matt, 2026-10-08, #762. The 0.3 fidelity bar (HEAD_MIN_FIDELITY) and the never-steer-at-zero rule are the gate's whole biography.
- **The feature moves.** #2046 moved the measurement into a pure leaf (tasteFeatures.js) unchanged, so the data layer can measure a recipe in TASTE's own terms; #518 added the four motion features (windPush, breathSwell, drift, flowRate) from the same keys the Motion factors drive; #2707/#2709/#2745 added the v5 content batch in one bump.
- **The Queen's number.** Her channel's head held out at 0.595 fidelity and the gate opened (queenChannel.js) — the one concrete fidelity score the codebase states, and the standing proof the gate is a gate and not a wall.

## Proposed additions to canon.md

The current shelf points at taste.js, tasteGate.js and personaTastes.js. Add:

- **app/src/curator/tasteFeatures.js** — the 19 features themselves; the Canon pointer the shelf most needs.
- **app/src/curator/tasteHead.js** — where HEAD_MIN_FIDELITY lives.
- **app/src/curator/contentFeatures.mjs** — the v5 content numerics, the measure's second half.
- **app/src/curator/queenChannel.js** — the gate's worked example (0.595, GATE_OPEN).

## Proposed additions to inspiration.md

- **The chapter lean.** A standing Book chapter is read in TASTE's terms — a Canon style's feel is extractFeatures averaged over the style's own looks (tasteFeatures.js header; data/canon/settings.js) — and its lean is applied pool-relatively (chapterLeans). Worth one entry: the measure is also how the Book speaks to the pick.
- **Proximity as kinship.** featureProximity (cosine over feature maps) is the geometry other systems borrow — Keeps K2's fill measures novelty and distance with it. The judge's ruler is the room's ruler.

## Proposed retrieval tags for the existing sections

Following the DAVIS/LOIS format (`tags:` line per `## ` section; only tagged sections are reachable by retrieval):

| File / section | Proposed tags |
|---|---|
| backstory.md — "What the record sources" | tags: measure, honesty |
| backstory.md — "On the KC-1 stage" | tags: measure, score |
| brief.md — "The brief" | tags: measure, gate |
| canon.md — "Canon pointers" | tags: measure |
| inspiration.md — "Works and methods, in our own words" | tags: measure, keep |
| rulings.md — "Matt's rulings touching this persona" | tags: gate |
| rulings.md — "Standing laws that touch every persona" | tags: quiet |

The new draft shelves (taste.md, methods.md, works.md in this folder) already carry per-section tags in the same format.

## Proposed (Matt rules)

- **Record head fidelities on this shelf when the v5 retrain runs.** The retrain is Matt's to run (MLX runbook, Mac Studio); when heads land, their held-out fidelity numbers — the Queen's 0.595 is the precedent — are exactly the kind of fact TASTE's archive should carry, dated, per head.
- **Whether TASTE ever gets copy.** The record withholds it (spec §5). Confirming that standing rule costs nothing; reversing it is a spec amendment, listed here only so the question is visible.

## Sources
- app/src/personas/taste.mjs and app/src/personas/archive/taste/*.md (origin/main)
- app/src/curator/taste.js, tasteFeatures.js, tasteGate.js, tasteHead.js, contentFeatures.mjs, queenChannel.js (origin/main)
- Persona files review, §2 (taste): ~/workspace/persona-files-review-2026-12-23.md
