# Issue drafts — support for the table-gaps report

**DRAFTS — not filed.** Written 2026-12-23 at Matt's direction ("draft any issue that need to be created to support this, where comments are thin"). Each draft below is an item the table-gaps work surfaced that has **no open issue to live in**: the pointer comments landed where an open issue existed (#3060, #3062, #3023, #2707, #2069, #3022, #2717, #2766, #2769, #2772), but these eight were homeless — their parent issues are closed, or the work is a proposal with no issue at all. File on Matt's word, one at a time, in the order given. Sources: `persona-table-gaps-report-2026-12-23.md` (the report) and `choreo-foldin-sweep-2026-12-23.md` (the sweep), both in `docs/design/`; Draft 8's source is the kingdom news log research and spec (`kingdom-news-log-research-2026-12-23.md`, `kingdom-news-log-spec-2026-12-23.md`), same folder.

**Deliberately not drafted:** the taste corpus / retrain event (its vehicle is #2707, open and commented; the corpus target is the report's Open Question 4); the booster (ruled OUTSIDE CHOREO 2026-12-23 — no build); the gain-table fold as a standalone issue (it is Slice 1 of Draft 1 below, and already ruled).

---

## Draft 1 — The Director: a phase machine for SEAT OPEN

**Title:** `DIRECTOR: phase machine in SEAT OPEN — intensity arc over the band (report §3)`

**Body:**

From the persona table-gaps report §3 (draft, `docs/design/persona-table-gaps-report-2026-12-23.md`). The Director function was placed by #1145 (closed, ratified 2026-10-14): triad as supervisory control over the 20-room gain-scheduling table, the table pure rules, the learned half deferred (#1526, closed). What does not exist is an explicit **phase machine** — nobody runs an intensity arc over a take.

**Proposal.** SEAT OPEN (the directors-row vacancy in #3023) is occupied by the Director as an unnamed instrument, not a persona: one intensity read, four phases (Build Up → Sustain Peak → Peak Fade → Relax, after Booth's L4D Director), control mostly by quieting, moves reported as stage notes in the log. Rules-only — anything learned routes through reviving #1526, not this seat.

**Ruled already (Matt, 2026-12-23):** the 20-room gain table combines INTO CHOREO as its gain layer — pure-rules data, one versioned table; CHOREO is the only write path; nobody reads the table on the side. This amends #1145's housing, not its law.

**Slices:**
1. **The table fold** (sweep §2.2): `curator/directorTable.js` + `directorsMatrix.js` move into CHOREO as the gain layer (tuning-table style); `curator/directorSense.mjs` becomes the ONE intensity read, shared by the pick-time scheduler (stays a caller) and this phase machine — three intensity reads exist today (directorSense, the doorway's room read, #2069's energy-by-fullness); the #2069 fullness precedent governs the shared formula. `directorRoom.js`'s rest is consumed through the folded doorway (Draft 3), never read on the side.
2. **The phase machine:** states + transitions over the shared intensity read; Peak Fade's gate ported — **Relax may not begin mid-phrase** (depends on Draft 4, one bar count); intensity does not decay while engagement continues; Relax exits on time or progress (next deal, a keep); artist-locked/kept material exempt from quieting. All asks go through the CHOREO API (#3062) — set strength / ask for a move / calm the rest.
3. **The seat:** SEAT OPEN's glyph figure becomes a slow pulse whose rate is the phase (Valve's Music Director precedent: the readable channel for the hidden phase). No new surface beyond the seat and the log.

**Amendment flagged:** #3023 defines SEAT OPEN as "the next persona plugs in." Occupying it with an instrument amends that ruling — this issue is where that amendment is ruled, not assumed.

**Open inside this issue:** the Relax actuator. The #2536 restage ladder is the natural actuator (both subtractive) but it is cost-triggered and #2536's lane; whether its motion rungs fold is Draft 5's question, and this issue's Relax wiring waits on that answer.

**Acceptance:** a take runs a full arc end to end; the phase is readable from the seat's pulse and the log alone; replay is exact (phase transitions recorded as take inputs); no second intensity read remains in the tree.

---

## Draft 2 — Jam quotes: a trading voice for the off-table nine

**Title:** `JAM QUOTES: seated hands quote off-table personas (report §2)`

**Body:**

From the table-gaps report §2. REAS, MOHR, MOLNAR, BENJAMIN, HAECKEL, OXMAN, ANADOL, MENKMAN and STOCK hold no band seat and never answer a trade — but their taste vectors already vote in TASTE's judging, and since the persona landing (PR #3065) all nine hold full Archive shelves. What they lack is a trading voice in the ROOM.

**Proposal.** In JAM mode, a seated hand may **quote** an off-table persona: its Archive answers as a riff, the seated hand plays it, the take records the quote (which Archive items were in reach, who quoted whom). "Quote," not "call" — band law already uses *call* for the standing solo. No new seats (D2 holds: the room matrix is not multiplied), no new faces, no layout surgery.

**Dependencies:** the jam layer itself (#3023 phase P5, MegaMind retrieval — ruled, unbuilt) and CHOREO step 5 via Draft 3: a played quote **is a persona move**, enters through the CHOREO API, and spends from the shared big-move budget (one big persona move per 16 bars, all personas — Matt's CHOREO ruling).

**Acceptance:** in jam mode a seated hand quotes an off-table persona and the move lands through the API under the cap; the take replays the quote exactly; in CHART mode nothing changes (byte-identical).

---

## Draft 3 — CHOREO step 5's real content: fold the persona-move doorway

**Title:** `CHOREO step 5: fold the stage-doorway channel into move admission`

**Body:**

From the CHOREO fold-in sweep §2.1 (companion memo to the table-gaps report). CHOREO step 5 (#3060) lands persona moves — but a second persona-move arbiter already exists: the stage doorway (`curator/stageDoorway.mjs`, approved by Matt 2026-12-22), with `curator/stageMoves.mjs` (the BUILD/colour controls DAVIS may move), `curator/mindConduct.js` (route edits + spectrum ops, one per phrase, tier-gated), `curator/trioLive.js`, `curator/mindLive.js`. It decides when a move lands and how big, reads the Director's room (intensity + rest-after-peak), and applies directly — nothing passes through `choreo/score.mjs`, nothing spends from the 16-bar budget. Its rest-after-peak is a private pacing machine.

**Fold (actuation and admission only):** the doorway's admission rules become CHOREO move admission — a persona move is an `askMove` on the score, sized and timed by the same yields and limits as mark motion; rest-after-peak becomes the Director phase machine's Relax gate (Draft 1) instead of a doorway-local counter; mindConduct's route edits fold with it (a move on a phrase boundary); the route table itself stays STIMULI's.

**Does not change:** the persona law the doorway carries — tier gates, one-notch-from-home, 32-bar artist ownership, sovereignty. It moves as policy inputs the API checks, the way band law separates structure from the tuning table. Note the one-notch-from-home cap currently exists in two copies (`stageMoves` and the KINETIC sweep's tap-nudge, which stays a caller): step 5 states the law **once**, in one place.

**If it isn't folded:** two arbiters coexist; a big move can be split across both channels to dodge each one's cap; the report's §2 quotes and §3 Director both inherit the split.

**Size:** M–L — the largest fold in the sweep. The risk is legal, not technical: the doorway concentrates Matt's 2026-12-22 rulings, so each stage-changing step needs his yes per the epic's own rule.

---

## Draft 4 — One bar count: the phrase clock folds its count into the frame clock

**Title:** `ONE COUNT: phrase clock reads the frame clock's bars (sweep §2.4)`

**Body:**

From the fold-in sweep §2.4. The band's chart — phrase boundaries that gate persona moves, mindLive's once-a-bar thinking, solos and trades — is counted by `state/phraseTick.js` advancing on the metro (`gl/loopClock.js`, BPM from `gl/beatClock.mjs`), while CHOREO's movers count bars from the frame clock's integrated musical clock, whose tempo glides under tempo authority (the QUEEN's ±3%/bar). Two counts of the same bars. BC1's header already claims kineme time and phrase position read the same record; for store-side phrase state the claim is ahead of the wiring.

**Fold (the count only):** `phraseTick` advances off the frame clock's recorded bar/beat — the same record a take carries — so "next phrase" in band law and "next bar" in CHOREO are the same line. The phrase modes (cycle-seed, step-ca) and wrap-time deal fires stay callers riding the folded count; the metro remains only as an attack source through the beat arbiter, not a second counter.

**Why it gates other work:** the Director's Peak-Fade rule (Draft 1 — never enter Relax mid-phrase) is unenforceable while the phase machine and the band stand on different counts; every step-5 move asked "next phrase" can land mid-bar in the count the stage runs on.

**Care points:** wrap semantics (phraseWrapGen, origin seed) and replay of takes recorded under the metro count. **Size:** M.

---

## Draft 5 — The governor's motion rungs: actuation into CHOREO (report Open Question 5)

**Title:** `MOTION RUNGS: fold the governor/restage actuations into CHOREO — #2536's law untouched`

**Body:**

From the fold-in sweep §2.3; the table-gaps report's Open Question 5. #2536 is closed with its ladder fully ruled, so this question has no open home — this issue is it. **The ladder's law does not move:** order (governor sheds → node thinning → directors' rungs), the ladder-first gate (#1919), the authority limits (render-only, the Look never changes) all stand, in #2536's lane. What folds is the last inch — three actuations that today write around CHOREO:

1. **Travel settle-home** (`usePerformanceGovernor.js` cut 1.6) settles FLOW marks home outside the CHOREO sum → becomes a breeze/layout input to the sum.
2. **The slowRender freeze** (cut 6, honoured by `gl/liveLoop.mjs` `frozenOf`) is a motion freeze beside CHOREO's level system → becomes the score's master level → 0 through `askLevel('all', …)`: eased, recorded in the take, owned by the same authority as the MOTION dial. Today the dial and the governor are rival masters of the same stillness.
3. **Restage levels 3–4** (`state/restageLadder.mjs`) let LOIS/DAVIS thin and simplify the design — a persona write that bypasses the persona-move budget, the doorway and the one-API rule → the directors' rungs ask through the persona-move path (Draft 3 folded): capped, recorded, visibly the directors acting.

**Explicitly not folding:** the governor's render sheds (resolution, quality tiers, ACCUM feed, count clamps) — renderer budget, not motion; they never move a mark.

**If it isn't folded:** MOTION at Still (epic step 7) promises a stillness the governor can override without the take recording why, and a level-3 restage can move the design further in one step than the 16-bar cap allows any persona — the cap becomes a rule for ordinary times only.

**Care point:** replay — a freeze riding the score changes the take's input shape; old takes get the same law-version treatment CHOREO gives GARDEN. **Size:** M. **This issue opens with Matt's ruling** (fold the actuations, or leave the ladder's writes as they are); the build follows the ruling.

---

## Draft 6 — STIMULI's motion-strength routes: write through the API

**Title:** `STIMULI ROUTES: motion-strength targets become askLevel calls (sweep §2.5)`

**Body:**

From the fold-in sweep §2.5; the sibling case of the report §4's general rule — *judgment and analysis stay outside CHOREO; any direct write onto a motion strength folds to the API.* #3060's own text already says it: "Dials, personas, sound and MIDI all use it."

**Today:** an audio route (`gl/audioRoutes.mjs`, `state/audioRig.js`, the ModMatrix surface) writes its target parameter directly, at audio rate, with depth — including motion controls. mindConduct's spectrum op lets DAVIS re-tune which frequency a mark listens by and how much it scales/displaces by it. The breeze already complies (loudness enters as the score's recorded `loud` input); the remaining direct routes onto motion strengths do not — a route can hold a layer's effective strength somewhere CHOREO's yield table never agreed to.

**Fold:** routes whose target is a motion strength become `askLevel` calls on the score (eased over LEVEL_EASE_BEATS, limited, recorded). Routes to colour, FX and non-motion params stay STIMULI's own; the analysis itself (source arbitration, the synthetic set) stays outside on its own clock. #2069's by-ear tuning pass is already sequenced by CHOREO step 4 — this fold is the write path that pass will tune.

**Delicate half:** spectrum ops that displace marks are forces in effect; their output belongs in the forces' fixed order (ground nudge, rift shear, dish math, fluid drift), not beside it.

**If it isn't folded:** the mover lock's promise holds for mark positions but not for the strengths that move them — the sum stays honest while its inputs are written around it. **Size:** M (route table needs a motion/non-motion split per target).

---

## Draft 7 — HITS queue: kill the 120 BPM fallback

**Title:** `HITS QUEUE: read the frame clock, not the 120 BPM fallback (sweep §2.6)`

**Body:**

From the fold-in sweep §2.6 — the smallest fold on the list. `state/queueTransport.js` advances the performance queue on its own beat counting with a hard-coded fallback (`QUEUE_BEAT_FALLBACK_BPM = 120`). At any other tempo in force, the queue's bars and the band's bars part company — a third tempo source surviving the one-clock law.

**Fold:** the transport reads the frame clock's beat/bar record instead of its fallback. **Stays outside:** the queue's policy — favorites order, the visible window, the seconds-vs-beats choice. It is an artist-facing transport; advancing the setlist is a deal request, not a move. **Size:** S. One source swapped; the seconds mode is untouched.

---

## Draft 8 — The kingdom news log (`kc-news/1`) and the dealt prompts

**Title:** `KINGDOM NEWS LOG: kc-news/1 — the open log every persona reads, the Director folds, and prompts dealt with the stage`

**Body:**

From the kingdom news log research (memo + spec, `docs/design/kingdom-news-log-research-2026-12-23.md` and `docs/design/kingdom-news-log-spec-2026-12-23.md`). Matt's ask: the ROOM's chat area becomes an open events log all personas can see and react to — the news of the kingdom: news, rules, stories that drive the other engine elements, and the L4D Director reads it. The research found the machinery mostly exists — the bus already stamps every event with its per-take `seq` and bar/beat (the envelope, #1457/#1458), the story machine (#1560) already distils events into a cross-session book, and subscription-by-declaration already exists (canonBus) — but the log personas are handed is a 60-line panel window nobody inside the kingdom reads, and the story machine's book is backstage, shown to no one, driving nothing. This issue is the classification, the readership, the reaction path, and the dealt prompts, as one package: they share the record family and the take machinery.

**Proposal.** A typed record family, `kc-news/1`, classified by its own feed module from the existing bus — no new transport. Three kinds: **NEWS** (system-posted from bus facts only; the classifier widened to the room events roomFeed already renders, plus emissions built for the kinds the 2026-10-14 content law named but the bus doesn't carry — new seed, governor shed, arrivals, departures); **RULES** (announcements of changes made in records, version-stamped, checkable against the record named); **STORIES** (story-machine beats that earn publication, plus validated Mind/MegaMind material). Personas are handed the log in the per-bar context (`mindContext`); reactions are ordinary persona decisions whose requests ride the existing request flag into CHOREO's one API; the Director's phase machine (Draft 1) reads the NEWS fold as its engagement signal. On top of the family, the **dealt prompts**: at a KINETIC deal, the local model generates three choose-your-own-adventure start prompts against the dealt stage; the band picks one by fit; the unpicked go to the book as roads not taken.

**Ruled already (Matt, 2026-12-23 evening — the five rulings, as ruled):**
1. The Mind and MegaMind author stories and design briefs on the **local LLM (Ollama)**; CYOA start prompts are **dealt with the stage, as part of the KINETIC deal**.
2. Prompts carry **teeth**: validated mechanical hooks (a motif to develop / a force to favour / a thing to avoid) — the model proposes, the system validates, the model never touches a dial; a prompt whose hooks fail validation **does not deal**.
3. **The band picks by fit** — a fit decision, not a taste verdict; the pick and its reasoning record in the take; the artist's lock/keep still wins over the pick.
4. RULES posts **announce only**: records rule, the log is the public notice, version-stamped; personas may request rules, only law-keepers post them.
5. Memory **both, kept apart**: the log per-take (replay exact), the story book across sessions; stories may cite the book, never silently depend on it.

**Standing constraints (from the research, carried into the spec):** the QUEEN posts nothing and nothing in the log is sourced from her private view (sway, if ever built, distils from public facts only — the feed module must not import `queenView`, selfcheck-proven); LLM text is model text, not persona speech (the signed-lines law is untouched, and the log creates no new text channel — all log text is template-rendered or validated model material, labelled by actor); reactions spend only through the CHOREO API's `level` / `move` / `calm` under the shared 16-bar cap, cause-chained to the news record's `seq`; the log is a sense and a recorded input, never a write path.

**Slices** (each independently shippable; behaviour-changing slices gated, default OFF):
1. **The classifier (backstage)** — the feed folds the bus into `kc-news/1` records for the carried NEWS rows and the distilled STORY rows; pinned byte-exact against recorded takes; nothing surfaces.
2. **The emissions** — new seed, governor shed, arrival, departure; each emission lands, then its classifier row.
3. **RULE announcements + readership** — record-change machinery announces; the `mindContext` news window; Canon declarations via the canonBus pattern. First behaviour-changing slice.
4. **The Director's NEWS fold** — event→intensity distillation in the STORY_WEIGHTS pattern (no decay while engagement continues; public facts only), feeding the one shared intensity read; observation mode until Draft 1's phase machine lands.
5. **Dealt prompts** — generation at deal time under contract-shaped validation, the three-kind hook vocabulary (every hook maps to an existing lever reachable through the API or move admission — never a raw dial write), the validation gate, three prompts per deal, the deterministic fit pick (hook-to-stage compatibility, cast present, layout family; ties by offered order; reasoning recorded as the scores), the take's prompt section (playback re-publishes, never re-generates — the model is never consulted on playback), MegaMind briefs on the same path under the shared story budget (published STORIES ≤ 1/bar; briefs ≤ 1/16 bars; over-budget briefs dropped, not queued), and the unpicked prompts written to the book as roads not taken.
6. **The panel** — the kingdom strip inside the ROOM re-grid's full-width log; surface only, lands inside that work (the ESCHER/INTERLOCK issue, phase P4), never as a separate panel.

**Dependencies:** CHOREO's API and epic (the reaction path; the doorway fold — Draft 3 — for prompt asks and admission constraints to land on); Draft 1 (the phase machine consumes the NEWS fold; slice 4 waits on its shared intensity read to steer); the ROOM re-grid phase P4 (slice 6's surface); the story machine (exists); the Mind/MegaMind local-model adapter (named in the deferred local-model design; slice 5 is its first live consumer). No cloud models, no new transport.

**Acceptance:** the spec's checklist (§12 of `kingdom-news-log-spec-2026-12-23.md`), verified in the tree — headline items: the same take folds to a byte-identical log, with the book absent too (STORIES excepted only in `cites`); the Queen non-import proof passes; every RULE record names a record + version that exist; an invalid hook (unknown kind, absent target, queen target, locked/kept interference, a brief stating a rule) keeps its prompt out of the offered set whole; the model is consulted zero times on playback; with slices 3 and 5 switched off, a take is byte-identical to pre-spec behaviour.

---

— Ember, 2026-12-23. Drafts; none filed.
