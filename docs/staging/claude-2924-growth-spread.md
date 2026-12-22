# claude/2924-growth-spread: CORAL, BLOOM and BRANCH occupy the stage (#2924)

**What was wrong.** A mark reads cell `i` of a list kept in birth order. So 240 marks always showed the 240 oldest cells, the
ones round the single centre seed, however far the form had grown.

**What changed.** Under *layout law 1* the form is sized to the marks. Six to nine seeds (or roots) are spread over the stage and
every grown cell has a mark. BLOOM fills open cells first, so its edge is rough. BRANCH forks about twice as often.
The code is in `engine/kernel/sample/growthSpread.js`; the old samplers are untouched.

**Motion.** A mark owns one cell. It waits on the cell it buds from, then eases out over 36 ticks and stays. No jitter, no jumps.

**The law stamp.** `layoutLaw` is a param with no default key, like `castCount`. A mode press, a Look, a KINETIC deal or a dice
crown stamps 1 when it lands on one of the three modes. Old takes, projects and links have no stamp, so they keep their look and
their hash. Pressing the standing mode again on an old scene moves it to the new law.

**Changed test.** `census.selfcheck.mjs` (crown integrity) now expects the stamp on the crowned params and on the keep.

**Still to do before merge.** `gl/liveResolve.mjs` restarts the growth clock on the old form's lifecycle, so under law 1 the form
would snap back to its first cells every 8 to 25 seconds. The fix is to skip that restart under law 1. The file belongs to the Garden
lane until #2846 closes, so that edit waits.

**Checks.** `growthSpread.selfcheck.mjs` (new, 5 checks): coverage at 100, 240 and 800 marks against law 0, replay from a cold cache,
smooth motion, seeds and forks, the stamp. All 999 suites that need no browser were run locally. `creatureCost` failed once under load
and passed alone; `census` failed until the change above.

**Capture.** `docs/captures-2924-growth-spread/sheet.png`: left is before; then after, at frames 10, 50 and 300.
