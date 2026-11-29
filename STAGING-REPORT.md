# STAGING REPORT — #2506: footer Rules button disappears after Ollama connects, tooltip stale

Branch: `fix/2506-rules-button`, off origin/main `577bdb36` (verified by fetch + rev-parse before branching).
Worktree: `~/workspace/kc-2506-build` (dedicated). No PR opened — coordinator publishes.

## The issue (verbatim title)

"Stress UX: footer Rules button disappears after Ollama connects, and its tooltip is stale"
(B12 + B13 from Ember's 2026-11-24 live stress session on hosted build f260b74. Issue read whole on
GitHub: body only, no comments.)

## Root cause — verified on the current tree

- **B12 is structural.** The footer backend indicator (#2078, `app/src/curator/backendIndicator.mjs` +
  `app/src/components/BackendIndicator.jsx`) is ONE button whose letter morphs with the answering
  backend: R on the rules, O while Ollama answers, A while Apple Intelligence answers. The R *is* the
  Rules entry (its click opens the MEGAMIND tab, where the link/rules state lives), so the moment a
  model connects, the R — and with it any visible Rules entry — is gone from the footer.
- **B13 is a publish-lag.** The button's title derives from the last `mind:status` payload, and
  `startMind` (`app/src/curator/mindLive.js`) only republishes that status at boot and on `CLOCK_BAR`.
  A MEGAMIND Connect writes the capability registry and emits `megamind:link`, but nothing republishes
  `mind:status` on it — so the description keeps reading "Rules — no model linked" until the next bar,
  and indefinitely while the loop is paused (no bars). That matches the stress observation exactly
  (connected qwen3-vl:8b-instruct tier A, R description still "no model linked").

## What changed (5 files)

1. `app/src/curator/backendIndicator.mjs` — new pure derivations, ruled strings untouched:
   - `rulesIndicatorFor(status, panelAvailable)`: the permanent Rules button — glyph always `R`; on the
     rules its title is byte-identical to today's R title ("Rules — no model linked — click to open …");
     while a model is linked it names the link in the backend detail's own words ("Rules — Ollama ·
     qwen3-vl:8b-instruct · tier A linked — click to open the MEGAMIND tab"; Apple likewise; bare
     statuses degrade honestly, no invented segments). Destination suffix follows the #2077 gate as before.
   - `footerIndicatorsFor(status, panelAvailable)`: the footer cluster as an ordered list — Rules first,
     always; the backend letter beside it while a model answers. On the rules the single R is both, so
     the boot footer is unchanged; connecting *adds* O/A instead of replacing R.
   - `indicatorFor` refactored onto a shared `detailFor` helper — output verified string-for-string by
     the pre-existing pins (all still pass unmodified).
2. `app/src/components/BackendIndicator.jsx` — renders the `footerIndicatorsFor` cluster (fragment of
   micro-btn buttons, same dress, same click: MEGAMIND tab via `requestDevPanel('megamind')`, else
   Settings). No new state or selection logic.
3. `app/src/curator/mindLive.js` — `startMind` also republishes status on `Events.MEGAMIND_LINK`
   (unsubscribed in stop). `publishStatus` is a no-op when the selection hasn't moved, so the in-flight
   rule (#2078 §4) still holds: intent publishes nothing, a landed connect/disconnect publishes at once.
4. `app/src/composition/eventRegistry.js` — MEGAMIND_LINK's handler entry updated from null to
   `['curator/mindLive.js']` with the note extended (the registry selfcheck requires claimed handlers
   to be true, and forbids unlisted ones).
5. `app/src/curator/backendIndicator.selfcheck.mjs` — the #2506 pins (below).

## The pin

`backendIndicator.selfcheck` 7 → **10 checks**:
- "rules button: permanent R, and its title names the actual connection state" — exact titles in both
  states × both click destinations, Apple state, bare-status degradation.
- "footer cluster: R before AND after connect" — `[R]` on rules / no status, `[R, O]` on Ollama,
  `[R, A]` on Apple, exact titles.
- "link event: connect republishes mind:status at once (paused or not)" — real Ollama adapter + real
  mind chain + real `startMind`: registry write + `MEGAMIND_LINK` emit with **no CLOCK_BAR anywhere**
  moves the published status to ollama/tier A, `getMindStatus()` follows, the footer cluster reads
  R + O with the R title naming the link; a repeat link event publishes nothing; disconnect returns
  the status (and the cluster) to rules.
- Wiring pins extended: component renders `footerIndicatorsFor(`, mindLive subscribes
  `on(Events.MEGAMIND_LINK`.

## Verification (all in this worktree, against current main)

- `backendIndicator.selfcheck`: **10 checks passed** (baseline on clean main: 7).
- Neighbouring suites naming every touched file (grep over `*.selfcheck.mjs` for mindLive /
  eventRegistry / BackendIndicator): all green — audioBus 3 · busChain 14 · eventRegistry ok
  (179 events) · wireUndefendedPayload 1 · canonBus ok · directorRoom 7 · megamindLink 21 ·
  megamindVoice 17 · mind 16 · mindApple 7 · mindConduct.apple 6 · mindFace 7 · mindPresence 18 ·
  trioAcceptance ok · foldInCensus 11 · callsignSweep 20 · personaArchive 18 · wireLive 30.
- e2e grep: no spec pins the indicator's glyph/title; footer-text specs (seed readouts) are unaffected.
- `npm run lint`: **0 errors** (11 warnings, all pre-existing in unrelated files).
- `npm run format:check`: **all files pass** (prettier --write applied to the two files I touched
  that needed it, then the suite re-ran green).
- `npm run build`: **succeeds** (only pre-existing INEFFECTIVE_DYNAMIC_IMPORT warnings).

## Scope discipline / what I did NOT do

- Exclusion honoured: no creature files touched (nothing near creatureRig.js, the expansion seam, or
  scene-contract creature fields — #2568 lane untouched).
- #2564 lane honoured: no MasterBar / FX-bar / footer-layout changes; the footer change is confined to
  the BackendIndicator cluster in the right-hand span (one extra micro letter while connected).
- The #2078 ruled strings for the backend indicator itself are unchanged, string-for-string.
- No behaviour change to the mind, the chain, or the link — only *when* the already-derived status is
  republished (on the link's own event, through the same idempotent publish path).
- Did not run the browser e2e suite or a live hosted-build drive: the pin is a node selfcheck over the
  real adapter/chain/startMind path (the repo's idiom for this surface); the coordinator's live
  double-check on the hosted build remains the UX-eight standard step after merge.
- `app/package-lock.json` noise from `npm install` (a single "license" line) was reverted — not part
  of this change.

## Rebase rescue note (coordinator, 2026-11-29)

Rebased onto current origin/main 2bcab939 (main had moved via merges #2575–#2580; the PR was CONFLICTING). One conflict only: this file, add/add — resolved by keeping this PR's own #2506 report (main's copy was the #2570 report, preserved in main's history). All five code files auto-merged and were verified byte-identical to the original PR head 57827042 — the fix's behavior and scope are provably unchanged. Publish ritual on the rebased tree: npm run lint exit 0 (0 errors, 11 pre-existing warnings); npm run format:check pass; backendIndicator.selfcheck 10 checks passed; all 18 neighbour suites naming the touched files green. Full sweep: 774/858 entries accounted for, failures only environmental (swarmWasm — cargo not on PATH in the sandbox; rollSafety, gl/accum, gl/pausedRecallPresent — headless crashes under memory pressure, same signatures recorded on main's own staging reports). CI is authoritative for those.
