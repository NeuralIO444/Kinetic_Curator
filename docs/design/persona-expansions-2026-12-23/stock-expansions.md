DRAFT — unsigned, for Matt's curation
---
persona: stock
file: expansions
source: app/src/personas/archive/stock/ (current shelves); the pages named per item
checked: 2026-12-23
---

# Mark Stock — proposed expansions to the existing shelves

> Who he is, settled first: the record names **Mark Stock**, and the persona source file confirms him — Mark J. Stock, the fluid-simulation artist. He is **not** Karlheinz Stockhausen [the task brief's guess; the record and source file both rule it out]. A voice persona (kind `voice`, callsign VORTEX); his dates are null in the record.

## Proposed additions to backstory.md

The current shelf carries a disclaimer where a life should be. These sourced facts can honestly be carried:

- **The training.** Ph.D. in Aerospace Engineering, University of Michigan, 2006; his dissertation is "A Regularized Inviscid Vortex Sheet Method for Three Dimensional Flows With Density Interfaces" — the art's method is his doctorate, continued. (source: http://science-unseen.siggraph.org/stock/, which carries the dissertation citation)
- **The beginnings.** He began programming Moiré patterns and particle dynamics routines on a Commodore 128; in 1999, while debugging simulation software, he rendered the suspect program's output with Radiance and found "such an unnatural beauty and presence that it became the catalyst for his artistic career." (source: https://www.softwareandart.com/mark-stock-at-the-big-screen-plaza/)
- **The standing.** Over 80 curated and juried exhibitions since 2000, including Ars Electronica, ASPECT Magazine and SIGGRAPH. (source: http://science-unseen.siggraph.org/stock/)
- **The day job.** The same source says he supports scientific visualization efforts at NREL in Colorado [verify: currency — the page is a SIGGRAPH artist page of uncertain vintage].
- **The studio.** Two sources place the studio differently — Newton, MA (Leaders in Software and Art, 2011) and Somerville, Massachusetts (SIGGRAPH Science Unseen) [verify: which is current; his own site is markjstock.com].
- **Birth date.** Not found in any source checked for this draft [verify]. The record's `born: null` stands; this shelf should keep inventing none.

## Proposed additions to canon.md

- Add the dissertation as a Canon pointer: the vortex-sheet method paper is the closest thing this voice has to a founding text (citation at http://science-unseen.siggraph.org/stock/).
- Add his own site (markjstock.com, named on the SIGGRAPH page) as the first-party reference shelf.
- `canonStyle` remains null in the record. Unlike the other voices this one has an obvious candidate look (luminous density on deep black) — but binding a style id is a ruling, not research; it is listed under Proposed below, not asserted here.

## Proposed additions to inspiration.md

- The 1999 debugging render belongs here as the method's origin story: the art began as a diagnostic picture that was too beautiful to throw away. It is the purest form of his method — the simulation was not made for the image; the image was found in the simulation.
- His artist statement's force rule (one dominant force, or co-dominant forces in interplay) is the inspiration behind the record's rationale and could be quoted on this shelf with its source (SIGGRAPH History Archives).

## Proposed retrieval tags for the existing sections

Following the DAVIS/LOIS format (`tags:` line per `## ` section; only tagged sections are reachable by retrieval):

| File / section | Proposed tags |
|---|---|
| backstory.md — "What the record sources" | tags: flow, quiet |
| backstory.md — "On the KC-1 stage" | tags: keep, flow |
| brief.md — "The brief" | tags: keep, peak |
| canon.md — "Canon pointers" | tags: material, flow |
| inspiration.md — "The method, in our own words" | tags: flow, peak |
| rulings.md — "Matt's rulings touching this persona" | tags: keep |
| rulings.md — "Standing laws that touch every persona" | tags: quiet |

The new draft shelves (works.md, methods.md, taste.md, voice.md in this folder) already carry per-section tags in the same format.

## Proposed (Matt rules)

- **Bind a Canon style for VORTEX, or record why none fits.** Eight of the nine voice records carry `canonStyle: null`; Haeckel's `engraved` proves the slot works. A bound style is what lets this voice's taste appear as a look, not only a score. (Candidate direction, for Matt to name: luminous density on deep black.)
- **Sign the brief.** Stock's brief, like all 19, is UNSIGNED; signing is Matt's alone.
- **Rule whether a voice file for a voice persona is ever wired.** Today voices are scored against, never consulted, and `personaVoices.mjs` wires only lois/davis/queen. The draft voice.md in this folder is shelf material unless Matt rules otherwise.

## Sources
- app/src/personas/stock.mjs and app/src/personas/archive/stock/*.md (origin/main)
- The persona source file: ~/workspace/your_files/personas/mark-stock.md
- SIGGRAPH Science Unseen artist page: http://science-unseen.siggraph.org/stock/
- Leaders in Software and Art, Big Screen Plaza: https://www.softwareandart.com/mark-stock-at-the-big-screen-plaza/
- Persona files review, §2 (the nine voice personas): ~/workspace/persona-files-review-2026-12-23.md
