# WEAVE: the stage's draw order, and the depth weave (spec)

Status: **built** (WV0 to WV4, garden law 9; `app/src/engine/weave.mjs`), spec of 2026-12-18. Epic: #2903. Matt's rulings are in §1 (a grill session through the teamLab × Joshua Davis lens).
The tuning forks left open are listed in `docs/staging/claude-2903-weave.md` as choices for Matt.

Two parts, one law:

- **Part A — the draw-order fix (DO0–DO3).** Today's stacking puts heroes and type under things they should lead
  (audit at `8baeb60`, §2). The fix gives the content stratum fixed **bands**.
- **Part B — WEAVE (WV0–WV4).** A live over-under that lets the bands cross each other on the beat, built from
  sleight's ideas (the sliding depth key, beat-quantized slots, the centre-out wave). WEAVE is part of GARDEN
  (`docs/design/garden-spec.md`): teamLab owns the plane, Davis deals the moves.

Depends on: the beat clock (`beat-clock-spec.md`), Casting (`casting-spec.md`), GARDEN (#2846). Part A does not
depend on WEAVE; WEAVE depends on Part A.

## 0. The lens (research summary)

- **teamLab — flat, not empty.** Ultrasubjective space: no fixed viewer, no centre, the picture plane is not a
  window. Depth is assembled over time, not z-buffered. Trails are the drawing (Spatial Calligraphy); works pass
  through each other and change each other's state.
- **Joshua Davis — depth is pool order.** HYPE draws pools in the order they are stacked; a later pool fills the
  gaps of an earlier one; focus comes from his curation (he moves the focal mark), not a sort.
- Both agree: mostly flat depth from accumulation, no perspective z-sort, trails part of the stack. They split on
  the hero: teamLab has none, Davis places one. KC-1 takes Davis's hero (the lead paints last) on teamLab's plane.

## 1. Rulings (Matt, 2026-12-18)

| # | Question | Ruling |
|---|---|---|
| W1 | What sets paint order? | **A flat plane with authored bands.** Depth tiers (`zTier`) keep driving scale and parallax only; they never set paint order. |
| W2 | Does the lead always paint last? | **Yes.** The lead — a leading poem or a lead figure — is the top of its layer. |
| W3 | Mirrored copies? | **Peers.** Each copy draws right after its original, at the same depth. No side of the mirror outranks the other. |
| W4 | Beast trace and figure ground? | **A shared floor under all marks.** One residue band at the bottom of the content stratum. |
| W5 | Where does the weave happen? | **The live stage, built from sleight's concepts** (not the sleight engine itself, which moves to the play timeline, #2868). The shared pieces are extracted so both use them. |
| W6 | What weaves? | **Marks + supporting heroes.** Only the lead is pinned. |
| W7 | Weave shape? | **Textile over-under.** Strands alternate: one rises while its neighbour sinks, so they visibly pass through each other. |
| W8 | Who drives? | **The QUEEN times it, DAVIS deals it.** It lands on bar or phrase; DAVIS picks the shape; TASTE judges; LOIS damps. |
| W9 | Where does a pass start? | **Stage centre** — one law with the WASH ripple (TL5.3). |
| W10 | Home? | **Home every phrase.** Strands cross and settle back to the authored order (G12's shape). |
| W11 | Gate? | **Part of GARDEN, on by default** (G9, G27). Old takes replay as recorded through a stamp. |
| W12 | Strength? | **One band per pass.** A strand moves at most one band up or down. |

### Choices for Matt (builder picks the recommended value unless he rules otherwise)

- **C-A. Part A gate.** Recommended: a `drawLaw: 1` take stamp; absent = today's order, so old takes and the golden
  fixtures replay exactly; new takes stamp 1. (Alternative: no stamp, re-bless goldens.)
- **C-B. Strands.** Recommended: a strand is a GARDEN pool (Canon style or cast role, G4), alternating by pool
  index. (Alternative: depth tier as strand.)
- **C-C. Break-up mid-weave.** Recommended: a broken-up construct's / creature's / beast's pieces keep their tile's
  place in the stack (today's behaviour), so the weave moves the whole wearer — G25's split.
- **C-D. Plate register.** Recommended: a standing plate is the lead band (it already draws last in its layer, #2018).
- **C-E. Shed rung.** Recommended: WEAVE sheds right after motion bloom (G18 order: bloom → weave → trails → …).
- **C-F. Record.** Recommended: weave is a fourth `kc-behave/1` family, `weave`, so it rides DAVIS's deal, Canon,
  locks and the integration law (#2709). (G2 named three families; this adds one.)

## 2. What exists today (audited at `8baeb60`)

Paint order is array order (`packInstanceData` never re-sorts). Within the content stratum
(`state/layerOrder.js` #2038) the order is decided in `engine/buildPlacements.js`, the organism path in
`gl/liveResolve.mjs`, and the figure expansion in `engine/creatureRig.js` (called from `gl/sceneContract.js:846`).

| # | Defect | Where |
|---|---|---|
| D1 | Mirror copies append after heroes and type, so half the marks paint over the lead; with OVERLAP off, copies also break small-first. | `buildPlacements.js:1245`, `liveResolve.mjs:1062` |
| D2 | The lead hero is slot `h0` and heroes draw in slot order, so supporting heroes paint over the lead. | `castStage.js:252`, `buildPlacements.js:1218` |
| D3 | A leading poem draws with its stamps (`:1209`), before every hero; `castHeroItems` skips type (`:1457`). Breaks casting rule 7. | `buildPlacements.js` |
| D4 | OVERLAP off: the small-first sort (`:1227`) interleaves poem glyphs and heroes with marks by size. | `buildPlacements.js:1227`, `liveResolve.mjs:1056` |
| D5 | Glass flags every item (`:1308`), so `sortGlassInstances` (`:1344`) reorders the whole list by tier; poem, heroes and riso icons are tier 0 and go to the back. | `buildPlacements.js` |
| D6 | Creature ground (`creatureRig.js:1370`) and beast trace (`:954`, "behind everything") paint at their owner's slot, over every earlier mark. | `creatureRig.js` |

Sound and kept: construct pieces draw in flat-tile order (`constructJoinTree` is part-index order); rebuild pieces
keep the source SVG's paint order; pieces keep their tile's slot.

## 3. Part A — the bands

The content stratum's paint order, bottom → top, under `drawLaw: 1`:

1. **FLOOR** — beast traces, figure grounds (W4).
2. **MARKS** — ordinary marks, each mirror copy right after its original (W3). OVERLAP off sorts small-first
   **within this band only**; glass sorts back-to-front **within this band only**.
3. **TYPE** — a poem that does not lead (whisper, or CAST off), in placement order.
4. **HEROES** — supporting cast heroes, in slot order.
5. **LEAD** — the lead: a leading poem's stamps, a plate (C-D), or the lead figure (W2).

Mirror copies of type stay in TYPE, each after its original. Heroes never copy (casting rule 6). A figure tile
expands in place, so its parts stay in its band; only its FLOOR items leave for band 1.

Law: a pure, stable partition `drawBands(items) → items` keyed on a band read off each item (`band` field set
where the item is made; absent = MARKS). No draws spent; replay reproduces it bit for bit. Absent `drawLaw` → the
function is not called and the list is today's, byte-identical.

## 4. Part B — WEAVE

Sleight's three pieces, extracted from `engine/kernel/itemMorph.mjs` into `engine/kernel/depthKey.mjs`
(sleight re-points to it, byte-identical):

- **the sliding depth key** (`:610–643`) — a rank that slides from one order to another, settled by `ORDER_SETTLE`,
  stable-sorted, so overlapping items never flip in one frame;
- **beat-quantized slots** (`:65`) — moves land on 16th-note slots ordered by distance from an origin;
- **the centre-out wavefront** (`:645`).

A weave pass, a pure function of beat time and seed (G15's analytic rule):

1. Strands = GARDEN pools (C-B) within MARKS ∪ HEROES. LEAD, FLOOR and TYPE never move.
2. On the QUEEN's bar or phrase, a pass starts at stage centre (W9). Each item's start slot is its 16th-note slot
   by distance from centre.
3. Over-under (W7): odd strands' depth key rises one band, even strands' sinks one band (W12) — a supporting hero
   may dip under TYPE, a mark may rise over TYPE; nothing crosses LEAD or goes under FLOOR.
4. The key slides with the sleight curve; by the phrase end it slides home (W10). Every edge eases over ≥ ⅛ beat
   (G13).
5. DAVIS deals per phrase: which strands, parity, amount (≤ one band). TASTE scores clutter/hierarchy per phrase; a
   fail hands LOIS one damp (−25% amount, floor 25%, the gait M6 shape). A user lock on a strand holds it.
6. Recorded: the weave law stamp rides the `garden` stamp; old takes replay as recorded (W11).

## 5. Phases (one PR each)

| Phase | Issue | Title | Model | Deps |
|---|---|---|---|---|
| DO0 | #2894 | `drawBands` + `drawLaw` stamp + band tagging (pure) | sonnet | — |
| DO1 | #2895 | buildPlacements on bands: D1–D5 | opus | DO0 |
| DO2 | #2896 | organism path on bands (liveResolve, one-writer grant) | opus | DO0 |
| DO3 | #2897 | the shared FLOOR: trace + ground (D6) | sonnet | DO0 |
| WV0 | #2898 | extract `depthKey.mjs` from itemMorph (byte-identical) | sonnet | — |
| WV1 | #2899 | weave planner (pure) | opus | WV0, DO0, BC1, BC2 |
| WV2 | #2900 | WEAVE on the live stage | opus | WV1, DO1, DO2, GD0 |
| WV3 | #2901 | QUEEN timing, DAVIS deal, TASTE/LOIS damp | sonnet | WV2, GD4 |
| WV4 | #2902 | governor shed rung + DEV readout | haiku | WV2 |

## 6. What WEAVE touches (cross-linked on each issue, 2026-12-18)

- **Sleight → playback** #2868: WV0 extracts from `itemMorph.mjs`; playback's morph stays byte-identical. Once the
  live stage goes plain, WEAVE is its only depth motion.
- **GARDEN** #2846: GD0 #2836 (family enum open for `weave`, pool ids stable), GD3 #2839 (bands hold in a morph;
  C-G), GD4 #2840 (tap clock), GD5 #2841 + TL5 #2722 (one centre front), GD6 #2842 (trails are FLOOR), GD7 #2843
  (shared TASTE scorer + bump), GD8 #2844 (shed rung, C-E).
- **Trails** #2721: `kc-trail/1` already draws behind marks (`renderer.mjs:2110`); DO3 brings the S5b beast trace
  and figure ground to the same floor.
- **Lifecycles** #2720 / TL8.2 #2756 / TL9.1 #2757: small-first sorts on designed size, never lifecycle scale;
  scattered pieces keep their tile's slot.
- **Overprint** (#2770, built): multiply doesn't depend on order — WEAVE skips passes on overprint Looks.
- **Beat clock** BC1 #2813 / BC2 #2814: `drawLaw` follows the `clockLaw` pattern; WV1 reads beats.
- **Motion Core law** #2822: WV1 registers as a source. **One-writer split** #2834: DO2 follows the organism path.
- **CULTURE takeovers** #2828–#2830: part order and the FLOOR carry over; covered by the replay hash.
