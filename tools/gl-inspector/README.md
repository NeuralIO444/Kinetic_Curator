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
bridge (`window.__KC_UI__`) only: pause the stage, load a keep record through
the DAVIS shelf door (`shelf.load` → seed, zero offsets, layout, palette in one
write), switch DISH LIFE and FERROFLUID on. The readback checks every field, and
the recipe and the fixed-step still (`window.__kcStill`, 1/60 s from t = 0) run in
one task, so the measured frames are a function of the scene alone.

**Determinism proof**: every run does the recipe twice in fresh browser
contexts and requires the same scene state (all recipe fields + full
`layoutParams` + the frame-0 hash) and the same still (16×16 mean-colour grid
within 2 mean / 16 max /255; measured noise ≤ 0.6 / 6.4; controls: seed + 1 moves
it 7.7 / 122, FERROFLUID off 1.6 / 91). A run that fails this is not judged.

**What is timed**: the scene's presented-frame gaps during the fixed-step still
(the checklist probe's math), and the house effect measurer
(`app/src/gl/debug/measureCosts.mjs` — 41 FX / ACCUM / renderer / math shaders at
512² RGBA16F, worst-case params, readback-forced draws; fastest of 5 × 90-draw
batches). Tolerances: scene ±25% (and > 2 ms), effects ±30% (and > 0.5 ms/draw).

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
