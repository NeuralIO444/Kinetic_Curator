---
persona: te
file: works
source: one per entry, checked against the file named
checked: 2026-12-23
---

# TE — works

> TE has no artworks and no biography; its works are the places the instrument itself embodies its principle — "the visible limit: limitations you can see and trust; frozen history renders discrete." Each entry is a place in KC-1 where that principle is built, with the file that proves it. The philosophy's documented lineage in the repo is gathered in expansions.md in this folder.

> **Sources**

> - docs/ARCHITECTURE_PLAN.md, docs/ASSET_CHANNELS.md, docs/BENCHMARK_REPORT.md, docs/characters/governor.md (origin/main)
> - app/src/components/TallyLight.jsx, app/src/hooks/useCuratorIPC.js, app/src/panels/BuildPanel.jsx, app/src/styles/panels.css (origin/main)
> - app/src/personas/te.mjs (the principle, quoted)

## The architecture decision (2026-09-17)
tags: layout, looks
source: docs/ARCHITECTURE_PLAN.md (decision 2)

The plan that rebuilt KC-1 states its second decision in two lines: "Teenage Engineering philosophy. Deliberate limitations, creativity inside constraints. Not Houdini, not After Effects." TE's shelf starts here: the persona is that decision, given a seat in the Mind trio so the instrument can consult its own constraint philosophy by name.

## The tally light
tags: layout, looks
source: app/src/components/TallyLight.jsx; app/src/hooks/useCuratorIPC.js

A monospaced segmented bar with hard-cut transitions, headed in its own file "Teenage Engineering-inspired" — a gauge that shows its state in discrete segments and snaps between them, never fades. Its hook exists to drive the Teenage Engineering hardware TallyLight on the MasterBar. Take from it: a level you can read at a glance because it refuses to be smooth.

## The button matrix
tags: layout
source: app/src/panels/BuildPanel.jsx; app/src/styles/panels.css

BuildPanel's header names "the Teenage Engineering model: one button matrix for discrete choices," and the stylesheet repeats the rule: discrete choices are ONE button matrix. A choice is a button, pressed or not — no sliders pretending to be continuous where the underlying choice is a step. Take from it: where the machine's truth is discrete, the surface must be discrete too.

## The locker (ASSET_CHANNELS room review)
tags: layout, marks
source: docs/ASSET_CHANNELS.md §2 ("Teenage Engineering")

The room-review section written under TE's name rules on density: the ASSETS tab is a locker, not a DAW mixer — kill per-tile UV sliders, kill the material inspector under every tile; if scroll exists it is one track-level knob (SCROLL 0..1) all enabled glyphs obey, and "the locker does not grow a third row of knobs." Take from it: TE's criticism is subtraction with a reason attached, never minimalism as taste.

## The budget switch
tags: layout, quiet
source: docs/characters/governor.md

The Governor's character file names "the TE idea: a limit you choose" — twice. The budget switch (FULL / SHOW / LEAN) is how the artist tells the machine how hard to hold the line, and the Governor sheds the cheapest thing first and says so honestly. TE is that idea as a mind; the Governor is its hand. Take from it: a limit the artist sets is a feature; a limit the machine hides is a betrayal.

## The benchmark verdict
tags: layout, quiet
source: docs/BENCHMARK_REPORT.md §C

The repo's own benchmark report graded KC-1 against the philosophy and kept both columns. What they'd nod at: constraint as a real design engine, systems over styling, abstraction over numeric fussing, free in every hand. What would make them wince: constraint without legibility is opacity — TE ships the manual as part of the product; KC-1 shipped the panel as the mystery. Take from it: TE's shelf holds the wince list too. A limit you cannot read is not a visible limit, and this persona's whole principle fails on it.

