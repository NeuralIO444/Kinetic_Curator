# teamLab loot: slow, organic, dreamy (epic #2717)

Status: **spec**, 2026-12-09. Matt's rulings are recorded in §1. Nothing here is built yet. Matt queues the phase issues himself; each is filed `queue:todo` with a model label.

The study the epic cites (`goals/kinetic-curator-generative-art-instrument/files/research/teamlab-style-study-2026-12-09.md`) is not in this repo. This spec works from the epic text and a code survey of `main` @ `350f42d`.

**Matt's standing direction:** KC-1 should always be slow and organic.

## 1. Rulings (Matt, 2026-12-09)

| # | Question | Ruling |
|---|---|---|
| R1 | How hard is the motion law? | **Floor everything.** SHUFFLE dissolves; MIX has a floor of one beat; a mashed chip squeezes to one beat at the shortest; governor cut 6 relaxes to a drift and never freezes. |
| R2 | How does bloom ship? | **A new FX kind, `bloom`, absorbs #2414.** Bright core, soft falloff, full chroma. Under the loot law: KINETIC can deal it, it has a Canon record, and its TASTE feature joins the v5 batch. |
| R3 | Where do lifecycles live first? | **The live stage first.** A lifecycle envelope runs on deal and cut, and scatter reuses the M4 break-up pieces. The dish follows later. |
| R4 | What triggers a contact transform? | **The performer's touch.** Pointer or hand contact sends a citizen to scatter, and it regrows as another kind. Citizens meeting each other is out of scope. |
| R5 | What are the trails? | **One trail line per citizen**, `kc-trail/1`. Strandbeest S5 (#2473) becomes its first family-signed user and folds in. |
| R6 | Where does a wave start? | **Always at the stage centre.** |
| R7 | What does the pointer become? | **One OBSTACLE dial blends pull into parting.** At 0 it is today's attractor, bit for bit. Raising it makes the pointer a parting force with curl. |
| R8 | How does a set know its length? | **A SET dial**: off / 20 / 40 / 60 / 90 min. It is saved in the project and off by default. |
| R9 | What about old takes? | **Old takes replay as recorded.** `motionLaw` is stamped in the project and the take, and an absent stamp means law v0, which is today's motion. |
| R10 | How are the slices gated? | **Each of slices 2–7 is off by default** behind its own saved toggle or dial; off means every roll is byte-identical. The motion law (slice 1) alone is always on. |
| R11 | What is the build order? | **Epic order**, 1 → 7, one phase per issue. Matt moves issues to `queue:now`. |

Standing laws that still hold: the Look changes only by Matt's hand, and so does the square-corner law. The one-writer files (`liveLoop.mjs`, `liveResolve.mjs`, `particles.js`) take one PR at a time. Under the loot integration law (#2466, #2709), every new content kind is visible to and choosable by every system. A user change beats LOIS and DAVIS, and locks win. TASTE feature changes batch into ONE v5 bump.

**Taste values:** speeds, beats, radii and amounts get modest defaults. Builders list them as "Choices for Matt" in the PR and merge if the PR is clean, per the standing loop rule.

## 2. Slice 1: the motion law (#2718), always on

**Survey (done):** `docs/design/motion-map.md` (#2110) maps every source that moves a mark. The places that break "slow and organic" today:

| Site | Today | Law |
|---|---|---|
| SHUFFLE re-roll | Already dissolves when MIX > 0: `seed` has been in `morphSig` since #471 (`liveResolve.mjs` ~1849–1877). *(Corrected by the research pass.)* | Covered by the MIX floor. Verify pattern-track re-deals (`state/patternShuffle.js`) also go through the item morph. |
| BEAT glitch ceiling | Above ~160 BPM, `setBeatBpm` writes `paletteMixSeconds = 0`, a hard cut (`state/slices/layoutSlice.js:1400`, `gl/beatClock.mjs:25,52`). | Floored like MIX. |
| MIX slider | 0–8 s, and 0 is a hard cut (`gl/paletteMix.mjs` `MIX_MIN = 0`). | Floored at one beat (Choice for Matt: max(1 beat, 0.75 s), since a beat is 0.2 s at 300 BPM), and the slider minimum shows the floor. |
| Chip mash squeeze | ×0.65 per retarget, floored at 0.5 (`liveResolve.mjs` ~2109). | Floored at one beat. |
| Governor cut 6 | `slowRender` freezes Evolve, LFO, ACCUM and the swarm (`hooks/governorCuts.js`). | **Relax**: speeds ease to a drift floor over two beats. Cut 7 (hard stop) is unchanged. |
| Speed caps | `MAX_SPEED_CLOUD = 8`, `MAX_SPEED_MOTH = 1.65`, `MAX_TURN_DEG_PER_SEC = 600` (`engine/particles.js`). Kineme rates, beast roam and drivers each keep their own. | One ceiling table, read by every system. |

**The shared source:** `app/src/engine/motionLaw.mjs`, a pure module with no clock:
- `MOTION_LAW_VERSION = 1`
- `lawFor(version)` returns the constants table. v0 is today's numbers, so a take without a stamp gets v0.
- The constants: `mixFloorBeats`, `squeezeFloorBeats`, `relaxBeats`, `driftFloor`, speed and turn ceilings per class (cloud, moth, beast, kineme rate), and the transition ease (`smootherstep`, already used by paletteMix).
- `clampSpeed(cls, v, law)` and `easeTransition(t, law)`.

**Phases:**
- **TL1.1** (model:sonnet). `motionLaw.mjs` plus selfcheck. Stamp `motionLaw` in the project payload and the performance file. Missing means v0. No behaviour change: v0 numbers everywhere.
- **TL1.2** (model:opus, one-writer `liveResolve.mjs`). Transitions read the law: SHUFFLE dissolves, the MIX floor, the squeeze floor. Captures go to Matt's review lane.
- **TL1.3** (model:opus, one-writer `particles.js`). Speed and turn ceilings from the law for cloud, moth, beast roam and the kineme rate ceiling. "Choices for Matt" lists the new ceilings, starting at ≤ 0.6× today's.
- **TL1.4** (model:sonnet). Governor cut 6 becomes relax: speeds go to `driftFloor` over `relaxBeats` and never reach zero. Cut 7 is unchanged. When a driver drops out, the piece relaxes. This extends the 2026-09-30 principle.

**Done when:** every row of the table reads `motionLaw`. A v0 take replays byte-identical. A v1 stage has no hard cut anywhere except the tactile UI exceptions in `ALWAYS_ALIVE.md`.

**Noted, not in scope:** the motion map's clock-divergence finding (`kinemeTime` vs `driverSec`). It needs its own issue if Matt wants it.

## 3. Slice 2: colour as light, the `bloom` FX kind (#2719, absorbs #2414)

The gap: halo is the only bloom composite. Screen-stacked colour washes toward pastel over dark grounds (#2414 proof `docs/research/trend-experiment-2408/proofs/06-hyperbloom.png`).

**The kind:** `bloom` goes into `FX_EFFECT_DEFS` (`app/src/fx/fxFilters.js`).
- **#2414's rulings govern (Matt, 2026-11-29; found after this spec was first written, corrected 2026-12-09):** a new FX pass of its own (halo untouched; the two stack when a Look wants both); **full chroma, never white**, preserved by the composite's construction and not by a limiter afterwards; **chroma-gated sources** (saturation decides which marks bloom; grey and white marks do not bloom but can receive bloom from coloured neighbours).
- Params: `gate` (minimum OKLCH chroma for a mark to be a bloom source), `intensity`, `radius`, `soften` (dissolves mark edges into the glow). **No `chroma` dial and no luminance `threshold`**: a dial that can wash to white contradicts the ruling. A bright core comes from intensity at full chroma, never from lifting toward white.
- GL: **no blur pyramid** (#308 removed blur from the instrument; `fxShaders.mjs:577`). A bright-pass into a hardware mip chain (the sanctioned ACCUM path, `accum.mjs:52-55`), read back in OKLCH (`gl/effects/chunks.mjs:169`), added back by **gamut-aware chroma-preserving scaling** (when the sum would leave the gamut, scale it back along the hue/chroma ray; never clip per channel as halo does at `fxShaders.mjs:620`, the real cause of the pastel wash). The #1801 highlight shoulder is a limiter after the fact, so it is not used here. An SVG approximation like halo's. A cost row in `gl/effects/measuredCosts.mjs`. The Canon `FX_DESCRIBE` row lands in the same PR; `num.fx_bloom` enters TASTE v5 automatically via `FX_KIND_VOCAB`.
- Gate: an FX kind is off until it sits in a stack, so the gate is inherent.

**Palettes:** three palette records from the study. Deep teal-black with white, red-orange and indigo. Amber, rose and violet light on black. Sunflower yellow and cherry pink on dark gold. They are dealable material only; no existing Look changes.

**Phases:**
- **TL2.1** (model:opus). The `bloom` kind, the GL pass, the SVG approximation and the cost row. Before/after captures against #2414's Hyperbloom build.
- **TL2.2** (model:sonnet). The loot law: bloom on the FX-kinds surface (#2707), the KINETIC FX deal menu and a Canon record. Its TASTE feature is queued into the v5 batch with no separate bump.
- **TL2.3** (model:haiku). The three palette records with names and selfchecks.

**Done when:** a bloom over black keeps its saturation where halo washes out, and KINETIC can deal it. #2414 closes into TL2.1.

## 4. Slice 3: lifecycles for stage citizens (#2720), LIFECYCLE toggle

Today citizens pop, or glide through the item morph. teamLab runs growth, bloom, scatter and regrowth, with decay as prominent as bloom.

**The record:** `app/src/engine/lifecycle.mjs`, pure. Per citizen (keyed by item id) it holds a phase in `grow | live | scatter | rest | regrow` and phase progress in beats from the motion law. Deterministic from seed plus the recorded inputs.

**The gate:** a LIFECYCLE toggle, saved in the project. It defaults off, and off means byte-identical.

**Phases:**
- **TL3.1** (model:sonnet). `lifecycle.mjs` with phase durations (grow 2 beats, scatter 2, rest 4, regrow 2: "Choices for Matt") and selfchecks. Not wired.
- **TL3.2** (model:opus, one-writer `liveResolve.mjs`).
  - Stage wiring with LIFECYCLE on: a deal grows in (scale and alpha up from 0, and constructs assemble their pieces). A cut scatters through the M4 break-up pieces (the scatter feel as ruled 2026-11-18) and then fades.
  - Regrow re-deals into the freed slot after rest. Piece caps are shared with gait and creatures.
  - Stamped in the take. Captures go to the review lane.
- **TL3.3** (model:opus). The contact transform (R4).
  - A pointer or hand within a citizen's reach sends it to scatter. It regrows as another kind drawn from the current deal pool, with the same chapter and style weighting.
  - The touch is a recorded input. One transform per citizen per phrase.
  - A user lock protects a citizen. The type and poem system is exempt (the TYPE exception).

**Done when:** with LIFECYCLE on, no citizen appears or vanishes in one frame, and a touch visibly transforms. With it off, the stage is byte-identical.

**Not here:** the never-drawn law for DISH LIFE stands. The CULTURE dish adopts lifecycles in a later issue.

## 5. Slice 4: trails that draw (#2721, folds #2473), TRAILS dial

There are four trail systems today: the ACCUM modes (`gl/trailMode.mjs`: accum/echo/leave/ribbon/comet), the dish trail substrate (`tickDishTrails`), `engine/beastTrails.js`, and Strandbeest S5 (#2473, unbuilt). None of them is a per-citizen line.

**The record:** `kc-trail/1` is a per-citizen ring buffer. It holds sample spacing, `lingerBeats`, a dissolve curve and a width taper. It is deterministic and capped (citizens × points, inside a cost tier with a governor shed rung).

**The gate:** a TRAILS dial in the project, 0 = off and byte-identical. The ACCUM modes are untouched.

**Phases:**
- **TL4.1** (model:sonnet). The pure `kc-trail/1` buffer, sampling and dissolve, with selfchecks.
- **TL4.2** (model:opus). The GL render as instanced line quads in palette ink, paced by the motion law. A cost tier and a shed rung.
- **TL4.3** (model:sonnet). Strandbeest family signature (#2473's acceptance). The family's linkage-gene hash sets the trail's signature curve params, so the same genes give the same signature. Behind `cultureDish`. #2473 closes into this.
- **TL4.4** (model:sonnet). The integration law: trail as a content kind on the #2709 surface. KINETIC may deal the TRAILS amount. A Canon record. The TASTE feature joins the v5 batch.

**Done when:** moving citizens leave lines that linger and dissolve, the beast trails share the mechanism, and TRAILS 0 is byte-identical.

## 6. Slice 5: propagation, change travels as a wave (#2722), WAVE toggle

*(Corrected by the research pass.)* A centre-out palette ripple already exists: the WASH colour mode (#624, `gl/tintWash.mjs`, centre `CX/CY`, seeded jitter, wired at `liveLoop.mjs:1407`, persona control `topbar.color-mode`). `beatChoreo.mjs` (#951) already staggers item-morph starts outward from the hero. teamLab's propagation is **hop by hop to the nearest neighbour(s)** (Bubble Universe; Resonating Lamps branch to two), not a ring. So this slice re-scopes onto WASH: **WAVE = WASH**, made a saved project field and stamped in the take, ranked by a nearest-neighbour chain.

**The rank:** a neighbour-chain rank beside `tintWash.waveRank` (in `tintWash.mjs` or a sibling `waveRank.mjs` both import), not a parallel `wave.mjs` with its own schedule. The superseded text below is kept for history.
- The origin is **always the stage centre** (R6).
- Each item's arrival is `t0 + dist / speed + jitter`. The jitter is a small seeded neighbour jitter, so the front looks organic and not like a perfect ring.
- The speed comes from the motion law: by default the front crosses the stage in `mixSeconds` ("Choices for Matt").

**The gate:** a WAVE toggle in the project. It defaults off, and off means today's global crossfade.

**Phases:**
- **TL5.1** (model:sonnet). `wave.mjs` with arrival times and selfchecks.
- **TL5.2** (model:opus, one-writer `liveLoop.mjs`). With WAVE on, a palette change lerps each instance's tint at its arrival time. This builds on Spine D's per-instance GPU tint, and the paletteMix crossfade is bypassed. Stamped in the take.
- **TL5.3** (model:opus, one-writer `liveResolve.mjs`). With WAVE on, item-morph transitions start per item at wave arrival.
  - Deals and cuts keep their own law.
  - Coordinate with #2474 (FX as weather) and do not duplicate it.

**Done when:** a palette press ripples out from the centre over about one MIX. Off is byte-identical.

## 7. Slice 6: the performer as a rock in the stream (#2723), OBSTACLE dial

Today the pointer and hand are the frame's **attractor** (`liveLoop.mjs` ~1319 `attractor:`, passed to the swarm in `liveResolve.mjs`). The CULTURE hand is a current, a force and never a body (`engine/cultureHand.mjs`, ruling 2026-11-22).

**The force:** `app/src/engine/obstacle.mjs`, pure. With dial `d` in 0..1:
- the force is `lerp(attract, part, d)`;
- `part` is a radial push out plus a tangential curl. The curl side alternates by a seeded parity, so bodies shed vortices;
- the falloff is gaussian over a RADIUS dial.

At `d = 0` it returns today's attractor exactly, and a selfcheck proves it bit-identical. It is a force, never a body: no contacts, no mass.

**The dials:** OBSTACLE and RADIUS. Both are saved in the project and are performance controls, MIDI-learnable later. OBSTACLE defaults to 0.

**Phases:**
- **TL6.1** (model:sonnet). `obstacle.mjs` with the d = 0 identity selfcheck.
- **TL6.2** (model:opus, one-writer `particles.js`). The swarm reads the obstacle force in place of the bare attractor. The hand present overrides the pointer, as today. Recorded inputs are unchanged in shape when d = 0.
- **TL6.3** (model:sonnet). The dish under `cultureDish`: with d > 0, the pointer deals a standing current on the hand's own table (the performer door), never a body.

**Done when:** with OBSTACLE up, the swarm parts and curls around the cursor; at 0 nothing changes.

**Not here:** STIMULI sources as obstacles. File it after Matt has seen TL6.2.

## 8. Slice 7: set-length seasons (#2724), SET dial

The code has no set length today. Chapters (`data/chapters.js`) carry `settings` for palette, motion and feel, which TASTE reads back.

**The arc:** `app/src/engine/seasons.mjs`, pure. It takes the SET length and loop time and returns a season phase in 0..1. From that it produces bounded leans:
- **Palette temperature:** leans toward the warm or cool swatches *of the standing Look's own palette*. The Look itself never changes.
- **Density:** ± within the cast and governor caps.
- **Bloom amount:** only if bloom is already in the stack.
- **Chapters:** when chapters land, the phase maps across chapter order, chapter by chapter.

The caps are modest ("Choices for Matt"). The arc should be felt across a set, never watched moving.

**The gate:** a SET dial (off / 20 / 40 / 60 / 90 min). It is saved in the project and defaults off.

**Phases:**
- **TL7.1** (model:sonnet). `seasons.mjs` with selfchecks: bounded leans, and the Look untouched.
- **TL7.2** (model:opus).
  - Wire it as a performed system. LOIS and DAVIS may conduct within the arc, and a user change or lock wins. The season phase is stamped in the take.
  - The SET dial goes in BUILD. A DEV-only readout shows the phase; nothing on the stage shows it.

**Done when:** a 20-minute set drifts noticeably from its first chapter to its last, with no visible step. SET off is byte-identical.

## 9. Overlaps

| Issue | Relation |
|---|---|
| #2414 Hyperbloom gap | Folds into TL2.1 and closes. |
| #2473 Strandbeest S5 trails | Folds into TL4.3 and closes. |
| #2474 one-dish remainder (FX as weather) | Coordinate with TL5.3; no duplication. |
| #2707 / #2709 integration surface | TL2.2 and TL4.4 land on it. TASTE features batch into v5. |
| #2180 Full WebGL program | The bloom pyramid and line trails follow its GL contract. |
| #2110 motion map | Slice 1's survey. |

## 10. Phase issues

| Slice | Phases |
|---|---|
| 1 Motion law #2718 | TL1.1 #2732 · TL1.2 #2733 · TL1.3 #2734 · TL1.4 #2735 |
| 2 Bloom #2719 | TL2.1 #2736 · TL2.2 #2737 · TL2.3 #2738 |
| 3 Lifecycles #2720 | TL3.1 #2739 · TL3.2 #2740 · TL3.3 #2741 |
| 4 Trails #2721 | TL4.1 #2742 · TL4.2 #2743 · TL4.3 #2744 · TL4.4 #2745 |
| 5 Propagation #2722 | TL5.1 #2746 · TL5.2 #2747 · TL5.3 #2751 |
| 6 Rock in the stream #2723 | TL6.1 #2752 · TL6.2 #2753 · TL6.3 #2748 |
| 7 Seasons #2724 | TL7.1 #2749 · TL7.2 #2750 |

## 11. Research update (2026-12-09)

A homage-and-reuse pass (`docs/research-notes/teamlab-homage-2026-12-09.md`, 28 sources) checked every phase against what teamLab actually does and what KC-1 already has. Matt approved applying all of it. **Where this section and §2–§8 disagree, this section wins.** Each phase issue carries the same edits.

**Principles borrowed** (behaviours, never imagery): simulation not playback; stillness grows, movement scatters; contact transforms then scatters; change travels hop by hop to the nearest neighbour; the body is a rock the flow parts around; movement makes flow and flow dies when movement stops; lines are trajectories of individual citizens; works act on each other; light comes out of darkness.

**Plumbing traps (all slices):**
- Stamp `motionLaw` and every new field as an **optional** take key. **Never bump `PERFORMANCE_VERSION`**: `performanceFile.mjs:326` rejects any other version, so a bump stops every old take loading (breaks R9).
- Every new gate gets a row in `state/projectDocument.js`'s scene/rig table (~L295–330), copying the cultureDish pattern, and serializes only when on.
- Existing golden hashes run at law v0; new goldens are added for v1. Never weaken a golden to land feel work.
- "d = 0 / off is byte-identical" is implemented as an early return to the legacy path, never as a lerp with weight 0.

### Per-phase edits

| Phase | Edit |
|---|---|
| TL1.1 #2732 | Import `smootherstep` (`paletteMix.mjs` / `tintWash.mjs`), don't add a third copy. v0 also captures `swarmSim.mjs:29`, `cultureSwarm.mjs:62` `maxSpeed`, `BEAST_ROAM`, `BEAT_GLITCH_CEILING_S` and the squeeze constants (0.65, 0.5). Done-when adds: an existing v4 take loads and replays byte-identical. Choice for Matt: `motionLaw` scene vs rig. |
| TL1.2 #2733 | Rewrite: every path that sets `mixSeconds` to 0 floors at `mixFloorBeats` under v1: the MIX slider, the BEAT glitch ceiling (`layoutSlice.js:1400`), and any pattern re-deal found. SHUFFLE already dissolves. The squeeze floors at `squeezeFloorBeats` in absolute beats. The PR states that v1 retires BEAT's frenetic glitch zone (R1). |
| TL1.3 #2734 | The one table reaches all four copies: `particles.js:129-131`, `swarmSim.mjs` (`u_maxSpeed`), `cultureSwarm.mjs:62`, `beastRoam.js:29`. Done-when: GPU/CPU parity suites still agree under v1. |
| TL1.4 #2735 | **One-writer** (`liveResolve.mjs`, `liveLoop.mjs`). Relax applies only when `slowRenderSource === 'cut6'`; pause still freezes. Implement as one dt scale toward `driftFloor`. The PR proves the relaxed frame still sheds enough cost (e.g. reduced sim cadence) so the watchdog doesn't trip sooner. New copy for the "FREEZE FRAME" label and badge. Cites P6: flow dies away. |
| TL2.1 #2736 | See §3 (mip chain, OKLCH, gamut-aware chroma-preserving add; no pyramid, no limiter). **Corrected 2026-12-09 to carry #2414's three rulings:** own pass, halo untouched; full chroma never white by construction; chroma-gated sources. No `chroma` dial, no luminance `threshold`; params are `gate`, `intensity`, `radius`, `soften`. Done-when adds a chroma readout: mean OKLCH C of the top-5% luminance pixels, halo vs bloom, over black; grey/white marks emit no bloom; a bloom over a coloured mark never exceeds that mark's own hue. Choice for Matt: a true pyramid needs his word on #308. |
| TL2.2 #2737 | Shrinks to: `'bloom'` in `FX_MENU_KINDS` and EF-4; prove KINETIC deals it and CURATOR/personas see it via #2707. A suite asserts `num.fx_bloom` exists. Canon `reference` may cite teamLab code-side only. |
| TL2.3 #2738 | Hexes are authored by hand or sampled from first-party photos, never from teamLab press images; source noted in the record. The darkest swatch is `bg`. Names in KC vocabulary, never a work title. Choice for Matt: sample from his own captures if he visits a venue. |
| TL3.1 #2739 | Phases `grow · live · wither · scatter · rest · regrow` (wither = slow, non-touch cut, default 8 beats; scatter = fast, touch, 2 beats). Fold modelled on `motionCore/breakTrigger.js`; state rides the resolver snapshot like `gaitBreak`, null when idle. Key by cast/citizen id (`castStage.js`), not item index. Durations on the loop clock (`musicalClock.mjs`). |
| TL3.2 #2740 | Grow-in reuses the itemMorph joiner envelope, slowed by the law. Constructs/creatures/beasts scatter via M4 pieces; **plain marks scatter via the `scatter`/`assemble` kinemes** (they have no pieces). Decay is visible and lasts as long as the grow (reverses the blind-spot leaver for LIFECYCLE on only). Regrow lands near the freed slot, with seeded drift within one slot spacing (DISH LIFE "nearest the parent" precedent). Scatter counts against piece caps and the governor shed. Capture: 60 s, a deal and a cut, on vs off. |
| TL3.3 #2741 | Touch position = the recorded attractor (no new input). Reach = slice 6's RADIUS (shared; carries a provisional constant until TL6.1 lands). Only pointer and hand transform; audio touch does not. The kind draw rides a registered rng channel (`lifecycle-kind`). Never a flower asset authored for this slice. |
| TL4.1 #2742 | Scope = citizens (cast heroes, creatures, beasts, constructs), not swarm agents. Dissolve default **exponential** (house doctrine, `TRAILS_EMITTERS_REPORT.md:86`). Buffers ride the resolver snapshot. Taper default widest at the head. Choice for Matt: stills draw no trail vs rehearse K steps like `wetWarmup`. |
| TL4.2 #2743 | Trails tint through the same per-instance `v_ink` carrier WASH/INJECT/FADE rewrite. Cost via `registerCostTier` + a governor rung. Done-when capture: TRAILS vs ACCUM `ribbon` on the same seed must read as a different thing. State GL-only vs print path (`KNOWN_DIVERGENCES` like the wet field). No brush texture, ink-wash edge or kanji-shaped path. |
| TL4.3 #2744 | The signature is `footSignature(measures)` (`beastTrails.js:67`), already the solver's own curve; the record stores its hash. Hashing genes into curve params would break the #1868 "never approximated" law. Replaces the `writeTrail` placeholder. |
| TL4.4 #2745 | A one-kind vocab (`trail:line`) so Canon derives from it (content.js rule 1, NO NEW LIST). BEATS reads TRAILS as mood input only. Lands before the v5 retrain or waits for v6. |
| TL5.1 #2746 | Rank = hop count along a nearest-neighbour chain from the item nearest the stage centre (R6), normalised 0..1, feeding `tintWash`'s schedule; Euclidean `waveRank` stays as fallback. Choice for Matt: branching factor 1 or 2 (teamLab's lamps use 2). Never draw the chain. |
| TL5.2 #2747 | Rewrite: WAVE is WASH. Make `colorMode` a saved project field and stamp it in the take. WASH reads TL5.1's rank under law v1; its spans become motion-law constants. No separate WAVE toggle; FADE stays default, so off is byte-identical. Choice for Matt: one FADE/WASH/INJECT control vs a separate WAVE toggle. |
| TL5.3 #2751 | Rewrite: with WASH on, `beatChoreo.choreoPlan` ranks by TL5.1's rank from the stage centre instead of from the hero, and the slot spread widens to WASH's span. Choice for Matt: keep the hero on slot 0. Deals and cuts keep their law. |
| TL6.1 #2752 | `part` = a **deflection**, not a radial push (radial push already exists as flee, #584): the local current with its normal component removed near the disc and turned tangent (flow round a cylinder), plus a seeded-side wake curl, applied through `dishCurrents.advectAxis`. d = 0 is an early return. Choice for Matt: rock (deflect) vs flee (push). |
| TL6.2 #2753 | OBSTACLE > 0 lands in the GPU kernel too (`swarmSim.mjs`, `gpuSwarmHost.mjs`, `cultureSwarmHost.mjs`) or forces the CPU path; parity suites prove which. uiRegistry controls so personas reach the dials. Choice for Matt: OBSTACLE/RADIUS rig vs scene. |
| TL6.3 #2748 | Rewrite: no standing current (`cultureHand.mjs`: a current is a gesture). While the pointer is present and d > 0, deal one short-life current per swarm step whose shape is the TL6.1 deflection. New goldens behind the gate (`cultureHandHash` changes). |
| TL7.1 #2749 | Palette temperature leans **swatch weights** (`data/swatchWeights.js`, `paletteWarmth`), hexes untouched. Add a content lean: the deal pool leans toward the standing chapter's styles by season phase (seasons change *what grows*). Loop clock only. Choice for Matt: hold the last phase at the end of SET vs cycle. |
| TL7.2 #2750 | The arc never lands a chapter (landing deals a world and stays a performer/Book act); it leans within the standing chapter and may *propose* the next landing. Choice for Matt: an optional dusk-to-dawn sun lean (`data/light.js` is a scene field). |

### New slices (approved 2026-12-09)

| Slice | What | Reuses | Phases |
|---|---|---|---|
| TL8 Stillness grows | Under LIFECYCLE, no new gate. When the performer has been still for the idle window, regrow rate and live density lean up within cast/governor caps; movement near the hand sends citizens to `wither`. | `dishLifePhase.mjs` idle clock (`IDLE_MS`), the `dishLifeTouch.mjs` bus, TL3.1's `wither`. DISH LIFE stays undrawn. | TL8.1 pure lean (sonnet), TL8.2 wiring (opus, one-writer) |
| TL9 Forces scatter citizens | Under LIFECYCLE. A strong field over a citizen (obstacle wake, ferrofluid cell, hand gust) sends it to `scatter`, as a touch does: works act on each other. | The M4 "field decides when" signal (`gaitBreakup.js`), TL3.1's scatter. | TL9.1 (opus, one-writer) |
| TL10 Movement makes vortices | Pointer/hand *motion* (not presence) emits vorton pairs into the wet field; flow decays when movement stops. Behind WETNESS > 0, its existing gate. The hand stays a force. | `gl/vortex.mjs` (`emitFromInstances`, `VORTEX_DECAY`). | TL10.1 pure emitter (sonnet), TL10.2 wiring (sonnet) |

### Imitation line
No koi, flowers-on-contact sprites, crows, orchids, lamps or glowing-sphere lattices; no brush-stroke or enso trails; never draw the neighbour chain; no teamLab work titles in any on-screen name, palette name or Canon display name (code comments and Canon `reference` may cite honestly). Watch for the Japan chapter + trails + kanji + black ground + bloom combination in review (Choice for Matt: forbid it in KINETIC's deal while TRAILS > 0).

**New slice issues (§11):** TL8.1 #2755 · TL8.2 #2756 · TL9.1 #2757 · TL10.1 #2758 · TL10.2 #2759. TL1.4 #2735 relabelled `model:opus` (one-writer files).
