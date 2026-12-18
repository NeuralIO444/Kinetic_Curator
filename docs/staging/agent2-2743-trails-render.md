# TL4.2 (#2743) — trails: GL line render behind TRAILS

Branch `agent2/2743-trails-render`, stacked on `agent2/2742-trail-record` (8c00d96). No PR, no merge. Builder: Sonnet 5.5 (QA must be a different model).

## What it does

With the TRAILS dial above 0, every moving keyed citizen leaves a thin, crisp, tapering line in its own ink that lingers, then dissolves exactly to nothing, drawn **behind** the marks. Dial 0 / absent is the legacy path: no input key, no snapshot key, no payload key, no GL state touched (selfchecked byte-identical).

Chain: `liveLoop` stamps `trails` (+ `trailsShed`) into the resolver input -> `liveResolve` folds the finished shown items into `engine/trailStage.mjs` (wraps `kc-trail/1`) and publishes `entry.trails` -> `liveLoop` (after WASH/INJECT/FADE) packs segments with `gl/trailLines.mjs` into `payload.trails` (out of band, the fieldBody precedent, not in the take hash) -> `renderer.mjs` `trailLine` program draws them right after each layer's clear.

## Fence grants used (Matt, in chat 2026-12-15; **not yet recorded on #2743**)

`gl/liveResolve.mjs` and `gl/liveLoop.mjs`, for this PR only. `particles.js` untouched. Please record the grant on the issue.

## Files

- new: `engine/trailStage.mjs`, `gl/trailLines.mjs`, `gl/trailShaders.mjs`; selfchecks `engine/trailStage.selfcheck.mjs` (9), `gl/trails.selfcheck.mjs` (9 groups incl. real GL)
- changed: `engine/trail.mjs` (dial seat: `setLingerBeats`, `lingerBeats`, `has`), `gl/liveResolve.mjs`, `gl/liveLoop.mjs`, `gl/sceneContract.js` (`trailsShed`), `gl/renderer.mjs` (program, `drawTrails`, payload read, `ribbon` passthrough), `gl/parity/{glDriver.mjs,glHarness.html}` (ferry trails + ribbon), `gl/parity/corpus.mjs` (`KNOWN_DIVERGENCES` `trails-gl-only`), dial: `data/layout-modes.js`, `panels/layout/AppearanceSliders.jsx`, `agentUi/uiRegistry.mjs`
- legit re-pins: `composite.selfcheck` (nine -> ten programs), `modeStops.selfcheck` (TRAILS on the shelf census), `measuredCosts.mjs` hand row `renderer/trailLine` (0.15 ms estimate, like bloom; **not measured on the rig**; `npm run measure-costs` would drop the hand rows, so I did not commit its output), regenerated manifests (selfcheck system, record index/contracts, agentUi manifest and dependants)

## Decisions (Matt's grill answers)

Linger-only dial (0 off, 1 = full 4 beats; width/taper fixed). Break a stroke on a deal/cut/wrap (record's teleport rule). New GL pass. Behind the marks. Default 0.

## Things you should know

- **The dial has NO `DEFAULT_LAYOUT_PARAMS` entry** (the scanography precedent: absence = 0). A default would have forced cutting recipe-defaults epoch 2 and changed how every old v1/v2 link decodes; the suites caught it. Consequence: `layoutParams.trails ?? 0` everywhere. It is a layout param, so it is already saved in the project; **no new gate, no `projectDocument` scene/rig row needed** (the issue says gates get one; this is a dial, not a gate — flag if you disagree).
- **Governor:** one rung, `trailsShed` = perfTier1 AND quality performance (the contact shadow's rung), tier 2, shed as ONE piece (`shedTo(0)`), released when the rung lifts. The 64x48 ceiling stays. Cost tier registered in the program entry (tier 2); costTiers selfcheck green.
- **Who leaves a line:** keyed items that actually move (anchor displacement > 0.5 px, so slow movers still qualify; a mark that never moves takes no slot). Creatures leave ONE line (body only; `:halo:`/`:rig:` parts skipped); items sharing a key (construct pieces) are not citizens. **Not verified:** which resolver items cast heroes/beasts produce; swarm agents are not resolver items.
- **Ordinary grid marks barely draw a line**: they drift ~0.13 px/frame, so at 10 px spacing / 4 beats the line is 1-2 samples. TRAILS shows on real movers. This is the main thing to judge in the live app.
- Joints: quads have butt ends (no overhang) to avoid beaded double alpha; a sharp bend leaves a sliver.
- GL-only: `KNOWN_DIVERGENCES` `trails-gl-only`; the print/SVG path draws none. **Stills/exports draw no trail** (nothing passes the payload); the rehearse-K choice stays open.
- Restoring a snapshot keeps lines for citizens already in the record; slow movers not yet in the record re-anchor from the restore frame (stage `seen` anchors are not snapshotted).

## Choices for Matt (provisional taste values)

Head width = 0.12 x drawn size (min 1.5 px); head opacity = 0.6 x the mark's own alpha; spacing 10 px, linger 4 beats, exponential k=4, taper head-wide/tail 10%, caps 64 x 48; shed rung = the contact shadow's; `renderer/trailLine` cost 0.15 ms estimate. Opinion (mine): spacing 10 is coarse for slow movers; 5-6 px would draw drifting marks, at 2x the segments.

## Verification

lint 0 errors / 11 baseline warnings; format:check clean; build green. Full sweep at the first wiring head: failures were all caused by the default key and manifests/pins listed above (fixed, re-run green) plus the known `rollSafety`, `stillBakeWait`. After the fixes I re-ran the affected suites plus targeted GL suites (list in the handoff). Capture: `docs/captures-2743-trails-render/` (scripted movers, see its README).
