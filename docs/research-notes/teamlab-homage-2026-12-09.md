# teamLab homage research for the KC-1 teamLab epic (#2717)

Date: 2026-12-09. Read-only research: no commits, no issue edits.
Code base: `docs/teamlab-spec` branch @ `4eaf50c` (main `350f42d` + the spec commits). Every file:line below was verified on that tree.
Rulings R1–R11 in `docs/design/teamlab-spec.md` are treated as fixed. Where a finding brushes against one, it is marked as a note, not a reversal.

---

## Summary (recommendations)

1. **Slice 5 is mostly built already. Re-scope it; do not build it again.** The `WASH` colour mode (#624, `app/src/gl/tintWash.mjs`) is a palette ripple. It starts at the stage centre (`CX=500, CY=350`, tintWash.mjs:59-60), adds a seeded per-item jitter, rides the Spine D per-instance tint, and is already wired in `liveLoop.mjs:1407-1409`. It is also a persona-reachable top-bar control (`agentUi/uiRegistry.mjs:240-251`). `beatChoreo.mjs` already runs item-morph starts as a wave that radiates outward (#951). Recast TL5.1–TL5.3 as: WAVE = WASH, saved and stamped; add a neighbour-chain rank (the teamLab mechanism); and the choreo takes its origin from the stage centre.
2. **TL2.1 should not build a downsample/upsample blur pyramid.** The instrument removed gaussian blur in #308, and the halo shader says so (`gl/effects/fxShaders.mjs:577-579`). Bloom should reuse the sanctioned ACCUM mip-chain bloom (`gl/accum.mjs:52-55`), the #1801 highlight soft-ceiling (`accum.mjs:192`), and the existing OKLCH chunk (`gl/effects/chunks.mjs:169`). Halo goes pastel because of its per-channel `min(lit, src.a)` clip (fxShaders.mjs:620). The fix is chroma-holding in OKLCH, not a wider blur.
3. **The motion law's site table is stale and missing one hard cut.** SHUFFLE/seed has been in `morphSig` since #471 (`liveResolve.mjs:1849-1858, 1874-1877`), so it already dissolves whenever MIX > 0. The live hard-cut sources are three: `mixSeconds = 0` (`paletteMix.mjs:21`); the **BEAT glitch ceiling**, where any tempo past ~160 BPM forces `paletteMixSeconds = 0` (`state/slices/layoutSlice.js:1400`, `gl/beatClock.mjs:25,52`); and any pattern SHUFFLE path still unchecked. TL1.2 must cover the BEAT ceiling.
4. **"Stillness grows, movement scatters" is the teamLab behaviour that recurs most often, and the epic misses half of it.** It appears in Flowers and People, Flowers Bloom on People, and Graffiti Nature. KC-1 already has the stillness signal in the DISH LIFE idle clock and touch bus (`engine/dishLifePhase.mjs:19,29`, `engine/dishLifeTouch.mjs`). Proposed new slice A wires it into lifecycles under the existing LIFECYCLE gate.
5. **teamLab propagation follows a nearest-neighbour chain, not a radius.** In Bubble Universe and the Resonating Lamps, light passes to the nearest (or two nearest) element, one hop at a time. TL5.1 should rank items by hop count along a nearest-neighbour chain from the centre item. Distance-over-speed stays as the fallback. This keeps R6 (centre origin) and honours the mechanism.
6. **The "rock in the stream" should deflect the flow, not repel it.** teamLab says people block the flow like a rock and it changes around them. KC-1 already has the radial push (flee = negative `seekGain`, #584, `particles.js:1349-1356`) and a "carry, don't push" current law (`engine/dishCurrents.mjs` `advectAxis`). TL6.1's `part` term should be a target velocity deflected tangentially around the disc and fed through `advectAxis`. The obstacle path must also reach the GPU and culture swarm attractor paths (`gl/swarmSim.mjs`, `gl/gpuSwarmHost.mjs`, `gl/cultureSwarmHost.mjs`).
7. **Lifecycles should reuse existing folds rather than invent one.** Scatter/settle triggers already exist as a recorded counter fold (`engine/motionCore/breakTrigger.js`, the `assemble` kineme #2116). The M4 break-up fold already rides the resolver snapshot (`engine/gaitBreakup.js`). Plain marks have no M4 pieces, so TL3.2 needs a fallback for them: the `scatter`/`assemble` kineme, or the itemMorph leaver exit.
8. **TL4.3 should reuse `footSignature`, not hash genes into curve parameters.** The signature is already the solver's own computed foot curve, "never approximated" (`engine/beastTrails.js:4-5, 67`). Trails should default to an exponential dissolve, which is house doctrine (`docs/TRAILS_EMITTERS_REPORT.md:86`). Per citizen, not per swarm agent: teamLab draws lines for only ~0.1% of water particles but one for every crow or koi.
9. **Three determinism and plumbing traps to write into the issues.**
   - The take file checks its version by strict equality (`gl/performanceFile.mjs:40,326`). Stamping `motionLaw` must not bump `PERFORMANCE_VERSION`, or every old take stops loading, which breaks R9.
   - Every new gate needs a row in the `projectDocument.js` scene/rig table (~L295-330), the cultureDish precedent.
   - TL1.4 and TL6.2 touch one-writer files that their issues don't list.
10. **Imitation line: borrow behaviours, never teamLab's subjects or titles.** No koi, flowers-from-touch imagery, crows, enso or brush-kanji trails, sphere lattices, and no work titles on screen or in record names. The Japan chapter plus calligraphic trails plus kanji assets plus a black ground is the pastiche risk to watch.

---

## Part 1 — teamLab research: sources table

"Unknown" means the source does not say. Nothing below is inferred from video.

| Work / text | How it behaves (paraphrased) | Concrete parameters given | Unknown | Source |
|---|---|---|---|---|
| Ultrasubjective Space (concept) | Built in 3D, then flattened with a logic modelled on premodern East Asian painting, so the picture plane is not a boundary. The viewpoint moves freely, the plane has no centre, and the plane can be divided, folded or joined. The viewer is "merged into the experience". | none | — | [1] |
| Spatial Calligraphy (concept) | Brush strokes rebuilt in 3D to express the "depth, speed and power" of the stroke, then flattened. The works move between 2D and 3D. | Enso 18 m 30 s loop; Twelve Hanging Scrolls 4 m 17 s loop | stroke speed, taper, fade | [2] |
| Life Born from Trajectories (concept) + Universe of Water Particles | Water is a continuum of particles. Lines are drawn along particle trajectories, and their curvature comes from the whole system's interaction. | "hundreds of thousands" of particles; lines for about **0.1%** of them | line life, thickness | [3][11] |
| Universe of Water Particles on a Rock / in the Tank | Water falls over a sculpted rock. People who stand on or touch the waterfall block the flow like a rock, and the flow changes around them. The water scatters the flowers of Flowers and People: one work acts on another. | none | detection, timing, palette | [9][10] |
| Black Waves | Particle water simulated in 3D. Lines on the wave surface. Waves rise, collapse and disappear, all as one connected flow. | none | real-time status ("continuous loop"), line width | [12] |
| Moving Creates Vortices… | A person's movement starts a flow. Flows from many people converge into vortices. With no movement the flow eventually disappears and nothing remains. Each particle emits a brief tone. | none | fade time | [13] |
| Drawing on the Water Surface (koi) | Koi movement responds to people and to other koi. Their trajectories trace lines on the surface. A koi that collides with a person turns into flowers and scatters. The flowers change with the seasons over a year. Real time, not prerecorded or looped; a state never recurs. | none | line linger and fade, koi colour | [4][5] |
| Crows are Chased… | Light crows leave trails that form Spatial Calligraphy. Chasers become chased. Crows usually avoid people. A collision with a person or another crow forms flowers and scatters petals. | none | trail duration | [20] |
| Flowers and People — A Whole Year per Hour | Flowers bud, bloom, wither and die, repeating forever. The areas where flowers grow shift gradually. A person standing still makes nearby flowers grow and bloom abundantly. Touching or walking near them makes them scatter and die all at once. Real time; a moment never recurs. | a year per hour (title) | per-phase durations | [6] |
| Flowers and People — A Whole Year per Year | Each flower grows, buds, blooms, withers and fades in perpetuity. Stillness makes more flowers sprout; movement makes them wither and fade. With no people the room is dark. Flowers spread toward other people and connect. | a year per year (title) | real-calendar tie | [7] |
| Flowers Bloom on People | Stillness makes flowers blossom on the body and spread to the floor. Flowers reaching another person extend and connect. Movement makes them wither, die and fade. With no people it is a dark space. Real time. | none | timing | [8] |
| Graffiti Nature | Drawn creatures enter the world. Animals eat or are eaten; one that does not eat dies and disappears. Standing still makes flowers bloom around you; walking scatters the petals. | none | starvation time | [21] |
| Bubble Universe | The sphere nearest a person standing still brightens. Its light passes to the next-nearest sphere, always to the nearest neighbour, until it reaches every sphere. The positions are mathematically derived so that nearest-neighbour steps form one unicursal path ("one stroke"). | none | timing, speed, colour rules | [14] |
| Forest of Resonating Lamps | A person standing still near a lamp makes it shine and sound. The light spreads to the **two** nearest lamps, each of which passes it on to its own two nearest. The layout is a closed unicursal loop. Paths from different people cross. | branching factor 2 | delay per hop, fade back | [15] |
| Floating, Resonating Spheres | Spheres glow and fade as if breathing. A touch or impact changes a sphere's colour and plays that colour's tone, and surrounding spheres take on the colour and tone in a chain. | none | timing, reach | [16] |
| Resonating Microcosms — Dusk to Dawn | In daylight the ovoids do not emit; they reflect. At dusk or in the dark they glow. Quiet wind and still people bring a slow flicker. A push makes neighbours respond one after another with the same colour and tone. | **61** colours | colour selection, timing | [17] |
| Floating Flower Garden | Living orchids rise above people, opening a space around each visitor. When visitors meet, their spaces join. Scent changes across the day. | none | rise speed, height | [18] |
| Crystal Universe | Light points build 3D forms. People's presence and position affect the stars, and stars influence each other. | none | palette, darkness | [19] |
| Strokes of Life / Enso works | Standing on the rink draws calligraphy that gives rise to flowers, birds and butterflies; the flowers change through the year. The enso stroke is suspended in space and reads as a circle only from some viewpoints. | Strokes of Life runtime 4 m 6 s | fade, taper, speed | [22][23][24] |
| Inoko — Borderless "Artist's Thoughts" | Works move between rooms and communicate to form one world. Video cuts an artwork's time; teamLab wants the work's time to align with the visitor's body. Destruction comes with creation. | — | — | [25] |
| Inoko — Studio International | Removes boundaries between works and between work and viewer. Elements of one piece act on another in the same room. "Body immersive". | — | darkness, time not covered | [26] |
| Inoko — Ocula (2014) | No fixed viewpoint. Viewers influence the work and the work influences them, continuing forever. Digital work makes video endless. | — | why darkness (not answered) | [27] |
| teamLab — The Theatre Times | Makes "the presence of others a positive experience": a viewer's presence changes the work whether or not they mean it to. | — | — | [28] |

**Cross-cutting principles from the sources** (used in the findings below):
- **P1 Simulation, not playback.** Real-time rendering that never recurs [4][6][8]. In KC-1 terms this is the "motion from the simulations, not keyframes" law. KC-1's replayable takes don't conflict with it: a live set never repeats because its inputs differ.
- **P2 Stillness grows; movement scatters** [6][7][8][21].
- **P3 Contact transforms, then scatters** [4][20]. Collisions between creatures also transform [20]; R4 scopes that out.
- **P4 Change travels neighbour to neighbour, hop by hop** [14][15][16][17].
- **P5 The body is a rock in the stream** [10]. Creatures also tend to avoid people [20].
- **P6 Movement creates flow; when movement stops, the flow dies away** [13].
- **P7 Lines are trajectories of a sparse subset of a simulated medium** (~0.1%) [11], or of every individual creature [4][20].
- **P8 Works act on each other, as one world** [10][25][26].
- **P9 Light comes from darkness and presence.** No people means a dark room [7][8]; objects glow only in the dark [17].
- **P10 Time aligns with the viewer's body and the calendar** [25][6][7][24]. Seasons change *what* blooms, not only its colour [4][24].

---

## Part 2 — KC-1 systems survey (verified)

| System | Where | What it already gives the homage |
|---|---|---|
| Item morph and beat choreography | `engine/kernel/itemMorph.mjs` header 1-70, `planMorph` :243; `engine/kernel/beatChoreo.mjs` :37 (`CHOREO_MAX_DELAY` = 3/8), `chorusOrder` :66, `choreoPlan` :99 | A wave that radiates outward from the hero mark on 16th-note slots (#951). Joiners can fade up along a centre-out wavefront. Leavers exit "in the blind spot" (#626). |
| Morph trigger and squeeze | `gl/liveResolve.mjs:1874` (`morphSig` includes `seed`, #471, comment :1849), squeeze :2109 | SHUFFLE/seed already glides when MIX > 0. Squeeze = ×0.65 per retarget, floored at 0.5 × MIX. Because BEAT sets MIX to 2 beats, that floor already equals 1 beat whenever BEAT drives the clock. |
| BEAT clock | `gl/beatClock.mjs:25` (`BEAT_GLITCH_CEILING_S = 0.75`), `:52` `beatIsHardCut`; `state/slices/layoutSlice.js:1400` | **A hard-cut source missing from the spec's site table.** |
| MIX | `gl/paletteMix.mjs:21-23` (`MIX_MIN = 0`, `MIX_MAX = 8`, `MIX_DEFAULT = 2`) | The MIX = 0 cut. |
| WASH / INJECT / FADE colour modes | `gl/tintWash.mjs` (header, `CX/CY` :59-60, `waveRank` ~:104, `adoptionDelay` ~:115, `createTintWash` :173); `gl/tintInject.mjs`; wired `liveLoop.mjs:1387-1410`; store default `colorMode: 'FADE'` (layoutSlice.js:1118); control `topbar.color-mode` (uiRegistry.mjs:240-251) | A palette ripple from stage centre with seeded jitter, already built. INJECT dyes the field first and the agents catch up. |
| Halo FX | `fx/fxFilters.js:58-100` (def), menu `FX_MENU_KINDS` :425; shader `gl/effects/fxShaders.mjs:575-622`; cost `gl/effects/measuredCosts.mjs:68` | Ring-tap bloom with a bright-pass. The "#308 no blur" doctrine is stated at :577. Pastel wash comes from the per-channel `min(lit, src.a)`. |
| ACCUM glow | `gl/accum.mjs:52-70` (mip-chain bloom, halation with palette tint #1803, soft-ceiling #1801), `HIGHLIGHT_KNEE/CEILING` :192 | The sanctioned bloom: no gaussian, a hardware mip chain, and a shoulder that stops cores going flat white. |
| OKLCH GLSL | `gl/effects/chunks.mjs:169-174` | `kc_oklab2oklch` / `kc_oklch2oklab`. |
| Canon content records | `data/canon/content.js` (rule 1 "NO NEW LIST" :4-6; `FX_DESCRIBE` :50-60) | `content.selfcheck` fails when a kind has no descriptor, so a new FX kind needs its descriptor in the same PR. |
| TASTE v5 | `curator/recipeFeatures.js:29-30` (`FEATURES_VERSION = 5`, `num.fx_<kind>` from `fx/fxKinds.mjs` `FX_KIND_VOCAB`) | Adding `bloom` to `FX_EFFECT_DEFS` automatically adds `num.fx_bloom` to v5. |
| Trails | `gl/trailMode.mjs:3` (accum/echo/leave/ribbon/comet, all raster); `gl/trailGrid.mjs` (ACCUM read surface → moth ember drive); `engine/dishTrails.mjs` (`tickDishTrails`, liveResolve.mjs:2086); `engine/beastTrails.js` (`footSignature` :67, `writeTrail` placeholder :43); `gl/velocitySmear.mjs` | No vector per-citizen polyline exists. The trail grid already lets trails steer creatures (stigmergy). |
| Trail doctrine | `docs/TRAILS_EMITTERS_REPORT.md:10, 48, 86` | Ribbon (last-N positions, tapering) was proposed in #560. Linear fade was rejected as "wrong aesthetics — exponential stays". |
| Pointer attractor | `gl/liveLoop.mjs:1319` (hand overrides pointer, #2153); `engine/particles.js:1349-1356` (seek/flee gain #584), :1367 (`attractorCurrents`), :1440-1449 (GPU step gets attractor), :1551-1577 (CPU term) | A radial pull. Negative gain gives a radial push (flee). Inside the dish it becomes a current through `advectAxis`. |
| Currents law | `engine/dishCurrents.mjs` (header; `advectAxis` :142, `ATTRACTOR_DRIFT_SPEED` :111) | "A body relaxes toward the current's velocity": the right verb for water parting around a rock. |
| Speed caps (duplicates) | `particles.js:129-131`; `gl/swarmSim.mjs:29` (`maxSpeed: 8.0`); `engine/cultureSwarm.mjs:62` (`maxSpeed: 8.0`); `engine/beastRoam.js:29` (`BEAST_ROAM`) | One ceiling table needs to reach all four. |
| Governor cut 6 | `hooks/governorCuts.js:86, 235-238, 437-440`; `slowRender` folded with `!running` at `liveLoop.mjs:1236, 1466`; read in `liveResolve.mjs` at :271, :751, :839, :900, :1208-1227, :1441 | Pause and cut 6 share one flag. Relax has to split them. |
| Culture hand | `engine/cultureHand.mjs:28-44` ("A CURRENT IS A GESTURE, NOT A STANDING FIELD": short-life, pushes along the stroke's direction) | TL6.3's "standing current" conflicts with this. |
| Vortex wet field | `gl/vortex.mjs` (vorton pairs from moving instances `emitFromInstances` :513, decay `VORTEX_DECAY = 0.985` :95, ambient :574) | Already "moving creates vortices" for marks (P6). |
| DISH LIFE idle clock and touch bus | `engine/dishLifePhase.mjs:19` (`IDLE_MS = 8000`), :29 (`TOUCH_SOURCES`), header "wakes only after idle, any touch ends it"; `engine/dishLifeTouch.mjs` | The stillness → growth signal (P2), already recorded on the loop clock. |
| Break-up | `engine/gaitBreakup.js` (fold in resolver snapshot; `SCATTER_FRAC` :41, `PIECE_QUIET` :47, `BREAK_OUT_BEATS` :39); `engine/motionCore/breakTrigger.js` (recorded `breakSeq` counters → kineme-clock stamps); `assemble`/`scatter` kinemes (`renderer.mjs:872`) | Scatter and regrow choreography with recorded triggers, already built. |
| Project gates | `state/projectDocument.js:224` (serialize), :295-330 (scene/rig table), :439/:512 (parse); `state/sceneApply.js:149` | The pattern every new gate copies (cultureDish). |
| Take file | `gl/performanceFile.mjs:40` (`PERFORMANCE_VERSION = 4`), :326 (strict `!==` check), :390 (`kernelMismatch`) | A version bump would make old takes throw. |
| Clocks | `gl/musicalClock.mjs` (loop-clock bar/beat/phase, integrated); `kinemeTime` vs `driverSec` divergence (`docs/design/motion-map.md:57-58`) | Seasons and lifecycles must read the loop clock. |
| Chapters and palettes | `data/chapters.js` (`settings` from `canonStyleSettings`, :176-179, :200-206); `data/swatchWeights.js` (`swatchWeights`, `rankedSwatches`); `curator/keepContext.js:80` (`paletteWarmth`) | Seasons can lean swatch *weights* toward warm or cool without touching the Look's colours. |
| Sun | `data/light.js` (one sun, scene-level) | A dusk-to-dawn lean is possible, but `light` is a scene field (Matt's hand). |
| Always Alive | `docs/ALWAYS_ALIVE.md` §1 (`blendSeconds: 2`, tactile exceptions only) | The existing written form of the motion law. |

---

## Part 3 — Findings per slice and phase

### Slice 1 — Motion law (#2718)

**Homage at slice level:** this captures P1. teamLab's slowness comes from simulated physics with continuous time [3][13], not from a speed cap. The law is the right foundation. One addition fits the homage: P6, flows *die away* when the driver stops [13]. That matches TL1.4's relax, so TL1.4 should name it.

#### TL1.1 #2732 — `motionLaw.mjs` and the stamp
1. **Homage:** fine. It is plumbing.
2. **Reuse:** `smootherstep` already lives in `paletteMix.mjs` (`mixEase` :36) and `tintWash.mjs` (`smootherstep` :74), so import it rather than adding a third copy. Copy the stamp from the cultureDish project-gate pattern (`projectDocument.js:224, :310, :439, :512`; `sceneApply.js:149`).
3. **Edits:**
   - Add to "What": "v0 must also capture `swarmSim.mjs:29` and `cultureSwarm.mjs:62` `maxSpeed`, `BEAST_ROAM` (`beastRoam.js:29`), `BEAT_GLITCH_CEILING_S` (`beatClock.mjs:25`) and the squeeze constants (`liveResolve.mjs:2109`: 0.65 and 0.5)."
   - Add: "Stamp `motionLaw` as an **optional** key on the take; do **not** bump `PERFORMANCE_VERSION` (`performanceFile.mjs:40, :326` rejects any other version)."
   - Add a `projectDocument.js` row: `motionLaw: 'scene'` (**Choice for Matt**: scene vs rig).
   - Done-when: "an existing v4 take file loads and replays byte-identical."
4. **Risks:** if PERFORMANCE_VERSION is bumped, every saved take stops loading, which breaks R9. The kernel version (`kernelMismatch`, :390) is a flag only, so do not bump it either.

#### TL1.2 #2733 — transitions
1. **Homage:** fine as an aim, but the issue's premise is stale. "Morph signature excludes seed" stopped being true with #471 (`liveResolve.mjs:1849-1858`, `seed` in `morphSig` :1874-1877). SHUFFLE/EVOLVE seed changes already dissolve when MIX > 0.
2. **Reuse:** the itemMorph glide already exists; the job is to remove `mixSeconds = 0` everywhere. The sources are:
   - (a) `MIX_MIN = 0` (`paletteMix.mjs:21`);
   - (b) the **BEAT glitch ceiling**: `setBeatBpm` writes `paletteMixSeconds = 0` above ~160 BPM (`layoutSlice.js:1395-1401`). This is missing from the spec table;
   - (c) pattern-track SHUFFLE (`state/patternShuffle.js`, the DROP gate #1100). Verify whether a pattern re-deal goes through the item morph.
3. **Edits:**
   - Replace "SHUFFLE re-roll dissolves through the item morph (today the morph signature excludes seed…)" with "Every path that sets `mixSeconds` to 0 floors at `mixFloorBeats` under v1: the MIX slider, the BEAT glitch ceiling (`layoutSlice.js:1400`) and any pattern re-deal found in the survey."
   - **Choice for Matt:** at 300 BPM one beat is 0.2 s, and itemMorph's own header says a sub-0.75 s MIX "degrades toward a cut". Option: floor = max(1 beat, 0.75 s). This keeps R1's one-beat floor and adds a seconds floor.
   - Note that the squeeze floor already equals one beat whenever BEAT drives MIX (2 beats × 0.5). Under v1 it should floor at `squeezeFloorBeats` in absolute beats, so a manual MIX doesn't escape it.
4. **Risks:** one-writer `liveResolve.mjs` (and `layoutSlice.js` for BEAT). BEAT's "frenetic glitch" zone was a deliberate feature (`beatClock.mjs:7-9`), and v1 removes it. That is what R1 rules, so the PR should say so explicitly.

#### TL1.3 #2734 — speed and turn ceilings
1. **Homage:** fine.
2. **Reuse:** one table. The duplicated constants it must cover: `particles.js:129-131`, `swarmSim.mjs:29` (GPU uniform `u_maxSpeed` :256), `cultureSwarm.mjs:62`, `beastRoam.js:29`.
3. **Edits:**
   - Add those three files to "What", plus "the GPU swarm uniform and culture swarm read the same law".
   - Done-when: "the swarm GPU/CPU parity suites (`particles.gpuStep.selfcheck.mjs`) still agree under v1".
   - Keep "≤ 0.6×" as a Choice for Matt.
4. **Risks:** golden hashes. AGENTS.md says "do not weaken a golden hash to land feel work", so the existing goldens must run at v0 and new v1 goldens are added. GPU backends are off by default (K3 rulings), but parity selfchecks still run.

#### TL1.4 #2735 — cut 6 relaxes
1. **Homage:** good, and it matches P6 (flow dies away when the driver stops [13]). Cite it.
2. **Reuse:** none new. The relax can be one dt scale: time slows toward `driftFloor`, applied to the `dtSec` that `liveResolve` already passes down (:751). That slows the integrator, kinemes and wet field together instead of patching each system.
3. **Edits:**
   - Mark the issue **one-writer**. `slowRender` is read in `liveResolve.mjs` (:271, :751, :839, :900, :1208-1227, :1441) and folded with pause at `liveLoop.mjs:1236, :1466`.
   - Add: "relax applies only when `slowRenderSource === 'cut6'` (`governorCuts.js:238`); pause (`!running`) still freezes."
   - Add: "cut 6 is the last rung before the watchdog; the PR must show the relaxed frame still sheds enough cost (e.g. a reduced sim cadence) or the watchdog trips sooner."
4. **Risks:** a perf regression, because a frozen frame costs no simulation and a relaxed one does. The label "FREEZE FRAME — motion held" (`governorCuts.js:440`) and the badge (:682) need new copy.

---

### Slice 2 — Colour as light (#2719)

**Homage at slice level:** partly right. The sources show light comes *out of darkness and presence* (P9): no people means a dark room [7][8], and objects glow only in the dark [17]. They give no palette data at all. A bloom pass is a fair borrowing. The palettes in TL2.3 come from a study that is not in the repo (spec header), so their provenance is unverified.

#### TL2.1 #2736 — the `bloom` kind
1. **Homage:** a bright core with soft falloff is consistent with "light in a dark room", but the sources say nothing specific about blur radii. Fine.
2. **Reuse, and a conflict:** the issue asks for a "GL downsample/upsample pyramid". The halo shader records that "#308 removed blur from the instrument, and re-introducing one … would undo that decision by the back door" (`fxShaders.mjs:577-579`). The sanctioned glow is ACCUM's mip chain (hardware `generateMipmap`, `accum.mjs:52-55`) plus the #1801 soft-ceiling (`accum.mjs:64-70, 192`), which was built to stop "cores converging to flat white". Halo washes to pastel because of `min(lit, vec3(src.a))` per channel (`fxShaders.mjs:620`), not because its radius is small.
3. **Edits:**
   - Replace "GL downsample/upsample pyramid composited in OKLCH" with "a bright-pass into a mip chain (the #308 sanctioned path, as `accum.mjs` step 5), read back in OKLCH (`chunks.mjs:169-174`): add lightness, hold chroma, soft-ceiling with `highlightSoftCeiling` (`accum.mjs`) instead of a per-channel clamp."
   - Add: "`data/canon/content.js` `FX_DESCRIBE` gets a `bloom` row in this PR (content.selfcheck fails otherwise), and `num.fx_bloom` enters TASTE v5 automatically via `FX_KIND_VOCAB` (`recipeFeatures.js:29`)."
   - Done-when, as a capture pair: the #2414 Hyperbloom build (`docs/research/trend-experiment-2408/proofs/06-hyperbloom.png`) under halo vs bloom over a black ground, plus a chroma readout (mean OKLCH C of the top 5% luminance pixels).
   - **Choice for Matt:** if he wants a true pyramid, that is a #308 decision and needs his word.
4. **Risks:** #308 (above). Cost row: halo is 0.333 ms (`measuredCosts.mjs:68`). The premultiplied alpha invariant (`fxShaders.mjs:613-620`) is the reason halo clamps, so bloom must keep rgb ≤ a some other way.

#### TL2.2 #2737 — loot law
1. **Homage:** n/a.
2. **Reuse:** `FX_MENU_KINDS` (`fxFilters.js:425`); rack slot EF-4 "Finish" (`fxFilters.js:407`); Canon descriptor (moved to TL2.1, see above); TASTE automatic.
3. **Edits:**
   - "What" shrinks to: add `'bloom'` to `FX_MENU_KINDS` and EF-4; prove that KINETIC deals it and CURATOR/personas see it via the #2707 surface.
   - Remove "TASTE feature registered for v5": it is automatic in TL2.1. Replace it with "a suite asserts `num.fx_bloom` appears".
   - Canon `reference`: honest text such as "teamLab-study loot (#2717) / #2414 Hyperbloom gap". **Choice for Matt** on naming teamLab in a code-side record. Code-only is fine; it is never on screen.
4. **Risks:** none.

#### TL2.3 #2738 — three palette records
1. **Homage:** unverifiable. No official teamLab page I read gives colours (the sources table shows "palette unknown" throughout). The study file the spec cites is not in the repo.
2. **Reuse:** `data/palettes.js` and `swatchWeights.js` (bake weights).
3. **Edits:**
   - Add: "hexes are sampled from first-party photographs or authored by hand, never picked from teamLab press images; record the source in the palette's `era`/notes."
   - **Choice for Matt:** sample from his own captures if he shoots a teamLab venue (e.g. Borderless Azabudai, Tokyo).
   - Names in KC vocabulary, never a teamLab title. Make each palette's darkest swatch the `bg` (darkness first, P9).
4. **Risks:** an IP/attribution impression if names echo works ("Koi", "Bubble"). Low technical risk.

---

### Slice 3 — Lifecycles (#2720)

**Homage at slice level:**
- **Right:** grow → bloom → scatter → regrow repeating forever [6][7]; touch scatters, and at once [6]; contact transforms and scatters [4][20].
- **Missing:** the *other half* of every lifecycle work, **stillness grows** [6][7][8][21] (see new slice A).
- **Missing:** "the areas where flowers grow shift gradually" [6]: regrow should not always land in the same slot (see TL3.2).
- **Missing:** decay must be *visible*. KC-1's current leaver doctrine is the opposite: leavers exit "in the blind spot" (itemMorph header, #626).

#### TL3.1 #2739 — pure lifecycle record
1. **Homage:** phases match [6][7] (bud/bloom/wither/die). Add a `wither` sub-phase between `live` and `scatter` for cuts not caused by touch. teamLab separates slow withering (movement) [7] from all-at-once scatter (touch) [6].
2. **Reuse:**
   - Model the fold on `breakTrigger.js`: monotone recorded counters → stamps on the kineme/loop clock; `null` when idle keeps untouched scenes byte-identical.
   - Model the snapshot on `gaitBreakup.js` (fold carried in the resolver snapshot).
   - Durations in beats from `musicalClock.mjs`, never wall time.
3. **Edits:**
   - Phases `grow | live | wither | scatter | rest | regrow`. **Choice for Matt:** wither 8 beats (slow), scatter 2 beats (fast, "all at once").
   - Add: "state rides the resolver snapshot like `gaitBreak`; null-when-idle."
   - Done-when: "a v4 take with LIFECYCLE absent hashes identical."
4. **Risks:** keying by item id. Swarm item keys are not stable across mode changes (itemMorph header: "no true cross-generator identity"), so key by cast/citizen id (`castStage.js`), not the item's index.

#### TL3.2 #2740 — stage wiring
1. **Homage:**
   - Add "regrow lands near, not in, the freed slot; growth areas drift" [6].
   - Add "cut scatter is visible and lasts as long as the grow" (decay as prominent as bloom), reversing the blind-spot leaver for LIFECYCLE on only.
2. **Reuse:**
   - M4 pieces (`gaitBreakup.js`: `SCATTER_FRAC` 0.18–0.30 :41, `PIECE_QUIET` 0.85 :47) for constructs, rebuilds, creatures and beasts.
   - **Plain marks have no pieces** (1–3 drawn shapes). For them use the `scatter`/`assemble` kinemes (#2116, `renderer.mjs:872`) or the itemMorph leaver/joiner envelopes.
   - Joiners already "fade up along a centre-out spatial wavefront" (itemMorph header), so grow-in should reuse the joiner envelope, slowed by the law.
   - DISH LIFE birth rules (land nearest the parent, 0.6× size / 0.7× opacity, ~4-generation ease) are the precedent for "regrow near".
3. **Edits:**
   - Add to "What": "plain marks without pieces scatter through the `scatter` kineme; constructs and creatures through M4."
   - Add: "regrow position = freed slot + seeded drift within one slot spacing (Choice for Matt)."
   - Add: "LIFECYCLE row in `projectDocument.js` (scene); serialize only when on."
   - Done-when capture: a 60 s clip with a deal and a cut, LIFECYCLE on vs off.
4. **Risks:**
   - One-writer `liveResolve.mjs`.
   - Piece caps: the rebuild cap is 64 (`rebuild.js:10`) and the break-up fold is ≤256 wearers (`gaitBreakup.js:49`). Scatter has to count against the governor's creature/piece shed.
   - A DISH LIFE law clash is avoided only if Life itself stays undrawn. The spec already says so.

#### TL3.3 #2741 — touch transforms
1. **Homage:**
   - Matches [4][6][20], and teamLab's touch scatter is instantaneous [6].
   - Add "creatures avoid the performer" [20] as an optional lean: with OBSTACLE > 0 citizens steer around the hand, so a touch takes intent.
   - Collisions between creatures also transform in teamLab [20]; R4 rules that out of scope. Fine.
2. **Reuse:**
   - Touch position = the recorded attractor (`liveLoop.mjs:1319`, hand overrides pointer), so no new input stream.
   - The touch event can come from `dishLifeTouch.mjs`'s bus semantics (pointer/key/midi/audio/hand), filtered to pointer and hand.
   - "Reach" = slice 6's RADIUS dial, one radius for the performer.
   - Phrase = `musicalClock`/`usePhraseLoop`.
   - Locks = Cast list locks (`castHand`).
   - The kind draw uses a registered seeded channel (`kernel/rng.js` `STRING_CHANNEL_GROUPS`, as `'gait-scatter'`).
3. **Edits:**
   - Add: "reach = the slice-6 RADIUS (shared)."
   - Add: "the regrow-kind draw rides a registered rng channel, e.g. `lifecycle-kind`."
   - Add: "audio touch does not transform (only pointer and hand)."
4. **Risks:** blocked by TL3.2 and ordered before slice 6. If RADIUS is shared, TL6.1 must land first or TL3.3 carries a provisional constant. **Choice for Matt:** reorder, or accept a temporary constant.

---

### Slice 4 — Trails (#2721)

**Homage at slice level:**
- **Right:** every moving creature draws its own line [4][20].
- **Missing:** a medium's lines come from a *sparse* subset (~0.1%) whose curvature reflects the whole system [11].
- **Missing:** lines bend around obstacles, because the water parts [10].
- Linger, fade and taper are **unknown** in every source. All timing is taste.

#### TL4.1 #2742 — `kc-trail/1`
1. **Homage:** fine. Name the scope: "citizens" (cast heroes, creatures, beasts, constructs), not swarm agents.
2. **Reuse:**
   - The record-name pattern `kc-gait/1` / `kc-rebuild/1`.
   - The snapshot pattern of `gaitBreakup`.
   - The stills precedent: `wetWarmup.mjs` (K = 90 rehearsal) for exports that have no history.
3. **Edits:**
   - Dissolve default **exponential** (house doctrine, `TRAILS_EMITTERS_REPORT.md:86`).
   - Add: "ring buffers ride the resolver snapshot (a take started mid-set replays exactly); a still either draws no trail or rehearses K steps like `wetWarmup` (Choice for Matt)."
   - Add: "taper default: widest at the head" (unknown in sources, Choice for Matt).
4. **Risks:** memory is citizens × points. Cap at the cast cap (≤12 heroes) plus creatures; the rest is governor shed.

#### TL4.2 #2743 — GL line render
1. **Homage:** palette ink is right. teamLab lines read as part of the medium, not as an overlay.
2. **Reuse:**
   - Tint through the same per-instance `v_ink` carrier WASH/INJECT/FADE rewrite (`tintWash.mjs` header), so a palette change recolours trails with the marks.
   - Cost via `registerCostTier` (`gl/costTiers.mjs`); a rung in `governorCuts.js`.
   - Distinct from `velocitySmear.mjs` (stretch on the mark) and ACCUM ribbon (raster, flow-advected, `accum.mjs:428-463`).
3. **Edits:**
   - Add a done-when capture: "TRAILS on vs ACCUM `ribbon` on the same seed. The vector line must read as a different thing (crisp, tapering, dissolving), or the slice duplicates ACCUM."
   - Add: "lines follow the obstacle-parted path for free (they draw where citizens went)."
4. **Risks:** a new instanced pass must follow the GL contract (#2180) and the SVG print path. Say whether trails are GL-only, with a `KNOWN_DIVERGENCES` entry like the wet field.

#### TL4.3 #2744 — Strandbeest signatures
1. **Homage:** n/a (KC-1's own).
2. **Reuse:**
   - `footSignature(measures)` (`beastTrails.js:67`), `signatureDistance` / `kinship` (:90, :97), `KIN_DISTANCE` / `COUSIN_DISTANCE` (:60-61). Header: "Signature is the computed curve from the solver, never approximated" (:4-5).
   - Replace the `writeTrail` placeholder (:43-47).
3. **Edits:** replace "signature-curve params hash from its family's linkage genes" with "the trail's signature is `footSignature(measures)` (already deterministic from the genes); the record stores its hash (`hashPacked`-style) for #2473's 'hashed' clause."
4. **Risks:** re-deriving a gene-hash curve would put a second, approximate signature next to the solver's. That breaks the #1868 header law.

#### TL4.4 #2745 — integration
1. **Homage:** n/a.
2. **Reuse:** `data/canon/content.js` rule 1 ("NO NEW LIST"), so there must be a `TRAIL_KIND_VOCAB` (one kind, as beasts have "strandbeest"); TASTE `num` numerics in `recipeFeatures.js`.
3. **Edits:** add "a one-kind vocab list (`trail:line`), so the Canon record derives from it", and "BEATS reads TRAILS as mood input only" (#2709 ruling).
4. **Risks:** the v5 batch. FEATURES_VERSION is already 5 and held for a retrain, so the feature must land before that retrain or wait for v6.

---

### Slice 5 — Propagation (#2722)

**Homage at slice level:** the mechanism is **hop by hop to the nearest neighbour(s)** [14][15][16][17]. Lamps branch to two [15]. Every source starts the wave at a person standing still or a touched object, never at a fixed point. **Note on R6:** this does not block homage. The borrowed principle is neighbour-to-neighbour travel, and it survives a centre origin. The spec's own premise, "Today a palette change is one global frame crossfade", is out of date: WASH exists.

#### TL5.1 #2746 — pure wave front
1. **Homage:** distance/speed + jitter reads as a ring, not a chain.
2. **Reuse:** `tintWash.waveRank` / `adoptionDelay` (centre `CX/CY` = stage centre, which already satisfies R6), and `beatChoreo.chorusOrder` (nearest-first ranking).
3. **Edits:**
   - Replace "per-item arrival = t0 + dist/speed + jitter" with "per-item rank = hop count along a nearest-neighbour chain from the item nearest the stage centre (branching factor 1 or 2, **Choice for Matt**; teamLab lamps use 2 [15]), normalised to 0..1. It feeds `tintWash`'s existing schedule; Euclidean `waveRank` stays as the fallback."
   - Put the function in `tintWash.mjs` (or a sibling `waveRank.mjs` both import), not a parallel `wave.mjs` with its own schedule.
4. **Risks:** an O(n²) neighbour chain once per change (planMorph already pays O(n²) per group per transition, so this is fine at cast sizes).

#### TL5.2 #2747 — palette ripple
1. **Homage:** WASH already does this.
2. **Reuse:** `colorMode: 'WASH'` (`layoutSlice.js:1118, :1403-1407`), wired at `liveLoop.mjs:1407-1409`, persona control `topbar.color-mode`.
3. **Edits, rewrite to:**
   - "WAVE is WASH. Make `colorMode` a saved project field (it is not in `projectDocument.js` today) and stamp it in the take."
   - "WASH reads TL5.1's neighbour-chain rank under law v1."
   - "Spans (`WASH_WAVE_SPAN` 0.55 / jitter 0.25 / adopt 0.2) become motion-law constants."
   - Drop the new WAVE toggle. R10's "off = byte-identical" holds because FADE stays the default.
   - **Choice for Matt:** one control (FADE/WASH/INJECT) vs a separate WAVE toggle.
4. **Risks:** one-writer `liveLoop.mjs`. Changing the rank inside WASH changes existing WASH sessions, so gate it on the law version.

#### TL5.3 #2751 — state changes at the wave
1. **Homage:** fine.
2. **Reuse:** `beatChoreo.choreoPlan` already staggers the chorus by distance from the hero. `CHOREO_MAX_DELAY` = 3/8 of the transition (:37).
3. **Edits:**
   - Rewrite to "with WAVE (WASH) on, `choreoPlan` ranks by the same TL5.1 rank from the stage centre instead of from the hero, and the slot spread widens to WASH's wave span; the hero-first downbeat is dropped under WAVE (**Choice for Matt**: keep the hero on slot 0)."
   - Keep "deals and cuts keep their own law."
4. **Risks:** one-writer `liveResolve.mjs`/itemMorph. `#2474` (FX as weather) shares no code with this, so a coordination note is enough.

---

### Slice 6 — Rock in the stream (#2723)

**Homage at slice level:**
- **Right:** a person blocks the flow like a rock and the flow changes around them [10].
- **Missing:** the parting is a *deflection* of the existing flow, not a radial explosion.
- **Missing:** creatures tend to avoid people [20].
- **Missing:** movement starts flow [13] (see new slice C).

#### TL6.1 #2752 — pure obstacle force
1. **Homage:** "radial push out" is the existing flee (#584: negative `seekGain` flips the vector, `particles.js:1349-1356`). A rock deflects.
2. **Reuse:**
   - `dishCurrents.advectAxis` (the body relaxes toward a target velocity; mass-aware).
   - The sampled wind current u (`particles.js` windCurrents :1366) as the stream being deflected.
   - The seeded parity idea is fine (vortex shedding).
3. **Edits:**
   - Replace "part = radial push + tangential curl" with "part = a target velocity: the local current u, with its normal component removed near the disc and turned tangent (flow around a cylinder), plus a seeded-side curl in the wake; applied through `advectAxis` at strength d·RADIUS falloff."
   - **Choice for Matt:** deflection (rock) vs radial push (flee). The flee version already exists.
   - Keep "d = 0 bit-identical". Implement it as an early return of the legacy term, not a lerp with weight 0, which can differ by −0 / ulp.
4. **Risks:** an exact-zero lerp is not bit-identical in floating point (`(1−0)·a + 0·b` can differ from `a` when b is NaN or Inf). Use a branch.

#### TL6.2 #2753 — swarm reads the dial
1. **Homage:** fine.
2. **Reuse:** the attractor is passed to the GPU step (`particles.js:1440-1449`), `swarmSim.mjs`, `gpuSwarmHost.mjs` and `cultureSwarmHost.mjs` (all take `attractStrength`).
3. **Edits:**
   - Add: "OBSTACLE > 0 either lands in the GPU kernel too, or forces the CPU path; parity suites prove which."
   - Add rows for OBSTACLE and RADIUS in `projectDocument.js`. **Choice for Matt:** rig (a performance control that never travels in a recipe) vs scene.
   - Add uiRegistry controls so personas can reach the dials (integration law).
4. **Risks:** one-writer `particles.js`. GPU backends are off by default, but a silent CPU/GPU divergence is a determinism bug.

#### TL6.3 #2748 — the dish
1. **Homage:** fine.
2. **Reuse, and a conflict:** `cultureHand.mjs:28-44`: "A CURRENT IS A GESTURE, NOT A STANDING FIELD". Each current has a short life and pushes along the stroke's own direction. Standing fields are the Queen's (`cultureFields.mjs`).
3. **Edits:**
   - Replace "deals a standing current" with "while the pointer is present and d > 0, deals one short-life current per swarm step (a refreshed gesture) whose shape is the TL6.1 deflection, not a standing field."
   - **Choice for Matt:** add a `part` shape to the hand table vs ask for a ruling on whether a held hand may stand.
4. **Risks:** a new current *shape* in the hand table changes `cultureHandHash`, so the dish suites need new goldens behind the gate.

---

### Slice 7 — Seasons (#2724)

**Homage at slice level:**
- **Right:** a year in an hour [6]; time aligned with the body and calendar [25].
- **Missing:** seasons change **what grows** (the species of flower) [4][24], not only temperature.
- **Missing:** teamLab cycles *repeat* [6][7]; a SET arc runs once.

#### TL7.1 #2749 — pure arc
1. **Homage:** add a content lean.
2. **Reuse:**
   - Swatch *weights* (`data/swatchWeights.js` `swatchWeights` / `rankedSwatches`) and `paletteWarmth` (`curator/keepContext.js:80`): lean which swatches the deal favours, so the Look's colours never change.
   - Chapter `settings` (`chapters.js:176-179, 200-206`).
   - Loop clock (`musicalClock.mjs`), never wall time.
3. **Edits:**
   - Add a lean: "deal-pool weight leans toward the standing chapter's asset styles/families by season phase (bounded; KINETIC applies it)."
   - Replace "palette temperature leans toward warm/cool swatches" with "swatch weights lean toward warm/cool swatches; hexes untouched."
   - **Choice for Matt:** at the end of SET, hold the last phase vs cycle (teamLab cycles).
4. **Risks:** none in pure code.

#### TL7.2 #2750 — SET dial and the performed arc
1. **Homage:** fine.
2. **Reuse:** LOIS/DAVIS conduct through existing persona doors (uiRegistry); the DEV readout pattern.
3. **Edits:**
   - Add: "the arc never *lands* a chapter. Landing deals a world (ground/ink/boil/grain, 2026-11-11 ruling) and stays a performer or Book act. The arc only leans within the standing chapter and, if chapters are walked, proposes the next landing to the performer." **Choice for Matt.**
   - Optional sun lean (dusk-to-dawn, cf. [17]) through `data/light.js`. Light is a scene field, so this is **Choice for Matt**.
   - SET row in `projectDocument.js`. **Choice for Matt:** rig vs scene.
4. **Risks:** auto-landing a chapter would change ground and ink, which is close to "the Look changes only by Matt's hand". Keep landing manual.

---

## New-slice proposals (at most 3)

**A. Stillness grows (under LIFECYCLE; no new gate).** Sources: [6][7][8][21]. When the performer's hand has been still for `IDLE_MS`, LIFECYCLE's regrow rate and live density lean up, bounded by the cast and governor caps. Movement makes citizens near the hand wither. This is the slow sibling of TL3.3's instant touch scatter.
- **Reuses:** `dishLifePhase.mjs` idle clock (`IDLE_MS = 8000` :19, wake stamped on the recorded input), the `dishLifeTouch.mjs` bus, and TL3.1's `wither` phase. DISH LIFE stays undrawn: only citizens show it.
- **Phases:** A1 pure lean (sonnet); A2 wiring (opus, one-writer `liveResolve.mjs`).

**B. Forces scatter citizens: works act on each other (under LIFECYCLE).** Sources: [10][20][25][26]. In teamLab the water scatters another work's flowers. In KC-1, a strong field over a citizen sends it to `scatter`, just as a touch does: a fast obstacle wake, a strong ferrofluid cell, a gust from the hand.
- **Reuses:** the M4 "field decides when" signal already built (`gaitBreakup.js` header: `markDriftDelta` over the density floor) and TL3.1's scatter phase. It generalises the break-up trigger instead of adding one.
- **Phases:** B1 (opus, one-writer).

**C. Movement makes vortices.** Source: [13]. Pointer and hand *motion* (not presence) emits vorton pairs into the existing wet field. Trails and ACCUM curl where the performer moved, and the flow decays away when they stop.
- **Reuses:** `gl/vortex.mjs` (pairs `VORTEX_PAIR_SEP` :97, `emitFromInstances` :513, `VORTEX_DECAY` 0.985 :95) behind WETNESS > 0, which is already its gate. The hand stays a force, never a body.
- **Phases:** C1 pure emitter (sonnet); C2 wiring (sonnet, wet field is not a one-writer file).

---

## Imitation risks (borrow behaviours, not imagery)

- **Subjects:** no koi, flowers-on-contact sprites, crows or birds, orchids, Yatagarasu, lanterns or lamp lattices, glowing spheres. TL3.3 already regrows as "another kind from the current deal pool", which is the right line. Keep it, and add "never a flower asset authored for this slice".
- **Calligraphy:** "Spatial Calligraphy" and enso are teamLab's signature [2][22][23]. TL4.2 trails should not use brush-stroke textures, ink-wash edges or kanji-shaped paths. KC-1 ships kana/kanji assets (`chapters.js` imports `ASSETS_KANA`/`ASSETS_KANJI`) and a Japan chapter. Japan chapter + calligraphic trails + kanji + black ground + bloom would read as pastiche. **Choice for Matt:** forbid that combo in KINETIC's deal while TRAILS > 0, or simply watch for it in review.
- **One-stroke layouts:** the unicursal sphere layout is a specific signature [14][15]. TL5.1 borrows the *nearest-neighbour hop rule*, not a lattice or a visible connecting path. Don't draw the chain.
- **Names:** no teamLab work titles in palette names, Canon display names, UI labels or chip copy ("Whole Year per Hour", "Bubble", "Borderless", "Resonating", "Koi"). Code comments and the Canon `reference` field may cite the source honestly. A real-name credit off-screen fits KC-1's existing practice for personas.
- **Palettes:** colours are not protectable, but provenance matters. Sample from first-party photos, not teamLab press images (TL2.3).

---

## Sources

1. teamLab, Ultrasubjective Space — https://www.teamlab.art/concept/ultrasubjective-space/
2. teamLab, Spatial Calligraphy — https://www.teamlab.art/concept/spatial-calligraphy/
3. teamLab, Life Born from Trajectories — https://www.teamlab.art/concept/life-born-from-trajectories/
4. teamLab, Drawing on the Water Surface Created by the Dance of Koi and People - Infinity — https://www.teamlab.art/w/koi_and_people
5. teamLab, Koi and People (Planets) — https://www.teamlab.art/ew/koi_and_people/planets/
6. teamLab, Flowers and People… A Whole Year per Hour (Kochi) — https://www.teamlab.art/w/flowersandpeople/kochi/
7. teamLab, Flowers and People… A Whole Year per Year — https://teamlab.art/w/flowerandpeople-year/ultraspace
8. teamLab, Flowers Bloom on People — https://www.teamlab.art/w/flowers-on-people/trancendingboundaries/
9. teamLab, Universe of Water Particles on a Rock where People Gather — https://teamlab.art/w/iwa-waterparticles
10. teamLab, Universe of Water Particles in the Tank, Transcending Boundaries — https://www.teamlab.art/w/universe_of_water_particles_tank/
11. teamLab, Universe of Water Particles (Oita) — https://www.teamlab.art/es/w/uowp/kids-oita
12. teamLab, Black Waves: Flowing Beyond Borders — https://teamlab.art/nl/w/blackwaves-beyondborders
13. teamLab, Moving Creates Vortices and Vortices Create Movement — https://www.teamlab.art/ew/vortices-azabudai/tokyo/
14. teamLab, Bubble Universe — https://teamlab.art/w/bubbleuniverse
15. teamLab, Forest of Resonating Lamps: One Stroke — https://teamlab.art/w/forest_of_resonating_lamps/shenzhen
16. teamLab, Floating, Resonating Spheres — https://www.teamlab.art/ew/fr_spheres_kochi/
17. teamLab, Resonating Microcosms – Solidified Light Color, Dusk to Dawn — https://teamlab.art/w/resonating_microcosms
18. teamLab, Floating Flower Garden — https://www.teamlab.art/ew/ffgarden_planets/planets/
19. teamLab, Crystal Universe — https://www.teamlab.art/w/crystaluniverse/crystaluniverse-tokushima/
20. teamLab, Crows are Chased and the Chasing Crows are Destined to be Chased as well — https://www.teamlab.art/w/crows/
21. teamLab, Graffiti Nature — https://www.teamlab.art/w/graffiti_nature
22. teamLab, Enso - Cold Light — https://teamlab.art/w/enso-coldlight/jeddah
23. teamLab, Enso at the Confluence of Spacetime — https://teamlab.art/w/enso-spacetime
24. teamLab, Strokes of Life — https://teamlab.art/w/strokes-of-life
25. teamLab, Artist's Thoughts (Borderless Odaiba) — https://www.teamlab.art/thought/borderless-odaiba
26. Studio International, "Toshiyuki Inoko, teamLab: interview — transcending boundaries" — https://www.studiointernational.com/toshiyuki-inoko-teamlab-interview-transcending-boundaries
27. Ocula, "Toshiyuki Inoko on teamLab, Digital Art, and Ultra Subjective Space" (2014) — https://ocula.com/magazine/conversations/toshiyuki-inoko/
28. The Theatre Times, "The Presence of Others in a World Without Boundaries: An Interview with teamLab" — https://thetheatretimes.com/the-presence-of-others-in-a-world-without-boundaries-an-interview-with-teamlab/

Not reached: `teamlab.art/thought/planets` (fetch failed). No technical paper or talk with numbers turned up, so per-hop delays, line life and cycle phase lengths are unknown everywhere except the titles and the 0.1% / 61-colour figures.
