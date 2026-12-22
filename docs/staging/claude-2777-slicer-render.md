# SL1: the slice pass, rendered (#2777)

- **Finding.** The pass is cleared in the renderer harness. One beat through the live resolver, carried by the scene
  contract into the real renderer, moves the strips exactly where `sliceSample` says (0 pixels off the law).
- **Test.** `fx/slicer.selfcheck.mjs` now renders four frames: rest (identical to the picture without the slicer), a
  beat, full drive, and BLOCK TEAR at its peak. Each driven frame must move at least 5% of the picture and match the law.
- **It can fail.** With the shader held at rest the test reports 0.0% moved. With the shader's range cut to a quarter
  it reports 9.2% of the picture off the law.
- **What this leaves open.** The live report (audio ON, slices and range HIGH, nothing visible) is not a dead pass. What
  is left is the drive that reaches the layer in the app. Matt's field test still decides it: audio OFF, BEAT metro ON.
- **Not covered.** The harness renders offscreen, so the app's own beat input and canvas are not exercised.
- **CI.** The rendered checks run in the browser shards and are skipped where no Playwright browser is installed.
