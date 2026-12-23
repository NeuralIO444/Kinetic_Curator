# GROW and WAVE, first marks

Asset library plan, step 3 (approved as written, 2026-12-22). When it happens is Matt's card answer: "Big musical moments".

- **GROW.** Squiggles, hatching, the vine, bio 2 and bio 3 draw themselves along their own length: when they arrive, at the
  top of every eighth bar (a third of them, taking turns) and on a drop or a persona's big move (all, in a ripple). Between
  those the free ends breathe back a little. Hatching goes line by line, the vine opens its berries as the line passes,
  bio 2 grows from the middle, bio 3 draws like a turtle and closes its boxes last.
- **WAVE.** Squiggles, the vine and bio 2 carry a slow wave (one turn in two bars). It replaces the stepped squiggle strips
  and the built-in piece motions that cut these marks up. Piece motions the artist set stay.
- Two dials in BUILD, GROW and WAVE, 0 to 200%, resting at 100%.
- Mark law 3: a take recorded before this plays exactly as it was painted. Stills show every mark whole, a RENDER MOVIE loop
  closes without a redraw inside it, and reduced motion holds everything still.

How: `gl/growMap.mjs` walks a mark's SVG once and writes when each point is drawn into a small texture;
`gl/growLaw.mjs` says how much is drawn now; the quad shader hides the rest. No new vertex attribute (the engraving block,
unused by line marks, carries the numbers) and the branch is compiled out of draws without such marks.

Evidence: `gl/growLaw.selfcheck.mjs` (19 checks), `gl/quadLean.selfcheck.mjs` (two new pixel comparisons), the running app.

**Choice for Matt.** Squiggles 1 and 2 used to step through hand-drawn frames, squiggle 1 on the world's own choppy clock. Their
first frame is about half as long as the others, so they jumped in length. Now they keep that first, shorter drawing and wave
smoothly in every world. With GROW and WAVE both at 0 the old frames play as before.

A big moment is recorded with the take as beats since it began (`growSince`), so a take entered in the middle draws the same.
