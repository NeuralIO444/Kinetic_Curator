# The Table, the Director, and the Booster — gap report

**DRAFT — unsigned, for Matt's ruling.** Written 2026-12-23 from Matt's questions in chat ("Do all the persona have a place at the table? The left for dead 2 ai director and qcbooster"). Nothing here is built, filed, or in force. Sources: persona kernel spec (`docs/design/persona-kernel-spec.md`), the ESCHER/INTERLOCK spec §8 (ROOM re-grid), the live registry and head code on main, and the kc-taste run on Matt's Mac Studio, 2026-12-23.

## 1. Who has a place at the table

Nineteen personas. Eight have seats. Eleven do not.

**Seated:**

| Seat | Persona | Job |
|---|---|---|
| Director — COVER | LOIS | The head (the one idea) and the rests; arranger |
| Director — OVERLAP | DAVIS | Lead soloist; always improvising |
| Director — INTERLOCK | ESCHER | The secondary hand; fits neighbours, tends TOTEM |
| Director — SEAT OPEN | — | Rendered vacancy, no record behind it; the next persona plugs in with no layout surgery |
| Bandleader (unnamed) | GOVERNOR | Counts in, calls endings, cuts a solo the room can't afford |
| Rhythm (unnamed) | QUEEN | Sets the groove, never solos; reads everything, writes nothing |
| Horns | CARSON (BLAST) · GREIMAN (HYBRID) · ASHWORTH (SWISS GRIT) | Trade solos on type and layout; sit in the DIRECTORS chat |

**Off the table:** REAS, MOHR, MOLNAR, BENJAMIN, HAECKEL, OXMAN, ANADOL, MENKMAN, STOCK. They hold kernel records, taste vectors, chemistry biases — and, since PR #3065 (2026-12-23), full Archive shelves (works / methods / taste). They never take a solo, answer a trade, or speak in the ROOM. TASTE judges from off-stage (kind: judge); TE is a backend voice of the Mind trio. The off-table nine are the library and the jury pool, not players.

## 2. Gap one — the off-table nine have no voice in the room

**Suggestion: give them a voice, not a seat.** Nineteen soloists would drown the band, and standing law (D2) forbids multiplying the room matrix. The jam layer already lets a hand's Archive answer as a riff. Extend that one step: in JAM mode, a seated hand may **call** an off-table persona — its Archive answers, the seated hand plays it, the take records the call. One new trading rule; no new seats, no layout surgery, no new faces. The pioneers and the bio/media four finally speak in the room, in the only register that suits them: quoted, not seated.

*Size: S–M. Rides the jam layer (ESCHER spec §7, phase P5).*

## 3. Gap two — nobody owns the arc (the Left 4 Dead 2 AI Director)

The L4D Director is not a character. He is a pacing state machine — Build Up → Sustained Peak → Peak Fade → Relax — run over one estimated intensity scalar, rules-based, and mostly **subtractive**: he modulates drama, not difficulty (Ember's research report, 2026-10-08, `files/research/l4d-ai-director-2026-10-08.md`, for issue #1145).

In KC-1 today that job is split three ways and owned by none: the GOVERNOR budgets and cuts, the QUEEN leans tempo, LOIS cuts for the idea. Nobody decides when a take peaks or when it rests. A "director phase heartbeat" was floated on 2026-11-29 under #2536/#2461 and never ruled on.

**Suggestion: fill SEAT OPEN with the Director as an instrument, not a persona.** Same class as QUEEN and GOVERNOR — unnamed, no face, no likeness question. One intensity read off the stage (max-pool across the field, as L4D pools across survivors), four phases, control mostly by quieting. The Relax phase is not new machinery: it is the #2536 never-pause restage, finally given a conductor. Moves report in the log as stage notes, like INTERLOCK's — seen working, quietly. The glyph figure for the seat already has a design language waiting: the dim blinking dot becomes a slow pulse whose rate is the phase.

*Size: M. The honest centre is the intensity measurer; the phase machine itself is small.*

## 4. Gap three — the booster is already in the walls (XGBoost)

"QC booster" resolves to the machinery, not a seat. KC-1's learned heads are all one family — XGBoost tree ensembles, trained offline in the studio, walked in the app:

- **TASTE** — the QC gate itself is a boosted-tree head over recipe/turn features.
- **The GOVERNOR's cost head** (kind `xgboost-cost`) — the precedent artifact.
- **The culture forecast head** (#2571) — built, rails only, **gate closed**: no trained artifact on disk, no live consumer.

All heads obey the one earn-in law: an output may act live only at **≥200 labeled rows** and **held-out Spearman ≥ 0.3** against realized outcomes, trained on the live-true set only. Below the bar the slot stays empty — no model is fabricated to fill it.

**So the booster gap is not an algorithm and not a seat. It is a corpus.** The close is labeling work, then training in the studio, then letting the head earn its way live against the bar that is already written.

## 5. Evidence — this morning's kc-taste run

Matt's studio run of 2026-12-23 produced the first corpus chunk at the earn-in threshold: `features.json` (202 feature rows) and `labels.json` (202 labels) from pool `pool-taste`, in `~/Kinetic_Curator` on the Mac Studio.

- **202 labels: 2 likes, 200 passes.** The likes are the two live-run stills (`hit-000413d8.png`, `hit-ae7a8d96.png`); all 200 recipe renders were passed.
- The pool was one family — same cast (geo crosses, squares, linework), DAVIS palette (`persona-davis~3`), cruise behaviour, mirror and overlap on — so the labels isolate *within-family* preference, which is what a taste head needs.
- What the two likes share against the pool: **denser** (density ≈ 0.90–0.91 vs ≈ 0.67 typical; more marks on stage), **cleaner** (every FX and math-grade value at zero; the typical pass carried tear + contrast/lift grading), **calmer underneath** (displacement ≈ 0.02–0.03 vs 0.52 typical; jitter and life-drift well below pool norms). Working read: a full, dense stage, raw marks, nothing done to them afterward.
- **The imbalance problem:** at 2 likes in 202, a booster learns to say no to everything and scores well doing it. The corpus needs likes — HITS keeps count toward it — before a train is worth running. Two likes is a direction, not a dataset.

## 6. The three closes, together

| Gap | Close | New persona? | Size |
|---|---|---|---|
| Off-table nine voiceless | Jam **calls**: seated hands quote their Archives | No | S–M |
| Nobody owns the arc | SEAT OPEN becomes the **Director** instrument (L4D phase machine) | No | M |
| Booster absent | **Corpus work**: balance the labels, train TASTE's head in the studio, earn-in against the existing bar | No | Ongoing, small per batch |

Net: the table ends complete — four directors, a band, a jury that learns, and a library that can be called — with nobody new to cast and no likeness to clear.

## Open for Matt's ruling

1. The three closes above: adopt, amend, or drop, one at a time.
2. If the Director is adopted: does his phase read show anywhere besides the log and the seat's pulse? (Recommendation: no new surface.)
3. Corpus target before the first train: recommendation is ≥40 likes against the existing passes, drawn from HITS keeps plus new pool runs.

— Ember, 2026-12-23. Draft; unsigned.
