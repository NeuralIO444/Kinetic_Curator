# STAGING REPORT — #2153: finger painting into the dish — MediaPipe hand tracking as a native stage input (no diffusion)

Branch `feat/2153-finger-painting`, built on origin/main `3c515a66` (#2591, PR #2671). Local commits only — no push, no PR. This is a feel item: it goes to Matt's review lane. PR body line for the publisher: `Closes #2153` (the coordinator's call at publication).

## The issue's scope, in its own words

Direction ruled (Matt, 2026-11-12): **NATIVE**.

> "The finger paints into the dish. Hand tracking (MediaPipe, on-device, in the WebView/browser — no cloud, per the standing "local is not cloud" law) makes the fingertip a hand in the dish: painting the wet field, laying scent and trails, pushing marks — the instrument answers the stroke with its own systems."
>
> "No diffusion model. … A take must be able to replay what happened, and the dish is the renderer."
>
> "Input is a performance input, in the family of the microphone: live while performing."
>
> "Camera permission and the Tauri/WebView story are part of the build's reality, not afterthoughts (the mic's path is the precedent)."

The four open questions, answered by Matt (issue comment, 2026-11-12):

> 1. "What a stroke writes: all three, behind modes."
> 2. "The hand: index finger only. Pinch lifts the pen. No whole-hand gesture vocabulary in this slice."
> 3. "Strokes are recorded in the take and replay exactly."
> 4. "The hand conducts too, while it paints… painting and conducting are the same presence."

Acceptance: "A fingertip paints into the dish live, on-device, no network in the loop" · "Dial/gesture off = the instrument exactly as today" · "Take behaviour matches whatever the stroke-recording question is answered with" · "one slice, his review lane".

Cross-check before building: no merged PR implements the device side. The one piece of prior art, `app/src/engine/cultureHand.mjs` (PR #2463), built the dish-side consumption for the CULTURE world and its header leaves "the device side (MediaPipe tracking in the WebView, camera permission, the take's input-stream recording…) is the shell's and Matt's proof, not this module's." The CULTURE world has no render path and is gated off by default, so this slice targets the live stage's own surfaces, as the issue's shape names them: "WET frame, ACCUM trails, scent, the dish fields."

## What was built

**The tracker (on-device, offline).** `@mediapipe/tasks-vision` 1.3.0 is a real dependency, dynamically imported only while HAND is on (its own lazy chunk — HAND off costs the running instrument nothing). The WASM and the model are committed under `app/public/mediapipe/` so the runtime touches no network at all: `hand_landmarker.task` (7,819,105 B, float16 v1) + `vision_wasm_internal.js` (336,957 B) + `vision_wasm_internal.wasm` (14,936,533 B) — **≈23 MB total**, stated plainly: an outlier next to the repo's other wasms (21–37 KB), accepted because hermetic and Tauri-first is the point. Verified in a real browser against the production build (route-interception harness): the landmarker creates from exactly these assets and `detect()` on a blank frame answers `{landmarks: 0}` with zero page errors — the internal WASM pair suffices; no further files are demanded. The vendored glue is third-party generated code, so `eslint.config.js` ignores `public/mediapipe` with the reason written in — the same treatment `dist` gets.

**The geometry** (`app/src/engine/handTrack.mjs`, pure): landmarks → the index fingertip, mirrored (`nx = 1 − x`, the camera is a mirror); the pinch law is a ratio — thumb-tip↔index-tip distance over wrist↔middle-MCP distance — so it is scale-invariant, pen down at ratio ≥ 0.38; an exponential smoother carries position + velocity and resets on absence (no streak across a loss). Constants are named and stated in the file: `HAND_PINCH_RATIO 0.38`, `HAND_SMOOTH 18`, `HAND_WET_AMOUNT 0.35`, `HAND_SCENT_AMOUNT 0.6`, `HAND_PRESS_RADIUS 90`, `HAND_PRESS_COUPLING 0.9` — Matt's to move after he plays it.

**The path in** mirrors the microphone at every joint: `hooks/useHandInput.js` copies `useAudioInput`'s lifecycle law (graph built only while enabled; `NotAllowedError`/`SecurityError` → denied, which flips the input back off and says why; any other failure and a video track's `ended` → lost, said out loud; GPU delegate with a CPU fallback for WebViews without one). Samples land on `engine/handBus.mjs` (the dishLifeTouch pattern: publish / consume-once / peek / clear). State is a session-only slice (`state/slices/handSlice.js` + actions) — verified by grep: `projectDocument.js` never references it, so no hand state is ever written into a saved project. Tauri gets `NSCameraUsageDescription` in `src-tauri/Info.plist`, beside the microphone's existing string: "Kinetic Curator watches your hand through the camera so your fingertip can paint into the dish. The video is tracked on this machine and never leaves it."

**The stroke, recorded.** The live loop consumes one sample per frame and stamps the frame's **recorded resolver input** — the take's input log is the authority, so ruling 3 needed no take-format change: the log already records any input key exactly, and hand keys ride **only on frames the hand actually paints**, so a hand-less frame — and every take recorded before this slice — carries exactly the older input shape. Per pen-down frame, in the dial's mode: **wet** — a `{x, y, amount}` stamp that joins the wet-frame request from the frame's *effective* input (the #1949 seam), one path live and on playback; **scent** — the resolver deposits into the shared scent field (`field/scent.js`) just before the scent step; **marks** — `applyHandPress` inside the swarm update, after the step and outside the force loop (the JS step and the GPU seam receive it identically): living bodies within reach gain velocity along the stroke's own flow, gaussian falloff `exp(−(d/R)²)`. Both resolver acts are guarded by the slowRender law — a held frame is a frozen picture and paints nothing. **Conducting** (ruling 4): a present hand *is* the frame's attractor (the pointer hover yields), and pen-down deals `noteTouch('hand', 1)` on the #1923 dish-Life touch bus — `'hand'` joins `TOUCH_SOURCES` in `dishLifePhase.mjs`.

**The performer's surface.** Stimulus gains a HAND block (`panels/stimulus/HandControls.jsx`) beside the microphone's: the toggle, the WET / SCENT / MARKS dial, an honest status line (refused says refused, a lost camera says lost, a present hand says "hand in the room — pinch lifts the pen"), and the line "tracked on this device — the video never leaves the machine". The stage gains a fingertip ring (`CanvasPanel.jsx`): a DOM marker (not a dish body) doing the canvas's contain-fit letterbox math plus the viewport transform; pen down fills it; its freshness is judged in the component (every publish is a fresh object — an identity that stops changing is a hand the tracker stopped reporting, and the ring goes dark instead of freezing). Default mode is **marks** — the most visibly responsive first touch (a builder's choice, stated here, Matt's to change). The `window.__KC_HAND__` test seam (registered by the hook) publishes synthetic samples through the same bus, for e2e and screenshots without a camera.

## Deliberately not built

- **No gesture vocabulary beyond pinch** — ruling 2, verbatim: "No whole-hand gesture vocabulary in this slice."
- **No diffusion anything** — ruled out by Matt's choice; the dish is the renderer.
- **No take-format change** — recording rides the existing input log (above); inventing a parallel take section would have broken older takes' shape for nothing.
- **No mode hotkeys** — that is the open question below, not a builder's call.
- **The marks press acts where marks have velocity** — the particle-system modes (swarm / hype / murmuration). Static layout modes have no velocity field to push; `applyHandPress` refuses such systems quietly. Scent and wet act in every mode.
- **The dead `webcamEnabled` field** in `globalSlice.js` (no consumer anywhere in the tree) was left untouched — not this slice's cleanup.

## One design-law exception, flagged

The square-corners law (§1.4, `radii.selfcheck`) bans nonzero `border-radius` with an explicit ALLOW list for true circles (the KIN heat circle, the voice-drift circle). The fingertip ring is a true circle in the same sense — it is the fingertip's own marker — so two ALLOW entries were added with the reason written in (`styles/panels.css|.hand-ring` and `|.hand-ring::after`, the centre dot). Matt can veto the shape at review; the ring is the only round thing this slice adds.

## Evidence

Screenshots (Playwright bundled Chromium, SwiftShader, the worktree's own `vite preview` build; the stroke driven through `__KC_HAND__`), saved under the goal's hidden files:

- `~/workspace/goals/kinetic-curator-generative-art-instrument/hidden_files/2153-shots/01-stage-at-rest.png` — the factory stage at rest, hand off: the instrument exactly as today.
- `~/workspace/goals/kinetic-curator-generative-art-instrument/hidden_files/2153-shots/02-marks-stroke.png` — swarm mode mid-stroke, pen down: the flock conducted onto the fingertip's path and pushed along it; the ring sits on the fingertip (right of the big teal disc).
- `~/workspace/goals/kinetic-curator-generative-art-instrument/hidden_files/2153-shots/04-ring-closeup.png` — a clipped close-up of the ring itself: cyan circle + centre dot, filled (pen down), over a mark.
- `~/workspace/goals/kinetic-curator-generative-art-instrument/hidden_files/2153-shots/03-stimulus-hand.png` — the HAND block live: toggle lit, status "hand in the room — pinch lifts the pen".

The e2e spec (`app/e2e/hand-input.spec.js`) pins the same path without a camera: dial renders, enabling + a synthetic stroke shows the ring and the live status, the stage's pixels move under the stroke, and switching off restores the instrument (no ring, off status, zero page errors). **4 consecutive passes.** The camera path itself — a real hand on real hardware — is Matt's proof, as the CULTURE hand's header already framed it.

## Verification (all firsthand)

- **New suites standalone:** `handTrack.selfcheck` **8/8** (mode order + constants; mirrored tip; pinch scale-invariance; junk → null; smoother travel + mirrored velocity sign; absence resets; bus semantics incl. the mirror; press math exact — a centre body gains exactly 600 × 0.9 × (1/60) = 9 vx). `handResolve.selfcheck` **5/5** (no keys = the plain frames and no scent in the snapshot; scent peaks at the fingertip cell of the 64×36 grid, deterministically; the press moves the crowd's mean x *with* the flow, deterministically; slowRender + keys = slowRender alone; the stamped sequence round-trips the take's input log and replays to identical frame hashes).
- **Precedent suites standalone:** dishLifePhase ok · dishLifeTouchDom ok · performanceFile ok · takeManifest 11 checks · inputLog ok · gestureRecord 10 checks.
- **Contract family:** `kcContractPin` **OK — 22 sections (21 covered, 1 excluded)**, the exclusion being §1.3 MegaMind as before; `selfcheckManifest` 11 checks; `kcToolingBelt` OK (64 e2e specs incl. the new one); `kcPanelsHooks` OK (28 window hooks incl. `__KC_HAND__`). The three artifacts were regenerated with their own write scripts and are committed with the slice.
- **Full selfcheck sweep:** **894 pass / 7 fail across all 901 manifest suites** (continue-on-error loop; durable record `/tmp/sweep2153-results.txt` in the builder session). The 7: the sandbox-environmental trio — `swarmWasm`, `rollSafety`, `accum` (SIGABRT), A/B-proven on clean main — plus four that all pass standalone on this tree: `radii` (this slice's own consequence, fixed by the ALLOW entries above — standalone ok), `bgWhiteScene` (ok, 11 groups), `accumFreezeClear` (ok, 10 groups), and `playback` (ok, 7 checks — its one-writer source pin caught the word "playback" inside my liveLoop comment; the comment was reworded, the law untouched: the loop still contains no playback code).
- **Lint:** 0 errors, 11 warnings — the pre-existing warning count, unchanged. (Before the vendored-glue ignore, the MediaPipe JS alone accounted for 379 errors; see above.) **format:check:** clean. **Build:** succeeds (`vite build`, ✓ built in 5.16 s); the MediaPipe assets land in `dist/mediapipe/` and the tracker ships as its own lazy chunk.
- **MediaPipe load:** the probe above — model + WASM pair create the landmarker and run inference in-browser with no network and no page errors.

## The one open question for Matt

**Switching what the stroke writes mid-performance.** As shipped, the mode is chosen on the Stimulus dial before the phrase, exactly like the microphone's source — the conservative reading, and the only one that invents no new vocabulary. The alternatives, when he wants one: **(a) dial only, as shipped** [recommended — a performance input you set before the phrase, like the mic's]; **(b) number keys 1 / 2 / 3** for wet / scent / marks, for switching mid-phrase without leaving the stage; **(c) MIDI notes**, beside the existing MIDI learn surface. Gesture-based switching is not on the list — his own ruling 2 excludes a gesture vocabulary in this slice.

## Next level

Two sibling follow-ons exist if Matt wants them, neither in this slice's scope: wiring the same honest-status pattern to a small camera-preview thumbnail in the HAND block (the video element already exists in the hook; showing it is a feel call), and the #2186/#2187 kernel program's note — when the dish fields become GPU-resident textures, the wet/scent stamps land on those textures through the same recorded input, no new path needed.
