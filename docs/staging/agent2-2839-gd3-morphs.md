# agent2/2839-gd3-morphs — GARDEN GD3: layout morphs (#2839)

**Grant.** Matt, 2026-12-20: the GD1–GD3 resolver hooks are granted per slice; merge if clean. Stacked on GD2 (#2838). GD2's `gardenLaw: frameGarden` already reaches `applyGarden`, so this slice adds no `liveResolve` lines.

**Rulings.**

- Spec, 2026-12-11:
  - **G10:** a morph moves the whole stage, heroes included.
  - **G11:** type morphs fully.
  - **G12:** every phrase ends home: out on the downbeat, hold, back. At most one morph per 4 phrases.
  - **G7:** DAVIS deals it.
- Matt, 2026-12-21: one garden law per family, so this is `garden: 3`; a GD2 take replays without morphs.

**Change.**

- **New `engine/gardenMorph.mjs` (pure)**
  - **`morphPhraseIn(seed, block)`:** DAVIS's deal per block of 4 phrases. A seeded draw on the `garden` channel decides whether the block morphs, and in which phrase. It never picks the stage's first phrase, which is its fade-in.
  - **`layoutTargets`:** grid, circle, spiral and scatter around the stage centre, inside a margin.
  - **`fitTrip`:** the stage's most populous Canon style lends its morph record (layout, 4 out / 4 hold / 4 back), fitted to the motion law's GARDEN cap.
    - When the farthest trip (bounded by the stage diagonal, so the timing never jitters as marks oscillate) would outrun the cap, the out and back legs lengthen and the hold gives way.
    - If even the phrase is too short, the trip shortens. It never snaps.
  - **`morphEnvelope`:** out from the downbeat, hold, back, and home `MORPH_HOME_MARGIN_BEATS` (1) before the phrase ends, so the poem reads again by the next phrase.
  - **`applyMorph`:** moves every mark (heroes and type at full) toward its target, on a stable key-ordered assignment, carrying the oscillating and following stage. It returns the same array outside a morph phrase.
- **`engine/gardenOscillate.mjs`:** `applyGarden` runs `applyMorph` last under `gardenLaw ≥ 3`.
- **`engine/garden.js`:** `GARDEN_LAW_VERSION 3`, `LIVE_GARDEN_LAW 3`. GD1 and GD2 takes still replay under their laws.

**What you will see.**

- Now and then, at most once every 4 phrases and in about half of those blocks, the whole stage gathers on a downbeat into the dominant style's layout: swiss, bauhaus, techno and pixel make a grid; japanese and organic a circle; engraved and op a spiral; grunge, memphis and marks a scatter.
- It holds, then flows home a beat before the phrase ends. The poem's letters go too, and come back.

**Proof.** `engine/gardenMorph.selfcheck.mjs` (7 checks):

- A: the deal (at most one per 4 phrases, never the first, seeded).
- B: layouts.
- C: the envelope (continuous, home before the phrase ends).
- D: the GARDEN speed cap over 11 styles × 3 distances × 3 tempos.
- E: the stage. The whole stage moves, the same array outside, no snap (≤ the cap per step), assignment by key.
- F: law 2 never morphs; law 3 does.
- G: through the resolver.

`engine/garden.selfcheck` F pins law 3. GD1's and GD2's selfchecks pass unchanged. Locally, 191 / 191 related suites pass. Lint and prettier are clean.

**Choices for Matt.**

1. **`MORPH_CHANCE` 0.5:** half of the 4-phrase blocks morph.
2. **The layout's size:** 0.38 of the stage's shorter side (radius), and a grid over 76 % of it.
3. **The dominant style lends the morph** (the most marks; ties go by Canon order).
4. **Home a beat early** (`MORPH_HOME_MARGIN_BEATS` 1).

**Next.** GD4 (#2840): the QUEEN's auto-taps, prepared on `agent2/2840-gd4-queen-taps`, wired as `garden: 4`.
