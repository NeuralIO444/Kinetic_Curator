# Casting C11 (#2606) — Cast list in BUILD ② CAST

Branch `agent2/2606-casting-c11`, stacked on `agent2/2605-casting-c10` (PR #2689).

## What changed
- `panels/layout/CastList.jsx` (+ `castList.mjs`, the rows as data) at the top of BUILD ② CAST, above the shapes shelf: the CAST ON/OFF toggle, then **LEAD · HEROES · TYPE · CONSTRUCTS · CREATURES · BEASTS · MARKS**, each with a live count, a MUTE and a LOCK in te-cell language (discrete = ink). Counts read the standing base cast (and, for MARKS, the ordinary marks the layer placed) four times a second.
- `engine/castHand.js` (pure): the rows, counts, `sanitizeCastHand` door, `toggleMute` / `toggleLock` / `toggleSlots`, `mutePool`.
- State: `castHand { mute, locks }` — a **scene field** (a project and a recipe carry it, like the gait locks), written only when non-empty. Events `cast:mute` / `cast:lock` ride emit → `wireEventBus` → `applyAction` → `toggleCastMute` / `toggleCastLock`; **one scene undo step each**; junk or a no-op is no step. This also gives C9's `castLocks` its first live source: the loop stamps `castLocks` (the pinned slots) and `castMute` on the resolver input, so a take records the hand.
- `castForLayer`: a muted kind (or every hero) leaves the pool the NEXT cast is dealt from; muting TYPE (or HEROES) drops the poem from the cast. The mute joins the cast signature only when set (older stamps still match). The resolver also publishes the stage's MARKS count.
- Selfchecks (registered): `castHand` (engine, 5), `castHand` (state/bus/undo/project/recipe, 6), `liveResolve.castHand` (3), `castList` (panel, 4).

## Verified
- Counts match the stage: the MARKS count equals the p-keyed marks in the frame; row counts come off the same cast the stage draws.
- Lock/mute ride the bus, one undo step each, undo/redo restore; project and recipe round-trip; old project loads with an empty hand.
- A muted take replays frame-identical; CAST off or an empty hand is byte-identical to before. Golden placement hash not re-blessed. Full `npm run selfcheck` exit 0.
- Browser (real Chrome, software GL, `docs/captures-2606-cast-list/`): at desktop width, CAST ON showed LEAD 1 · HEROES 3 · CONSTRUCTS 1 · CREATURES 2 · MARKS 37; pressing MUTE HEROES zeroed the hero rows (MARKS 42) and the stage redrew; undo depth rose by one per press. At phone width (390 px) the list lays out cleanly in the single column.

## Honest gaps
- **Phone capture counts read 0.** The 390 px capture verifies layout and the toggles, but the counts stayed 0 there; I did not establish why (most likely the canvas is not live behind the full-width BUILD tab). Ember: please eyeball counts on a phone-width live session.
- Rows with no honest control render the cell disabled with a title saying why: LEAD has no mute; TYPE has no lock (castStage ignores a locked type — the poem stands where the poet put it); MARKS has neither. An empty row's lock is disabled too.
- The TYPE mute (drops the poem from the cast) is covered by the same code path as the kind mutes but has no fixture of its own in the resolver check (no poem in that fixture).
- No per-hero lock buttons — a row's lock pins every hero on the row; a hero row is a kind.
- The screenshots were taken with software GL, so pixels are not Mac Studio truth.

## Choices for Matt
1. Which rows offer MUTE / LOCK (above) — LEAD, TYPE and MARKS are partly disabled.
2. A lock is per row (all that row's heroes), by slot; a recast keeps those heroes, a different pool or a removed asset releases them (castStage's own rule).
3. The hand is scene-class, so it travels with a recipe link; say if locks (slots) should stay out of recipes.
4. Counts refresh at 4 Hz.
