# Next-generation feature issues

Drafted from the realtime-core / pause-and-render-high-res direction.
See `NEXTGEN_SPEC.md` for the full reasoning.

## Live queue snapshot (2026-12-16)

The ledger of record is GitHub's open-issue queue: **101 open issues**, 2 open PRs. The tables below are the historical next-gen ledger (complete); this snapshot is the current state.

**Open PRs**
- #2866 — teamLab TL3.1, the pure lifecycle record (#2739). Review lane: Matt merges.
- #2864 — the Look-reset completion on the roll and sweep roads. No-review lane, auto-merge armed; lands on a green browser run.

**teamLab publish train (epic #2717)** — built by Claude on stacked branches, QA'd firsthand by Ember, publishing one PR at a time in order. On main: TL1.1–TL1.4 (motion law), TL2.1–TL2.3 (bloom). In review: TL3.1. Built + QA-green, waiting their turn: TL3.2 (lifecycle stage; owes a wither film with its PR), TL3.3 (touch transforms), TL4.1 (the trail record), TL4.2 (trails render), TL4.3 (beast signature trails), TL4.4 (trails integration law), TL5.1 (the pure wave front), TL5.2 (WASH ripple — its `liveLoop` wiring was granted 2026-12-16 and is being finished). Unbuilt: TL5.3 (#2751), TL6.1 (#2752), TL6.2 (#2753), TL6.3 (#2748), TL7.1 (#2749), TL7.2 (#2750), TL8.1 (#2755), TL8.2 (#2756), TL9.1 (#2757), TL10.1 (#2758), TL10.2 (#2759).

**Waiting on Matt**
- The TASTE v5 retrain — gates the #2707 CURATOR build.
- The magnets GPU baseline on the Mac Studio (`tools/gl-inspector` bench) — gates the #2781 Job 3 acceptance captures. The CAST half of that gate cleared 2026-12-14.


## Status

**Kernel v1 complete.** K0–K5 all shipped; epic #57 closed.

| # | Title | Outcome |
|---|--------|---------|
| #58 K0 | Channel RNG + index-stable density/attrs | **Shipped** |
| #59 K1 | Instanced noise | **Shipped** |
| #60 K2 | Sampler protocol + stratified | **Shipped** |
| #61 | Golden + CHANGELOG 0.9 | **Shipped** |
| #62 K3 | Scalar fields — CA density sampling | **Shipped** |
| #63 K4 | Particle bake — deterministic swarm stills | **Shipped** |
| #64 K5 | Colour assignment channel | **Shipped** |

**Colour authoring complete.** P0–P5 all shipped; epic #50 closed.

| # | Title | Outcome |
|---|--------|---------|
| #51 P0 | Reveal full active palette | **Shipped** |
| #52 P1 | Palette overrides + slot edit | **Shipped** |
| #53 P2 | Project JSON round-trip | **Shipped** |
| #54 P3 | paletteShift in the UI | **Shipped** |
| #55 P4 | User palette library | **Shipped** |
| #56 P5 | Harmony tools | **Shipped** |

**Backend v2 (`studio/`) complete.** Epic #73 closed. See
[docs/archive/BACKEND_V2_PLAN.md](docs/archive/BACKEND_V2_PLAN.md).

| # | Title | Outcome |
|---|--------|---------|
| #74 A | Headless render farm (Node kernel → resvg → ffmpeg) | **Shipped** |
| #75 B | The Curator — CLIP taste model | **Shipped** |
| #76 C | Geometry — blend + asset audit | **Shipped** |
| #77 D | Generative assets, behind a mandatory gate | **Shipped** |

Track E (live compute acceleration) was **declined**, not deferred — see
BACKEND_V2_PLAN §3.E.

0.8 next-gen table also shipped (render, weights, project, batch, accum,
setlist, CI).

## Open — what matters next

Authoritative sequencing and issue map:
**[docs/archive/NEXT_PHASE.md](docs/archive/NEXT_PHASE.md)** (kernel v2 remainder, studio harden, live survivability).

Primary tracks:

1. **#108 Kernel v2** — swarm SoA + bake under budget, then EvalContext / Worker ABI (steps 5–6; 1–4 done, step 3 rejected).
2. **#106 Studio harden** — sanitize, timeouts, batch resume, repro sidecars; viable 4K / batch / video.
3. **#107 Live harden** — state firewall, life drift out of document state, fail-soft canvas (share normalize with #106).
4. **#109 Moth Bodies** — second ladder + paint `u` (after columns are stable).

## WebGL export spine — shipped 2026-09-17

The WebGL work order (labels `order:01`–`order:19`) replaced the SVG/resvg
finals path with a WebGL2 GPU pipeline. All phases merged to main; the SVG
emitter is now a dev-only parity reference.

| # | Phase | Outcome |
|---|--------|---------|
| #186 | Phase 0 — contracts + parity harness | **Shipped** (`docs/GL_CONTRACT.md`, `app/src/gl/parity/`) |
| #187 | Phase 1 — texture-atlas asset rendering | **Shipped** |
| #193 | Shader debug harness | **Shipped** (`docs/SHADER_DEBUG.md`, dev-only) |
| #194 | JS↔GL bridge | **Shipped** |
| #195 | Effect-authoring template | **Shipped** |
| #196 | Shared GLSL chunk library | **Shipped** |
| #188 | Phase 2 — GPU FX library (10 effects) | **Shipped** |
| #189 | Phase 3 — layer compositing + mattes | **Shipped** (#154 absorbed — do not build separately) |
| #190 | Phase 4 — GPU accumulation + bloom | **Shipped** (#169 absorbed — do not build separately) |
| #191 | Phase 5 — finals via GPU readback (1×–8K) | **Shipped** (#176 absorbed — do not build separately) |
| #192 | Phase 6 — SVG retirement + governor retune | **Shipped** |

Absorbed (closed, do-not-build-separately): #154 (into Phase 3), #169 (into
Phase 4), #176 (into Phase 5).

