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
| `shaderTools.ts` | Shader helpers (slice 3): the shader **registry** (each shader's source, which program holds it — the capture reads this, so a draw snapshot, an error and a warning name the same shader), explained compile/link failures, warnings, and opt-in live reload. |
| `shaderDiagnostics.ts` | Pure: a driver info log (ANGLE, Mesa, generic) → a plain-language error naming the shader and the failing line, raw log attached. Link logs rarely carry lines, so the explainer finds every interface name the log mentions in the attached shaders and names those declarations. |
| `shaderLint.ts` | Pure: static warnings read from the source — see below. |
| `index.ts` | `createInspector` / `createNoopInspector` and the frame bracket API. |

Frame capture use:

```ts
inspector.requestCapture();            // records the NEXT full frame
// …after that frame ends:
const frame = inspector.lastCapture(); // { calls, summary, truncated }
download(captureToJson(frame));        // the full stream as JSON
```

Shader helpers use (slice 3):

```ts
const inspector = createInspector(gl, { liveReload: true }); // liveReload: dev-only, default false

inspector.shaderErrors();   // explained failures: { kind, shader, line, lineText, message, rawLog, related }
inspector.shaderWarnings(); // static warnings:    { rule, shader, line, lineText, message }
inspector.nameShader(fs, 'bloom.fs');   // or `#define SHADER_NAME bloom.fs` / `// @name bloom.fs` in the source
inspector.reloadShader('bloom.fs', editedSource); // → { ok, relinked, reason, error, notes }
```

- **Errors**: on by default. `shaders: { checks: 'eager' }` (default) asks
  COMPILE_STATUS / LINK_STATUS right after each compile / link — a sync
  point that defeats `KHR_parallel_shader_compile`, fine for dev.
  `'passive'` asks nothing and explains a failure when the host asks for the
  status and gets false. Each failure is `console.error`ed with the raw log
  (`logErrors: false` mutes it) and handed to `onError`. The host's own
  queries answer exactly as before; nothing is thrown.
- **Warnings** (each pinned by a selfcheck case that fires and one that stays silent):
  `highp-unneeded` (a fragment shader sets `precision highp float` with no
  gl_FragCoord, no texel addressing and no literal ≥ 2048 — mediump would
  likely do), `sample-in-loop` (a sample inside a loop, with its per-pixel count
  when the bounds are constants), `sample-in-branch` (an implicit-derivative
  sample inside a branch whose condition can differ per pixel; textureLod /
  textureGrad / texelFetch and uniform-only conditions are exempt),
  `unused-uniform` (declared, never used — compiled away, so its location is null).
- **Live reload** is all-or-nothing. The new source is compiled and linked in
  scratch objects first; only if both succeed is the live shader re-sourced and
  every program holding it re-linked. A broken edit reports its explained error
  and the running program keeps drawing. Re-linking invalidates every uniform
  location and zeroes every uniform (measured in Chromium), so with liveReload
  on the layer forwards the host's cached locations to the fresh ones and
  replays each uniform's last value. A host's *own* relink is left alone: its
  stale locations fail as they would without the inspector. Off (the default),
  the uniform setters are not even wrapped; the no-op inspector refuses.

## Demo

`npm install && npm run demo` — a raw WebGL2 textured cube with the
overlay live. Add 512×512 textures from the button and watch the census
and memory estimate move. The shader panel edits the cube's shaders live:
*Break it* shows an explained error (the cube keeps spinning), *Tint it red*
reloads a good edit, *Load a 9-tap blur* brings its loop warning.

`npm run demo:smoke` drives that page headless on a real WebGL2 context
(Chromium + SwiftShader, borrowed from `app/node_modules`): real driver
logs, a real relink, a real cached uniform location, real pixels.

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

## Capture rig: review stills at two widths (#2781)

One command loads a named scene and writes full-app stills at desktop (1440×900)
and phone (390×844) width, each proven byte-stable across two fresh runs:

```sh
cd tools/gl-inspector
npm run capture -- --scene cast-on     # → docs/captures-2606-cast-list/
npm run capture -- --scene cast-on --out some/dir --once
```

- **Scenes** live in `rig/scenes.mjs`: a recipe in the bench's pinned format
  (applied by the bench's own machinery, `bench/lib/scenePage.mjs`, with its
  determinism rules), a warm-up / frame count, the element to bring into view, and
  a condition that must hold at capture time. The format gained two optional
  fields for it: `assets` (the keep record's asset list) and `cast` (the CAST gate).
- **The stage is the presented frame**, read through the app's own presented-frame
  path (`__kcPresentedGrid` at one cell per pixel — pixel-exact, pinned in the
  selfcheck), never a canvas scrape. It is put back into the page as a 2D canvas
  cloned from the stage canvas, so the page's own layout, letterboxing and overlays
  frame it, and then the page is screenshotted.
- The app's **wall-clock readouts** (the master bar's frame-cost pill and fps
  meter) are blanked — they measure the capturing machine, not the scene; the
  capture's JSON lists them.
- **Honest failure**: a capture is refused, with a named code and nothing written,
  if the still doesn't finish, the scene didn't load exactly, its condition didn't
  hold, there is no presented frame (or a blank one, or one older than the still),
  the frame isn't the canvas's size, the screenshot fails, the page threw, or two
  runs differ by a single byte (both runs are left in a temp folder to compare).
- Next to each width's still: the stage alone (`--<width>-stage-WxH.png`) and a
  `--capture.json` with the recipe, build, cast counts and each file's hash.

## Roadmap (epic #2703)

1. **Foundation**: hook, stats, resources, overlay, demo.
2. **Frame capture**: one frame's command stream, active shaders, bound
   resources (Spector-style), exportable as JSON.
3. **Shader helpers**: compile/link errors with source context, optional
   live reload, static warnings (precision, heavy sampling, dead
   uniforms).
4. Targeted benchmarks for KC-1's main effects + visual regression
   snapshots against a pinned bench scene, with committed baselines.
5. KC-side scoped checks from the parked diagnostics brief (#2156):
   the `u_texel` binding classification and disjoint-timer handling in
   KC's own `gpuTimer.mjs`.
