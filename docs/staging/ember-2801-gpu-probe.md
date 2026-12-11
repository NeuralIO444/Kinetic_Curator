# #2801 — GPU flag interactions: solo fluid/culture stall + black canvas region

Investigation staging report (branch `ember/2801-gpu-probe`, off origin/main 5778f4a6 — the same
build the 2026-12-10 measurement ran). Findings from code + a mock-GL crossing count; one small
behaviour-preserving fix built (below). **No flag default was flipped.**

Source numbers: the real-GPU measurement on #2186 (comment 7612389378) — all-off 40.4 fps,
gpuFluid alone 8.9 fps (p95 600 ms), gpuCulture alone 8.1 fps (p95 800 ms), gpuSwarm alone
52.7 fps, all three on 56.7 fps (p95 17.6 ms, zero governor events). Pinned scene for all runs:
SWARM BOIDS / BONE DUST / seed d3bc97b4, DISH LIFE on, FERROFLUID on.

---

## 1. The solo stalls — the crossing inventory (measured, not guessed)

Each host was driven for 120 frames against a recording mock GL (fences signal immediately; the
counts are the cadence, which is what a crossing costs regardless of driver). Per frame, steady
state:

| Host (configuration)                       | Uploads                                                                  | Downloads                                                                                                                      | Churn                                                                                                                                                                        |
| ------------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Fluid, coupled** (Run B shape)           | 1× texImage2D **allocation** of the culture field, 96×54 R32F = 20,736 B | 1× readPixels of the kernel field as RGBA32F, 192×108×16 = **331,776 B** into a PBO; 1× getBufferSubData of the same 331,776 B | 1× createTexture + 1× deleteTexture (the culture texture, every frame); 1× bufferData re-spec of the 331,776 B PBO; 1× fenceSync + 1× flush                                  |
| **Fluid, uncoupled**                       | same, with a 1×1 texture (4 B)                                           | same 331,776 B readback cadence                                                                                                | same churn — the texture delete/recreate happens even with **no coupling at all**                                                                                            |
| **Culture, uncoupled** (hypothetical solo) | 1× texSubImage2D of the blocked grid, 5,184 B                            | 1× readPixels of the grid (R8UI) 5,184 B; 1× getBufferSubData 5,184 B                                                          | 1× fenceSync + 1× flush; no texture churn                                                                                                                                    |
| **Culture, coupled** (Run E shape)         | same 5,184 B                                                             | same 5,184 B                                                                                                                   | +1 draw pass per generation (births). **No fluid download**: births sample the fluid texture in shader space (`cultureSim.mjs` CULTURE_BIRTH_FS; `gpuCultureHost.mjs:88-91`) |
| **Swarm shadow** (Runs D/E)                | agent state upload per layer                                             | 1× synchronous read() of the agent state texture (RGBA32F, sized by agent count — ~4.6 KB at 264 agents)                       | sits out entirely on contact layers (`gpuSwarmHost.mjs:185-195`)                                                                                                             |

Code anchors: fluid host frame + readback queue `app/src/gl/gpuFluidHost.mjs:124-141`, poll/copy
`gpuFluidHost.mjs:96-113`, PBO acquire (bufferData on every acquire, recycled or not)
`gpuFluidHost.mjs:85-91`; readPixels `app/src/gl/fluidSim.mjs:234`; culture host
`app/src/gl/gpuCultureHost.mjs:85-99`; grids: kernel 192×108 (`engine/dishFluid.mjs:71-72`),
culture/stage 96×54 (`engine/dishLifeStage.mjs:43-44`); the fluid steps ~1 grid step per frame
at full rate (480 stamp-steps/s ÷ divisor 8, `engine/dishFluid.mjs:110-120`), so the readback
cadence is ~per-frame, not occasional.

### Run B (gpuFluid alone) — mechanism found

Two per-frame taxes on the **renderer's own shared GL context**, either of which the all-off
baseline never pays:

1. **A full texture delete + re-allocation + upload of the culture coupling field on every
   frame** — pre-fix `fluidSim.mjs:172-181`: `setCulture()` deleted the culture texture and
   re-created it via texImage2D on _every_ call, and `gpuFluidHost.frame()` calls it
   unconditionally every frame (`gpuFluidHost.mjs:124-131`) — including frames where the field
   had not changed, and frames with no coupling at all (a fresh 1×1 texture per frame). Texture
   re-allocation is a driver-level event (new backing store), not a data upload.
