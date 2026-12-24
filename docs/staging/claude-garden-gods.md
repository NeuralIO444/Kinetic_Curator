# Staging: DAVIS and LOIS as the garden's gods (the garden game, step 1)

Matt, 2026-12-23: "i want to have a game element to KC1", with the personas as gods of the culture garden and DAVIS and LOIS the main ones. He played a sketch outside the app, liked it, and chose "Start in KC1, DAVIS and LOIS first". The design is his doc "The culture garden: a game inside KC1".

## What it does
- **DAVIS grows a grove.** The marks around one place grow and gather into five petals, and the ground between and around the petals clears. (Matt on the first clip, 2026-12-23: "Make the grove bolder first".)
- **LOIS opens a moon.** The marks in a round of the stage step out to its edge and the ones at its heart fade, so the ground shows. He answers across the stage from where DAVIS last grew.
- **A keep takes a side.** A keep or a ★ while a god's move stands, or in the phrase after it, is for that god: his next moves reach further, the other's less. Two close together and he leads: he takes bar 40 as well. Left alone, the balance halves in about 46 bars. Nothing on screen counts it; the stage is the score.

## When
Every 64 bars: the grove at bar 8, LOIS's cut at 24 as before, his sound move at 40 (or the leader's extra move), the moon at 56. So never two moves at once, and a big one at most every 16 bars.
**Changed for LOIS's older moves:** every second cut is now the moon, and his sound move waits when a god's move lands on its bar (every second one, more when a god leads).

## The artist wins
- A hand on the layout, a roll or the undo lets the marks go home, and both gods keep off for 32 bars. A locked layout keeps them off altogether.
- They follow the rules of every persona move: silent while the Director rests the room, sized by how intense it is, only once the persona knows the artist well enough (tier 3), an entry of his library behind each, one line and one undo in DIRECTORS.
- Nothing is written to the document. A take records the move as CHOREO input, so a replay shows it without the personas.

## How it is built
Two moves registered with CHOREO (`engine/choreo/godMoves.mjs`), so easing, weight, the limit and the yield to the other layers are CHOREO's. The rules are in `curator/gardenGods.mjs` (pure), the driver in `curator/gardenGodsLive.js`. No change in the loop, the resolver or the renderer.

## Not in this step
- Swarms fly as before: CHOREO does not reach them yet, so on a swarm layout neither move shows.
- Creatures move as whole marks. Food, birth and death by the gods wait for CULTURE on the stage (#2828 to #2830).
- INTERLOCK and the ghosts.
- The balance is not saved: it starts even with each session and each loaded project.
- Undo calls off every CHOREO move under way, also one asked for through the API.
