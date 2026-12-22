# claude/2951-grazers-ground: GRAZERS erase to the background you see (#2951)

**What changed.** The grazing agents in GRAZERS are painted in the background colour, so they rub trails out of the picture. They always took
the palette's background, whatever was on screen: on BG WHITE with a dark palette they left near-black discs. Now they take the colour the
frame clears to: white on BG WHITE, a world's ground, a palette change on its way, or the culture's slight shift.

**What did not.** BG PALETTE at rest looks as before, and so does BG TRANSPARENT (nothing is shown there to match). Marks that do not graze
keep their colours. Takes record and verify exactly as they did, since the colour is set after the recorded part; a take played over
another background erases to that background, old takes included.

**Limits.** The offline still tool (`exportStill --background`) bakes its own swarm and still uses the palette's background.

**Captures.** `docs/captures-2951-grazers/before-after.png`: GRAZERS on BG WHITE, before on the left and after on the right.
