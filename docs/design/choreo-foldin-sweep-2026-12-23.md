# CHOREO fold-in sweep — every other mover, scheduler, gate and arbiter in KC-1

**RESEARCH MEMO — DRAFT.** Written 2026-12-23. Companion to `persona-table-gaps-report-2026-12-23.md`. Method: full inventory of `app/src` on origin/main (ce0c1709) — every mechanism that moves, schedules, gates, arbitrates, throttles, or writes to the stage or the band — checked against CHOREO's own text (#3060 epic, #3062) and CHOREO's own census (`app/src/engine/choreo/census.json`, the lock's list of every file that can move something). Classes: **IN** = already inside CHOREO's design (the epic text or the census claims it, with a step); **FOLD** = a parallel path or independent scheduler that should be folded in; **CALLER** = stays outside and feeds CHOREO through its API; **CLEAR** = looks like a mover, is not. Matt's two rulings of 2026-12-23 are taken as given: the L4D gain table folds INTO CHOREO; the learned heads stay OUTSIDE.

**Headline:** CHOREO's census already claims every direct mark-writer in `engine/` and `gl/` — the mark-motion layer is honestly covered. What the census does *not* scan is everything that moves the stage by **parameter, pacing, or permission**: a second persona-move arbiter (the stage doorway), a second stillness authority (the governor's motion rungs), a second intensity read (the Director's room), a second bar count (the phrase clock), and direct audio routes onto motion strengths. Those five, plus one small clock fallback, are the fold list. Counts: **IN 15 · FOLD 6 · CALLER 15 · CLEAR 8** (44 mechanisms inventoried).

---

## 1. Inventory

| # | Mechanism | Where it lives | Class | Reason (one line) |
|---|---|---|---|---|
| 1 | CHOREO core: sum, yields, limit, score, API, mover lock | `engine/choreo/*`, `engine/motionCore/*`, `engine/choreo/census.json` | IN | The framework itself; #3060's text is its charter |
| 2 | Breeze plug-in + GARDEN laws 1–11 replay path | `engine/choreo/breeze.mjs`, `engine/gardenOscillate.mjs`, `engine/gardenBreeze.mjs` | IN | Epic step 1; first registered plug-in (#3062) |
| 3 | Kinemes: DRIFT / BREATH / PULSE, transports, figure spin, parallax | `engine/kineme.js`, `engine/figureSpin.mjs`, `engine/parallaxDrift.js`, `gl/parallax.mjs` | IN | Census waiting, epic step 2; gains ride `choreo/gains.mjs` |
| 4 | Resolver-written movers: noise displacement, life drift | `gl/liveResolve.mjs` | IN | Census waiting, step 2 |
| 5 | Beat response: picture breath, settle hits, life sway, glitch, surge | `gl/stageBreath.mjs`, `gl/liveLoop.mjs`, `engine/glitch.js`, `engine/surge.js` | IN | Census waiting, step 4; stageBreath's own header already names CHOREO #3060 |
| 6 | The forces (fixed order after the sum): ground nudge, rift shear, dish math folds, fluid drift | `engine/groundNudge.js`, `engine/riftShear.mjs`, `engine/dishMath.mjs`, `engine/dishFluidDrift.mjs` | IN | The framework text names the force pass; census assigns steps 4 / 5 / 6 |
| 7 | Layout morph pair | `engine/gardenMorph.mjs`, `engine/kernel/itemMorph.mjs` | IN | Census waiting, step 5; returns as a persona move per Matt's ruling |
| 8 | ESCHER's FIT (neighbours drawn together) | `engine/interlock.mjs` | IN | Census waiting, step 5 (#3023) |
| 9 | Marks arriving and leaving | `engine/lifecycleStage.mjs` | IN | Census waiting, step 5 |
| 10 | Stage clearing to a few big marks | `gl/stageClearing.mjs` | IN | Census waiting, layer = move, step 5 |
| 11 | Step-6 intake: swarms (×3 paths), LIVING crawl, mark weather, PHYLLO turn, TOTEM, field map, flock calm-flight rate law | `engine/particles.js`, `gl/swarmSim.mjs`, `engine/kernel/worker/stepKernel.js`, `engine/living.mjs`, `engine/markWeather.mjs`, `engine/phylloDrift.mjs`, `engine/totem.mjs`, `engine/fieldMap.mjs`, `engine/calmFlight.mjs` | IN | Census waiting, step 6 (#2828–#2830, #2757); calmFlight is a flock mover's internal rate law, the kind the gains table exists to carry |
| 12 | The one frame clock: frame clock + musical clock + tempo authority + clock law | `gl/frameClock.mjs`, `gl/musicalClock.mjs`, `gl/tempoAuthority.mjs`, `engine/clockLaw.mjs` | IN | BC1–BC7 made it the single musical clock; CHOREO movers count its `motionBeats`; the QUEEN's tempo glide already lives here (BC4) |
| 13 | CULTURE + swarm clock stamps | `engine/cultureClock.mjs`, `engine/swarmClock.mjs` | IN | Both folded into the loop clock by BC5 / BC6; they feed the step-6 movers |
| 14 | Beat attack routes (phrase / evolve / both) | `state/beatArbiter.js` | IN | Epic step 4 names "hits, routes"; this is the routes decision, one door, ordered |
| 15 | MOTION master strength + the ask API | `engine/choreo/score.mjs`, `engine/choreo/api.mjs` (#3062) | IN | The score *is* the API surface both proposals call |
| 16 | **Persona-move doorway channel** | `curator/stageDoorway.mjs`, `curator/stageMoves.mjs`, `curator/mindConduct.js`, `curator/trioLive.js`, `curator/mindLive.js` | **FOLD** | A second persona-move arbiter with its own rest, caps and pacing — see §2.1 |
| 17 | **The Director's table + intensity read** | `curator/directorTable.js`, `curator/directorsMatrix.js`, `curator/directorSense.mjs`, `curator/directorRoom.js` | **FOLD** | Ruled into CHOREO 2026-12-23; three intensity reads exist, the phase machine must not add a fourth — see §2.2 |
| 18 | **Governor / restage motion rungs** | `hooks/usePerformanceGovernor.js` (travel settle, slowRender freeze), `state/restageLadder.mjs` levels 3–4, `gl/liveLoop.mjs` `frozenOf` | **FOLD** | A second stillness authority plus an uncapped directors' write — see §2.3 |
| 19 | **The phrase clock's bar count** | `state/phraseTick.js`, `hooks/usePhraseLoop.js`, `gl/loopClock.js` | **FOLD** | The band's chart is counted by a second metro while CHOREO counts the frame clock's bars — see §2.4 |
| 20 | **STIMULI routes onto motion strengths** | `gl/audioRoutes.mjs` (target table), `state/audioRig.js`, `panels/stimulus/ModMatrix.jsx` | **FOLD** | #3060's text says sound uses the API; direct routes onto motion params bypass the levels — see §2.5 |
| 21 | **HITS queue transport's beat source** | `state/queueTransport.js` (`QUEUE_BEAT_FALLBACK_BPM = 120`) | **FOLD** | A third tempo source for scene changes; a fallback, not a design — see §2.6 |
| 22 | The Director scheduler (pick-time) | `curator/director.js` | CALLER | Runs on roll / keep / seed / evolve events, never in the live loop (its own header); it should *read* the folded table (§2.2), not own a copy |
| 23 | The learned head family: taste, cost, restage, culture forecast, K-deal, persona adjust, QUEEN timing, horn voice | `curator/*Head*.mjs`, `hooks/costHead.mjs`, `curator/queenTimingFeatures.mjs`, `curator/personaAdjust*.mjs` | CALLER | Ruled 2026-12-23: judgment proposes, CHOREO disposes; earn-in law keeps them at the judging boundary |
| 24 | MegaMind live link | `curator/megamindLive.js`, `curator/megamindSurfaces.mjs` | CALLER | Learned, local-model; the #1526 posture — proposes pacing, never touches a dial |
| 25 | The band brain (solos, trades, seats, caps) | `personas/band.mjs` | CALLER | It decides who plays; its moves enter at step 5 through the API. It already refuses to own a clock ("the caller hands each phrase boundary in") — §2.4 fixes what hands in |
| 26 | The round table (deal → LOIS's one cut → settled) | `state/roundTable.mjs` | CALLER | Deal-time engagement sequencing, a per-engagement clock by design (#1856); its settled deal lands through the layout / morph path (rows 7, 10) |
| 27 | QUEEN's lean (rank / temperature / palette biases) | `curator/queenLean.mjs` | CALLER | Pick-time inclination on the scorer, proof-gated (#762); "changes inclinations, never outcomes"; her one stage channel (tempo) is already row 12 |
| 28 | MIDI engine + learn + mapping | `midi/*`, `hooks/useMidi.js` | CALLER | The epic's own posture: "MIDI asks through the same API" (step 5) |
| 29 | STIMULI source arbitration + the synthetic set | `curator/sourceArbiter.mjs`, `curator/setLive.js`, `curator/beatPlayer.mjs`, `curator/beatLibrary.js` | CALLER | Audio-rate source choice (real audio vs her set vs ambient) is a different clock by design; its outputs already ride recorded resolver inputs (`beatDrive`, `loud`) |
| 30 | Evolve triggers: TIME evolve, phrase-mode deal fires (cycle-seed, step-ca) | `state/slices/davisSlice.js`, `state/phraseTick.js` (modes), `hooks/usePhraseLoop.js` (gates) | CALLER | Artist-armed deal triggers; already gated on `slowRender \|\| batchPaused` like the arbiter; they ask for deals, the morph executes inside (row 7) |
| 31 | FIELD poem dealing | `poets/poemRow.mjs`, `components/PoemRow.jsx` | CALLER | A dealer (#1918); layoutSlice is its single write site and what it deals is a layout-layer event |
| 32 | Dealing engines: KINETIC wide deal, CURATOR engine, adapters | `deal/*.mjs`, `deal/curatorEngine.mjs` | CALLER | Pure candidate machinery at pick time; the host applies picks — nothing here runs per-frame |
| 33 | KINETIC sweep's CURATOR tap-nudge | `state/kineticSweep.mjs` | CALLER | Synchronous with the artist's tap, part of the roll's ruled pass structure (#1772: each pass owns its axes). Note: its cap and stageMoves' cap are two copies of one law ("one notch from home") — step 5 should *state* the law once even though this instance stays a caller |
| 34 | CULTURE ecology + lifecycle policy + dish sim stepping | `engine/cultureWorld.mjs`, `engine/cultureEcology.mjs`, `biology/lifecycle.js`, `biology/policy.js`, `gl/cultureSim.mjs`, `hooks/useCultureWorld.js` | CALLER | The dish's own fixed-step sim, already fed by loop-clock stamps (row 13); births / deaths are sim policy on that step by design (C7 / C8). Step 6 adds wind sampling only. (The stage-side arriving/leaving writes are row 9, IN) |
| 35 | Governor render sheds: resolution, quality tiers, ACCUM feed, count clamps (cuts 1–5 family) | `hooks/governorCuts.js`, `hooks/usePerformanceGovernor.js`, `gl/costTiers.mjs` | CALLER | Renderer budget, not motion: they never move a mark, and the perf tier is a signature field of the running loop. Split from row 18 — only the motion-touching rungs fold |
| 36 | HITS queue transport policy (setlist order, visible window) | `state/queueTransport.js`, `components/FavoritesTray.jsx` | CALLER | Artist-facing performance order; only its beat *source* folds (§2.6) |
| 37 | Placement + posing: the census "parts" class (64 files) | `engine/buildPlacements.js`, `engine/creature*.js`, `engine/construct*.js`, `poets/*.js`, `gl/renderer.mjs`, … | CLEAR | The census's own verdict: they place things or pose parts inside one mark, and never move a placed mark |
| 38 | Take recording + replay | `platform/saveTake.mjs`, `engine/kernel/replay/replayer.js`, `curator/mindLive.js` (replay path) | CLEAR | Recording; CHOREO already stamps its asks into the take's input (`score.mjs`) |
| 39 | Readout publishers: motion readout, clock publisher, band feed | `composition/motionLive.js`, `composition/clockLive.js`, `gl/bandFeed.mjs` | CLEAR | Taps, not routes (motionLive's own header: "routing motion as inputs was option B, declined") |
| 40 | Accent clock (bar downbeats + hit rises) | `engine/accentClock.mjs` | CLEAR | A pure deriver over the frame clock's recorded record — a second *reader*, not a second clock. Its consumers (GARDEN QUEEN taps #2840, WEAVE passes #2901) are movers; WEAVE's breeze coupling is already a stated keep-working constraint of #3062 |
| 41 | Watchdog hard stop + resume contract | `state/watchdogLaw.mjs`, `hooks/useWatchdogSpaceResume.js` | CLEAR | A fault stop (correctness trips, GPU loss), not a scheduler; #2536 already abolished its perf role and gave that job to row 18's ladder |
| 42 | Shimmer (taste-prediction readout) | `shimmer/shimmer.js` | CLEAR | Its own law: "a readout of predicted taste, never a reward and never an action" |
| 43 | PATTERN disturbance ledger | `pattern/disturbance.mjs`, `pattern/disturbanceStage.mjs` | CLEAR | Accounting only, unwired — "nothing reads it yet." Watch item: when slice-2 verbs land they must register as movers, not write directly |
| 44 | Measurement: instrumentation epic, governor-event readouts, fps / frame health | #2703, #2801, `hooks/useFpsMeter.js`, `fx/frameHealth.js`, `curator/PerfReadout.jsx` | CLEAR | #2703's own text: "the suite measures; it never changes stage behavior… or the governor's decisions" |

---

## 2. The FOLD candidates in detail

### 2.1 The persona-move doorway channel — the second arbiter (row 16)

**Files:** `curator/stageDoorway.mjs` (the one doorway a persona's move walks through; Matt approved it 2026-12-22), `curator/stageMoves.mjs` (the BUILD / colour controls DAVIS may move), `curator/mindConduct.js` (route edits + spectrum ops: one per phrase, tier-gated, artist-ownership for 32 bars), `curator/trioLive.js` (first driver, audio routes), `curator/mindLive.js` (once-a-bar thinking; requests land on the next downbeat).

**Today's write path:** a persona picks a move → the doorway decides *when* it may land and *how big*, reading the Director's room (intensity + rest after a peak, row 17) → the live driver applies it to the store / route table directly. Nothing passes through `choreo/score.mjs`; nothing spends from the 16-bar big-move budget; the doorway's rest-after-peak is a private pacing machine that predates the phase machine proposed in report §3 by one day.

**What folding means:** the doorway's admission rules become CHOREO move admission — a persona move is an `askMove` on the score, sized and timed by the same yields and limits as mark motion, and the rest-after-peak becomes the Director phase machine's Relax gate instead of a doorway-local counter. The persona *law* the doorway carries (tier gates, one-notch-from-home, 32-bar artist ownership, sovereignty) does **not** get rewritten: it moves as policy inputs the API checks, exactly as band law separates structure from the tuning table. mindConduct's audio-route edits are the same species (a move on a phrase boundary) and fold with it; the route table itself stays STIMULI's.

**If it isn't folded:** two persona-move arbiters coexist indefinitely. CHOREO step 5 lands mark-space persona moves under the cap while parameter-space persona moves keep their own caps beside it — and a big move can be split across both channels to dodge each one's limit. Report §2's quotes and §3's Director both specify against step 5; both inherit this split if it stands.

**Risk / effort: M–L.** The largest fold on this list. The risk is legal, not technical: the doorway concentrates several Matt rulings (2026-12-22 approval; mindConduct sovereignty), so the fold is a re-housing under those rulings, and each stage-changing step still needs his yes per the epic.

### 2.2 The Director's table + intensity read (row 17)

**Files:** `curator/directorTable.js` (the 20-room gain rows), `curator/directorsMatrix.js` (the room readout the table is read from), `curator/directorSense.mjs` (the intensity scalar, max-pooled), `curator/directorRoom.js` (the published room: intensity + rest), `curator/fieldDirector.js` (the FIELD poet pick at pick time — a consumer, stays with row 22).

**Today's write path:** the table is *data* — but it lives in the curator, is read by `director.js` at pick time, and its room/rest half is read by the stage doorway (row 16) at move time. The intensity scalar is computed in `directorSense` for the pick-time scheduler, while report §3's phase machine would compute a second one for the stage, and the STIMULI conductor (#2069) holds a third read (energy-by-fullness) in the audio lane.

**What folding means:** exactly Matt's 2026-12-23 ruling, made concrete — the 20-room rows move into CHOREO as its gain layer, one versioned table in the `personas/tuning.json` style; `director.js` and the doorway's successor *read* the gains from there and nowhere else; and `directorSense`'s scalar becomes the one intensity read, shared by the pick-time scheduler and the phase machine (the #2069 fullness precedent governs how it is computed, not a second formula). The scheduler itself (row 22) does not move — it runs at pick time by design.

**If it isn't folded:** the ruling is honoured in name only — a copied table in CHOREO and the original in the curator will drift, and §3 adds a fourth intensity read to a system that already has three.

**Risk / effort: M.** Mostly mechanical (one table, two readers repointed) plus one real decision: the shared intensity formula. No law changes — #1145's purity is preserved because the table stays pure rules in its new home.

### 2.3 The governor / restage motion rungs (row 18)

**Files:** `hooks/usePerformanceGovernor.js` (cut 1.6 travel settle-home; cut 6 freeze motion via `slowRender`), `state/restageLadder.mjs` (levels 3–4, the directors' rungs: LOIS/DAVIS restage the design), `state/watchdogLaw.mjs` (the resume contract around the freeze), `gl/liveLoop.mjs` (`frozenOf` — the loop-side gate that honours `slowRender`).

**Today's write path:** the governor hook writes store fields directly. Cut 1.6 settles FLOW marks home outside the CHOREO sum; cut 6 sets `slowRender`, which the loop reads as a motion freeze beside CHOREO's own level system; restage levels 3–4 let the directors thin and simplify the design — a design-level write by two personas that bypasses the persona-move budget, the doorway, and the one-API rule all at once.

**What folding means:** actuation only — **not** the ladder's law. #2536 fixes the order (governor sheds → node thinning → directors' rungs), the ladder-first gate (#1919), and the authority limits (render-only, the Look never changes); all of that stands. What changes is the last inch: travel-settle becomes a breeze/layout input to the sum; the freeze becomes the score's master level → 0 through `askLevel('all', …)` so the stillness is eased, recorded in the take, and owned by the same authority as the MOTION dial (today the dial and the governor are rival masters of the same stillness); the directors' rungs ask through the persona-move path (row 16 folded) — capped, recorded, and visibly the directors acting, which is what the rung *says* it is.

**If it isn't folded:** the stage has two stillness authorities and one uncapped persona write left. MOTION at Still (epic step 7) will promise a stillness the governor can override without the take recording why, and a restage at level 3 can move the design further in one step than the 16-bar cap allows any persona move — the cap becomes a rule for ordinary times only.

**Adversarial check (why this is not a demotion):** folding the *ladder itself* into CHOREO would violate #2536's lane — so the ladder stays the governor's, and only its three motion-touching actuations fold. The render sheds (row 35) do not fold at all.

**Risk / effort: M.** The wiring is small; the care is replay — a freeze that rides the score changes the take's input shape, so old takes need the same law-version treatment CHOREO already gives GARDEN (laws 1–11 path).

### 2.4 The phrase clock's bar count (row 19)

**Files:** `state/phraseTick.js` (the pure phrase clock: beat advance, wrap, modes), `hooks/usePhraseLoop.js` (arms the origin seed; ticks on the internal metro; routes mic attacks via the arbiter), `gl/loopClock.js` (the metro it ticks on), `gl/beatClock.mjs` (the BPM source the metro reads — its morph-duration half stays a caller-side table for rows 7's durations).

**Today's write path:** the band's chart — phrase boundaries that gate persona moves (row 16's "lands on a phrase boundary (4 bars)"), mindLive's once-a-bar thinking, the round's chapter scope, the band's solos and trades — is counted by `phraseTick` advancing on the metro / arbiter path, while CHOREO's movers and the resolver count bars from `frameClock`'s integrated musical clock (row 12), whose tempo *glides* under tempo authority (the QUEEN's ±3%/bar). BC1's header already claims "the contract's kineme time and phrase position read the same record" — for the store-side phrase state, the claim is ahead of the wiring.

**What folding means:** the *count* folds, the modes don't. `phraseTick` advances off the frame clock's recorded bar/beat (the same record a take carries), so "next phrase" in band law and "next bar" in CHOREO are the same line. The phrase modes (cycle-seed, step-ca) and the wrap-time deal fires stay callers (row 30) riding the folded count; the metro remains only as an *attack source* through the arbiter (row 14), not as a second counter.

**If it isn't folded:** report §3's first ported rule — "a KC-1 Director may not enter Relax mid-phrase; it waits for the phrase boundary" — is unenforceable, because the phase machine would read CHOREO's bars and the band would be standing on a different count whenever the tempo glides. Every step-5 move asked "next phrase" can land mid-bar in the count the stage actually runs on.

**Risk / effort: M.** One counter re-sourced; the care is the wrap semantics (phraseWrapGen, origin seed) and replay of takes recorded under the metro count.

### 2.5 STIMULI routes onto motion strengths (row 20)

**Files:** `gl/audioRoutes.mjs` (the route table: inputs → targets, incl. the 16-route cap mindConduct edits), `state/audioRig.js`, `panels/stimulus/ModMatrix.jsx` (the routing surface), `curator/setLive.js` (the band feed the routes read).

**Today's write path:** an audio route writes its target parameter directly, at audio rate, with depth. Targets include motion controls — and mindConduct's stage-2 `spectrum` op lets DAVIS re-tune which frequency a mark listens by and how much it *scales / displaces* by it. The breeze already complies with the one-API rule (loudness enters as the score's recorded `loud` input). The remaining direct routes onto motion strengths do not: a route can hold a layer's effective strength somewhere CHOREO's yield table never agreed to.

**What folding means:** routes whose target is a motion strength become `askLevel` calls on the score (eased over LEVEL_EASE_BEATS, limited, recorded) — the epic's own sentence made true: "Dials, personas, sound and MIDI all use it." Routes to colour, FX and non-motion params stay STIMULI's own, and the analysis itself (row 29) stays outside on its own clock. #2069's by-ear tuning pass is already sequenced by CHOREO step 4; this fold is the write path that pass will tune.

**If it isn't folded:** the lock's promise ("a new writer fails the check by name") holds for mark positions but not for the strengths that move them — the sum stays honest while its inputs are written around it.

**Risk / effort: M.** The route table needs a motion/non-motion split per target; spectrum ops that displace marks are the delicate half (they are forces in effect — row 6's fixed order is where their output belongs).

### 2.6 HITS queue transport's beat source (row 21)

**Files:** `state/queueTransport.js` (the setlist walker; `QUEUE_BEAT_FALLBACK_BPM = 120`, `QUEUE_BEATS_*`).

**Today's write path:** the performance queue advances the standing favorite on its own beat/second counting, falling back to a hard-coded 120 BPM. At any other tempo in force, the queue's bars and the band's bars part company.

**What folding means:** the smallest fold on this list — the transport reads the frame clock's beat/bar record (row 12) instead of its fallback. Its policy (favorites order, the visible window, seconds-vs-beats choice) stays outside (row 36): it is an artist-facing transport, and advancing the setlist is a deal request, not a move.

**If it isn't folded:** a third tempo source survives the one-clock law — small, and exactly the kind of exception that compounds.

**Risk / effort: S.** One source swapped; the seconds mode is untouched.

---

## 3. Edits this means for the table-gaps report

1. **§2 (quotes) — name what step 5 actually is.** The sizing already gates on CHOREO step 5; add that step 5's real content is absorbing the doorway channel (§2.1 of this memo): a quote is a persona move, and persona moves do not have one arbiter until the doorway folds. One sentence + a pointer to this memo.
2. **§3 (Director) — make the table fold concrete, and add the count it depends on.** (a) Name the files: `directorTable.js` + `directorsMatrix.js` move into CHOREO as the gain layer; `directorSense.mjs` becomes the one intensity read, shared by the pick-time scheduler (which stays a caller) and the phase machine; `directorRoom.js`'s rest is consumed through the folded doorway, not read on the side. (b) The Peak-Fade rule ("never enter Relax mid-phrase") presumes the phrase count and CHOREO's bar count are one count — today they are two (§2.4); name the phrase-count fold as a §3 dependency. (c) Flag (2), the Relax actuator, sharpens: the question is not whether the ladder *may* actuate Relax but whether its motion rungs fold (§2.3) — put that to Matt as part of the same ruling question, since it touches #2536's lane and cannot be assumed.
3. **§4 (booster) — state the general rule the sweep found.** The booster ruling is one instance of a repo-wide pattern: *judgment and analysis stay outside; any direct write onto a motion strength folds to the API.* Add STIMULI's motion-strength routes (§2.5) as the named sibling case — sound is already named in #3060's API sentence, so §4 can cite the epic against the current wiring. One short paragraph; the heads themselves need no change.
4. **§5 — nothing.** No fold candidate touches the corpus evidence. (§2.2's shared-intensity decision slightly strengthens §5's hygiene note: provenance discipline applies to any read that will be trained on, but that is a sentence at most — optional.)
5. **§6 (the three closes) — add a pointer, not a fourth close.** The six folds are CHOREO-epic scope, not new proposals: add one short paragraph after the table — "A fold-in sweep of everything else that moves (memo, filed alongside) finds six parallel paths; five belong to the CHOREO epic's own completion, one (the table) is ruling 2 above" — and add **one** new Open Question: whether the governor's motion rungs fold (§2.3), the only fold that touches a standing lane (#2536) and so cannot ride the epic silently.
6. **Header / sources — add #3061** (the framework's record half, closed with #3062's landing) to the source list for completeness, and this memo to the revision note when the report is next revised.

— Ember (CHOREO fold-in sweep), 2026-12-23. Draft memo; read-only — the report was not edited, no issues were commented on, nothing committed.