## Status 2026-09-23 — this queue is history, not orders

Everything above shipped. Current sequencing lives in [`docs/ROADMAP_V1.md`](docs/ROADMAP_V1.md); current work lives in open GitHub issues. Notes on the old tail this replaces: #177 closed, #103/#104/#158 states changed since, and the modulation matrix exists as the PATCH system (MOD/FIELD/FEED + matrix overview) — do not re-file from this file.

## Status 2026-11-11 — the live queue, grouped

This file remains history. The ledger is GitHub's open-issue list — **36 open** at this sync. In groups:

- **Motion Core (#2109, epic)** — P0, P1 and P3 shipped 2026-11-11. Remaining: P2a/P2b adapters (#2113, #2114), P4 break-up (#2116), P5 stacking (#2117), P6 phrases (#2118), P7 figures (#2119).
- **MegaMind tail** — #1525–#1527 stay open for Matt's on-device acceptance session only (all code merged). In the publish line behind them: the footer backend indicator (#2078) and the panelGraph stripper fix (#2083), both built and QA-passed. The embeddings cache policy (#2086) waits on Matt's ruling.
- **Mind** — #2069 held on Matt's verdict; its reach diagnosis is #2075. Trio follow-through: #2092 (PR 1 of 3 merged), #2094 (diagnosis delivered), #2095 (rulings recorded, build to come).
- **Canon follow-ups** — #2104 (a world record, spec only), #2105 (asset-family mapping), #2106 (more baselines), #2107 (three styles with no chapter — needs Matt's ruling), #2108 (constructs, spec only). Directed work only; nothing here starts itself.
- **FIELD neighbour** — #2100: kc-neighbor is built and tested but FIELD still runs the JS loop; Matt ruled 2026-11-11 — wire it only if `applyField` measures ≥1 ms/frame in a two-swarm scene.
- **Standing / deferred / hardware** — #608 (Syphon, deferred by Matt), #617 (MIDI hardware acceptance), #1183 (one petri dish — FX-as-weather slices stacked locally), #1298 (WebGPU path, deferred by design), #1312 (iPad WebView worker verification), #1479 (loot folder pipeline tail), #1598 (dish shapes), #1710 / #1711 (projects as folders), #1719 (real-hardware performance numbers), #1796 (pattern × dish), #1863 (Strandbeest epic — open thread: mass-based push between beasts).

## Status 2026-12-01 — the live queue, grouped

Still history below the line; the ledger is GitHub's open-issue list — **57 open** at this sync, with **7 PRs in flight**. Closed since the last sync: the Motion Core epic (#2109 — P2/P4–P7 all landed), the Strandbeest epic (#1863), MegaMind (#1525 — device acceptance done), the embeddings cache policy (#2086 — fixed, PR #2164), the Canon world record (#2104), the chapterless styles (#2107), projects as folders (#1710, #1711).

In flight (open PRs at this sync):

- **Casting C0–C2** — PRs #2620, #2639, #2636: the cast record + hero role, the CAST toggle, castStage.
- **#2608** — PR #2622: MORE ▸ opens the layout modes that have no tile.
- **Rebuild B2** — PR #2643: petal and arc pieces, dashes on lines and paths.
- **#2638 fix** — PR #2644: a paused stage presents one still per change and skips no-op rebakes.
- **Docs** — PR #2592: the K1 S3 / #2178 fine-field draw marked superseded by the clump retirement.

The open queue, in groups:

- **Casting (epic #2594, C0–C14)** — heroes, a lead and room on the stage. C0–C2 in PR (above); C3–C13 filed and unbuilt (#2598–#2606): placement integration, the live wire, type as hero, the take stamp, Book → Look → Voice, per-chapter cast stock (data drafts wait on Matt's yes), QUEEN recasts, the TASTE hierarchy judge, the cast list, the MORE ▸ tile.
- **Rebuild (#2617 program)** — B0/B1 landed 2026-12-01; B2 in PR; B3 the bake at the IoU gate (#2632) and B4 the break-up release (#2633) filed; hardening filed (#2646 finite-magnitude clamp, near-full arcs, zero-dash cap; #2647 a dash field on ring and arc). The record itself is a **needs-call** — #2617 waits on Matt.
- **Paused-stage cost** — #2638 (fix in PR #2644) and #2645 (a paused still of the boot population is one expensive frame; the roll-flash specs can't move to the paused boot yet). Standing suspect on the runner: #2591 (wetlab-construct hangs after reload on a crawling stage).
- **Full WebGL program (#2180)** — the kernels are built behind flags; the epics stay open for live wiring: K1 fluid (#2186), K2 culture (#2187), K3 swarm (#2188), WS2 GPU presentation simulation (#2181), the ferrofluid fine-field remainder (#2178). Plus the rig spawning remainder (#2168 — the moth and the dish creature as pure rig).
- **CULTURE remainder** — #2473 (Strandbeest S5: trails + family signature curves), #2474 (one dish remainder: MATH as forces/tone, the rift, FX as weather). PATTERN × dish (#1796) — slices 1–4 landed (the disturbance ledger, the hand dents the ground); the epic stays open as the roadmap.
- **Persona interface** — #2461: the registries slice landed (PR #2471); the rest of the surface is unbuilt.
- **Loot pile (specced, waiting)** — per-persona gradient-boosted heads (#2362), Astryx (#2444), Slicer (#2466), the trend family (#2408 with #2412–#2417), Spectral.js pigment mixing (#2361), scanography (#2252), finger painting / hand tracking (#2153).
- **Stage / panel builds filed** — constructs stage mapper + gated liveResolve hook (#2373), asset panel redesign (#2543), TEST DRIVE T1–T3 (#2342–#2344).
- **Held / parked / hardware** — #2069 (STIMULI conducting — Matt's ears), #2156 (parked: engineering diagnostics handoff), #608 (Syphon), #617 (MIDI hardware acceptance), #1312 (iPad WebView worker verification).

## Possible follow-ups (not filed)

- WEBM recorder sampling the ACCUM canvas (capture graph)
- Continuous high-res accumulation (memory cost)
- Expose `stratified` in Layout mode UI

See [docs/BUGLIST.md](docs/BUGLIST.md) and [docs/archive/NEXT_PHASE.md](docs/archive/NEXT_PHASE.md).
