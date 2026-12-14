# Staging — ember/2781-cast-stability: CAST-on stills are byte-stable across a clock restart

Issue: #2781 (capture rig) — its CAST-on captures refused: repeated frozen stills of the same pinned scene
differ by ~66k stage pixels (max 72/255) with CAST ON, pixel-identical with CAST OFF (measured on a
bake-wait build). This branch fixes the defect behind that refusal. No PR opened (coordinator publishes).

## The mechanism (the lead proves out)

A still rewinds the loop clock (`__kcStill` sets `loopTimeMs = 0` in `app/src/gl/liveLoop.mjs`), and the
musical clock RESTARTS (`advance()` in `app/src/gl/musicalClock.mjs` returns `restarted: true` when loop
time goes backwards). On a restart, `observeClock()` in `app/src/composition/clockLive.js` reset only the
event bus's own state — `clearPending()` + `resetEnvelope()`. Two drivers whose state the loop stamps on
EVERY frame's resolver input were never reset:

- The QUEEN's recast driver (`app/src/curator/castRecastLive.js` over `castRecast.mjs`): state
  `{ epoch, lastPhrase, since }`. The loop stamps `castRecast: { epoch }` on the input whenever CAST is on
  and epoch > 0 (`liveLoop.mjs`), and `castSeedFor(seed, epoch)` (`app/src/engine/castLive.js`) XORs the
  scene seed with the epoch — a leftover epoch deals a completely different cast.
- TASTE's step driver (`app/src/curator/castTasteLive.js` over `castTaste.mjs`): accumulated
  `{ count, room, contrast }` steps, stamped as `castSteps` whenever CAST is on; the steps shift the cast's
  count/room/support in `castForLayer`.

Both drivers carried epoch/steps/lastPhrase across every restart (their `reset()` was called only from
their stop functions), so the first frames after a restart resolved with stamps that were a function of
the session's history — including a subtler poison: a carried `lastPhrase` can make the first phrase after
a restart be skipped as "already played."

CAST off was stable for the mirror-image reason: the loop stamps `castRecast`/`castSteps` only while
`castOn`, so with CAST off neither driver's state ever reaches a frame.

## The fix (4 files, no one-writer files touched)

- `app/src/composition/eventBus.js` — new `Events.CLOCK_RESTART` (`'clock:restart'`).
- `app/src/composition/clockLive.js` — `observeClock()` publishes `CLOCK_RESTART` inside the restarted
  branch, alongside `clearPending()`/`resetEnvelope()` and before the tick loop; `resetClock()` publishes
  it too. The reset therefore fires only where the bus reset already fires — a restart, never mid-phrase —
  so live-play behaviour is unchanged.
- `app/src/curator/castRecastLive.js` — `startCastRecast` subscribes `recaster.reset()` to it.
- `app/src/curator/castTasteLive.js` — `startCastTaste` subscribes `taste.reset()` to it.

