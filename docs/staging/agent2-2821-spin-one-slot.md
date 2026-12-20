# agent2/2821-spin-one-slot — ROTATE spin takes one kineme slot (#2821, part 2 of 2)

**Ruling.** Matt, 2026-12-19: pixels identical, contract may change (over "contract byte-identical under 16 slots", which a one-slot spin cannot keep).

**Change.**

- `data/kinemes.js`: new kind `rotateSpin: 9`; `rotateSpinKineme(rev)` gives one table entry per spin rate; `spinSignedPeriod(rev, variant)` is `spinKineme`'s own period, negative for the other direction.
- `sceneContract`: a plain mark on a spinning layer takes the layer's one slot, and its `kinemePhase` carries its signed period. Assets with their own kineme, and figures (#2831's CPU spin), are untouched.
- `QUAD_VS` kind 9 does the kind-1 turn with the period and direction taken from `a_inst4.w`. The float operations match the old path: `t / per + 0.0` is `t / per`.
- `motionCore/kinemeSources`: `rotateSpinPose`, the CPU reference.

**Proof.**

- Real WebGL2, the parity harness through each tree's own contract builder: 12 frames (one layer, three rates, reduced motion; t = 0, 0.7, 3.1, 11.9) hash identically to part 1's tree. Slots drop from 8 to 1, and 19 to 3. On main, the three-rate scene overflows the 16 slots and 12 marks stand still; here every mark turns.
- `gl/rotateSpinSlot.selfcheck.mjs` (6 groups):
  - one layer is one slot at 1, 8, 32 and 200 marks, with all 8 variants still in play;
  - three rates are three slots, each mark carrying its variant's period and direction;
  - own kinemes are kept;
  - the shader lines;
  - CPU parity with the old `spinPose` for every variant at 5 times and 3 rates;
  - browser: the new contract paints byte for byte the old per-variant encoding at 4 times, plain and under reduced motion.
- Re-pins: `kinemeDrops` (twenty one-slot layers now fill a 16 cap), `reducedMotionSpin` and `figureSpin` (the spin reads off the instance).
- 86 related node suites pass. Lint has 0 errors.

**Docs.** The motion-map kineme table line and gaps line are updated.
