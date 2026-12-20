# agent2/2895-draw-bands-live — WEAVE DO1: the stage paints in bands (#2895)

**Grant.** Matt, 2026-12-19 22:56 PT: DO1 may edit `gl/liveResolve.mjs` for the draw-law lines only, with merge if clean. Diff in that file, 6 lines:

- the `drawBands` import;
- the factory's `drawLaw = LIVE_DRAW_LAW` argument, with its known-law check;
- `frameDrawLaw` from `input.drawLaw`;
- `drawLaw: frameDrawLaw` on the `buildPlacements` call.

**The law** (spec `docs/design/weave-spec.md` §2–3). Under `drawLaw: 1`, `engine/buildPlacements.js`:

- skips the global small-first sort and glass sort;
- puts each mirror copy right after its original (`interleaveMirror`; heroes never copy);
- ends with one band pass, FLOOR → MARKS → TYPE → HEROES → LEAD (`splitBands`). MARKS alone takes the small-first sort (on the placed scale) and the glass sort; both are stable, so copies stay beside their originals.

The lead is the lead figure (`castLead`), a leading poem's stamps, or a plate's items. The poem leads when the cast's lead slot holds the type hero.

**Live.** `LIVE_DRAW_LAW` 0 → 1. Recorder and retro capture stamp `drawLaw: 1`. `verifyPerformance` builds its resolver under the take's stamp (absent = 0), and playback names the take's law on every frame (`input.drawLaw`), as motionLaw does.

**Proof.**

- `engine/drawLawPlacements.selfcheck.mjs` (10 checks): absent/0 byte-identical across 96 scenes (mirror off/x/xy × overlap × glass × poem none/full/whisper/plate × cast); law 1 a deterministic permutation; band order across the matrix; D1, D2, D3, D4 and D5 each pinned, each also showing today's defect under law 0; plate last; pure-marks scenes identical under both laws. With the law disabled, the suite fails.
- `gl/drawLawLive.selfcheck.mjs` (4 checks): live default = law 1; unknown law refused; a mirrored scene differs under the two laws while a plain one doesn't; `input.drawLaw` wins; a law-1 take verifies, a law-0 take verifies on this build, and a law-1 take with its stamp stripped fails verify.
- Re-pins of the old default: `drawBands.selfcheck` (live law 1), `takeManifest` and its selfcheck (law-0 baseline), and `stateWave` B1, which now runs its BEFORE hashes under `drawLaw: 0`. Those hashes guard the wave and were taken in today's order, so they are unchanged.
- Generated: `take.manifest.json`, `selfcheckSystem.manifest.json`.
- 164 related node suites pass locally (the failures before the re-pins were the four above). Lint has 0 errors; the 11 warnings are in files this PR doesn't touch.

**Not in this slice.** DO2: the organism path's mirror and sort in `liveResolve.mjs:1056/:1062`, which needs its own grant. DO3: FLOOR tagging.

**Choices for Matt.** None. Order changes only where a scene mirrors, casts heroes, arms a poem or plate, or turns OVERLAP off or glass on together with one of those.
