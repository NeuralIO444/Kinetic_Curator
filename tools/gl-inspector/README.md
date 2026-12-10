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
