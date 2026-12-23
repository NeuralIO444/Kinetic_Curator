# The bottom bar is not cut off on a tablet

**Seen** in Matt's iPad screenshot (Chrome, landscape, 2026-12-22): the REC / TAKE / LAST / STOP row is cut in half, and the HITS row and the footer, with Settings and Help, are off screen.

**Cause, by reading.** The app is `100vh` tall. On a tablet that is the height of the screen without the browser's own bars, so the last rows sit below what can be seen, and the page does not scroll there.

**Change.** Every full-height rule now asks for `100dvh`, the height that is visible at the moment. The old `100vh` line stays above it in the source for browsers that do not know the unit. On a desktop both are the same number.

**Checked.** The built app is the same height as the window at 1376 × 894 and 1440 × 900; the style selfchecks pass.

**Not checked.** A real iPad: the test browser has no bars that cover the page. Matt's next screenshot tells.