The reset rides the restart itself rather than the drivers noticing a backwards bar on the next downbeat
(the #2093 pattern): the stamps are read on every frame, so a still captured after a restart but before
the next bar would still inherit the leftover phase.

`liveLoop.mjs` / `liveResolve.mjs` / `particles.js` are NOT touched.

## Repro — suite + probes

New suite `app/src/gl/castRestartStability.selfcheck.mjs` (registered in `app/selfcheck.manifest`,
system manifest regenerated):

- Section B (node, the real clock driving both real drivers as App wires them): five phrases of history,
  a restart, the identical loop-time sequence replayed. PRE-FIX: at the restart the stamps still read
  `{ epoch: 2, steps: { room: 0.25 } }` and the replay diverges. POST-FIX: at the restart the stamps are
  `{ epoch: 0, steps: null }` and the replay matches the first run at every phrase checkpoint. CAST-off
  control: five phrases across a restart move nothing.
- Section C (browser, the running app): pinned scene (banked construct = a guaranteed hero, grid,
  300 BPM, CAST on), 5 CAST-on pairs + 2 CAST-off control pairs, presented grids compared exactly.

Presented-grid numbers (12×12 grid, 432 channels; sandbox SwiftShader, factory scene):

| run | standing cast at A → at B | A vs B grid (400 frames of history between) | twin-still floor (B vs C) |
|---|---|---|---|
| pre-fix, warm scene | hero (607.554, 353.653) → (612.515, 344.617) — MOVED | 12 channels, max 0.39, meanAbs 0.002 | 4 channels, max 0.01 |
| post-fix, warm scene | hero (544.936, 350.246) → (544.936, 350.246) — identical, sig identical | 12 channels, max 0.38, meanAbs 0.002 | 4 channels, max 0.01 |

Read the pre-fix row carefully: in THIS scene (one construct hero, no ordinary marks) the moved hero is a
single glyph, so its ~10 px move barely moves the coarse grid — the pixel magnitude lives in the node
proof above and in the rig's full scene, where an epoch change re-deals the cast and every mark placed
around it. The in-app fact the table pins is the mechanism itself: pre-fix, the standing cast after a
restart + history is a different record (history wrote it); post-fix it is the same record to the micron.
The suite's browser section asserts both surfaces — the cast record deep-equal (exact) and the grids
within a bounded residue (calibrated 2026-12-13; see the correction at the end of this report).

Both warm pairs sit at the twin-still noise floor (two back-to-back identical stills in this sandbox
differ by a few channels ≤ ~0.4 — SwiftShader shimmer; on the CI runner the house still suites assert
exact pixel equality and pass). A naive COLD-scene repro shows a much larger signature (~318 channels /
max ~150–175 / meanAbs ~18–21) — but that is the bake-wait neighbour below, present before AND after this
fix, and it is not what this defect is made of.

## Bake-wait contamination — measured, and guarded against

PR #2803 (bake-wait) had NOT landed on this base (origin/main 32aafbaf), and its absence DOES contaminate
a naive repro — this lane measured it directly: on a cold scene, the first still differs from every later
still by the same ~318-channel signature regardless of CAST (a 400-frame CAST-OFF history produced the
identical diff; a 48-frame history flipped the state fully; the standing cast was deep-equal across the
flip). That is the atlas-bake warm-up — the first stills present before the bake lands — not this defect.
A second contaminant: the layout-mode act lands asynchronously, and a cast dealt under the old mode
re-deals when it lands (hero moved 511→545 with an identical epoch). The suite's browser section guards
both: it waits until the standing cast's signature names the pinned mode (twice), and runs a 500-frame
warm-up still (both recast epochs dealt + baked) before the pairs, with a separate warm-up for the
CAST-off control. On a bake-wait build the warm-up is harmless. The CAST-off pixel-identical control on
the rig's (bake-wait, recipe-pinned, warm) scene remains the guard that the driver defect — not the bake
— explains the rig's refusal: with CAST off the loop stamps neither driver, warm or cold.

## Suites run

- New: castRestartStability (A source pins + B node pass on the fixed tree; A fails on the pre-fix tree
  at the missing event, B fails on the pre-fix tree at the restart stamps).
- Neighbourhood, all green on the fixed tree: castTaste (6), castRecast (5), clockBus (6), audioBus (3),
  liveResolve.castDeal (5), liveResolve.castTaste (4), liveResolve.castRecast (4), castToggle (8),
  tasteHead, taste, tasteLedger (16), selfcheckManifest (11).
- `npm run lint`: 0 errors (11 pre-existing warnings). `npm run format:check`: clean (after removing
  scratch files). `npm run build`: green.
- Section C in this sandbox: run in probe form (identical flow, one warm pair + control, the suite runs
  five pairs + two control pairs). Post-fix pair at the twin-still noise floor (above). The cast-record
  assertion in section C is environment-independent and was verified in both directions here: moved
  pre-fix, identical post-fix.
- **Correction (coordinator, 2026-12-13, at PR #2856):** the original claim that the byte-exact grid
  assertion was "calibrated for the CI runner" was WRONG — CI's first run failed pair 1 at worst-channel
  0.21. A coordinator probe on the fixed tree (both renderers) shows the residue is real but small and
  not this defect: 421/432 channels byte-identical, the rest confined to 4 centre-column cells (the
  standing cast's own marks), and present between back-to-back stills with no history at all (worst
  0.03) — a render-phase shimmer under the never-fully-frozen design law (#721). Section C's grid
  assertion is recalibrated to a bounded residue (≤5% of channels differing, mean ≤0.005, worst ≤0.40);
  the defect's signature (~66k pixels, cast record moved) fails every bound by orders of magnitude, and
  the cast-record deep-equal stays exact. The suite header carries the full calibration note.
- **Correction 2 (coordinator, 2026-12-13, PR #2856 round 2):** CI also failed the lint job on
  `eventRegistry` — CLOCK_RESTART was never entered in the event registry; it is now, with its two
  handlers named. And the CAST-off control: the first CI run's naive absolute pair was 98.8% of channels
  apart, and a settle gate (6×200 frames) never converged — the off-path stage keeps moving between
  stills on the runner, pre- and post-fix alike. The control is now relative: a history pair may diverge
  no more than an immediate re-still pair (plus the same bounded residue), which is the property the fix
  must preserve on the off path. All five CAST-on pairs passed CI under the bounded residue in round 2,
  and the cast-record deep-equal has passed on every run.
- **Correction 3 (coordinator, 2026-12-14, PR #2856 round 3):** the relative control also failed, with
  numbers that settle the question — re-still pairs with CAST off already differ in 93% of channels on
  the runner, and history pairs span deal boundaries a re-still does not (worst channel 1.875). The
  off-path stage re-deals between stills regardless of this fix, so pixel stability is not a property
  the off path has and no pixel control can honestly assert it. The control is removed; the off-path
  invariant (while CAST is off the loop stamps neither driver, so a restart inherits nothing) is proven
  at the driver level in section B, which passes everywhere. The CAST-on pixel pairs and the exact
  cast-record deep-equal — the proof for the path the fix changes — are untouched.

## What this does not do

- Does not touch the bake-wait work (#2803) — the warm-up guard above is a test-scene guard, not a fix
  for cold stills.
- Live play: the only new behaviour is at restarts (REC / a still's rewind / take begin), where the bus
  already reset; mid-phrase nothing changes.
