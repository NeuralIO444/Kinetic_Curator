# CHOREO step 2: one idle motion

Refs #3060. Garden law 13.

## What changes
- DRIFT, BREATH and LIFE each ran a wave of their own on top of the breeze, and LIFE swayed the whole picture as well. On
  the stage they are now the breeze's own dials: DRIFT is how far the wind carries a mark, BREATH how much a mark swells as
  it comes back from a lean, LIFE how much each mark goes its own way. At LIFE 0 they all lean together.
- Loudness lifts the wind: up to 1.8 times as far, about a bar up and two bars down, never faster and never on a beat.
  It is recorded with the take (`input.choreo.loud`) and held through a loop capture.
- The style's pull, the Director's patterns (SWELL and the rest), the calm, DISH LIFE's breath and a mark told to hold still
  all still have their say.
- A hit keeps two thirds of its size while a persona's move plays (Matt, 2026-12-23). No beat runs through CHOREO yet.

## What does not
- A take from before law 13 replays with its own motions. A stage of
  nothing but swarms keeps the old sway until flocks feel the wind (step 6).
- No dial, default, saved Look or TASTE feature changes.

## QA on the live canvas
1. Load a fresh project, no sound: the marks lean, drift and swell slowly as one wind.
2. Play loud music: they go further over about a bar, at the same pace. Stop it: they calm down over a few seconds.
3. BUILD: DRIFT to 0 (they lean on the spot), BREATH to 0 (no swelling), LIFE to 0 (they move as one).
4. Replay an old take: it moves as recorded.
