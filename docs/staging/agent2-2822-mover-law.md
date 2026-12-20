# agent2/2822-mover-law — every mover registers (#2822, part 2)

**Ruling.** Matt, 2026-12-20: a "mover" is every `KINEME_KINDS` kind plus every library kineme, stack and phrase. Each must be a registered Motion Core source. Other families (gaits, linkages, drivers, transports) join the law as they migrate (#2823–#2826).

**Check.** `engine/motionCore/moverLaw.selfcheck.mjs` (6 checks):

- kind codes are 1..N, so a new kind takes the next code;
- every kind has a CPU pose (`kinemePose`) that returns finite numbers;
- every kind has a `QUAD_VS` single-kineme branch (`kind == N`);
- every kind has a real-renderer parity case in `gl/kinemeParity.selfcheck.mjs` (part 1, #2921), whose coverage is pinned to `KINEME_KINDS`, and that suite is in the CI manifest;
- every library kineme, stack and phrase is a registered source;
- nothing registers a kineme source the library lacks.

**Proof.** All 6 checks pass. Mutant check: adding a fake kind `wiggle: 10` to `KINEME_KINDS` fails the suite (no CPU pose; the shader and parity checks follow). Lint and prettier are clean.
