# TL1.3 (#2734) review captures: speed and turn ceilings, before (v0) and after (v1)

**What these are:** frames of the **running instrument**, the built app in headless Chromium with software GL. Each
image is the app's presented frame, read through its own presented-frame path (`window.__kcPresentedGrid` at one
cell per pixel), the same machinery as the #2781 capture rig. They are not resolver renders and not canvas scrapes.

- **Before:** the TL1.2 build (`agent2/2733-motion-transitions`, `a2fa038`). The live law already floors the
  transitions there, but every speed and turn ceiling is still today's (v0).
- **After:** this branch. Same live law, now binding the v1 ceilings (0.6× today's).

**The only difference between the two builds is the ceilings.**

Each case gets a fresh page: the pinned recipe (seed 2709429025, praystation, DISH LIFE / FERROFLUID / Evolve off,
governor off), the scene's controls pushed to their fast end, a 120-frame settle, then one fixed-step still (1/60 s
per presented frame) grabbing frames 0–8 back to back, then 30 and 60. `capture.mjs` in this folder is the script.

## The three cases

| Case          | Scene                                                                                                                      | Ceiling it shows                             |
| ------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `swarm-fast`  | swarm boids, 400 marks, NOISE SPEED 3, GRAVITY 5, DAMPING 0.99, WIND 3                                                     | cloud speed 8 → 4.8                          |
| `moth-fast`   | moth·hype, the same controls, with the pointer hovering a fixed point on the stage (the attractor, as a performer's hover) | moth speed 1.65 → 0.99, turn 600 → 360 deg/s |
| `kineme-rate` | fibonacci, KINEME RATE 4                                                                                                   | the drawn kineme clock 4 → 2.4               |

The controls are the bridge's own (`build.noise-speed`, `build.gravity`, `build.damping`). WIND has no bridge control,
so it is set through `setLayoutParam`, the store setter the bus calls. KINEME RATE is set the same way.

**Images:**

- `<case>--contact-sheet.png`: every grabbed frame at quarter scale; top row before, bottom row after.
- `<case>--<build>--trail-f000-f008-half.png`: the **mean of the nine consecutive frames** (0–8) at half scale, so a
  mark's streak length reads as its speed. Shorter streaks after = slower marks.

`capture.json` records, per case and build:

- the layout params the store held
- the mean per-channel change between consecutive frames (a motion-energy proxy, 0–255) and its per-frame mean
- the after/before ratio
- the page error count
- the sha256 of every full-resolution frame (kept outside the repo to keep this folder small)

## Sandbox limits, plainly

- **Software GL, headless, stills.** These show _what_ is presented frame by frame, not the 60 fps feel on a real GPU.
  Judge the feel on your Mac.
- **The motion-energy ratio is a proxy, not a speed measurement.** Pixel change per frame also counts colour, alpha
  and wing animation that the ceilings don't govern, so it won't read exactly 0.6. The exact measurements are in
  `motionCeilings.selfcheck`, B1/B2, on the particle system's own velocities and rotations.
- **No pointer, no attractor, in an unattended page.** The moth case hovers the mouse at a fixed point because, without
  a pull, moths cruise below 0.99 and the ceiling has nothing to bind. Moving the pointer during the still is
  deliberately not done, so the case stays deterministic.
- **The GPU swarm, the CULTURE dish and the beast are not captured.** The first two are off by default (behind flags
  and gates), and a beast needs a dealt beast tile. Each one's cap is proven in `motionCeilings.selfcheck` E1–E3.
