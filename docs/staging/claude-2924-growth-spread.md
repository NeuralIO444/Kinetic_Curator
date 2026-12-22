# claude/2924-growth-spread: CORAL, BLOOM and BRANCH fill the stage as themselves (#2924)

**What was wrong.** A mark reads cell `i` of a list kept in birth order. So 240 marks always showed the 240 oldest cells, the
ones round the single centre seed, however far the form had grown.

**What changed.** Under _layout law 1_ each mode grows one organism with about as many cells as there are marks, sized to the stage.
Matt's note on the first version (several small seeds) was that the modes blurred into scatter and should go back to their own specs:

- **CORAL** (#720, "spindly, coral-like, dendritic"): particles wander in and stick to one form. A particle settles only where it touches
  one cell, so the arms stay thin.
- **BLOOM** (#720, "blobby, compact, organic"): cells divide outward from one cell and sit against each other. The rim is ragged.
- **BRANCH** (#1197, "like roots or leaf veins"; Matt: "branch off like an L system"): one root on an edge, a trunk that turns toward
  empty ground and forks again and again. Branches keep clear of each other and thin out toward their tips.

This replaces two lines of the drafted issue: "several seeds" for CORAL and BLOOM, and "several roots" for BRANCH.

Two things in `placement.js` changed for law 1 only. DENSITY now sets how many marks a form is drawn with; law 0 drops marks at random,
which tears holes in a branch. And a form may size its own marks within the SCALE range. JITTER moves a mark on a grown form at 30%.

**Motion.** A mark owns one cell. It waits on the cell it buds from, then eases out over 36 ticks and stays. No jitter, no jumps.

**The law stamp.** `layoutLaw` is a param with no default key, like `castCount`. A mode press, a Look, a KINETIC deal or a dice
crown stamps 1 when it lands on one of the three modes. Old takes, projects and links have no stamp, so they keep their look and
their hash. Pressing the standing mode again on an old scene moves it to the new law.

**Changed test.** `census.selfcheck.mjs` (crown integrity) now expects the stamp on the crowned params and on the keep.

**The form stays grown.** `gl/liveResolve.mjs` restarts the growth clock on the old form's lifecycle, which would have snapped the new form back to its
first cells every 8 to 25 seconds. Under the new law that restart is skipped: the form grows once and stands. Old scenes keep their lifecycle.
`liveResolve.growthLaw.selfcheck.mjs` (new, 2 checks) plays 40 seconds through the real resolver under both laws.

**Old favorites.** The independent review found that morphing to an old favorite, or mixing into an old scene, kept the new law and redrew the
old picture. Both now drop the stamp. `layoutLawRoads.selfcheck.mjs` (new, 3 checks) covers recall, morph, MIX and the way to the kernel.

**Checks.** `growthSpread.selfcheck.mjs` (new, 5 checks): one organism spanning the stage at 40, 240 and 800 marks against law 0, replay from a cold cache,
smooth motion, thin arms against a packed body, forks that thin, the stamp. All 999 suites that need no browser were run locally. `creatureCost` failed once under load
and passed alone; `census` failed until the change above.

**Capture.** `docs/captures-2924-growth-spread/sheet.png`: left is before; then after, at frames 10, 50 and 300.
