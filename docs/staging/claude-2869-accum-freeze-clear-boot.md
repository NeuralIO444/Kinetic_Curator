# accumFreezeClear: the boot scene is pinned (#2869)

**Failure.** `accumFreezeClear.selfcheck.mjs` failed now and then with "accumulation flag off" (2 of 27 runs in the
TL7.2 QA).

**Cause.** The suite booted the default URL, which applies a random opening roll (#946).
- Some rolls deal ACCUM on by themselves. The suite's own ACCUM press is then a no-op: no edit, no undo entry.
- The roll guard (#1107) only stands down when a person has edited the scene. With no edit it still judges the roll, and
  if the frame reads dead it undoes the roll and deals again. The new roll can come back with ACCUM off.

So the guard doesn't undo the press; there was no press to undo. The guard is doing its job, and the app is unchanged.

**Measured (local, SwiftShader), with every guard capture forced to read dead:** 92 default boots, 4 dealt ACCUM on. The
guard undid all 4 rolls, and 3 of the 4 ended with ACCUM off.

**Change.** Test only.
- The suite boots `?boot=factory`: no opening roll, so no guard check. Same fix as `bgWhiteScene` (#2911).
- It also asserts that the ACCUM press was a real edit, so an unpinned scene fails every time ACCUM is already on.

**Proof.** 21 of 21 local runs pass, about 17 s each. With the #2480 fix disabled in `liveLoop.mjs` (scratch copy), the
suite still fails on the post-CLEAR frame (`distinct 1, range 1`), so it still catches the defect it exists for.
