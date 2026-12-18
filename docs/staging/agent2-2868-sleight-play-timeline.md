# #2868: Sleight moves to the play timeline. Built (grants 1 and 2)

Branch `agent2/2868-sleight-play-timeline`, off `origin/main` 596c6ca. Main has since moved to 1477f3c; per the relay, this is built on the branch as it stands, with no rebase. Builder: agent2 (Opus 5.5). No PR, no merge.

Built to Matt's three rulings on #2868 (2026-12-18) and the fence grants in comments 7844777496 and 7845665320.

## Status

- **Built:** law 2, the plain live stage, and the playback morph at one MIX. All required proofs pass.
- **Grant 2 built:** seed-only, mirror, symmetry and asset-weight board changes now dissolve live (liveLoop 919, one line). The behave fold (Matt's scope ruling) is stopped at the premise, because #722 keeps behave dissolve-free by design. See below.
- **Two Choices for Matt:** the default playback MIX, and how the colour override behaves at take boundaries.

## What was built

### Motion law 2 (`engine/motionLaw.mjs`, outside the fence)

- New row `liveMorph`. It is `true` on v0 and v1, and `false` on the new v2.
- v2 is v1 exactly, apart from `version` and `liveMorph`. It has the same ceilings, MIX floor and WASH ranks, and a selfcheck pins that.
- `MOTION_LAW_VERSION` and `LIVE_MOTION_LAW` are now 2. New takes and new projects stamp 2.
- A 2 stamp is lawful in takes and projects. 3 is the new first refused value.
- `PERFORMANCE_VERSION` is not bumped. `motionLaw` was already an optional key.

### The resolver (`liveResolve.mjs`, granted lines 2192–2245, diff at 2196–2204)

The morph's MIX source changed. This is the whole change:

```js
const law = frameLaw;
const playbackMix = input.playbackMorph?.mixSeconds;
const mixSource =
  law.liveMorph === true
    ? input.mixSeconds
    : Number.isFinite(playbackMix)
      ? playbackMix
      : null;
const mixSeconds =
  mixSource === null ? 0 : lawMixSeconds(law, mixSource, input.beatMs);
```

What this does:

- **A law 0/1 frame** (every take recorded before this build) plans its morph from its own recorded MIX, as it does today. This is ruling 2.
- **A law-2 live frame** plans nothing.
- **A law-2 playback frame** carries `playbackMorph` and plans the morph at the timeline MIX.
- The rest of the branch is unchanged: the signature test, `planMorph`, beatChoreo, `lastShown`.
- A morph already in flight finishes.
- reviewMorph (2264–2320) is untouched. This is ruling 3, and a selfcheck pins it.

### The live dissolve (`liveLoop.mjs`, granted lines 1870–1885, diff at 1875–1885)

The pixel dissolve is the live transition again. That gives one dissolve per board-changing click, at the live MIX.

- While a take plays (`s.playbackActive`), the dissolve stands down, because playback morphs at item level instead.
- A manual MIX scrub (#278) still reads the dissolve either way.

**The `mixSeconds` reads at old lines 919 and 1372 are unchanged.** The first already feeds the live MIX to `paletteMix.update`. The second still records the live MIX into the take, which is harmless under law 2. Grant 2's line now sits at 919, so those reads shift down by one line.

### The play timeline (`gl/playback.mjs`, outside the fence)

- **One MIX for the whole play timeline.** `setPlaybackMix(s)` is sanitized to the 0–8 s range. It is the default `PLAYBACK_MIX_DEFAULT = 2` s until set.
- **Colour override.** `setPlaybackColorMode(mode | null)`:
  - `null` means each take plays its own stamped mode.
  - A mode lays over every take.
  - WASH sets `stateWave`, so the planned morph rides TL5.3's wave choreography. Any other mode clears it.
- **Every played frame** (catch-up frames after a seek included) carries:
  - the take's law,
  - `playbackMorph: { mixSeconds }`,
  - the override's state wave.
- **Recorded frames are never mutated.**
- **`overlayScene`** sets `colorMode` (the override, else the take's own) and `playbackActive: true`.
- **The WASH ripple** (tintWash) is untouched.

## Proofs: `src/gl/playback.sleight.selfcheck.mjs` (new, 6 checks, registered beside `playback.selfcheck`)

| check | proves                                                                                                                                                                                                                               |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S1    | New takes stamp law 2. `liveMorph` is v0/v1 true, v2 false.                                                                                                                                                                          |
| S2    | A law-1 take verifies and morphs live (> 60 frames). Played at timeline MIX 0.5, 3 and 8 s, every frame equals the recording: its recorded morph at its recorded MIX.                                                                |
| S3    | A law-2 take verifies, and every live frame equals a no-morph resolve (MIX ignored). On playback the morph starts on the click frame and runs MIX × 60 frames (± 2) at timeline MIX 1, 2 and 3 s; a longer MIX gives a longer morph. |
| S4    | The same take at the same playback MIX gives identical frames on re-play, and after a seek that lands mid-morph.                                                                                                                     |
| S5    | MIX default and range. The override: null means per-take; WASH sets stateWave; INJECT clears it. `playbackActive` while playing; identity when stopped.                                                                              |
| S6    | Fence pins: the resolver names the law row and playback MIX only at the one granted site. The loop reads `s.playbackActive` once. reviewMorph reads neither.                                                                         |

**Deliberate breaks, both caught:**

- Let law 2 morph live → S3 fails ("frame 121: the live stage planned no item morph").
- Freeze the playback MIX at 2 s → S3 fails ("MIX 1: 120 frames in transition, ~60 expected").

**Real takes:** `replayGate.kcperf` (61 checkpoints) and `creatureRepipe.kcperf` (16) still verify. Both are law 0.

## Re-pins (to law 2; no check weakened or deleted)

| suite                                                                             | change                                                                                                                                                                                               |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `motionLaw.selfcheck` A1, D2, E1, E4, F1                                          | Pin 2 as the newest/live version and as lawful. The bad-value samples move from 2 to 3. New E0 checks v2 = v1 apart from version/liveMorph, and frozen. The explicit law-1 round-trip in E4 stays 1. |
| `tintWash` 18/20, `motionTransitions` C2, `motionCeilings` E4, `governorRelax` A1 | Pin `LIVE_MOTION_LAW === 2` and check v2's row equals v1's.                                                                                                                                          |
| `playback.selfcheck`                                                              | "liveLoop never says playback" becomes "it says it only at the granted dissolve site" (the exact three lines).                                                                                       |
| `resolverSnapshot`                                                                | `morph-in-flight` now carries a law-1 stamp, since the live law plans no morph. New twin `morph-in-flight-playback` proves the snapshot carries a law-2 playback morph mid-glide.                    |

## Grant 2: the dissolve's board key (built)

Matt's second grant (#2868 comment 7845665320): one new line in the `paletteMix.update` call, liveLoop 912–925.

**The fenced diff is one added line, liveLoop 919:**

```js
board: [s.seed, s.seedOffsets, s.layoutParams?.mirror, s.layoutParams?.symmetry, s.assetWeightOverrides], // #2868 grant 2
```

Mirror and symmetry are read from `s.layoutParams`, the authored values, the same source the morph signature uses. So a perf-tier governor drop does not start a dissolve.

**The detect is in `gl/paletteMix.mjs`, outside the fence:**

- `update` takes `board` and compares it to the last one element by element, by identity. The store replaces references on edit, and the loop builds a fresh array every frame, so the check costs nothing and a same-values array is no change.
- A changed board starts a dissolve exactly like a palette switch: the same MIX, arming, retarget and MIX-0 cut.
- A missing board is adopted, never a change. That covers a caller that passes none, and a `resync` that names none.
- The layer focus swap's `resync` call (liveLoop ~895) is not granted and was not touched. It passes no board, so the new layer's board is adopted silently, and switching layers still never dissolves.

**Proofs** (`paletteMix.selfcheck`, a new block):

- **These now dissolve live**, each returning `start` where law 2 used to cut:
  - a seed-only roll (SHUFFLE / EVOLVE / a deal keeping mode, palette and assets)
  - a seed-offset re-roll
  - a mirror press
  - a symmetry press
  - an asset-weight edit
- **These still don't dissolve:**
  - the same values in a fresh array
  - a MIX move
  - a frame with no board
  - a layer resync
- **MIX 0** is still a cut.
- **The liveLoop line** is pinned exactly: the five values, in order.

**Deliberate breaks, both caught:**

- Turn the board detect off → "a seed-only roll … dissolves live" fails.
- Delete liveLoop line 919 → "liveLoop feeds the board key into paletteMix.update" fails.

### Behave fold: STOPPED at the premise (Matt's scope ruling, #2868 comment 7847380550)

Matt ruled that the behave fix folds into this slice. I stopped before building it: the gap I reported was wrong, and building it would reverse a pinned ruling.

**What I got wrong.** I reported "behave changes cut live under law 2". They don't.

- **Behave never dissolves the canvas, by design.** This is #722, not an oversight from #278:
  - `engine/organisms/behaveEase.mjs` line 1: "behave pills ease steering over ~1s. No canvas dissolve."
  - `engine/particles.js` line 1263: the verb row eases over about 1 s of sim time.
  - `layoutSlice.js` ~2232 describes the same.
- **The pin that holds it.** `paletteMix.selfcheck.mjs` lines 182–189, "#722: a behave change eases the verb. It does not dissolve the canvas", asserts that a behave change returns no `start`.
- **Only the swarm and organism engines read behave** (`organisms/behave.js`, `particles.js`, `gpuSwarmHost.mjs`, the wet field). In those engines #722 already eases every behave change live, whatever the motion law.

**What happens if it's built anyway.** The comparison (built, then reverted) failed that #722 pin at line 187. Making it pass means flipping #722's ruling: every behave pill would also start a full-canvas MIX dissolve on top of the 1 s steering ease.

**Not built. No code changed in this step.** The comparison and its pins are reverted, so the tree is clean.

**Needs Matt:**

- **Keep #722 (my recommendation).** Behave stays a steering ease with no dissolve, and the fold is dropped.
- **Or reverse #722.** Behave also dissolves, and #722's pin is re-pinned. It's a one-comparison change plus that re-pin, ready to build on the word.

### One gap still open (needs a live check)

- **The board key covers the active layer and global state only.** That is the global seed, the active layer's mirror/symmetry, and the global offsets/weights. A change made to a non-active layer's snapshot (e.g. a persona acting on another layer) would still cut live. I don't know whether any live path does that today, so it needs a live check.

## Known edges (for QA)

- **The law-2 MIX floor applies on playback.** It is max(1 beat, 0.75 s), so a playback MIX below it plays at the floor.
- **No UI control yet.** Nothing sets the playback MIX or the colour override in the UI; the setters exist (`setPlaybackMix`, `setPlaybackColorMode`). Where the control lives is Matt's call.
- **Stopping playback mid-morph** lets the in-flight morph finish on the live resolver, then the live stage is plain.
- **Premise report correction.** The "frames 241–299 differ, `world` null vs undefined" observation was wrong. A take keeps frames only up to its last checkpoint (300 recorded → 241 kept), and playback holds its end frame after that. There is no bug.

## Suites

- **Related set: 225 of 225 PASS** (re-run after grant 2). These are the morph, playback, take-verify, WASH-ripple, law, snapshot and paletteMix suites, plus every suite naming `paletteMix` or `liveLoop`, plus `playback.sleight`.
- **Manifest pins: 3 of 3 PASS.** `selfcheckManifest`, `kcRecordContracts`, `kcContractPin` (no suite list change in grant 2).
- **Lint:** 0 errors, 11 warnings (the baseline).
- **format:check:** clean.
- **Build:** ok.

## Choices for Matt

1. **Default playback MIX.** The placeholder is 2 s (`MIX_DEFAULT`, the same as the live MIX default).
2. **The set-level colour override at take boundaries.** As built, it holds across every take until cleared, and `null` means each take plays its own mode. The alternative is to have it reset when a new take loads.
