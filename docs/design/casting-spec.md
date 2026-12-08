# Casting — heroes, a lead and room on the KC-1 stage

Status: spec, rulings recorded 2026-11-30 (Matt, a question-by-question grill of the Layout/Cast review).
Epic: #2594. Phases C0–C14 below are each one issue, one PR.

## 0. Rulings this spec follows (Matt, 2026-11-30)

1. **A casting step, before placement.** A new pure step picks the heroes and where they stand; placement then deals
   the ordinary marks around them. Placement itself is not changed for marks.
2. **Gate: one CAST toggle, saved in the project, default off.** Off = every roll, take and the golden placement
   fixture byte-identical to today (the CONSTRUCTS-gate pattern, #2108).
3. **What a hero is:** a construct, creature or beast tile — and an armed poem (type). Up to **12** heroes.
4. **One lead + supporting.** The lead takes the top of the scale range and the most room; supporting heroes stand
   a step down.
5. **Hero spots come from the layout mode.** The casting step reads the layout's own sampled points and takes the
   ones with the most open space (GRID heroes sit on the grid, PHI on the spiral).
6. **Heroes do not copy under MIRROR / SYMMETRY.** Only ordinary marks reflect. A single lead stands on the axis /
   centre when one exists.
7. **Type is a hero.** An armed poem counts against the 12 and **is the lead when armed** (a cover move); the
   biggest construct/creature/beast steps down to supporting. The **whisper** register never leads.
8. **Type room in every register.** Ordinary marks are not placed inside the type's zone (its ink box padded,
   `PLATE_ZONE_PAD_EM`). The plate register keeps its extra 0.15 dimming on top.
9. **Saved:** the cast (who is hero, who is lead, each spot) is **stamped in the take** so replay is exact. Hero
   count and room are **scene** fields (travel with a recipe).
10. **Forces: all heroes break up the same.** The ferrofluid / culture break-up treats heroes like any construct or
    creature (gait M4 rules unchanged). No lead exemption.
11. **Book → Look → Voice.** A landed Nash Book chapter sets the casting (hero style, count, room). A Look adjusts
    only within the chapter's range. A Voice only leans which hero styles get picked. A locked dial beats all three.
12. **TASTE judges, hands off.** TASTE scores the frame's hierarchy; on a fail it hands one small capped step per
    phrase to its owner — LOIS (count / room, negative space and balance) or DAVIS (contrast) — the 11-16
    principles ruling.
13. **QUEEN recasts on phrase.** The cast changes only on a phrase boundary (her call), easing over 1 beat. A
    user lock on a hero holds it. Presses (ROLL, KINETIC, a Look, a chapter landing) recast immediately.
14. **Cast list in BUILD.** Rows LEAD · HEROES · TYPE · CONSTRUCTS · CREATURES · BEASTS · MARKS, each with a count,
    mute and lock. A hero row's lock pins that hero.
15. **Layout panel:** the six pattern/FX-dependent rows (GROUND, EDGE, SHADOW, SNAP, WEATHER, RIFT) move to a
    Layers group beside the layer stack and hide until the layer they need exists; a **MORE ▸** tile fills the 16th
    slot; OVERLAP is renamed to what it does. (COUNT/DENSITY "OFF → MIN" and the shape-chip rename were not taken.)

## 1. What exists today (verified at 93ee442)

- **Placement is size-blind.** `engine/placement.js` `computeGeometrySoA` samples points; scale/rotation/alpha are
  independent per-index hash draws (`uScale`, stage C). Only `circlepack` couples size to position.
- **The asset pick is independent of position and size.** `engine/buildPlacements.js:525`
  `pickWeightedIndexStable(activeAssets, weights, …)`. Item identity is `p${index}-${assetId}` (`:531`).
- **Heroes have no special weight or cap.** Creature tiles (`engine/creatureAssembler.js:806`) and construct tiles
  (`engine/constructAssembler.js:286`) carry `weight: 'medium'` like any mark. Two creatures in an 8-tile pool ≈ a
  quarter of the marks.
- **Creature hero scale is applied after spacing.** `HERO_CREATURE_SCALE = 1.6` (`engine/creatureRig.js:471`) grows
  the tile about its centre at expansion — neighbours were spaced for 1.0×.
- **Type is placed on its own.** `poets/placement.js` places the armed form; `buildPlacements` appends it after the
  marks. Only the `plate` register clears room, by alpha (`PLATE_ROOM_ALPHA = 0.15`), at the end of the build.
- **OVERLAP off is a draw order**, not spacing: `mapped.sort((a, b) => a.scale - b.scale)`
  (`buildPlacements.js:1074`, `gl/liveResolve.mjs:953`).
