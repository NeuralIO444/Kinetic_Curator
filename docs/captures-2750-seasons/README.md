# TL7.2 (#2750): one 20-minute set, at its phase points

`node docs/captures-2750-seasons/capture.mjs` (from the repo root, app deps installed).

**These are frames of the running app**, read back from its own WebGL renderer. The machine has no GPU, so Chromium ran it on **software GL**. It is the real renderer, not a check on real hardware.

`sheet.jpg`: marks on top, swarm below. Left is SET off, middle is the warm peak (phase 0.25), right is the cool trough (0.75).

| picture           | marks: pixels changed from off | swarm  |
| ----------------- | ------------------------------ | ------ |
| `off-control`     | 0.46 %                         | 0.03 % |
| `phase-0_25`      | 3.39 %                         | 25.2 % |
| `phase-0_5`       | 2.03 %                         | 1.7 %  |
| `phase-0_75`      | 18.4 %                         | 28.6 % |
| `phase-1`         | 0.27 %                         | 2.0 %  |

`off-control` is SET off photographed again on another page: that is the noise. A pixel counts when a channel moved more than 8 of 255. Swarm bodies take other paths once their number changes, so the swarm's figures include movement.

Each picture is a fresh page with the same scene, seed and frame count. The set is walked to its phase in one call and the loop carries on from there. `capture.json` has the season each stage reported. The script writes PNG; the stored pictures are JPEG copies.

`dial.png` is the SET dial in BUILD, pressed at 20. `dev-readout.png` is DEV → SEASON.