2. **A ~330 KB readPixels out of a live render target every stepped frame**, plus fence + flush,
   plus a matching 330 KB CPU copy when the fence lands. The readback is asynchronous by design
   (PBO + fence, 1–2 frames late — the right pattern), but on a tile-based GPU (Apple Silicon
   through ANGLE/Metal) a per-frame readPixels out of any render target forces tile flushes on
   the shared context and serializes the scene render behind the sim.

Run B also pays the **CPU culture in full** (the resolver still owns the culture; only its
published field is uploaded — `liveLoop.mjs:1055`), so the GPU fluid's crossings are pure addition
over a baseline that already runs both JS kernels with zero GL crossings.

Neither tax explains p95 600 ms alone. The amplifier is in the measurement itself: B shed SHINE
×12 and restaged to SKELETON. Once frames run slow, the governor sheds and restages (the #2536
ladder, `state/restageLadder.mjs`), a restage changes the resolved population, and population
changes rebake the atlas (`liveLoop.mjs:1853`) — slow frames → shed → rebuild cost → slower
frames. The crossings are the trigger; the governor loop is how a per-frame tax becomes a
collapse. That is also why the tail (max 2,217 ms) is orders past any single crossing's cost.

### Run C (gpuCulture alone) — the premise fails on the code; the host never runs

The GPU culture is gated in `liveLoop.mjs:1077-1078`:

```js
const fluidTexNow = gpuFluidHost && dishFluidCells ? gpuFluidHost.fluidTexture() : null;
if (dishLifeStamp && window.__KC_GPU_CULTURE && (!dishFluidStamp || fluidTexNow)) { … }
```

In the pinned scene FERROFLUID is on, so `dishFluidStamp` is non-null every frame; with gpuFluid
off there is no GPU fluid host, so `fluidTexNow` is null and the gate is **closed for the entire
run** — the culture host is never created, and the JS culture runs exactly as in the all-off
baseline. (By design: the GPU culture's births need the GPU fluid's texture; with a CPU fluid
there is nothing to couple to, so the host stands down.) The culture host's own crossings, where
it does run, are ~5 KB per frame each way — two orders of magnitude below the fluid's.

**Conclusion for C: the 8.1 fps cannot be a culture-host crossing — there is no culture-host
crossing in that configuration.** What the evidence supports instead: the same governor
feedback loop as B, entered from the window's own transient — each run's 120 s window opened on
a fresh page load's _random_ scene (Run C's was the heaviest of the five: grid / V01D / 364
nodes), the pinned scene was recalled seconds in, and C still shed SHINE ×8 and restaged. A
re-measure of the culture flag should use a scene with FERROFLUID **off** (the only shape where
the gate opens without the GPU fluid) and a window that starts after the scene settles, before
any conclusion about gpuCulture is drawn.

### Run E (all three) — why the fastest run does not contradict the above

Every fluid crossing still happens in E. What E adds is: the culture's births read the fluid
texture in shader space (no new crossing), the swarm shadow's readback is agent-count-sized
(and in a dish scene the shadow sits out contact layers entirely), and — decisively — **the
governor never shed**: zero events, no restage, no rebake spiral. E proves the crossings alone
do not force a collapse; B shows they can trigger one when the loop is near the edge. One
sitting, one window per configuration, is not a gate pass for E either — the window method
(fresh-load transients inside every window) cuts both ways.

### The fix built on this branch (small, strictly behaviour-preserving)

`fluidSim.mjs` `setCulture()` now keeps the culture texture: at unchanged dimensions the new
level uploads **in place** (texSubImage2D); the texture is re-created only when the dimensions
change or the coupling switches off (and repeated off calls are silent). The texture's contents
after every call are byte-identical to the old shape's — the step shader samples the same field;
nothing published, recorded, or rendered changes. Proof:

- New suite `app/src/gl/fluidSimCultureCache.selfcheck.mjs` (registered in
  `app/selfcheck.manifest`): mock-GL counts show zero delete/create/texImage2D across 60
  same-dimension calls (was: one of each per call), and the texture ends holding the last level
  byte-for-byte. **Fails on the pre-fix code, passes on the fix.**
- `app/src/gl/parity/fluidSim.selfcheck.mjs` — the real-GL parity suite (GPU kernel vs the JS
  reference, with the culture coupling exercised) — passes on the fix.
