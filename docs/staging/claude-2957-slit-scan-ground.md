# claude/2957-slit-scan-ground: SLIT SCAN stands on its own background (#2957)

**What was wrong.** SLIT SCAN showed every palette on black. BG WHITE was black too. The slit-scan was fed the marks over nothing, the way
ACCUM is fed. ACCUM paints the paper itself; the slit-scan does not, so there was no paper. A saved still was right all along, because a still
renders the plain frame.

**Why it is #2957.** `stillBakeWait` boots into a random roll. When the roll deals SLIT SCAN, its settle check reads a field of 0,0,0 in all four rounds and
fails, on any machine, however long it waits. The other failure on that issue, a stranded palette change, is #2997.

**The fix.** One argument in `liveLoop.mjs`: the ring is fed the frame with its own background. BG TRANSPARENT stays transparent.

**What you will see.** SLIT SCAN on a light palette is light: `docs/review/2957/slit-scan-before-after.png` (BONE DUST, same scene). On dark palettes
the near-black background now has the palette's own tint. Rows smear as before, since the background is the same in every remembered frame.

**Old takes.** No take or link changes its data. A replay of a take made with SLIT SCAN shows the background too.

**Check.** `scanoGround.selfcheck.mjs` runs the built app: with SLIT SCAN on, the background is what it is with it off, under the palette, on WHITE and on
nothing. With the old argument put back it fails on the first ground.

**Choice for Matt.** This changes how a Look appears, so it waits for a yes.
