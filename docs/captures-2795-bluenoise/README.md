# #2795 — blue-noise dither captures: Bayer vs STBN

All renders are the production resolve (SwiftShader software GL via the
parity harness). Regenerate with:

```
node docs/captures-2795-bluenoise/capture.mjs [ramp|ink|film|accum|all]
node docs/captures-2795-bluenoise/crop-gain.mjs
```

(One pair per process keeps the sandbox page's memory bounded. The INK
NEBULA doc deals only its own organic/dot asset set — the full-library
atlas does not fit the capture sandbox's page; the nebula never deals
the rest. Stills are 800×560 here for the same reason.)

## The pairs

| pair | what it is |
|---|---|
| `ramp-{bayer,stbn}.png` | 0→8% grey ramp over a dark ground, straight out of the resolve probe (`app/src/gl/parity/stbnProbe.html`) at frame 3 |
| `accum-leave-{bayer,stbn}.png` | ACCUM: 6 frames of INK NEBULA marks then 30 empty frames at the production fade 0.88 — the tail is the fade into black (640×448) |
| `ink-nebula-{bayer,stbn}.png` | the INK NEBULA composition as a still, scene default vs `dither: 'stbn'` |
| `film-{bayer,stbn}.png` | INK NEBULA under FILM: `film-stbn` is FILM's own STBN selection; `film-bayer` is the same FILM contract forced back to Bayer through the resolve-options seam — the cross-lane pair |

Crops: `*-crop.png` are honest 1:1 windows upscaled nearest-neighbour
(ramp: 64×64 at (104, 32), ×6; scenes: 96×96, ×5 — ink at (448, 80),
film at (192, 176), accum at (224, 16), each the darkest dim-gradient
window found by scan). `*-crop-x6.png` are the same windows with a ×6
gain applied before upscaling (`crop-gain.mjs`) — pattern evidence only;
at 4–20/255 the 1:1 crops are too dark to judge on a monitor.

## What the numbers say

Pairwise pixel differences (red channel) — the two dithers change only
the last bits: means identical, nothing moves by more than 2 LSB
(TPDF ±1 against Bayer's ±0.5):

| pair | mean R (bayer vs stbn) | pixels differing | max diff |
|---|---|---|---|
| ramp | 9.16 vs 9.16 | 39.8% (by 1: 39.2%, by 2: 0.5%) | 2 |
| ink-nebula | 46.94 vs 46.92 | 36.0% | 2 |
| film | 56.57 vs 56.57 | 41.7% | 2 |
| accum-leave | 5.50 vs 5.49 | 36.1% | 2 |

## What the eye says

- **Ramp, ×6 crop:** Bayer lays a regular dot lattice / cross-hatch
  across the gradient — the 4 px grid, visible as structure. STBN lays
  the same brightness as fine, structure-free grain.
- **ACCUM fade, ×6 crop:** in the flat blue ghost-sky, Bayer shows its
  checkerboard; STBN shows grain. In the magenta ghost body, Bayer's
  dot lattice vs STBN's organic noise.
- The full frames are indistinguishable at 1:1 — which is the point:
  same picture, same brightness, the pattern is what changed.
