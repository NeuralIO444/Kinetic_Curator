# Staging — ember/2801-pbo-respec-2: the CULTURE-phase hosts join the shared PBO pool

The follow-up named in the #2806 staging report (`docs/staging/ember-2801-pbo-respec.md`,
"Not done / follow-ups"): the same inline per-frame `bufferData` re-spec that #2806 took out
of the two GPU hosts still lived in the two CULTURE-phase hosts, `cultureFluidHost.mjs` and
`cultureLifeHost.mjs`. This slice moves both onto the shared `createPboPool` from #2806,
exactly as that slice did for `gpuFluidHost` / `gpuCultureHost`. Strictly
behaviour-preserving plumbing: no flag default touched, no one-writer file edited, no
readback-cadence change.

## The mechanism

Both hosts held the pre-#2806 shape verbatim: a private `freePbos` list and an `acquirePbo`
that popped a recycled buffer (or created one) and then unconditionally re-specified its
storage — `bindBuffer` + `bufferData(BYTES, STREAM_READ)` + unbind — on **every** acquire.
`BYTES` is fixed for the life of each host (the fluid mirror's kernel grid never resizes;
the culture mirror's stage grid is set at construction), so every recycled buffer was
already exactly the right size and the re-spec bought nothing: `readPixels` overwrites the
buffer before anything reads it back, and `poll()` binds before `getBufferSubData`.

Neither host's readback pattern differs from the pool's shape: one size per host for its
whole life, multiple same-size buffers in flight at once at most — which the pool already
handles (its group C pins two-in-flight). No forcing was needed.

## The fix

- `app/src/gl/cultureFluidHost.mjs` — free list + `acquirePbo` replaced by the pool
  (`acquirePbo = () => pbos.acquire(BYTES, gl.STREAM_READ)`); `poll()` releases to the pool;
  `dispose()` delegates buffer deletion to it (the pool's dispose deletes every buffer it
  created, free or still in flight — the same coverage the old hand-rolled dispose had).
- `app/src/gl/cultureLifeHost.mjs` — the identical swap.
- `app/src/gl/pboPool.mjs` — header comment now names all four hosts.
- `app/src/gl/pboPool.selfcheck.mjs` — extended with two host groups (below). No new suite,
  so no manifest line changes: `selfcheckManifest` passes untouched (11 checks).

The bytes read back, their sizes, the usage flag (`STREAM_READ`), and the fence/poll timing
are unchanged; the only GL traffic that disappears is the redundant bind/specify/unbind on a
right-sized recycle (the sim's `readInto` and each host's `poll` bind the buffer themselves
before use, so the skipped bind pair was never load-bearing).

## Proof — fail on the old shape, pass on the fix

The `pboPool` suite (now 8 groups) gains two end-to-end groups driving the hosts against the
suite's recording mock GL (fences always signalled, so each frame's readback is consumed and
its buffer recycled within the same frame call), fed by a real `createCultureWorld` stepped
at the world's own cadences:

- **Group G (culture fluid host):** 30 frame calls, each advancing the world's fluid by
  exactly one step (`CULTURE_FLUID_STEP_DIVISOR` world steps per call) = 30 readbacks served
  by **1 createBuffer + 1 bufferData**; dispose deletes that one buffer.
- **Group H (culture life host):** 30 frame calls, one world generation per call
  (`CULTURE_LIFE_STEP_DIVISOR` world steps) = 30 readbacks, the same 1 + 1 law.

Fail/pass demonstration (the two host files stashed back to the pre-fix tree, suite + pool
left in place):

- **Pre-fix:** the suite FAILS at group G —
  `AssertionError: culture fluid host: storage specified once, then reused — 30 !== 1`
  (one bufferData per frame, as built). A one-off probe driving both pre-fix hosts the same
  way measured the mirrored shape exactly on each: `createBuffer=1, bufferData=30`.
- **Fixed:** `pboPool.selfcheck: ok (8 groups)`.

## Verification on this branch

- `pboPool.selfcheck` — ok (8 groups)
- `cultureFluidHost.selfcheck` — OK (5 groups); `cultureLifeHost.selfcheck` — OK (5 groups)
- Neighbours untouched but re-run: `gpuFluidHost` OK (5 groups), `gpuCultureHost` ok,
  `simBackends` OK (6 groups), `selfcheckManifest` 11 checks passed
- `npm run lint` — 0 errors (11 warnings, all pre-existing, none in the touched files)
- `npm run format:check` — clean; `npm run build` — green

## Not done / follow-ups

- No readback-cadence change (a behaviour change to field freshness; needs Matt's ruling,
  per the #2801 probe report).
- With this slice, all four PBO-readback hosts are on the shared pool; the #2801 re-spec
  family is closed.

## Draft PR body

Title: `fix(gl): culture hosts' readback PBOs join the shared pool — specified once per size, not per frame (2801)`

The follow-up #2806 named, built: the two CULTURE-phase hosts (cultureFluidHost,
cultureLifeHost) still re-specified their readback PBO's storage with bufferData on every
acquire — a fresh allocation per readback per frame, even for recycled buffers that were
already the right size. Both now use the shared `createPboPool` from #2806, exactly as the
GPU hosts do. Readback bytes, sizes, usage flags, and fence/poll timing are identical; only
the redundant re-allocation is gone. Proof: the `pboPool` selfcheck gains two end-to-end
groups (a real culture world stepped at its own cadences) — 30 readbacks per host served by
1 bufferData after, 30 before (fails on the pre-fix hosts, passes on the fix). Both hosts'
existing suites, the manifest contract, lint, format, and build all green. References the
investigation issue (2801) in prose; that issue stays open for the re-measurement and the
default-flip decision.

No issue
