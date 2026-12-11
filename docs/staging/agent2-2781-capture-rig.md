# Staging — #2781 capture rig: BUILT, acceptance captures BLOCKED (two app-side reasons)

Branch `agent2/2781-capture-rig`, built off main `5778f4a`, rebased onto main `32aafba` (2026-12-11; #2802, #2804–#2806 in, the bake-wait fix #2803 still not). Refs #2781, #2606.
No app files change. Everything lives in `tools/gl-inspector/`.

**Status:** the rig is built, selfchecked and proven live at both widths. The acceptance captures are **not** committed, for two reasons, both app-side:

1. **The bake-wait fix is not on main.** "fix(gl): test stills wait for a pending atlas bake" is PR #2803 (`a5b3fdd`), still open. Per the brief, I built everything and stopped before the captures. For diagnosis only, I built #2803's head in a scratch worktree (removed since) and ran the rig against it with `--dist`. Nothing from that build is committed.
2. **The CAST scene is not byte-stable even on #2803's build.** The rig refuses it (`NOT_BYTE_STABLE`), correctly, as #2781 asks. I narrowed the cause to CAST's own presentation (below) and did not work around it.

## What the rig does

```sh
cd tools/gl-inspector && npm run capture -- --scene cast-on      # → docs/captures-2606-cast-list/
```

One command, one named scene, full-app stills at **desktop 1440×900 and phone 390×844** (the #2606 originals' sizes), each width captured **twice in fresh contexts** and required to match byte for byte. Files: `cast-on--desktop-1440x900.png`, `cast-on--phone-390x844.png`, the stage alone per width (`cast-on--<width>-stage-1000x700.png`), and `cast-on--capture.json` (recipe, build, cast counts, hashes, blanked readouts).

- **It reuses the bench's machinery, not a copy.** The bench's page/recipe/still steps moved into `bench/lib/scenePage.mjs`. `bench/run.mjs` now calls it; it isn't duplicated.
  - Re-proven live after the move: the bench's pinned scene loads exactly, two loads agree (Δ 0.01 / 1.42), the frame-0 hash `b2b3022b7efbaf47` is unchanged, and the picture matches the committed baseline grid **exactly (0 / 0)**.
  - The bench couldn't judge timings: the sandbox moved to a different CPU (Xeon 2.10 vs 2.30 GHz), so the environment key changed, and the bench correctly refuses to compare across machines.
- **The pinned format gained two optional fields:** `assets` (the keep record's asset list, applied by the same `shelf.load` write) and `cast` (the CAST gate via `build.cast`, in the forces phase, the same task as the still). The bench's own scene carries neither.
- **The stage is the presented frame, never a canvas scrape.** It's read through `window.__kcPresentedGrid` at one cell per pixel. The rig's selfcheck runs a copy of the app's grid sampler on random frames of several sizes, and the rebuild from the grid is pixel-exact.
  - The frame is then put **back into the page**: a 2D canvas cloned from the stage canvas, so it has the same attributes, classes, inline style, `object-fit: contain` letterboxing and transforms. It replaces the WebGL canvas, and then the page is screenshotted. The browser composes the frame with the DOM exactly as on screen; the phone layout, where the stage sits partly off-screen, comes out right.
- **Wall-clock readouts are blanked** (`visibility: hidden`; layout unmoved): the master bar's frame-cost pill and its fps meter, number and level bar. Two runs of the same capture showed they measure the machine, not the scene; masking only the number left 31 pixels of bar fill differing. The capture's JSON lists what was blanked.
- **Honest failure** (exit 1, a named code, nothing written). The codes:
  - `STILL_TIMEOUT`
  - `LOAD_MISMATCH` (any recipe field, including the asset list and `castOn`)
  - `EXPECT_FAILED` (cast-on: LEAD, HEROES and MARKS ≥ 1 in the panel's own rows, and ≥ 1 hero in the bridge readout)
  - `NO_PRESENTED_FRAME`
  - `NOT_ADVANCED` (frame older than the still)
  - `BLANK_FRAME`
  - `FRAME_SIZE_MISMATCH`
  - `FOCUS_MISSING`
  - `SCREENSHOT_FAILED`
  - `PAGE_ERROR`
  - `NOT_BYTE_STABLE` (both runs are left in a temp folder to compare, never in the output folder)

## CAST through the bridge — it works, but it needs a hero on stage

`act('build.cast', true)` flips `castOn` on a factory boot. But the factory scene has **no hero** (no construct, creature or beast tile), and `castForLayer` returns null without one (`engine/castLive.js:138`). So a bare CAST toggle reads 0 on every row, MARKS included, in both the bridge readout and the panel.

The `cast-on` scene therefore pins the factory scene explicitly (seed `2709429025`, fibonacci, 240, PRAYSTATION, its five assets) and adds **one house construct** (`user:cn-51f4920b`, SWISS) to the keep record's asset list. Then CAST is turned on through `build.cast`. Live, every run reads **LEAD 1 · HEROES 1 · TYPE 0 · CONSTRUCTS 1 · CREATURES 0 · BEASTS 0 · MARKS 156**. The construct choice is a **Choice for Matt**; any of the 66 would do.

## Why the CAST scene isn't byte-stable — measured, on #2803's build

Stage alone, full resolution, two fresh loads each:

| Scene | warm-up | stage pixels differing |
|---|---|---|
| CAST on (construct on stage) | 0 | 307,397 (max 188) |
| CAST off, construct on stage | 0 | 150,367 (max 145) |
| CAST off | 150 | 14,579 (max 38) |
| CAST off | 300 | **0** |
| **CAST on** | 300 | **66,134 (max 72)** |
| CAST on, with the construct but CAST off | 300 | **0** |

- Most of the early difference is the recall's crossfade landing at different points. A 300-frame warm-up (now in the scene) removes it: CAST off is pixel-identical.
- What remains is **CAST on only**: a faint sub-pixel difference on ring edges across the stage. It isn't the cast itself, which is identical in both runs (same hero, position and signature), and the BPM holds at 120.
- **Best lead, not proven:** CAST's phrase drivers, the QUEEN's recast (`curator/castRecastLive.js`) and TASTE's steps (`curator/castTasteLive.js`), keep their state across the still's clock restart. During the paused settle, the bar clock ticks on wall-paced paused frames, so they enter the still in a wall-dependent state, and the room/ease they drive shifts the marks slightly.
- **Recommendation (app-side, one small PR):** reset the recast and taste drivers when the musical clock restarts (`observeClock`'s `restarted`), the way the bus envelope already resets. Then the rig's `NOT_BYTE_STABLE` check tells us whether that was all.

## The rig's own preview (not committed, `--once`, #2803 build)

Both widths captured. Phone lands on ② CAST: **CAST ON · lead 1 · heroes 1 · constructs 1 · marks 156**, which is the owed #2606 content. Desktop shows the stage with the dealt construct at the centre and the same counts. Not committed: one run per width proves nothing about byte stability, and #2803 isn't on main.

Also seen: the Cast list shows "NOTHING ON STAGE — a plate with no cast is a room." while a cast with one hero is dealt. That looks like a stale hint in the panel (an app issue, not touched here).

## Verified

- **Package:** selfcheck capture 30 + bench 38 + shaders 73 + **rig 49** (new `selfcheck/rig.selfcheck.mjs`), all ok. Typecheck and build clean. Changed and new files are Prettier-clean under the app's config.
- **App:** lint 0 errors (11 pre-existing warnings), format:check clean, no app files in the diff.
- **Live:** about 20 headless loads across the CAST probes, the settle and determinism isolation, the two-width preview, and the bench re-proof.

## Could NOT verify

- The acceptance captures and their byte stability (reasons 1 and 2 above).
- Whether the CAST-driver lead is the whole story. It's a lead from reading the code plus the measured split, not a fix.
- Real-GPU captures. The rig runs SwiftShader headless here; the presented-frame path is the same on a GPU.
- Wall time: one capture is about 4–9 minutes per load at 390 frames on this 2-core sandbox, so a full two-width, two-run set is about 20–35 minutes.

## Merge notes

`bench/pinnedScene.mjs` is also changed on `agent2/2703-bench-magnets` (unpublished). Whichever lands second takes a small mechanical merge in `applyPinnedInPage`, `readPinnedInPage` and `verifyPinned`. Both add optional fields and neither removes any.
