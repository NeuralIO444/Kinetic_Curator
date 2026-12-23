# Staging: FILM linear light and STBN are on by default

Branch `claude/film-default`. No issue: Matt, 2026-12-22 ("Film Linear light and stbn should be on by default"). #2794 shipped FILM off and left this flip to Matt.

A fresh project starts with FILM on and the blue-noise dither (STBN). It saves both, so a project made from now on opens the same way.

Everything already made stays as it was made: a saved project, a recipe link or text, or a take without the field was painted with FILM off and BAYER, and still opens and replays that way. A favorite or a snapshot never held either setting: it is shown under the stage's, as before, and a link copied from one now carries them. To move an old project over, switch both on in PIPELINE once.

Verified: `state/filmToggle.selfcheck.mjs` and `state/ditherToggle.selfcheck.mjs` pin the new start and the old documents.
