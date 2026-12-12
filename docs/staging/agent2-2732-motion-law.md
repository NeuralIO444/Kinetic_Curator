# Staging — teamLab TL1.1 (#2732): the motion law's shared source + version stamp, no behaviour change

Branch `agent2/2732-motion-law`, in its own worktree, cut from fresh `origin/main` `b11ac32` (#2809). Epic #2717, slice
#2718. Spec: `docs/design/teamlab-spec.md` §2 + §11 (the research update wins where they disagree). Matt's direction on
the epic (2026-12-09): KC-1 should always be slow and organic. TL1.1 is the foundation the other TL slices read: one
shared source for the law, stamped with a version, and nothing performs it yet.

## Premise check

There was no motion-law module or equivalent shared source on `main` @ `b11ac32`. `git grep motionLaw` hits only docs
(the teamLab spec, the beat-clock and GARDEN specs, and the research note). `clockLaw` from the beat-clock spec (#2810)
is spec-only, with no code. The Dec 10–11 motion work (#2810, #2811) is docs. Nothing that already does this job had
landed, so I built it.

## What the law holds (`app/src/engine/motionLaw.mjs`, new)

The module is pure: no clock, GL, DOM or store. Its one import is the kernel-owned `morphEase` (`engine/kernel/easing.mjs`).

- `MOTION_LAW_VERSION = 1` (the newest law defined) · `LIVE_MOTION_LAW = 0` (the law the stage **runs**; see "The
  stamp" for why these two differ) · `MOTION_LAW_VERSIONS = [0, 1]` · `SPEED_CLASSES`.
- `lawFor(version)`: returns the deep-frozen table. Absent (`undefined`/`null`) means v0. An unknown version throws,
  because a law is never guessed.
- `clampSpeed(cls, v, law)` caps magnitude per class and keeps sign. An unknown class throws. `easeTransition(t, law)`.
- Stamp doors: `motionLawStamp(v)` (writer), `checkMotionLawStamp(v)` (take door, fail-closed) and
  `sanitizeMotionLawStamp(v)` (project door, sanitizes).

| Row                    | v0 = today, exactly | Source pinned by the selfcheck                                       | v1 (provisional) |
| ---------------------- | ------------------- | -------------------------------------------------------------------- | ---------------- |
| `mixFloorSeconds`      | 0 (MIX 0 hard-cuts) | `gl/paletteMix.mjs` `MIX_MIN`                                        | 0.75             |
| `mixFloorBeats`        | 0                   | (none today)                                                         | 1                |
| `glitchCeilingSeconds` | 0.75                | `gl/beatClock.mjs` `BEAT_GLITCH_CEILING_S`                           | 0 (zone retired) |
| `squeeze.factor/floor` | 0.65 / 0.5          | literal in `gl/liveResolve.mjs` (item-morph retarget), **read**      | 0.65 / 0.5       |
| `squeezeFloorBeats`    | 0                   | (none today)                                                         | 1                |
| `relaxBeats`           | 0 (cut 6 freezes)   | `hooks/governorCuts.js` ("cut 6: freeze motion via slowRender")      | 2                |
| `driftFloor`           | 0                   | (same)                                                               | 0.25             |
| `speed.cloud`          | 8.0                 | `engine/particles.js` `MAX_SPEED_CLOUD`, **read**                    | 4.8              |
| `speed.moth`           | 1.65                | `engine/particles.js` `MAX_SPEED_MOTH`, **read**                     | 0.99             |
| `speed.swarm`          | 8.0                 | `gl/swarmSim.mjs` `SWARM_CORE_CLOUD.maxSpeed` (`u_maxSpeed`)         | 4.8              |
| `speed.cultureSwarm`   | 8.0                 | `engine/cultureSwarm.mjs` `CULTURE_SWARM_PARAMS.maxSpeed`            | 4.8              |
| `speed.kinemeRate`     | 4                   | `data/layout-modes.js` `PARAM_SPEC.kinemeRate.max`                   | 2.4              |
| `speed.beastCrankHz`   | 0.18                | `beastBuilder.js` `BEAST.crankHz` = `beastRig.js` `LINKAGE_CRANK_HZ` | 0.108            |
| `turn.degPerSec`       | 600                 | `engine/particles.js` `MAX_TURN_DEG_PER_SEC`, **read**               | 360              |
| `turn.beastTurnGain`   | 0.5                 | `engine/beastRoam.js` `BEAST_ROAM.turnGain`                          | 0.3              |
| `ease`                 | `smootherstep`      | kernel `morphEase` = paletteMix `mixEase` = tintWash `smootherstep`  | same             |

"**read**" means the selfcheck reads the literal out of the source text. That covers `particles.js` and the squeeze in
`liveResolve.mjs`: both are one-writer files and unexported, and this slice does not touch them. Every other row is
pinned against the source's own export. If the table and the code drift apart, the check fails and names the row.

**The ease: a deviation from the issue's wording, made on purpose.** #2732's research update says to import
`smootherstep` from `paletteMix.mjs` / `tintWash.mjs`. Both live in `gl/`, and no runtime `engine/` module imports
`gl/` (the house arrow is gl → kernel, recorded in `engine/kernel/easing.mjs`). That kernel file already owns the
identical curve as `morphEase`, and `paletteMix.mjs` re-exports it. So the law imports that. It still adds no third
copy, and it adds no engine → gl edge. Check C1 proves the four functions are bit-identical over t ∈ [−0.05, 1.05] in
steps of 1e-4.

## Where the stamp lives

It follows the repo's nearest existing law stamp: **`simLaw`** (`engine/kernel/simBackends.js`). There the writer
spreads `currentSimStamp()` into the take header, and `checkPerformance` validates it fail-closed through
`checkSimStamp`. Within that pattern, the optional-key discipline comes from the `contacts` kernel and the `world` stamp:
**the key is written only when it says something.**

- **Take:** `gl/performanceFile.mjs`. `createPerformanceRecorder({ motionLaw = LIVE_MOTION_LAW })` spreads
  `motionLawStamp(motionLaw)` into `finish()` after `world`. `checkPerformance` runs `checkMotionLawStamp(p.motionLaw)`
  and refuses a malformed stamp as a `PerformanceFileError`. It is an optional key, and **`PERFORMANCE_VERSION` stays
  4**. Like the world stamp, it is a note in the header, and the frame hash never sees it.
- **Project:** `state/projectDocument.js`. `serializeProject` writes `doc.motionLaw` only when `LIVE_MOTION_LAW !== 0`.
  `parseProject` (the versioned branch) keeps a known non-zero stamp. Absent, `0` and malformed all add no key, so they
  read as v0. A malformed stamp counts as one repair in `countRepairedFields`. It is classed **`scene`** in
  `DOC_FIELD_CLASS` and listed in `recipeSceneKeys.js` `SCENE_BLOCK_KEYS`. `recipeUrls.v3.selfcheck` holds that list
  equal to the class table. TL1.1 loads nothing from the stamp: no store field, nothing in `sceneApply`.
- **Take contract:** `gl/takeManifest.mjs` derives the key from a law-stamped recorder run, the same way it derives
  `world`, and adds a note and a source for it. `takeManifest.selfcheck` C2 now builds its key universe from four
  recorder runs, and F2 lists `engine/motionLaw.mjs` as a format module the generator may read.

**Why `LIVE_MOTION_LAW` (0) and not `MOTION_LAW_VERSION` (1) is what gets stamped.** A take recorded on this build runs
today's motion. If it were stamped `motionLaw: 1`, then once TL1.2 wires v1 it would replay under a law it never ran
under. That would break R9 from the other side. So the writers stamp the law the stage actually runs. The slice that
makes the stage obey v1 moves `LIVE_MOTION_LAW`, and from then on every new take and project carries `motionLaw: 1`
without a further change. Until then, **every take and project this build writes is byte-for-byte what it was**.

## Files

- New: `app/src/engine/motionLaw.mjs`, `app/src/engine/motionLaw.selfcheck.mjs`, this report.
- Edited: `app/src/gl/performanceFile.mjs`, `app/src/state/projectDocument.js`, `app/src/state/recipeSceneKeys.js`,
  `app/src/gl/takeManifest.mjs`, `app/src/gl/takeManifest.selfcheck.mjs`, `app/selfcheck.manifest`.
- Regenerated: `app/src/gl/take.manifest.json` (+ the `motionLaw` field), `app/scripts/kcProjectFormats.manifest.json`
  (+ `motionLaw` in the serialize and parse key lists), `app/scripts/kcRecordContracts.manifest.json` (+ `motionLaw` in
  the performance key list) and `app/scripts/selfcheckSystem.manifest.json` (+1 suite). Every other regenerator
  (`scripts/write*.mjs`, the contract pin last) ran and came back identical.
- **Not touched:** `liveLoop.mjs`, `liveResolve.mjs`, `particles.js` (read only, by the selfcheck), any UI surface, any
  record family or schema, `PERFORMANCE_VERSION`, `PROJECT_VERSION`.

## Verified (all on the branch tree)

- **`node src/engine/motionLaw.selfcheck.mjs`: 14/14, green on 6 runs** (3 back-to-back, once in the sweep, 2 more at
  the end; about 10 s a run). The no-behaviour-change proof is checks E1–E4 and F1, and it compares identical outputs,
  not appearances:
  - **E1:** `LIVE_MOTION_LAW === 0`. The stage runs v0. Nothing on stage reads the table (G1 proves the only runtime
    importers are `performanceFile.mjs`, `projectDocument.js` and `takeManifest.mjs`).
  - **E2:** both standing v4 takes (`replayGate.kcperf`, 3,601 frames, 61 checkpoints; `creatureRepipe.kcperf`, 901
    frames, 16 checkpoints) load, carry no stamp, read as law v0, `verifyPerformance` onto **every** checkpoint, and
    round-trip pack → unpack byte-identical. This is the issue's "an existing v4 take loads and replays byte-identical".
  - **E3:** each take's own input log is **re-recorded** through the branch's recorder and a fresh resolver, three
    ways: default, explicit `motionLaw: 0`, and `motionLaw: 1`. All three land on the take's committed checkpoints,
    and their `frames`/`truncated`/`checkpointEvery`/`checkpoints`/`inputs` are JSON-identical to the committed file.
    The default and explicit-v0 takes are the same bytes and carry no key. The v1-stamped take differs from them by
    exactly one key, `motionLaw: 1`, so the stamp is outside the frame hash.
  - **E4:** a stamped take passes `checkPerformance`, survives the stored form and verifies. `motionLaw` 2 / −1 /
    `'1'` / 1.5 / `null` are refused fail-closed.
  - **F1:** a v0 build serializes and parses a project with no `motionLaw` key, and save → load → save is stable. A v1
    stamp round-trips and is not counted as a repair. Malformed stamps are dropped and counted as one.
- **Neighbouring suites:** every manifest suite that imports `performanceFile`, `projectDocument`, `DOC_FIELD_CLASS`,
  `recipeSceneKeys`, `sceneApply`, `replayGate`, `paletteMix`, `beatClock`, `tintWash`, `easing.mjs`, `swarmSim`,
  `beastRoam` or `motionCore`, plus every `scripts/kc*`, `selfcheck*`, `runSelfcheck` and `verifyPerformance` suite: 162
  suites. The first pass failed one, `recipeUrls.v3.selfcheck` ("a scene key must be listed in `SCENE_BLOCK_KEYS`"),
  which was a real gap: adding `motionLaw: 'scene'` needs the recipe list too. Fixed, and every `recipe*` and
  `sceneApply` suite is green. Also green: `takeManifest.selfcheck` 11/11, `projectDocument.fields.selfcheck` and the
  replay-gate and creature-repipe suites.
- `npm run lint`: **0 errors** (11 warnings, none in a touched file; `eslint` on the 7 touched source files is clean).
- `npm run format:check`: **clean**. `npm run build`: **green**.
- **Full selfcheck sweep** (continue-on-error loop over every line of `app/selfcheck.manifest`, `timeout 600` each,
  sequential): **954 / 954 PASS, 0 FAIL.** There was nothing to classify against clean main, so no suite is excused.
  The runner's own registration guard (`manifestProblems`: unlisted suite, duplicate, missing file) reports 954 entries
  and **0 problems**.
- Not run here: the browser/e2e lane and real-GPU parity. This slice changes no pixel and no GL path, and the GPU parity
  suites in the manifest ran in their CPU/headless form as part of the sweep.

## Choices for Matt

1. **`motionLaw` scene vs rig** (the issue's own choice). Built as **scene**: the law the stage moved under travels with
   what was on it, so a v1 recipe link carries it. Rig would mean recipes never carry it. Today the choice changes no
   bytes either way, because the key is absent at v0.
2. **What a loaded project does with its stamp.** Built as a note only: R10 says the law is always on, and R9 speaks
   only of takes. An old project loads under the current law, and only takes replay as recorded. The other reading
   ("a v0 project plays at v0") would need a store field. That belongs with TL1.2 if you want it.
3. **v1 values: all provisional, and nothing reads them yet.** MIX floor max(1 beat, 0.75 s). The BEAT glitch zone
   retires (no beat length hard-cuts). The squeeze floors at 1 beat. Cut 6 relaxes over 2 beats to a 25% drift. Every
   speed and turn ceiling is 0.6× today. TL1.2, TL1.3 and TL1.4 can each retune their own rows before moving
   `LIVE_MOTION_LAW`.
4. **Beast class.** The law caps the beast through its crank rate (`beastCrankHz`) and turn gain (`beastTurnGain`),
   because `BEAST_ROAM` has no speed field. The rest of `BEAST_ROAM` (holds, pauses, wander, radius) stays its own
   tuning. TL1.3 can widen this if you want those slowed too.
