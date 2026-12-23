# Staging: claude/choreo-framework. CHOREO, the framework (step 1b of #3060; #3061 and most of #3062)

Matt, 2026-12-23: "I want choreo to hook into everything so we don't have to make deep coding changes later. I want a framework or something."

The stage looks the same. The breeze is now CHOREO's first plug-in, and the next motions join the same way.

## What it does

- **Every Motion Core source now says whose it is and how it answers**: `layer` (hand, move, beat, breeze, layout) and `kind` (`free`, or `force` when it reads where a mark stands). Registration throws without them.
- **One door.** `registerMover({ id, source, says, prepare })` in `engine/choreo/index.mjs`. The layer, the clock, the cost and the anchor law come from the source. `choreo/stage.mjs` imports the mover files; the resolver has one call and does not change when a motion is added.
- **One sum.** Every mover reads the placed mark, the answers are added, and the mark is moved once.
- **Five layers**: hand, move, beat, breeze, layout. While a move is under way a hit plays at a third and the breeze at half (the taps inside the breeze still count as breeze), in proportion to how far in the move is.
- **Then the forces.** `registerForce` is for a push that depends on where a mark stands (nudge, rift, math pull, ferrofluid). They run after the sum, each with an order of its own. None has moved in yet.
- **One limit** on a mark's total motion: 8% of the short side, 24° and 35% of its size pass untouched, then it gives way softly up to 16%, 45° and 70%. The breeze never reaches it. It is taken once, after the forces.
- **One score** (`choreo/score.mjs`): `askLevel`, `askMove`, `askCalm`. A level eases over a bar. A move starts on the next beat. The master level `all` is the strength behind the later MOTION dial; at 0 only the hand is left. What is asked rides the frame's input as `choreo`, so a take replays it; with nothing asked there is no key.
- **Four moves to start with**: lean, gather, open, swell. Each has a small wind-up, goes 9% past, holds and comes home; big marks wait. No persona or panel calls them yet.
- **The API**: `window.__KC_UI__.choreo` with `describe`, `level`, `move`, `calm`, `read`, `reset`.
- **The lock**: `choreo.selfcheck.mjs` scans all of `src` for lines that write a place, a turn or a size. A new file fails by name, and a known one may not gain a line. `choreo/census.json` lists the 27 files that still move marks on their own, with the layer and the step that brings each in, and 64 that only build a body, a grid or a picture.

## Checked

- Laws 1, 3, 8, 11 and 12, three seeds, with and without couplings: 2,538 moved frames, trails included, equal the code before, byte for byte.
- In the running app: a lean and a gather asked for through the API play and come home.

## Differs from the issues

- **No separate `choreoLaw`.** Takes already carry the garden law, and every take under law 12 or later is CHOREO's. The next change to the sum takes law 13. A second number for the same thing could only disagree with the first.
- **The new sum is on stage now, not beside the old path.** With one mover in it, 0 + the breeze is the breeze, bit for bit, so nothing had to be compared within a tolerance. When a second always-on mover joins, that step takes a new law.
- **The buffers are plain objects**, as the garden's were; at 800 marks the breeze costs what it did.
- **No clip**: the picture is the same.

## Not in this step

- **The master strength is not saved with the scene yet.** That, and its name in the panel list, stay open in #3062.
- Spin, bob and orbit are added on the graphics card, after the sum. They take a gain per mark in the step for the limit (`a_glass` widens to a vec2).
- A loop capture holds the levels of its first frame and carries no move, so the loop closes. The live score goes on underneath.
- The lock reads lines. It does not see a place worked out elsewhere (`x: nx`, `x: mix(it.x, to, k)`), an `Object.assign`, or a field picked by name (`out[f] += d`).
- Swarms fly as before; they join with the layouts.
