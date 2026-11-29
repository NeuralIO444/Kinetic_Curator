# STAGING REPORT — #2508: Stress UX state limbo + inconsistent disabled messaging

Branch: `fix/2508-limbo-messaging`, branched from origin/main `577bdb36b39c135274cc96d80aa51db8bcf5f926` (verified by `git fetch` + `rev-parse` in the fresh worktree before branching). Issue read whole on GitHub (body; **no comments exist**).

## ⚠ JUDGMENT CALL — flagged prominently (voice-mix behavior choice)

The issue's expected line offers three lawful outcomes for the voice mix: it "either commits, prompts, or clearly explains itself." I implemented **explain + resolve at the ends of the road**, and deliberately did **NOT** implement an auto-commit/auto-resume timeout for a hand-scrubbed mix:

- A standing selfcheck (`layoutPress.selfcheck.mjs`, group 5) pins the **scrub-hold law**: "a mix scrubbed to 50% never lands on its own (the performer's hand holds it)" — the driver never touches a scrubbed mix across 200 frames. An idle timeout that lands or cancels a scrubbed mix would break that pinned law and override a deliberate performer's hold.
- What was actually broken (verified on the current tree, below) is that the hold was **silent** and the road had **no exits at its ends**: scrubbing to 100% did not commit anything. So:
  - the MixBar now carries a status line that explains a non-advancing mix and names its exits;
  - scrubbing to **100% lands** the mix (the exact one-undo-step landing the driver performs at t=1);
  - scrubbing back to **0% bails** to the committed state (the exact result of ✕).
- If Matt/coordinator prefer an idle auto-resume instead, that is a one-function change in `setVoiceMixT`/the driver — but it contradicts the pinned scrub-hold law, so it needs a ruling, not a builder's default.

## Root causes verified on the CURRENT tree (577bdb36)