- Neighbours green: gpuFluidHost (5 groups), gpuCultureHost, cultureFluidHost (5 groups),
  simBackends (6 groups); lint clean on both touched files; build green.

Named but **not** built (same family, follow-up micro-fix, either host): `acquirePbo` re-specs
the PBO storage with bufferData on every acquire, recycled buffers included
(`gpuFluidHost.mjs:85-91`, mirrored in `gpuCultureHost.mjs`). Skipping the re-spec for a
right-sized recycled buffer is the same class of plumbing fix; it was left out to keep this
slice to the one proven crossing.

If a deeper fix is wanted for tax (2), it belongs in the fluid host's readback cadence (e.g.
publish every second stepped frame — a _behaviour_ change to the field's freshness, so it needs
Matt's ruling, and `liveLoop.mjs`/`gpuFluidHost.mjs` scheduling is not this slice's to rewrite).

---

## 2. The black region — does not reproduce from the render code path

Claim checked: can a shed/restage leave part of the presented frame unpainted (accumulation
buffer sizing, presented-grid geometry, viewport/scissor after a tier change)?

**No path found — the present chain is coverage-complete by construction:**

- `present()` (`renderer.mjs:3119-3148`) binds the default framebuffer, sets the viewport to the
  **full canvas**, and draws a fullscreen quad sampling the composited target; the resolve
  shader maps the full UV square (`resolveFs.mjs`: `suv` spans v_cuv ∈ [0,1]², no crop/scale
  term). `presentUpscaled()` (`renderer.mjs:3260-3275`) is the same shape one pass earlier.
- Every internal pass sets its viewport from its **destination target's own** w/h (renderer.mjs
  passim: 1290, 1603, 1871, 2349, 2744, …) — there is no stale-size viewport to clip a region.
- On any size change (renderScale step, DPR move), `ensureTargets()` (`renderer.mjs:3066-3091`)
  frees and re-allocates **all** targets at the new size _before_ the next render, and resizes
  the canvas backing store in the same step. A smaller renderScale target is stretched over the
  full canvas by the present quad — lower resolution, never partial coverage.
- A restage changes _what_ is drawn (node counts, tiers — `state/restageLadder.mjs`), never the
  coverage geometry. The ACCUM pair resizes with the same logical dimensions
  (`renderer.mjs:3087-3089`).

**What the screenshots most plausibly caught:** the live canvas runs with
`preserveDrawingBuffer: false` (`renderer.mjs:1126`). An OS/page screenshot taken after the
browser has composited (and cleared) the drawing buffer can capture the canvas black or
partially black — and the odds rise exactly where it was seen: the two slow windows (8–9 fps,
sparse frames) plus the all-on window's end-of-run moment. It is a capture artifact of the
sitting, **not something a performer sees in live play** — the composited frame the viewer gets
is the fullscreen present above. Note the pattern fits: Run C's black region cannot have _any_
flag-driven cause (its flag was a no-op, §1), which independently points at the capture method
rather than the renderer.

To close this definitively, a re-measure should take its screenshots through the app's own
presented-frame readback (`renderer.mjs` `readPresented()` / `window.__kcPresentedGrid`, which
resolve through a persistent FBO and never touch the default framebuffer) instead of page
screenshots.

---

## 3. Recommended default-flip shape (Matt's call)

1. **gpuSwarm: safe to flip alone.** In dish scenes the shadow sits out contact layers (near
   zero cost); where it runs, its readback is ~5 KB. Run D beat the baseline in the sitting.
   Caveat: the measurement flipped the _shadow_ flag (`__KC_GPU_SWARM`). The _takeover_
   (`gpuSwarmLive` / `swarmGpu` marker, `liveLoop.mjs:1205`) is a different switch and remains
   unmeasured — do not flip it on this evidence.
2. **gpuFluid / gpuCulture: never individually.** Fluid alone carries the readback tax (§1);
   culture alone is a no-op in ferrofluid scenes and unmeasured where its gate opens.
3. **All three together: promising, not yet proven.** Land the setCulture fix, then re-run the
   measurement with settled windows and presented-frame screenshots; if E's shape repeats
   (fastest, zero governor events), flip all three as **one** switch.

## What was NOT done

- No flag default flipped; no `liveLoop.mjs` / `liveResolve.mjs` / `particles.js` edits (read
  only — one-writer files). The PBO re-spec micro-fix and any readback-cadence change are
  named above, not built.
