# Research memo — audit of the persona-table gaps report

**RESEARCH MEMO — DRAFT.** Written 2026-12-23. Audits `persona-table-gaps-report-2026-12-23.md` (PR #3071) against primary sources: the repo at `~/workspace/kc-table-report` (branch `docs/persona-table-gaps-2026-12-23`, head 389e51f0 on origin/main ce0c1709), the kc-taste `features.json` from Matt's 2026-12-23 run, GitHub issues in NeuralIO444/Kinetic_Curator, and the web sources cited in §4. The report itself was not edited.

**Verdict up front:** the report's architecture is sound — the seating count, the earn-in law, the head family, and the L4D phase names all check out. Three things need fixing: §5's pool-comparison numbers were computed against a single modal row instead of the pool (two of them are wrong, one supporting claim collapses); §1 presents a spec'd-but-unbuilt ROOM as the current table; and §3 doesn't mention that the Director was already ruled on in #1145 — the function was deliberately distributed across the triad, not left unowned.

---

## 1. Claims verified

**Seating and the cast (§1)**

- **"Nineteen personas. Eight have seats. Eleven do not."** — Verified. `app/src/personas/registry.mjs` registers exactly 19 records (lois, davis, queen, governor, carson, greiman, ashworth, te, taste, molnar, mohr, benjamin, reas, haeckel, oxman, stock, anadol, menkman, escher). `app/src/personas/band.mjs` `BAND_SEATS` holds exactly 8 personas (queen, governor, davis, lois, carson, greiman, ashworth, escher). 19 − 8 = 11 off the table: the nine named voices + TASTE + TE. The arithmetic and the lists are exact.
- **Job descriptions for GOVERNOR, QUEEN, LOIS, DAVIS** match the kernel spec §3b band table nearly verbatim ("Counts in, calls endings, cuts a solo the room can't afford"; "Sets the groove, never solos"; "The head (the one idea) and the rests"; "Always improvising"). `docs/design/persona-kernel-spec.md` §3b.
- **QUEEN "reads everything, writes nothing"** — Verified. Kernel spec (the Queen's privilege passage): her scope is "reads everything inside KC-1, writes nothing," implemented as a read-only `queenView()` aggregator; a selfcheck fails if it imports a setter.
- **Horns trade solos on type and layout and sit in the DIRECTORS chat** — Verified. Kernel R10 (2026-11-18) puts BLAST / HYBRID / SWISS GRIT in the DIRECTORS chat; R7 scopes doctrines to typography and layout; `band.mjs` gives all three horns `solos: true, answers: true`.
- **"TASTE judges from off-stage (kind: judge)"** — Verified. `taste.mjs` record: `kind: 'judge'`. **"TE is a backend voice of the Mind trio"** — Verified, kernel spec line 176: "TE kind `voice`-backend persona of the Mind trio; TASTE kind `judge`."
- **"since PR #3065 (2026-12-23), full Archive shelves (works / methods / taste)"** for the off-table nine — Verified on disk: every one of reas, mohr, molnar, benjamin, haeckel, oxman, anadol, menkman, stock has `works.md`, `methods.md`, `taste.md` (plus backstory/brief/canon/inspiration/rulings) under `app/src/personas/archive/<id>/`.
- **SEAT OPEN as described** ("dashed, dim, rendered vacancy — the next persona plugs in with no layout surgery; ships as a standing placeholder state, no record behind it") — Verified as spec text: ESCHER/INTERLOCK spec §8, and issue #3023's body says the same. (Built state is a different matter — see §2.)

**The jam layer (§2)**

- **"The jam layer already lets a hand's Archive answer as a riff"** — the mechanic is real in spec: ESCHER spec §7 (JAM gear: "retrieval over each persona's Archive turns answers into riffs"; motif tagging/passing; take records retrieved items). Ruled by Matt 2026-12-22. Built state flagged in §2 below.

**The Director (§3)**

- **The four phases** — "Build Up → Sustained Peak → Peak Fade → Relax" matches Mike Booth's own deck (see §4). The report's "Sustained Peak" vs Booth's "Sustain Peak" is a trivial naming variant.
- **"run over one estimated intensity scalar… track the max"** — Verified (Booth: per-survivor intensity, max across the four drives pacing; the report's "as L4D pools across survivors" is accurate — it is a max, and "pools" is loose but not wrong).
- **"he modulates drama, not difficulty"** — Verified; Booth's own framing is "adjusts pacing, not difficulty: amplitude is not changed, frequency is."
- **The internal research report exists where cited** — `files/research/l4d-ai-director-2026-10-08.md`, for issue #1145, and its contents support the report's summary (intensity scalar, max aggregation, subtractive control, Relax ≈30–45 s).

**The booster (§4)**

- **Cost head kind and precedent status** — Verified. `app/src/hooks/costHead.mjs`: `COST_HEAD_KIND = 'xgboost-cost'`, header "Governor cost head (XGBoost T4, #1578)"; `cultureForecastHead.mjs` names it "the cost head's precedent." A trained artifact ships: `studio/cost-head-model.json`.
- **Culture forecast head: "built, rails only, gate closed: no trained artifact on disk, no live consumer"** — Verified on current main. `cultureForecastHead.mjs` header: "NO live consumer is wired in this slice… with no trained artifact on disk (today)"; a repo-wide grep finds no consumer of its scorers outside its own files and selfchecks. Issue #2571 is closed.
- **The earn-in law exists and is called "the one earn-in law"** — Verified in three places: `cultureForecastHead.mjs` ("Earn-in (A2, the one law): an output's head may act live only at ≥200 labeled rows AND held-out Spearman ≥ 0.3 against realized outcomes, trained on the live-true set only"; `FORECAST_MIN_LABELED_ROWS = 200`), `restageHead.mjs` (`RESTAGE_MIN_LABELED_ROWS = 200`, held-out Spearman ≥ 0.3), and `tasteHead.js`'s K-deal section ("The one earn-in law (A2): ≥200 labeled rows AND held-out Spearman ≥ HEAD_MIN_FIDELITY (0.3)"). Persona heads use the same count in turns: `EARN_IN_MIN_LABELED_TURNS = 200` plus held-out ≥ 0.3. Qualifications in §2.

**kc-taste evidence (§5)**

- **202 rows, 2 likes / 200 passes** — Verified against `features.json`: 202 keys, exactly `hit-000413d8.png` and `hit-ae7a8d96.png` plus 200 `recipe-*.png` rows (labels per the report's summary of `labels.json`).
- **"The pool was one family"** — Verified exactly: all 200 passes share the identical cast (`geo_cross_02, geo_square_01, geo_square_02, line_double_01, line_omega_01`), palette `persona-davis~3` (200/200), behave `cruise` (200/200), blend `normal` (200/200), mirror on (200/200), overlap on (200/200), system `layers` (200/200).
- **Likes' density ≈ 0.90–0.91** — Verified: `num.density` = 0.900 and 0.911.
- **Likes' displacement ≈ 0.02–0.03** — Verified: 0.032 and 0.020.
- **Likes carry no FX** — Verified and stronger than the report states: both hits have **all 32** `fx_*` / `math_*` numeric features at exactly zero.

---

## 2. Claims wrong or overstated

### §5 — the pool comparisons were computed against one row, not the pool

The "typical pass" values in §5 trace to a single modal recipe row, not pool statistics. Re-derived from all 200 passes in `features.json`:

1. **Report:** "denser (density ≈ 0.90–0.91 vs ≈ 0.67 typical…)".
   **Correction:** pool mean density = **0.626**, median 0.628. The direction holds (the likes are ~0.28 above the pool mean, ≈1 SD) but "≈ 0.67" is one row's value (0.6667), not the pool's.

2. **Report:** "…more marks on stage".
   **Correction:** unsupported. `num.count` for the likes is 0.344 and 0.428 against a pool mean of **0.380** — one like is *below* the pool mean. Density (a separate knob) is what separates them; count does not. The clause should be dropped.

3. **Report:** "cleaner (every FX and math-grade value at zero; the typical pass carried tear + contrast/lift grading)".
   **Correction:** the first half is exact (see §1). The second half is wrong as stated: `fx_tear` is nonzero in only **27/200** passes, `math_contrast` in **31/200**, `math_lift` in **51/200** — no single effect is "typical." The true contrast is stronger and different: **all 200 passes carry at least one nonzero FX/math value; the two likes are the only rows in the pool with a completely clean FX/math block.**

4. **Report:** "calmer underneath (displacement ≈ 0.02–0.03 vs 0.52 typical; jitter and life-drift well below pool norms)".
   **Correction:** pool mean displacement = **0.292** (median 0.296), not 0.52 — again the single-row artifact. The likes are still ~10× lower, so the direction holds with a smaller contrast. "Well below" is overstated for jitter: likes 0.110 / 0.290 vs pool mean **0.347** (the second like is barely below the mean). Life-drift is moderately below (0.275 / 0.100 vs mean 0.456). The strongest unreported calm signal is `noiseSpeed`: 0.010 / 0.138 vs pool mean 0.340.

5. **Report:** "so the labels isolate *within-family* preference".
   **Correction:** half true. The 200 negatives are one family; the 2 positives are **live-run stills from outside it** — `hit-000413d8` has system `grid` while all 200 passes are `layers`. A head trained on this set can learn provenance (live-run vs recipe render, grid vs layers) instead of taste. This caveat belongs in §5 next to the imbalance problem.

### §1 — spec state presented as built state

6. **Report:** the seating table lists "Director — INTERLOCK" and "Director — SEAT OPEN" in the present tense, under "Who has a place at the table."
   **Correction:** the four-seat directors row is **spec, not build**. The ROOM re-grid is ESCHER spec §8 ("approved in mockup, 2026-12-22") and build phase P4 of issue #3023 (still OPEN). A grep of `app/src` finds no `SEAT OPEN` / `seatOpen` anywhere in UI code, and `INTERLOCK` appears only in `band.mjs`, `escher.mjs`, `tuning.mjs`, `stageMeasures.mjs`, `specialties.mjs` and selfchecks — never in a component. Today's DIRECTORS panel is the older layout the kernel spec describes (LOIS tile, DAVIS tile, horn strip). The report should mark the directors row as *ruled, not yet built*.

7. **Report:** ESCHER's job line — "The secondary hand; fits neighbours, tends TOTEM" — presented as current fact.
   **Correction:** ESCHER's band seat exists in code but is **inert**: `band.mjs` gives escher `solos: false, answers: false`, with the comment "INTERLOCK (#3023): he will answer and never solo. Until his measures exist the seat answers nothing." His job is his spec'd job (ESCHER spec §5/§6: the three measurers "do not exist yet and are the honest centre of this build").

8. **Report:** "The off-table nine are the library and the jury pool, not players."
   **Correction:** half right. They hold no band seat and never solo or answer (verified in `band.mjs`), but they are not inert library: all nine are kind `voice` with live taste vectors that feed TASTE's judging today (their records carry the weights `curator/personaTastes.js` reads), they hold callsigns (NEAR GRID, MONO AXIS, HARD EDGE, PROCESS FIELD, SPECIMEN, GROWN, VORTEX, LATENT DRIFT, COMPRESSION), and at least REAS already appears in `personaSurface.manifest.json`'s surfaces. "Jury pool" is apt; "library" undersells that their vectors vote on every verdict now. §2's proposal should be framed as giving them a *trading* voice, not a first voice.

### §4 — the head family and the gate, overstated

9. **Report:** "TASTE — the QC gate itself is a boosted-tree head over recipe/turn features."
   **Correction:** two overstatements in one line. (a) The taste head has **two** student forms: the original **linear** head (`score = bias + Σ weights`) and the XGBoost tree head (T1, artifact kind `xgboost-trees`); a taste file with no kind validates and scores as linear (`tasteHead.js` header). (b) The head is not the standing gate: `headUsable()` admits it only at fidelity ≥ 0.3 against the SigLIP probe — "below this the head can't reproduce the taste; live curation stays on the persona scorer" — and no trained taste artifact ships in the repo (only `tasteTerms.fixture.json`); taste files come from studio runs (#762, closed). Today's QC gate is the persona scorer; the boosted head is an earned-in stand-in, not the gate itself.

10. **Report:** "All heads obey the one earn-in law: an output may act live only at ≥200 labeled rows and held-out Spearman ≥ 0.3 against realized outcomes, trained on the live-true set only."
    **Correction:** the law is real (see §1) but "all heads" overreaches, in three ways. (a) The **main taste head**'s gate is fidelity-only (`headUsable`: fidelity ≥ 0.3, no row count). (b) The **cost head** has **no earn-in gate in code at all** — no `labeledRows`/Spearman check in `costHead.mjs`; it ships with a trained artifact and falls back to static tiers when absent or out of range, and by design "can never raise a budget." (c) "trained on the live-true set only" is `cultureForecastHead.mjs`'s phrasing for the forecast head, not a stated condition of the others. Accurate version: the 200 + 0.3 law binds the persona heads (in labeled turns), the K-deal heads, the restage head, and the culture forecast outputs — the heads that *steer or order*; the taste head and cost head run on different rails (fidelity gate; advisory-only).

11. **Report:** §4 lists three heads (TASTE, cost, culture forecast) as the family.
    **Correction:** incomplete in a way that matters to §3. The family also includes the **restage head** (#2569, `restageHead.mjs`, kind `kc-restage-head`, gate closed, no trained artifact), the **K-deal ordering heads**, the **persona adjust heads** (LOIS/DAVIS), the **QUEEN timing head** (A6, #2399) and the **horn voice heads** (A7, #2400) — all tree-ensemble artifacts under the same validator bounds (≤512 trees, depth ≤6, ≤20,000 nodes). The restage head's omission is the consequential one: §3 leans on "the #2536 never-pause restage" without noting a head already exists that predicts which rung of that ladder a scene will settle on.

### §3 — the restage equation

12. **Report:** "The Relax phase is not new machinery: it is the #2536 never-pause restage, finally given a conductor."
    **Correction:** overstated, and the two mechanisms are different species. #2536's ladder (ruled 2026-11-25, all five questions) is a **performance** ladder — governor-tier → governor-resolution → node-thin → directors-restage → floor-skeleton — driven by frame cost, climbed back rung by rung on recovery; `restageHead.mjs` is explicit that it "predicts rungs — it never restages," and the ladder "is #2536's lane." An L4D Relax is a **drama** valley entered on an intensity arc. Using the ladder as the Director's relax actuator is a new wiring decision (and arguably a good one — both are subtractive), but it is not "not new machinery," and the ladder's trigger (cost) would need to be reconciled with the Director's trigger (intensity) before the sentence can stand.

### §2/§3 — tense on the jam layer

13. **Report:** "The jam layer already lets a hand's Archive answer as a riff" (§2); the proposal "Rides the jam layer (ESCHER spec §7, phase P5)."
    **Correction:** the jam layer is **ruled but unbuilt** — it is phase P5 of open issue #3023 and depends on MegaMind retrieval. "Already lets" should read "is ruled to let." The S–M sizing for "calls" therefore rides on P5 landing first; the report's own sizing line half-says this but the body text doesn't.

---

## 3. Conflicts and prior rulings found

1. **#1145 (CLOSED) — the Director was already placed, deliberately not in a seat.** "Left4Dead: triad as supervisory control — 20 rooms as gain-scheduling table" maps the Director pattern onto the existing triad: DAVIS → primaries, LOIS → weights, QUEEN → constraints. Matt ratified the framing on 2026-10-14: "the 20-room gain-scheduling table stays pure rules… The deferred MegaMind plan adds the Director's missing half as a separate, later layer (#1526): a linked local model reads the session's event-bus history and proposes pacing moves (widen / hold / push) as kc-voice/1 records, which this issue's scheduler validates against the table — the model never touches a dial directly." §3's premise — "that job is split three ways and owned by none" — is therefore contestable: the split *is* the ruled design. What genuinely doesn't exist is an explicit **phase machine** (an intensity-arc state machine); the report would be stronger claiming that narrower gap, and it must reckon with the ratified rule that the pacing layer "stays pure rules" — which its rules-based Director satisfies, but the report never says so.
2. **#1526 (CLOSED, deferred)** — the MegaMind pacing-proposal layer from #1145's ratification is closed as DEFERRED. Any Director build that wants a learned component routes through reviving this, not through a new seat. The report doesn't mention #1526.
3. **#3023 (OPEN) — SEAT OPEN's ruled purpose cuts against §3's use of it.** Both the spec (§8) and the issue define the vacancy as where "the next persona plugs in" / "future personas plug in with no layout surgery; placeholder state, no record behind it." Filling it with a non-persona instrument is a change to a Dec 22 ruling, not a use of it. §3 should present it as *amending* the seat's purpose (or argue the Director counts as the plugging-in occupant). Note the report's own §1 quotes the seat's definition without flagging the tension.
4. **#2536 (CLOSED) and #2461 (CLOSED)** — the report says the director phase heartbeat was "floated on 2026-11-29 under #2536/#2461 and never ruled on." Neither issue's comments contain the word "heartbeat" (0 matches in #2461; none in #2536); the float is recorded in chat/memory, not under those issues. The attribution is unverifiable from the issues, and both issues are now closed — #2536 with its ladder fully ruled (2026-11-25). The sentence should cite the chat date only and drop the issue attribution, or be marked unverified.
5. **The word "call" is already taken.** Band law (`band.mjs` header, kernel §3b): "the standing solo is a call; the room answers it." §2's proposal — a seated hand may "**call** an off-table persona" — reuses the term with the opposite direction of address (in band law a call is answered *by* the room; in the proposal the caller summons someone *into* the room). Not a conflict of substance, but the proposal needs a different verb (quote, cite, summon) or an explicit note, or the take-log vocabulary collides.
6. **D2 usage (§2)** — "standing law (D2) forbids multiplying the room matrix" is accurate (kernel R3/R8: D2 holds, the 20 rooms are not multiplied). No conflict; the "calls" proposal indeed doesn't multiply the matrix. Verified, listed here because §2 leans on it.
7. **Corpus targets — no prior ruling found.** No issue rules a likes-count or balance target for a first taste train (#762 produced taste.json via the runbook; #2395 built the trainer + held-out eval; both closed). The report's ≥40-likes recommendation (§5/Open Q3) is new ground, not a restatement — it should be labeled as Ember's recommendation, which the Open Questions section does but §5's "before a train is worth running" phrasing doesn't.
8. **"HITS keeps count toward it" (§5) — unverified assumption.** Nothing in the repo or the run data establishes that HITS curation keeps share the kc-taste feature version / row kind the heads consume. The earn-in counts are per-head and per-row-kind (labeled turns for persona heads, keep/cut rows for K-deal). Whether HITS keeps are ingestible as taste-head rows is a pipeline question the report asserts rather than checks. Flagged as unverifiable, not wrong.

---

## 4. Web findings

### (a) The L4D AI Director — the report's mechanics check out, with three additions that matter

- **Phases confirmed from Booth's own deck.** Mike Booth, "The AI Systems of Left 4 Dead" (Valve, 2009): Build Up ("create full threat population until Survivor Intensity crosses peak threshold") → Sustain Peak ("continue full threat population for 3–5 seconds after Survivor Intensity has peaked") → Peak Fade ("switch to minimal threat population… this state is needed so current combat engagement can play out without using up entire Relax period. Peak Fade won't allow the Relax period to start until a natural break in the action occurs") → Relax ("maintain minimal threat population for 30–45 seconds, or until Survivors have traveled far enough"). Full text: https://archive.org/stream/valve-publications/2009/GDC2009_ReplayableCooperativeGameDesign_Left4Dead_djvu.txt ; slides PDF: https://cdn.fastly.steamstatic.com/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf ; secondary summary: https://gdad.wiki/wiki/programming/game-ai/ai-experience-management
- **"Pacing, not difficulty" confirmed in Booth's words:** "the algorithm adjusts pacing, not difficulty — amplitude (difficulty) is not changed, frequency (pacing) is" (via https://gdad.wiki/wiki/programming/game-ai/ai-experience-management and https://compendium.tallmove.com/systems/ai-director). The report's "modulates drama, not difficulty" is faithful.
- **Addition 1 — Peak Fade is a gate, not just a phase.** Relax cannot begin until a *natural break in the action* occurs. For KC-1 this is the single most portable detail: the band already has a natural break — the phrase/bar boundary of the phrase clock. A KC-1 Director should be forbidden from entering Relax mid-phrase, exactly as Peak Fade forbids it mid-engagement. The report's §3 doesn't mention this.
- **Addition 2 — intensity does not decay while engagement continues.** The scalar decays toward zero only when no infected is actively engaging that survivor. A KC-1 intensity read must therefore be driven by ongoing stage activity (marks in motion, band heat), not by elapsed time — a wall-clock decay would let the Director relax into the middle of a climax the stage is still playing.
- **Addition 3 — Relax has two exits and boss encounters are exempt.** Relax ends on time (30–45 s) *or* on travel/progress; and per Booth, "Boss Encounters [are] NOT affected by adaptive pacing." KC-1 analogues: give Relax a progress exit (e.g., the next deal, a keep) as well as a duration, and exempt artist-locked/kept material from Director quieting — which band law already guarantees ("a lock or a keep wins over any solo") and the Director should inherit explicitly.
- **Context the report could use:** Valve runs a *separate* Music Director whose tones are the readable channel for the hidden phase — players learn to hear Build Up vs Relax. KC-1 already has the analogue in the QUEEN's groove and the seat's glyph pulse; the report's §3 pulse idea ("the dim blinking dot becomes a slow pulse whose rate is the phase") is, knowingly or not, exactly Valve's solution. Worth one sentence in the report.
- **One caution from the record:** the Director builds **no persistent player model** — nothing learned across sessions. KC-1's ruled design (#1145) keeps the pacing table pure rules for the same reason; a phase-machine Director should stay rules-only, with learning confined to the heads under the earn-in law. The report's design already complies; saying so pre-empts the obvious objection.

### (b) XGBoost with 2 positives in 202 — practice agrees with the report's instinct, and sharpens it

- **The standard lever is `scale_pos_weight = negatives / positives`** (here 100), which scales the positive class's loss contribution. XGBoost documentation/practice summaries: https://theneuralbase.com/xgboost/learn/beginner/class-imbalance-scale-pos-weight/ and https://tutorialscenter.com/xgboost-lightgbm/class-imbalance-weights
- **But weighting mostly shifts scores; it barely improves ranking, and it cannot manufacture signal.** Controlled comparisons show PR-AUC/ROC-AUC nearly flat across weight settings while recall/precision trade off and calibration degrades (https://tutorialscenter.com/xgboost-lightgbm/class-imbalance-weights). The recurring practitioner warning: "if your minority class has very little signal, no weight will help" (https://theneuralbase.com/xgboost/learn/beginner/class-imbalance-scale-pos-weight/). With **2** positives, the problem is not the ratio — it is that two points cannot define a class boundary, and any held-out split leaves ≤1 positive on one side, making the earn-in Spearman unmeasurable rather than merely low. The report's "a booster learns to say no to everything and scores well doing it" is correct for accuracy; under KC-1's actual gate (held-out Spearman) the failure mode is worse: the gate cannot even be evaluated honestly.
- **Evaluate with PR-AUC / ranking metrics, not accuracy** — which KC-1 already does (Spearman is a rank correlation; the K-deal head's output is an ordering). Practice aligns with the existing law; no change needed. (https://theneuralbase.com/xgboost/learn/intermediate/evaluation-on-imbalanced-datasets)
- **Is "≥40 likes before the first train" sane?** Yes as a floor, with two qualifications. (i) At 40 positives an 80/20 split puts ~8 positives in the held-out set — enough for a Spearman estimate to be non-vacuous, still noisy; treat the first train as a probe whose held-out number is read with wide error bars. (ii) Count is not coverage: 40 likes drawn from one family/palette would repeat §5's provenance problem at larger scale. The target should be ≥40 likes **spanning multiple families/palettes/systems**, or the head learns the family, not the taste. A square-root weighting (√100 = 10) is the commonly suggested gentler alternative to full-ratio `scale_pos_weight` when weighting is used at all.
- **Repo-specific note the report misses:** KC-1's XGBoost trainer (`studio/curator.py`, `fit_xgb_head`) does **not** set `scale_pos_weight` (params: objective `binary:logistic`, max_depth, eta 0.1) — because the tree head's target is not Matt's labels but the **SigLIP probe's scores** (distillation), and imbalance handling lives one level up, in the probe: `LogisticRegression(class_weight="balanced")`. So for the taste pipeline specifically, "balance the labels" acts on the probe, and the tree head inherits whatever the probe learned. The report's §4/§5 framing ("train TASTE's head" on the labels) skips the probe stage; the corpus recommendation still holds, but it should be aimed at the probe.

---

## 5. Recommended edits to the report (line-level)

1. **§1, seating table** — add a status column or a footnote: the directors row (COVER · OVERLAP · INTERLOCK · SEAT OPEN) is *ruled 2026-12-22, not yet built* (ESCHER spec §8; issue #3023 phase P4, OPEN; no seat exists in UI code). The band seats below it are live in `band.mjs`.
2. **§1, ESCHER row** — change job to: "The secondary hand (spec'd); his band seat exists but answers nothing until his measurers are built — `band.mjs`: 'Until his measures exist the seat answers nothing.'"
3. **§1, off-table paragraph** — after "the library and the jury pool," add: "All nine are kind `voice`; their taste vectors already vote in TASTE's judging today — what they lack is a trading voice in the ROOM, not a voice altogether."
4. **§2, first paragraph** — "The jam layer already lets" → "The jam layer is ruled to let (ESCHER spec §7; unbuilt — #3023 phase P5, MegaMind-dependent)". Rename the proposed move from **call** to **quote** (or add a note that band law already uses "call" for the standing solo). Adjust the sizing line to state the P5 dependency explicitly.
5. **§3, second paragraph** — replace "that job is split three ways and owned by none" with the narrower, defensible claim: the Director function was *deliberately* distributed by #1145 (triad as supervisory control over the 20-room gain-scheduling table; ratified 2026-10-14, table stays pure rules; the learned half was #1526, closed deferred). What is missing is an explicit **phase machine** — nobody runs an intensity arc. Add one sentence acknowledging the proposal stays rules-only, per the ratification.
6. **§3, heartbeat sentence** — drop "under #2536/#2461" (no such text exists in either issue; both are closed) or mark the attribution unverified; cite the 2026-11-29 chat float only.
7. **§3, SEAT OPEN paragraph** — flag that the seat's ruled purpose (#3023, spec §8) is "the next persona plugs in"; filling it with an instrument amends that ruling and should be put to Matt as an amendment, not assumed.
8. **§3, Relax sentence** — soften "is not new machinery: it is the #2536 never-pause restage" to: the restage ladder is the natural actuator for Relax (both are subtractive), but the ladder is cost-triggered and #2536's lane, and a rung-prediction head (`restageHead.mjs`, #2569, gate closed) already exists; wiring intensity → ladder is the new work inside the M sizing.
9. **§3, add the Peak Fade rule** — one sentence: "Peak Fade's law ports directly: the Director may not enter Relax mid-phrase; it waits for the phrase clock's natural break." Optionally add the no-decay-while-engaged rule for the intensity measurer, and the Music Director parallel for the seat-pulse idea.
10. **§4, TASTE bullet** — rewrite: "TASTE judges today through the persona scorer. Its distilled head comes in two student forms — linear (the original) and XGBoost trees (T1) — and steers only when its fidelity to the SigLIP probe clears 0.3. No trained taste artifact ships in the repo; taste files come from studio runs."
11. **§4, earn-in paragraph** — scope the law: "The persona, K-deal, restage and culture-forecast heads earn in at ≥200 labeled rows (turns, for persona heads) AND held-out Spearman ≥ 0.3. The taste head's own gate is fidelity ≥ 0.3; the cost head has no earn-in gate — it is advisory, ships trained, and can never raise a budget." Add the restage head, K-deal heads, QUEEN timing head and horn voice heads to the family list.
12. **§5, comparison bullet** — replace with the re-derived numbers: density 0.900/0.911 vs pool mean **0.63**; delete "more marks on stage" (count 0.344/0.428 vs mean 0.380); FX: "the only two rows in the pool with all 32 FX/math values at zero — every one of the 200 passes carries at least one"; displacement 0.032/0.020 vs pool mean **0.29**; jitter "mixed" (0.110 / 0.290 vs 0.347) and add noiseSpeed (0.010/0.138 vs 0.340) as the cleaner calm signal.
13. **§5, add the provenance caveat** — the positives are live-run stills outside the recipe family (one is system `grid`; all negatives are `layers`); a first train risks learning provenance, not taste.
14. **§5 / Open Q3, corpus target** — amend to "≥40 likes, spanning multiple families and palettes," note that weighting practice (`scale_pos_weight`, or its √) cannot substitute for positives at n=2, and aim the corpus at the **probe** (the tree head distils probe scores; the probe is where `class_weight="balanced"` lives). Mark "HITS keeps count toward it" as *to be verified* (feature-version / row-kind compatibility), not established.

— Ember (research pass), 2026-12-23. Draft memo; the audited report is unchanged.