- **The layout tiles are `STUB_VOICES`** (15 of `LAYOUT_MODES`' 29). A Look that sets a non-tile mode lights no tile;
  DIVERGENCE is gated to `phyllotaxis`, which is not a tile.
- **The chapter landing already deals a record:** `worldForChapter(chapterId)` (`data/world.js:193`) in
  `state/slices/layoutSlice.js` (~`:197`). Casting rides the same landing.
- **Rejection path to reuse:** the attractor density pooling rejects sampled points in `computeGeometrySoA`
  (`sampleDensity`) with index-stable semantics — the keep-out zones use the same `continue`.

## 2. The records

```js
// scene (DOC_FIELD_CLASS 'scene'), travels with a recipe
castOn: false                       // the CAST toggle (rule 2)
layoutParams.castCount: 0..12       // hero count; read `?? CAST_COUNT_DEFAULT`, no default key added (no hash move)
layoutParams.castRoom:  0..1        // clearance, as a multiple of a hero's final footprint radius

// dealt on a chapter landing, beside the world (rule 11)
chapterCast = { style, countRange: [lo, hi], roomRange: [lo, hi] }   // castForChapter(chapterId)

// derived each cast, stamped in the take (rule 9)
cast = {
  v: 1,
  lead: 'h0' | null,
  heroes: [{ slot: 'h0', kind: 'construct'|'creature'|'beast'|'type', assetId, x, y, scale, room }],
  zones:  [{ x, y, r }]            // keep-out circles for ordinary marks (heroes + type)
}
```

`sanitizeCast(raw)` is the door: not an object → null; at most 12 heroes; finite numbers only; unknown kinds dropped.

## 3. The casting step (pure)

`engine/cast.js` — `castStage({ points, pool, count, room, poem, seed, seedOffsets, canvasW, canvasH, locks })`:

1. **Candidates.** `heroRoleOf(asset)` → `'hero'` for construct, creature and beast tiles, else `'mark'`. Hero
   assets leave the ordinary pool when CAST is on (they are placed only here).
2. **Type first.** An armed poem (not whisper) is hero `h0` and the lead; its zone is its ink box padded by
   `PLATE_ZONE_PAD_EM`, as a circle or box.
3. **Spots.** From the layout's own sampled points (the stage A output for this seed), greedy farthest-point: each
   next hero takes the point with the largest distance to every standing zone and the canvas edge, after reserving
   its **final** footprint — the drawn size; a cast hero is not grown by `HERO_CREATURE_SCALE` (C4, #2599; footprint ruling 2026-12-07). Ties to the lower index. Symmetry with one
   lead: the lead takes the point nearest the axis/centre.
4. **Sizes.** Lead = top of the scale range; supporting = `CAST_SUPPORT_STEP` × lead (Choice for Matt).
5. **Locks** (from the Cast list) keep a hero's slot, asset and spot across recasts.

Deterministic: no clock, no `Math.random`; the same inputs give the same cast.

## 4. Placement integration (gated)

- `buildPlacements` takes `cast` (null when CAST is off → byte-identical).
- Ordinary points inside any `cast.zones` circle are rejected (the attractor `continue`), index-stable.
- Hero items are emitted after the marks with keys `h${slot}-${assetId}` (never `p…`, so the morph pairing of
  ordinary marks is untouched). Mirror / symmetry reflect marks only (rule 6).
- `creatureRig` must not scale a cast hero twice: the cast already sized it.

## 5. Who drives it

| Driver | Does | When |
|---|---|---|
| Chapter landing | deals `chapterCast` (style, count/room ranges) | on landing (with the world) |
| Look | sets `castCount` / `castRoom`, clamped into the chapter's ranges | on load |
| Voice | leans hero-style weights (its `styles`) | on load / mix |
| QUEEN | recasts | phrase boundary (`clock:bar` / `PHRASE_BARS`), 1-beat ease |
| TASTE → LOIS | count −1 or room +1 step on a hierarchy fail | at most once per phrase, capped |
| TASTE → DAVIS | contrast step between lead and supporting | at most once per phrase, capped |
| User | lock a hero / mute a row in the Cast list | any time; lock wins |

## 6. Choices for Matt (modest defaults; builders list them in the PR)

- `CAST_COUNT_DEFAULT` = 3; `castRoom` default 0.35; `CAST_SUPPORT_STEP` = 0.7.
- Per-chapter cast stock (style + ranges) for each Book chapter — drafted in C8 for his yes.
- TASTE hierarchy pass mark and the step sizes LOIS/DAVIS take.

## 7. Phases

| # | Issue | Slice | Model | Depends |
|---|---|---|---|---|
| C0 | #2595 | Cast record + `sanitizeCast` + `heroRoleOf` (pure) | haiku | — |
| C1 | #2596 | CAST toggle + `castCount`/`castRoom` params (scene, gated, no hash move) | sonnet | C0 |
| C2 | #2597 | `castStage` — spots, lead, sizes, locks (pure) | sonnet (Opus builds) | C0 |
| C3 | #2598 | Placement integration: keep-out rejection, hero items, marks-only mirror | sonnet (Opus builds) | C1, C2 |
| C4 | #2599 | Live wire (`liveResolve` one-writer) + no double hero scale | sonnet (Opus builds) | C3 |
| C5 | #2600 | Type as hero: armed poem = lead, keep-out in every register | sonnet | C3 |
| C6 | #2601 | Take stamp + replay from the stamp | sonnet | C4 |
| C7 | #2602 | Book → Look → Voice: `castForChapter`, clamp, style lean | sonnet | C4 |
| C8 | #2603 | Per-chapter cast stock drafts (data, for Matt's yes) | haiku | C7 |
| C9 | #2604 | QUEEN recast on phrase, 1-beat ease, locks hold | sonnet | C4 |
| C10 | #2605 | TASTE hierarchy judge → LOIS / DAVIS steps | sonnet | C9 |
| C11 | #2606 | Cast list UI in BUILD ② CAST | sonnet | C4 |
| C12 | #2607 | Layers group: move the six rows, hide when inert | sonnet | — |
| C13 | #2608 | MORE ▸ tile for the 14 hidden layout modes | haiku | — |
| C14 | #2609 | Rename OVERLAP to its draw order | haiku | — |

House rules apply to every slice: one PR per issue, CI green, a selfcheck per behaviour (added to
`app/selfcheck.manifest`), literal `Closes #N`, the golden placement hash never re-blessed, CAST off = byte-identical,
builder and QA on different models, Matt merges.
