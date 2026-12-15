# TL1.4 (#2735) — Governor cut 6: freeze vs relax

Before = TL1.3 `604cfe4` (cut 6 freezes). After = this branch (cut 6 relaxes over 2 beats to a 25% drift).
Rerun: `ONLY=swarm,fibonacci-kineme node docs/captures-2735-governor-relax/capture.mjs <before-dist> <after-dist> [<full-res-dir>]`

## What was captured
- Scenes: swarm, fibonacci-kineme (kinemeRate 2). `moth` (hover) is in the script but was NOT run.
- Per scene and build: 120 settle frames, cut 6 fired (`setSlowRender(true,'cut6')`), then 152 presented frames (CUT), then cut cleared and 90 frames (CLEAR).
- Files: `*--contact-sheet.png` (presented frames 0/30/60/90/120), `*--change-f000-f150-half.png` (|f150-f0| x4, half scale), `capture.json` (summary, per-present series, `cutRafs`, sha256 of full-res frames). Full-res frames live outside the repo (`/tmp/tl14-full`).

## Reading the numbers
- Series are per PRESENTED frame. A relaxed held tick presents nothing, so the after-build's 152 presents took 510 loop ticks (`presentsPerLoopTickInCut` 0.298, matching the 25% floor plus the ease). Use `changePerLoopTickInCut` for the loop-clock view.
- Swarm change per present: before 0.063 (frozen) -> after ~7.7 (about the live level, 7.6-8.4). Fibonacci-kineme: before 0.022 -> after ~0.55 (live 0.4-0.7).
- The metric is a coarse-grid change proxy, not a quality score.

## Caveats (honest)
- Software GL, headless Chromium, fixed 1/60 still clock, store beat 120 BPM. Wall-clock cost shed is NOT measured here; this rig shows motion behaviour, not GPU cost.
- The governor is disarmed in the harness; a store subscription re-asserts `slowRender:true, source:'cut6'` because the restore table would otherwise clear it. It stands in for a governor that never recovers.
- The first design (held ticks used the slowRender frame) flickered on static/clock-driven layouts (fibonacci ~5.0 pops, ~10x normal change; resolver probe ~86x). The capture caught it. Fix: a held tick resolves slowRender=false at dt 0 and is not presented, so the canvas keeps the last live frame. The numbers above are from the fixed build; no ~5.0 pops remain.
