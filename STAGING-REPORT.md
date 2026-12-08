# STAGING REPORT — #2600 Casting C5: type as hero

Branch: `agent2/2600-casting-c5`, stacked on `agent2/2599-cast-footprint` (`283ae82`, PR #2683).
(This file replaces the previous staging report, per the per-slice convention.)

## What it does

C2 and C3 already built the substance: `castStage` casts an armed poem as hero `h0` (the lead, unless it whispers) with its padded ink box as a keep-out zone, and `buildPlacements` rejects ordinary marks from every cast zone. C4 wired the cast live. C5 is the proof that this holds for type in every register, plus the one gap found while proving it:

- **Gap fixed:** `castLive`'s hold signature serialised the armed poem (`layoutParams.fieldForm`, hundreds of stamps) on every frame. It is now serialised once per form object (held by identity), so a steady armed poem costs nothing per frame. A changed or disarmed form still recasts at once.
- **Selfchecks (new, registered):**
  - `engine/castType.selfcheck.mjs` (6 checks), end to end through `castForLayer` and `buildPlacements`:
    - an armed poem is `h0` and the lead, counts against the count, and the object heroes stand supporting
    - a whisper is a hero but never the lead (and alone leads nobody)
    - **no mark centre stands in the poem's padded box in full, whisper and plate registers**, and with CAST off the same fixture does have marks there, so the room is the cast's doing
    - **plate dimming unchanged:** a plate build equals a full-voice build with exactly the marks whose footprint reaches the zone at 0.15 of their alpha (`PLATE_ROOM_ALPHA`), the rest untouched
    - CAST off (null, absent, a non-record) leaves the poem path byte-identical in every register
    - the live hold follows the armed poem
  - `gl/liveResolve.castType.selfcheck.mjs` (1 check), through the real resolver with `input.castOn`: the box keeps marks out in full and whisper, heroes stand, and `castOn` absent or false is the old frame.
- The plate fixture is a real Whittier plate deal (a hand-flagged form does not pass the poem door).

## Acceptance

- Whisper poem is a hero but never the lead: castType 2.
- No mark centre inside a full-voice poem's padded box: castType 3 and the resolver check.
- Plate dimming unchanged: castType 4.
- CAST off byte-identical on today's poem path: castType 5; the golden placement hash is **not** re-blessed.

## Choices for Matt

None new. The poem's own drawn size is still the poet's (the lead's scale applies to object heroes, not to a poem's stamps), as C2 settled.

## Verification

- `npm run lint`: 0 errors, the same 11 warnings. `npm run format:check`: clean.
- Derived manifests regenerated in order: only `selfcheckSystem` changed (two new suites).
- `npm run selfcheck` (full manifest): passes, exit 0, zero FAILED lines, on the final tree.

## Not done

No screenshots: the sandbox cannot capture the live GL stage. Ember covers captures at QA (an armed poem with CAST on, in full, whisper and plate). No PR opened, nothing merged. Next in the lane: #2601 (C6).
