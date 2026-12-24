# The Table, the Director, and the Booster — gap report

**DRAFT — unsigned, for Matt's ruling.** Written 2026-12-23 from Matt's questions in chat ("Do all the persona have a place at the table? The left for dead 2 ai director and qcbooster"), and **revised the same day** after a research audit (`persona-table-gaps-research-2026-12-23.md`, filed alongside this report): pool statistics re-derived from the full 200 passes, built-vs-ruled state marked honestly, and the prior Director ruling surfaced. **Revised a second time the same day** after a sweep of all 42 open issues (`persona-table-gaps-issue-sweep-2026-12-23.md`, also filed alongside): zero conflicts found; the CHOREO epic (#3060), its core API (#3062), the STIMULI conductor precedent (#2069), and the TASTE v5 retrain vehicle (#2707) folded in. Nothing here is built, filed, or in force. Sources: persona kernel spec (`docs/design/persona-kernel-spec.md`), the ESCHER/INTERLOCK spec §8 (ROOM re-grid), the live registry, band and head code on main, issues #1145 / #1526 / #3023 / #3060 / #3062 / #2069 / #2707, and the kc-taste run on Matt's Mac Studio, 2026-12-23.

## 1. Who has a place at the table

Nineteen personas. Eight have seats. Eleven do not. One caution on tense: the band seats are live in code (`band.mjs`); the four-seat directors row is **ruled 2026-12-22 but not yet built** — it is phase P4 of issue #3023 (open), and no seat exists in UI code today. Today's DIRECTORS panel is still the older layout.

**Seated:**

| Seat | Persona | Job |
|---|---|---|
| Director — COVER *(ruled, unbuilt)* | LOIS | The head (the one idea) and the rests; arranger |
| Director — OVERLAP *(ruled, unbuilt)* | DAVIS | Lead soloist; always improvising |
| Director — INTERLOCK *(ruled, unbuilt)* | ESCHER | The secondary hand (spec'd); fits neighbours, tends TOTEM. His band seat exists in code but answers nothing until his measurers are built — `band.mjs`: "Until his measures exist the seat answers nothing." |
| Director — SEAT OPEN *(ruled, unbuilt)* | — | Rendered vacancy, no record behind it; defined in #3023 as where "the next persona plugs in" |
| Bandleader (unnamed) | GOVERNOR | Counts in, calls endings, cuts a solo the room can't afford |
| Rhythm (unnamed) | QUEEN | Sets the groove, never solos; reads everything, writes nothing |
| Horns | CARSON (BLAST) · GREIMAN (HYBRID) · ASHWORTH (SWISS GRIT) | Trade solos on type and layout; sit in the DIRECTORS chat |

**Off the table:** REAS, MOHR, MOLNAR, BENJAMIN, HAECKEL, OXMAN, ANADOL, MENKMAN, STOCK. They hold kernel records, callsigns, chemistry biases — and, since PR #3065 (2026-12-23), full Archive shelves (works / methods / taste). They never take a solo or answer a trade in the ROOM. But they are not inert library: all nine are kind `voice`, and their taste vectors already vote in TASTE's judging today. What they lack is a *trading* voice in the room, not a voice altogether. TASTE judges from off-stage (kind: judge); TE is a backend voice of the Mind trio.

## 2. Gap one — the off-table nine have no trading voice

**Suggestion: give them a voice in the trades, not a seat.** Nineteen soloists would drown the band, and standing law (D2) forbids multiplying the room matrix. The jam layer is *ruled* to let a hand's Archive answer as a riff (ESCHER spec §7) — but it is unbuilt: phase P5 of #3023, and it depends on MegaMind retrieval. Extend that one step: in JAM mode, a seated hand may **quote** an off-table persona — its Archive answers, the seated hand plays it, the take records the quote. ("Call" is deliberately not the verb: band law already uses it for the standing solo.) One new trading rule on top of P5; no new seats, no layout surgery, no new faces.

One more dependency, found in the issue sweep: a played quote **is a persona move**, and persona moves are CHOREO's territory. CHOREO step 5 (#3060) is where persona moves land, all persona action routes through the one CHOREO core API (#3062), and Matt's CHOREO ruling caps big persona moves at one every 16 bars, shared by all personas — a quote spends from that same budget. The sizing is therefore gated on **both** P5 (#3023) and CHOREO step 5, not P5 alone.

*Size: S–M, explicitly downstream of the jam layer (P5) and CHOREO step 5 landing first.*

## 3. Gap two — no explicit phase machine (the Left 4 Dead 2 AI Director)

First, the prior ruling this report originally missed: **the Director was already placed, deliberately, in issue #1145** (closed; ratified by Matt 2026-10-14). There the Director pattern maps onto the triad as supervisory control over the 20-room gain-scheduling table — DAVIS the primaries, LOIS the weights, QUEEN the constraints — and the table **stays pure rules**. The learned half (a local model proposing pacing moves) was split off as #1526 and is closed, deferred. So the Director function is not unowned; it was *distributed on purpose*.

What genuinely does not exist is an explicit **phase machine** — nobody runs an intensity arc. The L4D Director is a pacing state machine — Build Up → Sustain Peak → Peak Fade → Relax — run over one estimated intensity scalar (per-survivor, max across the four), rules-based, and mostly **subtractive**: in Booth's own framing he adjusts pacing, not difficulty — frequency, not amplitude (Valve, "The AI Systems of Left 4 Dead," 2009; Ember's research report, `files/research/l4d-ai-director-2026-10-08.md`). Three of his rules port directly:

- **Peak Fade is a gate:** Relax cannot begin until a natural break in the action. KC-1's natural break is the phrase boundary — a KC-1 Director may not enter Relax mid-phrase.
- **Intensity does not decay while engagement continues.** The measurer must read ongoing stage activity, never elapsed time, or the Director would relax into a climax still playing.
- **Relax has two exits** (time, or progress — for KC-1: the next deal, a keep), and artist-locked or kept material is exempt from quieting, as band law already guarantees against any solo.

**Suggestion: fill SEAT OPEN with the phase machine as an instrument, not a persona** — unnamed, no face, rules-only (which keeps it inside the #1145 ratification; anything learned routes through reviving #1526, not through this seat). One intensity read off the stage, four phases, control mostly by quieting. And it does not write to the stage directly: it is a **caller of the CHOREO core API** (#3062: set strength / ask for a move / calm the rest — "never a parallel write path"), acting inside CHOREO's layer stack (hand > persona move > beat > breeze > layout). That is also the #1145 posture implemented — supervisory control over an existing table, not a new hand beside it.

KC-1 already conducts in one lane: the STIMULI conductor (#2069), whose energy read is ruled **by fullness** (2026-11-12) — activity and fullness, not a plain mean. That is the measurer precedent the Director's stage-intensity read should follow, and it independently reinforces the no-decay-while-engaged rule above. Two honest flags: (1) the seat's ruled purpose in #3023 is "the next persona plugs in" — putting an instrument there **amends that ruling**, and is put to Matt as an amendment, not assumed; (2) Relax needs an actuator. The #2536 never-pause restage ladder is the natural one — both are subtractive — but the ladder is cost-triggered and #2536's lane, and a rung-prediction head already exists for it (`restageHead.mjs`, #2569, gate closed). Wiring intensity → ladder is new work, counted inside the sizing below. Moves report in the log as stage notes, like INTERLOCK's. And the seat's glyph pulse — rate set by the phase — has a Valve precedent: his separate Music Director is exactly the readable channel for the hidden phase, and the QUEEN's groove already plays that role here. (A "director phase heartbeat" was floated in chat on 2026-11-29 and never ruled on; an earlier draft of this report attributed the float to two issues — neither contains it, and the attribution is dropped.)

*Size: M. The honest centre is the intensity measurer and the ladder wiring; the phase machine itself is small.*

## 4. Gap three — the booster is already in the walls (XGBoost)

"QC booster" resolves to the machinery, not a seat. KC-1's learned heads are one family — tree-ensemble artifacts (≤512 trees, depth ≤6, ≤20,000 nodes), trained offline in the studio, walked in the app:

- **TASTE** judges today through the **persona scorer**. Its distilled head comes in two student forms — the original **linear** head and the XGBoost tree head (T1) — and steers only when its fidelity to the SigLIP probe clears 0.3; below that, live curation stays on the persona scorer. No trained taste artifact ships in the repo; taste files come from studio runs.
- **The GOVERNOR's cost head** (kind `xgboost-cost`) — ships trained, advisory only, and by design can never raise a budget. It has **no earn-in gate**.
- **The restage head** (#2569, kind `kc-restage-head`) — predicts which rung of the #2536 ladder a scene settles on; it never restages. Gate closed, no trained artifact.
- **The culture forecast head** (#2571) — built, rails only, gate closed: no trained artifact on disk, no live consumer.
- Plus the K-deal ordering heads, the persona adjust heads (LOIS/DAVIS), the QUEEN timing head and the horn voice heads.

The **earn-in law** (≥200 labeled rows — turns, for persona heads — AND held-out Spearman ≥ 0.3, trained on the live-true set) binds the heads that steer or order: persona, K-deal, restage, culture forecast. The taste head runs on its fidelity gate instead; the cost head on no gate. Below a head's bar its slot stays empty — no model is fabricated to fill it.

**So the booster gap is not an algorithm and not a seat. It is a corpus.** The close is labeling work, then training in the studio, then letting the head earn its way live against the bar that is already written. The vehicle already exists: issue #2707's TASTE v5 bump — which teaches TASTE FX *kinds* (today it counts FX layers, not kinds) — is ruled to be **"timed with the next retrain."** The corpus target in §5 and #2707's retrain are the same event and should be ruled and scheduled as one; the v5 feature set is already partly spoken for, with queued consumers waiting on the bump (the #2717 bloom kind and the DR3/CH3/OV3 TASTE-visibility batches, #2766 / #2769 / #2772).

## 5. Evidence — this morning's kc-taste run

Matt's studio run of 2026-12-23 produced the first corpus chunk at the earn-in threshold: `features.json` (202 feature rows) and `labels.json` (202 labels) from pool `pool-taste`, in `~/Kinetic_Curator` on the Mac Studio. Statistics below are re-derived from all 200 passes (an earlier draft compared against a single modal row; corrected here).

- **202 labels: 2 likes, 200 passes.** The likes are the two live-run stills (`hit-000413d8.png`, `hit-ae7a8d96.png`); all 200 recipe renders were passed.
- The negatives are one family — same cast (geo crosses, squares, linework), DAVIS palette (`persona-davis~3`), cruise behaviour, mirror and overlap on, system `layers`, 200/200 — so the labels isolate *within-family* preference on the negative side.
- **Provenance caveat:** the positives are live-run stills from *outside* that family — one is system `grid`, all negatives are `layers`. A head trained on this set can learn where a row came from instead of what Matt likes. This sits next to the imbalance problem, not behind it.
- What the two likes share against the pool: **denser** (density 0.900 / 0.911 vs pool mean 0.63); **absolutely clean** — the only two rows in the pool with all 32 FX/math values at zero, while every one of the 200 passes carries at least one nonzero value; **calmer underneath** — displacement 0.032 / 0.020 vs pool mean 0.29, and noiseSpeed 0.010 / 0.138 vs 0.34 (jitter is mixed: 0.110 / 0.290 vs 0.347). Mark count does *not* separate them (0.344 / 0.428 vs mean 0.380). Working read: a full, dense stage, raw marks, nothing done to them afterward. One limit on that signal today: TASTE counts FX *layers*, not kinds, so the clean-block distinction is only fully learnable once #2707's v5 feature lands — §5 is, in effect, the first evidence that feature matters.
- **The imbalance problem:** at 2 likes in 202, a booster learns to say no to everything and scores well doing it — and under the actual gate (held-out Spearman) it is worse: with ≤1 positive on one side of any split, the gate cannot even be evaluated honestly. Weighting practice (`scale_pos_weight`, or its square root) shifts scores; it cannot manufacture signal at n=2. Note also where balance acts in this pipeline: the tree head distils the **SigLIP probe's** scores, and the probe is where `class_weight="balanced"` lives — the corpus recommendation below is aimed at the probe.
- Whether HITS keeps are ingestible as rows for this pipeline (feature-version / row-kind compatibility) is **to be verified**, not established.

## 6. The three closes, together

| Gap | Close | New persona? | Size |
|---|---|---|---|
| Off-table nine voiceless in the trades | Jam **quotes**: seated hands quote their Archives (rides P5 + CHOREO step 5; quotes spend from the shared 16-bar move budget) | No | S–M |
| No explicit phase machine | SEAT OPEN becomes the **Director** instrument (L4D phase machine, rules-only, a caller of the CHOREO API; amends the seat's ruled purpose) | No | M |
| Booster absent | **Corpus work**: likes across families, feeding #2707's retrain as one scheduled event, earn-in against the existing bars | No | Ongoing, small per batch |

Net: the table ends complete — four directors, a band, a jury that learns, and a library that can be quoted — with nobody new to cast and no likeness to clear.

## Open for Matt's ruling

1. The three closes above: adopt, amend, or drop, one at a time.
2. The Director in SEAT OPEN is an **amendment** to the seat's ruled purpose (#3023: "the next persona plugs in") — rule it as an amendment, or hold the seat for a persona.
3. If the Director is adopted: does his phase read show anywhere besides the log and the seat's pulse? (Recommendation: no new surface.)
4. Corpus target before the first train (Ember's recommendation, new ground — no prior ruling): **≥40 likes spanning multiple families, palettes and systems**, drawn from new pool runs plus HITS keeps if their rows verify as ingestible — ruled and scheduled as **one event with #2707's retrain**, since that bump is already ruled "timed with the next retrain." At 40 positives a held-out split holds ~8 — a first Spearman that is non-vacuous, still read with wide error bars.

— Ember, 2026-12-23. Draft; unsigned. Revised after research audit and the all-open-issues sweep, same date.
