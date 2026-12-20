# agent2/2821-kineme-texture — the kineme table is a 256-slot texture (#2821, part 1 of 2)

**Ruling.** Matt, 2026-12-11: move the table from `u_kineme[16]` to a 256-slot data texture. Contract and stills stay byte-identical for scenes under 16 slots. Add a real-WebGL2 selfcheck for more than 16 kinemes. Part 2 (ROTATE spin takes one slot) follows under Matt's 2026-12-19 ruling: pixels identical, contract may change.

**Change.**

- `QUAD_VS` reads one `highp sampler2D u_kinemeTab` with `texelFetch`. Row 0 is (kind, period, amp, fade w); row 1 is the stack member. Every branch body and gate is unchanged.
- The renderer packs one RGBA32F `KINEME_TABLE_MAX x 2` texture on unit 6. It uploads only when the packed table differs from what the texture holds, and one texture serves every quad variant. The three uniform arrays and their lazy-upload flags are gone; the `u_break` lazy flag stays.
- `KINEME_TABLE_MAX` is 16 → 256.
- `buildSceneContract({ kinemeCap })`: an optional cap, an integer 1..256 with default 256, so the overflow law (#2820) stays pinned at the old 16, which the library can fill.

**Proof.**

- Pixels vs main (81be036), real WebGL2 via the parity harness on SwiftShader: six frames hash identically. They cover singles, stack + fade, and a full 16-slot table, each at t = 0.7 and 2.3. The script is in the handoff.
- `gl/kinemeTable.selfcheck.mjs` (7 groups, browser section included):
  - slots 20 and 256 paint byte-for-byte the frame slot 1 paints, for single, stacked and mid-fade kinemes;
  - slot 20 moves, and the stack row and the fade weight each change the frame;
  - an A, B, A table sequence on one renderer uploads.
- `kinemeDrops` re-pinned at cap 16, plus new checks: at 256 the three-layer fixture keeps every kineme, nothing drops, the default cap is 256, a bad cap is refused, and a sub-16 scene's contract is the same at either cap.
- `kinemePhrase`'s over-budget pin runs at cap 16. Shader-text pins in kineme, stack, phrase, orbit and assemble follow the new lines.
- 84 related node suites pass. Lint has 0 errors.

**Docs.** The motion-map kineme table line and gaps line are updated. The dated specs are left as history.
