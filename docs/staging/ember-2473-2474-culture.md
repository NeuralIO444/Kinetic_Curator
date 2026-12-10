# Staging — ember/2473-2474-culture (base: origin/main ecb0cdba)

Two CULTURE remainders, in dependency order. One built, one stopped for rulings.

## #2473 — the Strandbeest's trail in the dish: BUILT (commit 1)

**What changed, plainly:** a Strandbeest walking in the culture dish now signs its
path. Each time one of its two cranks completes a turn, it sets down a stamp at its
stance foot carrying its family's signature curve — the foot's closed sweep, which
is a pure function of the linkage genes, so beasts with the same genes leave the
identical curve (a stranger's differs, and there is a hash that says so). Stamps
fade over about eight seconds and never number more than six per beast. The trail
is world state behind the `cultureDish` gate: it is aged on the citizen's clock
and folded into the citizens hash, so a replay reproduces it to the bit. Nothing
new is drawn on the stage — the dish has no render path yet; the trail is the data
a renderer would draw, and the citizens' debug SVG draws it for QA's eyes.

One mechanism, two frames: the stage beast's trace (#1868 S5b) already stamps the
same signature by the same law (one stamp per crank turn, at the stance foot, the
same count/fade/ramp/alpha numbers — this module reads them off BEAST_TRACE
instead of copying them). The teamLab "trails that draw" pointer (2720) is the
stage-side kin; the shared mechanism is the signature + the stamp law.

Design choices, all build-time defaults in the phasing doc's sense (tunable in
iteration, none of them Matt-ruled numbers): stamps per bank per completed crank
turn; stamp position = the mean of that bank's planted feet (its living feet if
none are planted; no stamp if the bank has no living foot, though the turn still
counts); expiry when a stamp's ink falls under the stage trace's own 0.004 cutoff.

**Files:** new `app/src/engine/cultureBeastTrail.mjs` (+ its selfcheck, 5 checks);
`app/src/engine/cultureCitizens.mjs` (the trail is born with the crank at enrol,
stepped right after the beast's muscle, folded into the citizens hash inside the
linkage-only block, and read through the citizen layout + debug SVG);
`app/src/engine/cultureBeast.selfcheck.mjs` (loud re-pins, below); the suite is
registered in `app/selfcheck.manifest` after cultureBeast, and
`app/scripts/selfcheckSystem.manifest.json` was regenerated.

**Re-pins (loud, in-file):** the TAKE sheet is the one cast carrying a
strandbeest, so its four citizens-hash pins moved (the trail is new citizens life
state, folded in like the crank was in slice C). The cast sheet and the 5B roster
carry no beast — their citizens pins still reproduce Phase 6B's to the bit, and
every swarm, gait and room world-hash pin stands untouched (asserted by the same
suite run).

**Parity:** swimmers are untouched to the bit — a citizen without a linkage gets
no `trail` field, and its citizens-hash bytes are exactly slice B's (the unmoved
pins above are the proof). Gate-off stage behaviour is unchanged: everything new
lives in the culture engine, reachable only through the citizens table.

## #2474 — one-dish remainder: STOPPED for rulings (commit 2, this report only)

Premise check against current main; no code written. All three items need a
design decision that is Matt's, so per the standing rule they are reported, not
invented:

1. **MATH as forces/tone in the dish — no design exists to build.** MATH layers
   today only fold as post-pass tone over the finished picture. Nothing connects
   a MATH layer to the marks below it (no dishMath seam beside dishGround /
   dishWeather / dishRift), and no ruling or spec says what a MATH layer should
   *do* to the layers below: which of the 12 tone ops act, and as what — a force
   (marks pushed), a tone the marks obey (marks retinted by the op above), or
   both, per op or one law for all?
2. **The rift — slice 1 already shipped; the remainder is undefined.** The tear
   shearing the marks below it landed 2026-11-05 (PR #1991), before this
   remainder was filed. Matt's defining sentence for the rift is "marks shift
   **or split** near it" — the shift is slice 1; the split was never sliced or
   specced. Is the remainder the split, and what does a split mark do (divide in
   two at the band? part along it?)?
3. **Further FX as weather — the next effect is named, its response is not.**
   Haze is the only weather module (slice 1, 2026-10-20). The umbrella's own
   text names grain next ("grain, haze, tear: fields the marks can feel"), but
   what grain-weather does to a mark — jitter, thinning, something else — is
   unruled, as is whether grain is even the wanted next one.

The questions are in the builder's handoff to Ember for Matt, one at a time.

## Verification (this branch, sandbox)

- `cultureBeastTrail.selfcheck`: 5/5. `cultureBeast.selfcheck`: 9/9 groups
  (with the re-pins above). The whole culture family (28 suites incl. the GL
  hosts and parity sims, the room, the forecast) green.
- Lint: 0 errors (11 pre-existing warnings). `format:check`: green over the
  whole tree (an earlier 33-file flag was an artifact of overlapping runs —
  torn reads while `npm install` and a format write were in flight; sequential
  re-runs on this tree and on pristine main are both fully green).
- Build: green.
- Full selfcheck sweep (all 939 manifest suites, continue-on-error): 928 pass.
  The 11 failures: swarmWasm, rollSafety, accum (SIGABRT) — the sandbox
  environmental trio, failing identically on clean main per the standing A/B
  record; and 8 `src/gl` presented-frame suites (retroCapture, composite,
  pausedRecallPresent, pausedStillCoalesce, quadLean, bgWhiteScene, vortex,
  livingMotion) that failed only under the sweep's sustained load — each passes
  standalone on this branch and on clean main (both re-run one at a time).
  None of the 11 touches or imports the culture engine.
- The sweep driver process was OOM-killed twice by the sandbox during long
  chunks; the sweep was completed in chunks with progress persisted in the
  worktree (scratch files removed after).
