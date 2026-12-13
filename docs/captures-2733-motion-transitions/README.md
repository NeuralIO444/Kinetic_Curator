# TL1.2 (#2733) review captures: motion law transitions, before (v0) and after (v1)

**What these are:** frames of the **running instrument**, the built app in headless Chromium with software GL. Each
image is the app's presented frame, read through its own presented-frame path (`window.__kcPresentedGrid` at one
cell per pixel), the same path the #2781 capture rig uses. They are not resolver renders and not canvas scrapes.

- **Before:** a build of `main` at the commit this branch sits on. That is TL1.1, so the live law is 0: today's
  instrument.
- **After:** this branch's build, with the live law at 1.

Both builds ran the same script (`capture.mjs`, in this folder) against the same pinned scene: fibonacci, praystation,
seed 2709429025, 160 marks, DISH LIFE / FERROFLUID / Evolve off, governor off, a 300-frame warm-up. Each case is one
fixed-step still (1/60 s per presented frame), so wall-clock speed in the sandbox can't change what is on stage. The
presses are the app's own bridge controls, fired inside the page at exact frame offsets.

**What they are not:** stills, not video, at software-GL quality. They show _what_ is presented on each frame, not how
smooth it feels at 60 fps on a real GPU. Judge the feel on your Mac.

## The three cases

Each `<case>--contact-sheet.png` shows every grabbed frame, left to right at quarter scale. The **top row is before
(v0)** and the **bottom row is after (v1)**. Each `<case>--<build>--mid-fNNN-half.png` is the mid-transition frame at
half scale.

| Case        | Setup                                                      | Frames grabbed (from the first press) | v0 (before)                                                             | v1 (after)                                                                                             |
| ----------- | ---------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `shuffle`   | BEAT 300, then NEW SEED                                    | 0 1 6 12 24 36 48 60                  | BEAT 300 writes MIX 0: the re-roll **cuts** on frame 1                  | MIX floors at 0.75 s: the re-roll **dissolves** (hero-first wave, mid at ~24) and lands                |
| `mix-floor` | BEAT 300, then MIRROR x                                    | 0 1 6 12 24 36 48 60                  | MIX 0: the mirror **cuts** in one step (it lands between grabs 1 and 6) | **dissolves** over the 0.75 s floor                                                                    |
| `squeeze`   | BEAT 120, MIX set to 0, then four NEW SEEDs 6 frames apart | 0 1 7 13 19 30 40 48 60               | **four cuts**: four different layouts flash by                          | one transition, squeezed and **floored at one beat** (0.5 s): it lands ~30 frames after the last press |

In the squeeze case MIX is set to 0 through `setPaletteMixSeconds`, the store setter the `SET_PALETTE_MIX` action
calls, because no on-screen control sets MIX directly. With BEAT alone the one-beat squeeze floor can never bind (the
staging report's finding 4), so this is the honest way to show it binding.

`capture.json` records, per case and build:

- the MIX and BPM the store held
- each press and the frame it fired on
- the grabbed frames
- the mean per-channel change between consecutive grabs (a cut shows as one large jump; a dissolve spreads the
  change over several grabs)
- the page error count
- the sha256 of every full-resolution frame, which are kept outside the repo to keep this folder small

A layout chip is deliberately **not** a probe. Chips ride the voice-MIX road, a fixed 2-second blend, so they dissolve
under either law and never meet the floor.
