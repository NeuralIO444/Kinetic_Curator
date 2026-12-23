# GROW and WAVE for the other mark families

**Asset library plan, step 4** (approved by Matt "as written"). On top of `claude/grow-and-wave`.

103 more marks draw themselves, each family in its own way:

| Family | How it comes on | In between |
| --- | --- | --- |
| Lines: zigzag, dashes, swooshes, arrows, loop, step, scribble | along the stroke | a slow wave |
| Spirals | from the middle out | a slow swing to and fro |
| Plants: sprigs, palm, bud, clover, seedhead, branch, the Haeckel plants | from the root, leaves open as the stem passes them | the tips sway, the root holds |
| Flowers, pinwheel, starburst, iris, pie | the middle first, then petal by petal, clockwise | a small swing |
| Bio 1, 4 to 12 | link by link | a slight wave |
| Fragments | stroke by stroke | a slight wave |
| Dot fields | dots open from left to right, top to bottom or from the middle | a wave through the field |
| Rings and targets | ring by ring from the middle | solid ones breathe, dashed ones swing |
| Scan lines | they sweep in | a slight drift |

How: `data/growMarks.mjs` says how each mark is drawn (`order`, `flip`, `reach`, `bloom`, `sweep`) and how it moves (`wave`, `rock`,
`swell`); `gl/growMap.mjs` works out the times. Rock and swell use two spare numbers of the block the mark already packs.

Mark law 4: a take recorded before this draws these marks as it did.

**Not in here.** Blobs, leaves and pods, the sea creatures (step 7 redraws them), stamps (step 5, COUNT), letters and kana, plain
shapes and the instruments (step 8).

**Choice for Matt.** The plan says spirals make a "slow turn". They swing to and fro instead, so a loop closes at any length.

**Checked.** `growLaw.selfcheck`. A sheet of all marks at 15, 35, 60 and 100 percent, and the built app with 30 of them through a
phrase top.

**Cost.** A map takes 5 to 60 ms to make, about a second for all of them. The live stage makes them one per idle moment
(`gl/growStore.mjs`); a mark drawn before its turn gets its map there and then.

**Merge together with `claude/grow-and-wave`**: the hatch's strokes come in with a slightly other timing here than under mark
law 3, so no take should be recorded between the two.
