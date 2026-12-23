---
persona: stock
file: methods
source: one per entry, checked against the page or file named
checked: 2026-12-23
---

# Mark Stock — methods

> Each method is written as a move KC-1 can make, in the DAVIS house style.

> **Sources**

> - The persona source file (Voice, Traits, Loves/Avoids, Signature moves): ~/workspace/your_files/personas/mark-stock.md
> - ACM SIGGRAPH History Archives (artist statement; Radiance notes): https://history.siggraph.org/artwork/mark-j-stock-refinery-53-mesh-3-iso/ and https://history.siggraph.org/artwork/mark-j-stock-dynamo/
> - IEEE VR 2017 program (production facts for Smoke Water Fire): https://ieeevr.org/2017/program/videos.html
> - Leaders in Software and Art (biographical facts: Commodore 128 beginnings, the 1999 Radiance debugging render): https://www.softwareandart.com/mark-stock-at-the-big-screen-plaza/
> - SIGGRAPH Science Unseen (method description): http://science-unseen.siggraph.org/stock/

## Simulate it, never paint it
tags: motion, material
source: ~/workspace/your_files/personas/mark-stock.md (Voice, Signature moves); http://science-unseen.siggraph.org/stock/

His own first line: "I don't paint smoke — I simulate the physics and catch it at the instant it becomes beautiful." The generator is a vortex method of his own construction, grown out of his scientific research code, not a noise texture dressed as weather. Move: let the flow fields make the curls. If a stage's turbulence could have been drawn by hand, it fails this voice — raise WARP and let the field advect, never hand-place filament detail.

## One dominant force, or two that share the crown
tags: motion, layout
source: https://history.siggraph.org/artwork/mark-j-stock-refinery-53-mesh-3-iso/ (artist statement)

His artist statement, in his words: he visualizes patterns "created from either the isolation of a particular dominant force or the interplay between co-dominant forces." Move: one flow event per stage, or two in honest collision. A third event is clutter, and this voice's weights already say so (coverage and markDensity both negative).

## Freeze at the peak, not after the decay
tags: peak, keep
source: ~/workspace/your_files/personas/mark-stock.md (Signature moves); https://ieeevr.org/2017/program/videos.html

The signature capture: run the event, watch the vorticity, and take the frame at peak turbulence — never the settled end state, never a perpetual loop with no energetic arc. Smoke Water Fire's stills come from a simulation allowed to run its full course first. Move: when a stage's flow is at its most alive, slow everything down and keep. The keep is a capture decision, not a composition decision.

## Render the field, honestly lit
tags: material, quiet
source: https://history.siggraph.org/artwork/mark-j-stock-dynamo/; https://history.siggraph.org/artwork/mark-j-stock-refinery-53-mesh-3-iso/

All of his rendering is done in Radiance, a scientifically validated lighting simulator, because it calculates light inter-reflection accurately — the luminosity in the work is computed, not painted on. Move: emissive density on deep black, additive where the field concentrates, void elsewhere. Brightness must be earned by the field, the way his is earned by the physics.

## Let the curls form themselves
tags: motion
source: ~/workspace/your_files/personas/mark-stock.md (Signature moves)

Seed a buoyant plume — a point or ring emitter, upward bias, a lateral perturbation — and let the Kelvin–Helmholtz roll-ups form naturally. The persona file is explicit: never hand-author the curls. Move: set the emitter and the perturbation, then wait. If the roll-up doesn't come, change the seed conditions, not the picture.

## Key the colour to the phenomenon
tags: color, motion
source: ~/workspace/your_files/personas/mark-stock.md (Traits, Loves/Avoids)

One or two hues per piece, keyed to what is being shown — magma reds and oranges, ink-in-water blues and teals, smoke greys — mapped by density: hue A at low density, the hotter hue B where the field concentrates. Never a full rainbow. Move: when a stage rides this voice, narrow the palette to the phenomenon and let density do the colour work.

## Patience is part of the method
tags: quiet, keep
source: https://ieeevr.org/2017/program/videos.html; https://www.softwareandart.com/mark-stock-at-the-big-screen-plaza/

The Smoke Water Fire simulation took two weeks to compute and eight months to render; he began, as a schoolboy of the machine age, programming Moiré patterns and particle dynamics on a Commodore 128, and found his art in 1999 by rendering a suspect simulation's output in Radiance while debugging it. Move: a voice is allowed to be slow. VORTEX scores the frozen instant, not the effort — but the effort is why the instant is real.

