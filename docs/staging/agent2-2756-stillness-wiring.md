# teamLab TL8.2 (#2756): stillness grows, on the stage

Branch `agent2/2756-stillness-wiring`, stacked on da9f96fa (TL8.1). No PR, no merge. Builder: agent2 (Opus 5.5); QA must be a different model. Read on 2026-12-17: #2756 with today's fence grant and scope ruling, and all rulings on #2755 and #2750.

With LIFECYCLE on, hold still and the stage fills, one slot at a time. Move, and the marks near the hand's path fade, then come back. LIFECYCLE off is unchanged.

## Look at these first

1. **Switching LIFECYCLE on now takes about a fifth of the marks off the stage.** They are the reserved slots. They fade over 8 beats, never in one frame. With an unlocked COUNT of 100 you see about 80, and stillness brings it to about 90. This follows from the ruling, but it changes LIFECYCLE for anyone already using it.
2. **One pass of the hand is strong.** 120 px either side of the path clears about a third of the stage height, and a plain mouse hover counts as the hand. See the captures. If it is too much, shorten the reach or count only the camera hand.
3. **The hand does not wither murmuration and swarm bodies.** They carry no key, so they are not citizens (your ruling on #2740). Their count does lean: 120 to 135.

## What was built

- **The loop's call** (`engine/stillnessInput.mjs`, new). Feeds TL8.1's clock from the store and the hand, and stamps the optional take keys.
- **Reserved vacancies** (`engine/vacancies.mjs`, new). The layout is dealt whole, at its usual count. One slot in every five is then held empty, at a seeded place in its run. A density lean up opens them one by one. Nothing is re-laid, so no standing mark can move, and the count can never pass a cap the layout already kept.
  - The first five marks always stand, so a small layout loses nothing.
  - Mirror images open together.
  - Heroes, words, locked marks and swarm bodies are never held empty. A locked COUNT holds no slots.
- **The lifecycle stage** (`engine/lifecycleStage.mjs`). Opening a slot is a deal: it grows from scale 0. Closing one is a cut: it withers in place. A moving hand cuts what it passes, with the same exemptions and once-a-phrase rule as a touch.
- **`engine/seasonStage.mjs`** names the empty slots, at the marks line that was granted.

## One design point for QA

The granted lines carry the density lean to the marks only where the resolver reads `input.season`, and SET off has no season. So while LIFECYCLE is on, `stillnessInput` stamps the season as it stands, plus the vacancy share. With SET off that is a season at rest, which TL7.2 check 2 pins as no season at all. No line beyond the grant was needed. A take records the share it ran with, so changing the default later changes no old take.

## Fences

- `liveLoop.mjs`: the 1 import and the 1 site, as documented.
- `liveResolve.mjs`: the import and the 3 sites, as documented.
- `particles.js` and `PERFORMANCE_VERSION`: untouched.

## Proof

**LIFECYCLE off is byte-identical.** Against da9f96fa, all 28 layout modes, SET off and on, with a new seed mid-run. Takes recorded with LIFECYCLE before this slice were compared too. 10,080 frames, 0 different.

**Live canvas.** The running app, software GL, through the real LIFECYCLE chip. These are marks drawn, from the app's own counter:

| stage                     | settled | held still | hand crosses | still again |
| ------------------------- | ------- | ---------- | ------------ | ----------- |
| grid, LIFECYCLE on        | 70      | 78         | 51           | 78          |
| murmuration, LIFECYCLE on | 120     | 135        | 120          | 124, rising |
| grid, LIFECYCLE off       | 85      | 85         | 85           | 85          |

No page errors, and the watchdog never tripped. Software GL ran well below real speed, so **timing and feel still need a look on real hardware**. Captures: `docs/captures-2756-stillness/`.

**Resolver**, on five layouts: 73 dealt, 57 standing at 8 s, 61 at 20 s, 64 at 40 s. Every standing mark is exactly where the layout puts it on every frame.

## Suites

- New: `vacancies` 8, `stillnessInput` 6, `lifecycleStillness` 9, `liveResolve.stillness` 10. Registered at their sorted positions.
- `liveResolve.season` is now 10. **Checks 3 and 5 are unchanged and still pass**, because they run with no stillness. Their full-strength versions are new checks 9 and 10: the cool half thins nothing, the swarm runs 135, 149, 120, 135, and the cap and locks hold. Check 8's line count moves from 9 to 10.
- `stillness` H2, the list of who uses the module, gains this slice's three files.
- 271 related suites pass, 0 fail. The rest of the manifest was not run, nor were the Playwright e2e specs.
- 30 deliberate breaks, all caught; the first run missed two, and checks were added.
- Lint 0 errors, the 11 baseline warnings. Format clean. Build green.
- Found and fixed on the way: the internal `vacant` tag left the stage on marks fading out at switch-on.

## Known and left alone

- The two TL7.2 findings (the `seasonParticles` sliver, `hype` at the cool trough) are untouched, as instructed.
- The Cast list's MARKS count still counts the slots held empty. That line is inside the fence.

## Choices for Matt

1. **Vacancy share:** one slot in five (20 %). It leaves room for both leans at full strength, 80 standing to 99 of 100. One in eight would take less off the stage, but stillness alone would then fill nearly all of it.
2. **Lean amounts:** regrow +50 %, density +12 %.
3. **Density window and ramp:** 8 s, then 30 s. (Regrow is ruled: 1 s, full by 3 s.)
4. **Wither reach:** 120 px either side of the hand's path.
5. **Does a mouse hover count as the hand?** Yes for now.
6. **Release after an action:** density 2 s, regrow 1 s. The filled slots then wither over 8 beats.
7. **The smallest layouts:** the first five marks always stand.
