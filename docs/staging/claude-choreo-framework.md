# Staging: claude/choreo-framework. CHOREO, the framework (step 1b of #3060)

Matt, 2026-12-23: "I want choreo to hook into everything so we don't have to make deep coding changes later. I want a framework or something."

The stage looks the same. The breeze is now CHOREO's first plug-in, and the next motions join the same way.

## What it does

- **One door.** `registerMover({ id, layer, source, says, prepare })` in `engine/choreo/index.mjs`. The clock, the cost and the anchor law come from the mover's Motion Core source. `choreo/stage.mjs` imports the mover files; the resolver has one call and does not change when a motion is added.
- **One sum.** Every mover reads the placed mark, the answers are added, and the mark is moved once.
- **Five layers**: hand, move, beat, breeze, layout. While a move is under way a hit plays at a third and the breeze at half, in proportion to how far in the move is.
- **Then the forces.** `registerForce` is for a push that depends on where a mark stands (nudge, rift, math pull, ferrofluid). They run after the sum in a fixed order. None has moved in yet.
- **One limit** on a mark's total motion: 8% of the short side, 24° and 35% of its size pass untouched, then it gives way softly up to 16%, 45° and 70%. The breeze never reaches it.
- **One score** (`choreo/score.mjs`): `askLevel`, `askMove`, `askCalm`. A level eases over a bar. A move starts on the next beat. The master level `all` is there for the MOTION dial. What is asked rides the frame's input as `choreo`, so a take replays it; with nothing asked there is no key.
- **Four moves to start with**: lean, gather, open, swell. Each has a small wind-up, goes 9% past, holds and comes home; big marks wait. No persona or panel calls them yet.
- **The API**: `window.__KC_UI__.choreo` with `describe`, `level`, `move`, `calm`, `read`, `reset`.
- **The lock**: `choreo.selfcheck.mjs` scans the source for code that writes a mark's place or turn. A new file fails; a listed one may not gain lines. `choreo/census.mjs` lists the 23 files that still move marks on their own, with the layer and the step that brings each in.

## Checked

- Laws 1, 3, 8, 11 and 12, three seeds, with and without couplings: 2,538 moved frames, trails included, equal the code before, byte for byte.
- In the running app: a lean and a gather asked for through the API play and come home.

## Not in this step

- Spin, bob and orbit are added on the graphics card, after the sum. They take a gain per mark in the next step (`a_glass` widens to a vec2).
- A loop capture keeps the levels and leaves the moves out, so the loop closes.
- Swarms fly as before; they join in step 5.
