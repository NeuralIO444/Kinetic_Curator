# gl-inspector

A modular debugging & optimization suite for WebGL websites — built for
KC-1's stage, designed to be reusable anywhere a WebGL context lives.

**Dev-only.** In production, don't create the inspector (or pass
`{ enabled: false }` / use `createNoopInspector()`), and gate the import
behind your build's dev flag so the package tree-shakes away entirely.

## Use

```ts
import { createInspector } from 'gl-inspector';

const inspector = createInspector(gl, { overlay: true }); // ` toggles the overlay

function frame() {
  inspector.beginFrame();
  renderer.render();            // your existing draw code, unchanged
  inspector.endFrame();
  requestAnimationFrame(frame);
}
```

## Modules

| Module | What it does |
|---|---|
| `hook.ts` | Instance-level context patching: draw-call / triangle / texture-bind counting + resource-tracker feeds. One boolean check per call; `dispose()` restores every original. |
| `stats.ts` | Rolling frame statistics (FPS, frame/CPU percentiles) + GPU time via `EXT_disjoint_timer_query_webgl2`. Disjoint results are discarded, never shown; unready queries are skipped, never waited on. |
| `resources.ts` | Live census of textures / buffers / programs with estimated GPU memory (estimates are labeled as estimates everywhere). |
| `overlay.ts` | Plain-DOM toggleable overlay rendering the stats + census at 4 Hz. |
| `capture.ts` | Frame capture (slice 2): arms on request, records the next frame's command stream with serialized args + per-draw state snapshots (active program and shader sources, bound textures/buffers, framebuffer, viewport). Plain JSON-safe data — `captureToJson()` exports it. Host phase markers (`inspector.markPhase(name)`) group the stream. |
| `index.ts` | `createInspector` / `createNoopInspector` and the frame bracket API. |

Frame capture use:

```ts
inspector.requestCapture();            // records the NEXT full frame
// …after that frame ends:
const frame = inspector.lastCapture(); // { calls, summary, truncated }
download(captureToJson(frame));        // the full stream as JSON
```

## Demo

`npm install && npm run demo` — a raw WebGL2 textured cube with the
overlay live. Add 512×512 textures from the button and watch the census
and memory estimate move.

## Bench: the pinned scene + baselines (slice 4)

One command replays the pinned bench scene in the real built app, times it,
snapshots it, times KC's main effect shaders, and diffs it all against the
saved baseline for this machine:

```sh
cd tools/gl-inspector
npm run bench                    # judge against bench/baselines/<env>.json
npm run bench -- --save-baseline # record (or re-record) this machine's baseline
npm run bench -- --gpu           # real GPU via ANGLE; refuses if still software
npm run bench -- --variants A,C  # checklist runs (A = no flags, C = ?gpuSwarmLive=1, …)
```

Needs `app/node_modules` (it borrows the app's Playwright + bundled Chromium).
It rebuilds `app/dist` first (~2 s; `--no-build` skips). Exit codes: `0` no
regression · `1` regression (slower, or the snapshot changed) · `2` no baseline
for this environment · `3` the scene did not load exactly or did not repeat ·
`4` harness error. Every run writes a full JSON report to `bench/out/`.

**The pinned scene** (`bench/pinnedScene.mjs`) is the stage-measurement target:
SWARM BOIDS, BONE DUST, seed `d3bc97b4`, 264 nodes, DISH LIFE on, FERROFLUID on,
Evolve off. There is no set-seed control, so the recipe drives the agent-UI
bridge (`window.__KC_UI__`) only, in two phases:

1. pause the stage and load a keep record through the DAVIS shelf door
   (`shelf.load` → seed, zero offsets, layout, palette in one write);
2. after a paused settle (5 s wall, `--settle-ms`) for the new atlas bake, switch
   DISH LIFE and FERROFLUID on and start the fixed-step still
   (`window.__kcStill`, 1/60 s from t = 0) in the same task.

The first 150 still frames are warm-up (the palette/mode change lands as a 2 s
MIX); the last 30 are timed and the frame after them is the snapshot. The
governor is held off with the `__KC_GOVERNOR_OFF` test hook — its sheds follow
wall-clock FPS, so the bench measures the scene's full cost instead. Why each
step exists (each one fixed a measured divergence) is in the module header.

**Determinism proof**: every run does the recipe twice in fresh browser
contexts and requires the same scene state (every recipe field, the full
`layoutParams`, the frame-0 hash) and the same picture: the presented frame
(`window.__kcPresentedGrid`, the loop's own readback at render size) as a 32×32
mean-colour grid, within 1 mean / 8 max /255. A run that fails this is not
judged. (The canvas screenshot is saved beside the baseline for eyes, not
judged: the canvas's on-page size moves with the panels around it.) `--override '{"seed":…}'` runs a control
(a perturbed recipe judged against the baseline: it must come out CHANGED).

**What is timed**: the scene's presented-frame gaps over the timed still frames
(the checklist probe's math), and the house effect measurer
(`app/src/gl/debug/measureCosts.mjs` — 41 FX / ACCUM / renderer / math shaders at
512² RGBA16F, worst-case params, readback-forced draws; fastest of 5 × 90-draw
batches). Effects are judged after dividing out the whole machine's drift (the median
cost ratio to the baseline, reported); an effect that still reads slower is
re-measured twice and keeps its fastest pass. Tolerances: scene p50 and mean ±25% (and > 2 ms; p95/max reported, not judged), effects ±30% (and > 0.5 ms/draw). A busy
machine (> 50% CPU before the bench starts) gets a warning, and
`--save-baseline` refuses there (`--allow-busy` overrides).

**Baselines are per environment** (GPU + OS/arch + CPU): a SwiftShader number is
never judged against a Metal one. The committed baseline is this repo's
SwiftShader sandbox; Matt's Mac Studio / iPad baselines come from running
`--gpu --save-baseline` there.

## Roadmap (epic #2703)

1. **Foundation**: hook, stats, resources, overlay, demo.
2. **Frame capture**: one frame's command stream, active shaders, bound
   resources (Spector-style), exportable as JSON.
3. Shader helpers: compile/link errors with source context, optional
   live reload, static warnings (precision, heavy sampling, dead
   uniforms).
4. Targeted benchmarks for KC-1's main effects + visual regression
   snapshots against a pinned bench scene, with committed baselines.
5. KC-side scoped checks from the parked diagnostics brief (#2156):
   the `u_texel` binding classification and disjoint-timer handling in
   KC's own `gpuTimer.mjs`.