### B19 — voice mix limbo
- `voiceSlice.setVoiceMixT` only rewrote `{t, auto:false}`. **No code path committed a scrubbed mix at t=1**: `commitVoiceMix` is called only by `useVoiceMixDriver`, and the driver returns immediately for `!mix.auto`. A mix scrubbed to 100% — or left at 50% — sat forever until the user found the icon-only ⏵/✕ buttons. The MixBar's only text was the slider hint "Drag to scrub the crossfade"; nothing said the mix was held, why, or how it resolves. (The "disappeared on its own after many minutes" in the session report is consistent with a later voice/layout press replacing the mix, or the held-at-t≤0 cut — the bar itself never explained anything.)
- An auto mix on a paused loop with t>0 also holds indefinitely (the #806 freeze-holds-dissolve law) — lawful, but equally silent in the bar.

### B17 — batch disabled messaging
- `canStartBatch` (useMediaExport.js) received only the shared boolean `isRendering`. That flag is raised by **three** different renders — RENDER STILL (`RenderFinalBlock`), RENDER MOVIE (`LoopCaptureBlock`), and BATCH itself (`BatchEditionBlock`) — and the gate labeled **all** of them "Batch already running". During a movie render no batch is running: the reason was untruthful, and it alternated with the paused-loop reason as states changed, which is the inconsistency Ember observed.
- The three reasons also had three different shapes ("Batch already running" / "Batch needs ACCUM off — …" / "Batch needs the loop running — …").

## What changed

**B19**
- `app/src/state/slices/voiceSlice.js` — commit body extracted verbatim into exported pure helper `landMixPartial(state)`; `commitVoiceMix` now delegates to it (no behavior change). `setVoiceMixT`: t≥1 → `landMixPartial` (fallback: cancel if nothing landable, so a mix can never sit at 100%); t≤0 → cancel partial `{voiceMix:null, activeVoiceId:null}`; mid-road unchanged (scrub-hold law intact).
- `app/src/hooks/useVoiceMixDriver.js` — new pure exported `voiceMixStatus(mix, running)`: scrubbed mix → "Mix held at N% — ▶ finishes it, ✕ keeps the current voice, or scrub to 100% to land it now"; auto mix while paused → "Mix held — the loop is paused; resume with Space and the crossfade finishes"; advancing/no mix → null.
- `app/src/panels/layout/MixBar.jsx` — renders the status line (`<div className="mix-status" role="status">`) when non-null; subscribes to `running`; header comment updated; also removed a pre-existing duplicated `className="mix-slider"` prop on the RangeRow (same value twice, zero behavior change).
- `app/src/styles/panels.css` — `.mix-bar` wraps; `.mix-status` is a full-width second row in dim 9px house style.

**B17**
- `app/src/hooks/useMediaExport.js` — `canStartBatch` takes `renderKind` and returns **one** reason in **one** shape, fixed precedence render → ACCUM → paused:
  - rendering: `Batch unavailable — a batch is already running` / `a still render is running` / `a movie render is running` / `a render is running` (unknown kind)
  - ACCUM: `Batch unavailable — turn ACCUM off first (trails would bleed across seeds)`
  - paused: `Batch unavailable — the loop is paused; resume with Space first (a paused loop never settles)`
- `app/src/state/slices/exportSlice.js` — new `renderKind` state beside `isRendering`; `setIsRendering` accepts the legacy boolean, `(bool, kind)`, or `{rendering, kind}`; kind is whitelisted to `still|movie|batch`, cleared when the flag clears. (applyAction already passes the payload through; no change needed there.)
- `app/src/panels/PipelinePanel.jsx` — `setRendering(v, kind)` emits `{rendering, kind}`.
- `RenderFinalBlock` raises with `'still'`, `LoopCaptureBlock` with `'movie'`, `BatchEditionBlock` with `'batch'`; BatchEditionBlock reads `renderKind` from the store and passes it to the gate. All `setRendering(false)` paths (including the watchdog-trip effect) clear the kind with the flag.

## Pins added / updated
- `src/hooks/batchGate.selfcheck.mjs` — matrix updated to the new reason strings; new sections: render-kind reasons (batch/still/movie/unknown/null), fixed precedence under simultaneous blockers (render > ACCUM > paused — exactly one reason), and store plumbing for `renderKind` (both payload shapes, bogus kind refused, clear-with-flag). Resume-edge section unchanged.
- `src/state/voiceSlice.selfcheck.mjs` — new #2508 section: scrub to 100% lands the target with mix cleared and exactly one undo step; scrub to 0% bails (committed state untouched, active voice cleared, no undo entry); mid-road scrub still holds at 50%.
- `src/hooks/useVoiceMixDriver.selfcheck.mjs` — new #2508 section pinning `voiceMixStatus` for all four states + source pins that MixBar renders the helper in a `.mix-status` element.
- Grep sweep before building (per standing rules): e2e + selfchecks for pins naming every touched file (`MixBar`, `voiceSlice`, `useMediaExport`, `exportSlice`, pipeline blocks), for `setVoiceMixT` callers (driver selfcheck, layoutPress — both use mid-road values, unaffected), and for the literals whose meaning changed ("Batch already running", "Batch needs…" — only the gate + its selfcheck). `layoutPress.selfcheck` scrub-hold group passes unchanged, proving the hold law survives.

## Verification (counts)
- Targeted suites: `batchGate` ✔ (5 sections), `voiceSlice` ✔, `useVoiceMixDriver` ✔, `layoutPress` ✔ (13 groups).
- Full manifest sweep: not completed by the original builder (placeholder left); recovery verification below covers the targeted suites plus every suite naming a touched file (16 suites, all green).
- `npm run lint`: 0 errors (11 pre-existing warnings, none in touched files).
- `npm run format:check`: clean (one selfcheck file prettier-formatted during the run).
- `npm run build`: see recovery addendum (green).
- Known environmental failures, base-identical on clean origin/main in this sandbox: `swarmWasm.selfcheck` and `rollSafety.selfcheck` (Playwright "Target page, context or browser has been closed" / WASM env) fail identically on an untouched detached main worktree — not this diff. `accumFeed.selfcheck` failed once during the first sweep under memory pressure and passes standalone (15 cases).

## Recovery addendum (recovery builder, 2026-11-29)

The original builder ended without committing; the full change sat uncommitted in this worktree. Recovery audit: issue #2508 read on GitHub (body matches this report; **no comments exist**); `git diff --stat` = exactly the 13 files named above, no strays, **no creature files** (`creatureRig.js`, expansion seam, scene-contract creature fields untouched); the voiceSlice diff is a verbatim extraction of the commit body into `landMixPartial` plus the endpoint resolution in `setVoiceMixT`, as described.

Re-verified on THIS tree:
- Targeted suites: `batchGate` ✔ (5 sections), `useVoiceMixDriver` ✔, `voiceSlice` ✔ (incl. the #2508 scrub-endpoint section), `layoutPress` ✔ (13 groups — scrub-hold law intact), `useMediaExport` ✔.
- Every other suite naming a touched file (11): audioRoutes, taxonomy, clock.capture, clock.inventory, exportStill, lootRun, midi, loisLines, projectFolderLive, bundleParts, earnedVoices — all exit 0.
- `npm run lint`: 0 errors, 11 warnings (pre-existing, in untouched files).
- `npm run build`: green (built in ~24s; only pre-existing chunk-size/dynamic-import warnings).
- Format: prettier `--check` on all 13 touched files is clean, and a full-repo `npm run format:check` completed clean on the third attempt (exit 0, "All matched files use Prettier code style!"; the first two attempts timed out at 240s+ under parallel-lane sandbox contention).
- Not run by recovery: the full manifest sweep (the two known environmental failures, swarmWasm/rollSafety, were not re-checked).

QA fix (2026-11-29): `voiceMixStatus` scrubbed+paused variant now appends "— the loop is paused, so ▶ needs Space first" (▶ alone cannot finish a mix on a paused loop); pin updated to assert the paused variant names Space. Wording only, no behavior change; useVoiceMixDriver/voiceSlice/layoutPress suites, eslint, and prettier on the touched files all green.

## NOT done
- No PR opened (coordinator publishes). No e2e spec added — the behavior is pinned at the store/gate level in selfchecks, matching how #569/#1935 pinned these same mechanisms; a live-browser double-check of the MixBar status line + batch hint on the hosted build is recommended for the coordinator's QA pass (UX-eight standing rule).
- Exclusion honored: no creature files touched (`creatureRig.js`, creature expansion seam, scene-contract creature fields untouched).
- No change to the driver's advance/ceiling/held-cut logic, the #806 freeze-holds law, or the #1935 bounded crawl.
