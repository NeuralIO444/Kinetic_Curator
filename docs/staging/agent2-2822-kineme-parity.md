# agent2/2822-kineme-parity — QUAD_VS kineme kinds vs the CPU reference, on the real renderer (#2822, part 1)

**Ruling.** Matt, 2026-12-11: Motion Core is law. Add a browser parity check of the `QUAD_VS` kineme kinds against `engine/motionCore/kinemeSources.js`. The other half, the "new movers must register" enforcement, is a later slice.

**Check.** `gl/kinemeParity.selfcheck.mjs`, via the parity harness on real WebGL2 (SwiftShader on CI). Each case draws one mark twice:

- the GPU plays the kineme (slot, phase, `kinemeTime`, plus `brk` and `kinemeBreak` where needed);
- the CPU draws it still, with the reference pose baked into its static transform (rotation + dRot, scale × sx/sy, position + dx/dy, opacity 0 on dAlpha −1).

Coverage is all 9 kinds in 11 cases over 25 frames: spin (both directions), osc, pulse, blink (visible and hidden), bob, scatter, orbit (both directions), assemble (armed settle) and rotateSpin (#2821).

The suite guards itself three ways:

- the covered kinds must equal `KINEME_KINDS`, so a new kind without a CPU pose and a case fails;
- every kind must leave rest at some time;
- GPU vs CPU must sit far below GPU vs a wrong pose (a quarter period off).

**Result.** GPU vs CPU differs by **0 texels on every frame**. A wrong pose differs by 600–2,900 texels, and rest by 900–2,900. The tolerance is set at 16 texels, against the measured 0.

**Mutant check.** Flipping bob's sign in the CPU reference fails the suite (2,421 texels on bob).
