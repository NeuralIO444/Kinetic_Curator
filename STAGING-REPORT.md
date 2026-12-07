# STAGING REPORT — #2674 stage-side camera button

**Branch:** `feat/2674-camera-button`, off origin/main `ea66ef22` (#2252 scanography merge).
**Status:** pushed with PR (review lane — Matt merges). This file replaces the
#2252 staging report in the worktree, per the per-slice convention; the #2252
report already landed with its own PR.

## The spec, in the issue's own words

Matt's request (2026-12-06): "add a small Camera icon or something so it is easy
to render stills — so I don't have to go into the pipeline panel." A small
camera-icon button on the always-visible canvas header bar, beside RESET VIEW /
BG: PALETTE, firing the SAME render-still action as the Pipeline panel's RENDER
STILL button — same code path, same current panel settings (1x/2x/4x scale,
accum on/off). No new render path, no new settings. Disabled/honest state while
a render is in flight, mirroring the panel. Acceptance: the still is identical
to the panel's (same seed-named output); a selfcheck or e2e pin covers the
wiring (the icon calls the panel's render action, not a copy of it).

## What was built

- **One shared action.** The panel button's run logic moved, behaviour
  unchanged, into `app/src/hooks/renderStill.mjs` as `runRenderStill(...)`. It
  owns the in-flight guard, the `EXPORT_RENDERING` flag emits (byte-identical
  payloads to the panel's old `setRendering` wrapper), the `renderFinal` call
  at the current settings, the `EXPORT_SNAPSHOT` emit on the thumbnail, and
  the failure path (`console.warn` + `onError`).
- **Panel door.** `RenderFinalBlock.jsx` now calls `runRenderStill` with its
  existing error state as `onError`; its failure line, 6-second timer, button
  label logic and resolution matrix are untouched. `PipelinePanel.jsx` no
  longer passes the now-unneeded `setRendering` prop to this one block
  (LoopCapture and Batch keep theirs).
- **Header door.** `CanvasPanel.jsx` gains a camera-icon chip button directly
  after the BG chip: an inline SVG camera glyph, `aria-label="Render still"`,
  a title naming it as the same action as Pipeline ▸ RENDER STILL. It selects
  `seed`, `exportResolution` and `isRendering` from the same store the panel
  reads, and passes the `palette` / `layoutParams` / `glLoopRef` the panel
  already holds. Disabled (and dimmed) while any render is in flight; a failed
  render shows a "render failed" pill beside it for 6 s with the message on
  the title, mirroring the panel's honesty.
- **Registry.** The new control is registered as `canvas.render-still` in the
  agent UI registry (334 controls, was 333); `agentUi.manifest.json`
  regenerated with the established write script.
- **Contract regenerations (mechanical).** Registering the new suite moved
  the selfcheck-system contract; the panels/hooks and full-instrument pin
  manifests were regenerated with their write scripts and re-verify
  byte-pinned.

## The pin

`app/src/hooks/renderStill.selfcheck.mjs` (17 checks), registered in
`app/selfcheck.manifest` next to `useMediaExport`:

- Source: `renderStill.mjs` is the only one of the three surfaces importing
  `renderFinal`; both buttons import and call `runRenderStill`; neither
  touches `renderFinal`/`captureStill` directly; the header button's label,
  its `disabled={rendering}` binding and its store reads are pinned.
- Behaviour: a call while a render is in flight is a silent no-op (returns
  false, zero flag emits, no error); a call with no live loop fails through
  `onError` with the loop's message and still raises then clears
  `EXPORT_RENDERING` in order (`{true, 'still'}` → `{false, null}`).

## Verification (all on this tree)

- `renderStill.selfcheck` — ok (17 checks)
- `uiRegistry.selfcheck` — OK, 334 controls, 14 panels
- `uiManifest.selfcheck` — 11 checks passed
- `kcContractPin.selfcheck` — OK, 22 sections (21 covered, 1 excluded), 14 contracts pinned
- `kcPanelsHooks.selfcheck` — OK, 106 panel components, 28 window hooks
- `selfcheckManifest.selfcheck` — 11 checks passed
- `casingInCss.selfcheck` — ok (no new case calls; CanvasPanel baseline untouched)
- `useMediaExport.selfcheck` — pass
- Targeted sweep of every suite that names a touched file (23 suites,
  including exportStill, playback, qaRegression, foldInCensus, dishPins and
  the whole remaining contract family: kcToolingBelt, kcRecordIndex,
  kcRecordContracts, kcProjectFormats, kcTauriLoot, kcKernelHosted,
  kcDocsBorderline, runSelfcheck) — 23/23 PASS
- `npm run lint` — 0 errors, 11 warnings (the standing baseline; the visible
  warning is in untouched LootRow.jsx)
- `npm run format:check` — all files Prettier-clean
- `npm run build` — succeeds (two pre-existing INEFFECTIVE_DYNAMIC_IMPORT
  warnings in untouched files)

Sandbox note: a full 904-suite serial sweep was started and abandoned — in
this sandbox it runs at a small fraction of CI speed (the Playwright-bearing
suites take minutes each under the shared 1.5-CPU cell). The one failure it
reached before the stop was `swarmWasm` ("cargo not found on PATH"), a member
of the A/B-proven environmental trio, unrelated to this slice. CI's
selfcheck-browser + lint-build-selfcheck jobs are the full-sweep authority.

## Screenshots

Before/after of the canvas header, captured from production builds of base
`ea66ef22` and this branch via vite preview + route interception
(Playwright bundled Chromium, SwiftShader):

- before: header reads `RESET VIEW · BG: PALETTE · 1000×700 · N nodes` — no
  camera button (DOM probe: `cameraPresent: false`)
- after: the camera chip sits between `BG: PALETTE` and the `1000×700` pill
  (DOM probe: buttons `["reset view", "BG: PALETTE", "Render still"]`,
  `cameraPresent: true`, `cameraDisabled: false`)

Files: `goals/kinetic-curator-generative-art-instrument/hidden_files/2674-shots/`
(`before-header.png`, `after-header.png`) in the coordinator's workspace.

## Judgment calls

1. **The shared action owns the flag emits.** PipelinePanel's `setRendering`
   prop became unnecessary for this one block and was removed from that call
   site only — the alternative (each surface re-wrapping the emit) would have
   left two copies of the flag plumbing for the two doors to drift on.
2. **Icon-only button.** The header chips are text; the issue asked for a
   camera icon, so the button is the glyph alone with an aria-label and a
   full-sentence title. If Matt wants a "STILL" word beside it, that's a
   one-line follow-up.
3. **No e2e spec.** The wiring pin is a selfcheck (source + behaviour), per
   the acceptance's "a selfcheck or e2e pin" — the selfcheck's behaviour half
   exercises the real action against the real event bus, which an e2e click
   in the sandbox's starved browser could not do more honestly.
