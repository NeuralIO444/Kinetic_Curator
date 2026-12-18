# OV2 (#2771) — the arming Look: Neo-Brutalism, before / after

Review captures for the NEO BRUTALISM Look — the first shipped Look to carry
`overlapMode: 'overprint'` (the multiply content draw OV1, #2770, built). One build of this
branch serves all three frames; OV2 only arms a Look, so before/after is the same instrument
with the one param off vs on. Reproduce with `capture.mjs` (see its header); the numbers and
store readbacks behind every frame are in `capture.json`.

**The frames** (presented frames read through the app's own presented-frame path —
`window.__kcPresentedGrid`, one cell per pixel, never a canvas scrape — headless Chromium,
software GL, stage 1000×700):

- `neo-brutalism--before-alpha--half.png` — the trend experiment's final Neo-Brutalism build
  (docs/research/trend-experiment-2408/recipes.txt §07, seed 240827) booted through the app's
  recipe door, exactly as recorded: marks alpha-composite. Crossings read washed and pink.
- `neo-brutalism--after-overprint--half.png` — a fresh boot of the same recipe with
  `setLayoutParam('overlapMode', 'overprint')` applied through the store — the very key the
  Look's params carry. Same seed, same deal, same fixed-step still: every crossing darkens to
  the product (red over navy reads deep burgundy, black prints full). Mean per-channel delta
  before→after **19.4**, against a drift control of **6.59** (the same BEFORE frame grabbed
  after 6 vs 45 still frames — the deal's own motion across that span, no mode change).
- `neo-brutalism--look--half.png` — the shipped Look itself: NEO BRUTALISM's params and
  composition id set through the store's direct setters, TRANSIT paired as it ships, the
  proof boot's cast untouched (a preset is layout-only by the instrument's law, #284/#555).
  Readback: composition `neo-brutalism`, palette `transit`, overlapMode `overprint`,
  mode `grid`, count 150, cast 47. Why not the menu chip: picking a Look rides the voice-MIX
  morph, which does not commit inside a headless capture's budget (the TL1.2 captures hit the
  same wall) — the setters land the morph's exact end state. `capture.mjs` tells this story
  in its partLook comment.
- `neo-brutalism--contact-sheet.png` — the three frames at quarter scale, rows in the order
  above.

**Stills are short** (6 fixed-step frames for before/after, 2 for the Look — per-frame counts
in `capture.json`): the overprint draw costs one scratch render + one fullscreen composite
per mark per frame (OV1), and in software GL one frame of this 150-mark build takes the
better part of a minute in this sandbox. The deal is a grid poster, formed from the first
frame, and before/after run the identical still, so the comparison is controlled; the drift
control above bounds what the short still leaves out. On a real GPU the same draw is the
ordinary per-mark cost OV1 measured.

**What these frames are not:** not the trend proof itself — the reference is
`docs/research/trend-experiment-2408/proofs/07-neo-brutalism.png` (flat red/navy/black/pink
geometry on paper, multiply-dark crossings); the AFTER and LOOK frames are that build and
that Look running in the instrument, at software-GL quality, grain and all. Full-resolution
frames live outside the repo at `/home/hatch/workspace/ov2-captures-full` (sha256 of each in
`capture.json`).

Zero page errors on all three frames.
