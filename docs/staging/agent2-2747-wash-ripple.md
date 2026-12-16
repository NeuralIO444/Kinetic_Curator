# Staging report — teamLab TL5.2 (#2747): palette changes ripple from the centre (WAVE is WASH)

Branch `agent2/2747-wash-ripple`, stacked on `agent2/2746-wave-front` (03135f3). Builder: agent2. QA: Ember (different model).

## What shipped
- **WAVE is WASH.** No separate WAVE toggle; the existing FADE / WASH / INJECT control (`colorMode`) is the control.
- **Hop rank.** Under motion law v1, a WASH palette change ripples outward from the centre by TL5.1's hop rank (`engine/wave.mjs`), computed once at wash start from the positions on screen and held for the whole wash. Law v0 (and any take stamped v0) keeps today's Euclidean wash bit for bit.
- **Spans are motion-law constants** (`engine/motionLaw.mjs`, row `wash: {wave, jitter, adopt, rank}`): v0 = 0.55 / 0.25 / 0.2, rank `euclid`; v1 = the same spans, rank `hop`. `gl/tintWash.mjs` reads them through `scheduleFor(mode, law)`; `update()` takes an optional `law` (default `LIVE_MOTION_LAW`), so live WASH is hop-ranked without touching `liveLoop.mjs`.
- **FADE untouched**: no law row, no new event keys; off/FADE is byte-identical.
- **Saved project field.** `colorMode` is written only for WASH / INJECT (FADE absent); `projectDocument.js` class row `colorMode: 'scene'` (the scene/rig row), both normalise sites, `projectWatch`, `recipeSceneKeys`, `sceneApply`; new `engine/colorMode.mjs`.
- **Take stamp.** Optional take key `colorMode` ('WASH' | 'INJECT'; absent = FADE), recorder option, fail-closed read door, `takeManifest` note/source/derived optional key (`gl/take.manifest.json` regenerated). `PERFORMANCE_VERSION` not bumped. Stamped by deliberate takes (`PerformanceButton.jsx`).
- Captures: `docs/captures-2747-wash-ripple/` (ripple mid-press under WASH, FADE default for comparison, law v0 for the record).

## Fenced slice — Matt's grant, applied
Matt granted `gl/liveLoop.mjs` for the TL5.2 PR only (recorded on #2747), covering the two replay edits. `liveResolve.mjs` and `particles.js` stay untouched.
- **One line in `liveLoop.mjs`** (`tintArgs`): `law: s.motionLaw`, with a comment. Live play has no overlay law, so it is `undefined` and `tintWash.update` defaults to the live law (v1 hop).
- **Replay reads the take's stamps through `gl/playback.mjs` `overlayScene`** (not fenced), the same view `liveLoop` already reads as `s`: the overlay now sets `colorMode` (the take's stamp, absent = FADE) and `motionLaw` (the take's law). So `mode: s.colorMode` already replays the stamped mode with no further `liveLoop` edit; the second granted edit was satisfied outside the fence.
- Result: a stamped WASH take replays as WASH while the live setting is FADE; an unstamped take replays FADE while the live setting is WASH; a law-v0 take washes Euclidean on replay, a v1 take hop-ranked.
- Pinned in `gl/playback.selfcheck.mjs` ("replay: a take plays in its stamped colour mode and its stamped law"), which drives the real wash machine from the overlaid view and greps the `law: s.motionLaw` wiring.

## Choices for Matt (not decided)
1. One FADE / WASH / INJECT control (built, per the research update) vs a separate WAVE toggle.
2. v1 spans equal v0's (0.55 / 0.25 / 0.2). Kept so only the rank changes; retune is a one-row law edit.
3. WASH uses the hop **rank** (the update's instruction), not `wave.mjs`'s arrival jitter; WASH keeps its own seeded jitter span.
4. Project load now sets `colorMode` (absent → FADE). Previously loading a project left the live mode alone.

## Limitations
- Replay: `overlayScene` also sets `motionLaw` on the view; nothing else reads it.
- The retro ring (`retroCapture`) does not stamp `colorMode`; only deliberate takes do.
- Capture is resolver-level (no GPU), not a screen recording of the built app.
- Hop ranks are fixed at wash start; items that join mid-wash fall back to the Euclidean rank.

## Checks
- New: `engine/colorMode.selfcheck.mjs` (7), `gl/tintWash.selfcheck.mjs` (26, 9 new), `engine/motionLaw.selfcheck.mjs` (14, importer allowlist), take-manifest drift selfcheck (colorMode run), `projectDocument.fields` (class row pinned).
- Pins regenerated: selfcheck manifest, kc pin suites, take manifest.
- Lint 0 errors (11 baseline warnings), format clean, `npm run build` green.
- Replay follow-up: playback, tintWash, takeManifest, colorMode, motionLaw suites pass, plus every suite that references `liveLoop` / `playback`; lint 0 errors (11 baseline warnings), format clean, build green. Only `stillBakeWait` (known) failed.
- Full sweep (pre-follow-up, e2c5dbc): 973 pass; only the known environment failures (rollSafety, stillBakeWait). Grep of all suites for every touched file run via the sweep.
