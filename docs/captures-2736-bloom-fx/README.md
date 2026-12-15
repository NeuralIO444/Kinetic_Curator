# TL2.1 (#2736) — bloom vs halo, over black

The issue's done-when: *over black, bloom keeps saturation where halo washes to pastel* (#2414's Hyperbloom gap),
with a readout: mean OKLCH C of the top-5% luminance pixels, halo vs bloom.

Rerun: `node docs/captures-2736-bloom-fx/capture.mjs <before-dist> <after-dist> [<full-res-dir>]`
Before = TL1.4 `91bb006` (no bloom exists). After = this branch.

## What was captured
The #2781 rig: factory boot, governor off, pinned recipe through the agent-UI bridge, fixed 1/60 still; every image is
the app's PRESENTED FRAME (headless Chromium, software GL). Palette `neon-brood` (the Hyperbloom recipe's palette),
seed 0x3aca6, world ground `#050505` (soaked to black, 150 frames). Two scenes: `swarm-neon` (300) and `fibonacci-neon` (160).
One FX layer, written straight to the store (there is no menu path to bloom until TL2.2, #2737):
`none`, `halo` (amount 0.8, radius 24, threshold 0.3), `bloom` (gate 0.08, intensity 1, radius 24, soften 0.35), `halo+bloom`.
The before build has only `none` and `halo`.

Files: `*--contact-sheet.png` (left to right: none, halo, bloom, halo+bloom), `*--bloom-minus-none-x4-half.png` and
`*--halo-minus-none-x4-half.png` (what each effect added, x4, half scale), `capture.json` (every number below, sha256 of every
full-res frame; the full-res frames themselves are outside the repo).

## The readout (mean OKLCH C, top 5% luminance, presented frame converted sRGB to linear to OKLab)

| scene | none | halo | bloom |
|---|---|---|---|
| swarm-neon | 0.1092 | 0.0336 (31%) | 0.0910 (83%) |
| fibonacci-neon | 0.0705 | 0.0360 (51%) | 0.0759 (108%) |

Halo costs the brightest pixels about half to two-thirds of their chroma; bloom keeps 83% on the swarm and slightly raises
it on the static scene. The swarm number is below the no-FX source, honestly: where two neon hues overlap, their light adds in
linear light toward a paler mix, and bloom does not (and by the ruling must not) limit that after the fact. The synthetic
suite (`src/fx/bloom.selfcheck.mjs`) reads the same measure on separated discs: source 0.1448, bloom 0.1586, halo 0.1438.
`halo+bloom` washes like halo (halo runs first and has already whitened what bloom then reads); order matters.

## Caveats (honest)
- Software GL, headless Chromium: this shows what bloom DOES, not what it costs on a GPU. The cost row is an estimate (staging report).
- The legacy path is not byte-identical across pages, and the rig cannot make it so: the swarm is chaotic and two page loads
  differ. `capture.json` `legacy` gives the evidence instead: no-FX and halo frames differ between the two builds by a mean absolute
  8-bit delta of 0.005-0.04, at or below the same-build page-to-page noise floor (0.03-0.07). The byte-level proof that the
  off path draws nothing and halo is unchanged lives in the selfcheck (intensity 0 returns the same GL target; halo pinned).
- Bloom at intensity 1 is subtle on a scene with little headroom; the strength is a taste value (Choices for Matt).
- My first capture used the factory light ground by mistake (the world ground had not soaked); the readouts there were
  meaningless (0.004) and were discarded. These are the corrected runs.
