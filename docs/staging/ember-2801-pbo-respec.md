# Staging — ember/2801-pbo-respec: PBO storage specified once per size, not per acquire

The follow-up micro-fix named (and deliberately not built) in the #2801 GPU probe report
(`docs/staging/ember-2801-gpu-probe.md`, §1): `acquirePbo` in both GPU hosts re-specified the
readback PBO's storage with `bufferData` on **every** acquire, recycled buffers included.
Same family as the `fluidSim.setCulture()` in-place upload that shipped from that probe —
strictly behaviour-preserving plumbing. No flag default touched; no one-writer file edited.

## The mechanism

Both hosts keep a small pool of PIXEL_PACK_BUFFERs for their async readbacks (PBO + fence,
polled 1–2 frames late). A completed readback's buffer returns to the free list and is handed
out again on the next stepped frame. The old acquire was:

```js
const acquirePbo = () => {
  const b = freePbos.pop() || gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, BYTES, gl.STREAM_READ); // ← every time
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  return b;
};
```

`BYTES` is fixed for the life of a host (the fluid kernel grid never resizes; the culture
host's grid is set at construction), so every recycled buffer was already exactly the right
size — the `bufferData` bought nothing and paid a fresh storage allocation per readback per
frame (331,776 B a frame on the fluid host at the pinned kernel size, per the probe's
crossing inventory). `bufferData` also orphans the old storage, so the re-spec was pure tax,
never load-bearing: `sim.readInto(pbo)` binds the PBO and `readPixels` overwrites it before
anything reads it back, and `poll()` binds before `getBufferSubData`.

## The fix

A tiny shared pool, `app/src/gl/pboPool.mjs` (`createPboPool(gl)`), now owns the free list for
both hosts. It records each live buffer's allocated size; `acquire(bytes, usage)` calls
`bufferData` only when the handed-out buffer's recorded size differs from the request — a
fresh buffer allocates once, a recycled right-sized buffer is reused exactly as it stands,
and a size change allocates exactly once more. `dispose()` deletes every buffer the pool
created (free or still in flight), matching the old hosts' dispose coverage.

- `app/src/gl/gpuFluidHost.mjs` — free list + `acquirePbo` replaced by the pool
  (`acquirePbo = () => pbos.acquire(BYTES, gl.STREAM_READ)`); `poll()` releases to the pool;
  `dispose()` delegates buffer deletion to it.
- `app/src/gl/gpuCultureHost.mjs` — the identical swap.
- `app/src/gl/pboPool.selfcheck.mjs` — new suite (below), registered in
  `app/selfcheck.manifest`; `app/scripts/selfcheckSystem.manifest.json` regenerated with
  `node scripts/writeSelfcheckManifest.mjs` (the `selfcheckManifest` contract suite passes,
  11 checks — the committed JSON is byte-identical to a fresh generation).

The bytes read back, their size, the usage flag (`STREAM_READ`), and the fence/poll timing
are unchanged; the only GL traffic that disappears is the redundant bind/specify/unbind on a
right-sized recycle (the sim's `readInto` and the host's `poll` bind the buffer themselves
before use, so the skipped bind pair was never load-bearing).

## Proof — fail on the old shape, pass on the fix

New suite `pboPool.selfcheck` (6 groups) drives the pool directly and both hosts end to end
against a recording mock GL whose fences always report signalled (so each frame's readback is
consumed and its buffer recycled within the same frame call):

- **Pool groups:** first acquire at a size = 1 createBuffer + 1 bufferData; 60 same-size
  recycle cycles add neither; a size change on the recycled buffer = exactly one more
  bufferData (and no new buffer); changing back = exactly one more; two in flight at once =
  two allocations, both then recycle free; dispose deletes every created buffer exactly once.
- **Host groups:** 30 stepping frames through each host = 30 readbacks served by
  **1 createBuffer + 1 bufferData**, and dispose deletes that one buffer.

Fail/pass demonstration (hosts stashed back to the pre-fix tree, suite + pool left in place):

- **Pre-fix:** the suite FAILS at the fluid-host group —
  `AssertionError: fluid host: storage specified once, then reused — 30 !== 1`
  (one bufferData per frame, as built). A one-off probe of the pre-fix culture host over the
  same 30 frames measured the mirrored shape exactly: `createBuffer=1, bufferData=30`.
- **Fixed:** `pboPool.selfcheck: ok (6 groups)`.

## Verification on this branch

- `pboPool.selfcheck` — ok (6 groups)
- `gpuFluidHost.selfcheck` — OK (5 groups); `gpuCultureHost.selfcheck` — ok
- Neighbours untouched but re-run: `cultureFluidHost` OK (5 groups), `cultureLifeHost` OK
  (5 groups), `simBackends` OK (6 groups), `selfcheckManifest` 11 checks passed
- `npm run lint` — 0 errors (11 warnings, all pre-existing, none in the touched files)
- `npm run format:check` — clean; `npm run build` — green

## Not done / follow-ups

- The same inline re-spec still lives in the two CULTURE-phase hosts
  (`cultureFluidHost.mjs`, `cultureLifeHost.mjs`) — the probe named only the two GPU hosts,
  so they are left for a follow-up slice rather than folded in here; the pool is ready for
  them when that slice comes.
- No readback-cadence change (that is a behaviour change to field freshness and needs
  Matt's ruling, per the probe report).

## Draft PR body

Title: `fix(gl): readback PBOs are specified once per size, not per frame (2801)`

The #2801 probe's named follow-up, built: both GPU hosts (fluid, culture) re-specified
their readback PBO's storage with bufferData on every acquire — a fresh allocation per
readback per frame, even for recycled buffers that were already the right size. A small
shared pool (`pboPool.mjs`) now specifies storage only when a buffer's size actually
changes. Readback bytes, sizes, and fence/poll timing are identical; only the redundant
re-allocation is gone. Proof: new `pboPool` selfcheck counts bufferData across pool cycles
and 30 end-to-end host frames — 30 per host before, 1 after (fails on the pre-fix hosts,
passes on the fix). Hosts' existing suites, lint, format, and build all green. References
the investigation issue (2801) in prose; that issue stays open for the re-measurement and
the default-flip decision.

No issue
