# Staging: claude/escher-arrange. ARRANGE, one family of marks gives way to another

Issue: #3023, one part. The issue stays open. Matt's answer of 2026-12-23 on how marks should morph: "Arrange marks you already have". A clip was sent to him; the pull request waits for his yes.

## What it does

- **ARRANGE**, a dial beside CLEAR in BUILD ▸ APPEARANCE. 0 is the stage as it was dealt, and is the default.
- Turned up, the marks that were dealt are dealt again among the same places: one family gathers at one end, another at the other, smaller ones in between, and they mingle where they meet. **No mark moves, and nothing new is drawn.**
- **The seed chooses which way it runs**: across, down, corner to corner either way, or out from the middle.
- **It goes in thirds.** On the way each mark shrinks, changes and grows back in its own moment, and at a stop every mark is whole. A full turn of the dial takes about 1.3 s to arrive and settles over about 4.5 s.
- **Places keep their colours**, except under a Look that colours by drawing.
- A hand with one family parts by drawing instead. A hand with one drawing has nothing to change.
- **A pinned drawing keeps its place**, and a mark keeps its identity while it changes, so LIFECYCLE sees no one leave or arrive.
- Riding COUNT with the dial up deals the hand again, so some marks change drawing as the count moves.
- It stands aside on layouts whose marks travel or keep growing (swarm, hype, murmuration, wave, TOTEM, LIVING, coral, Eden, cellular) and under a cast.

## Where

- `engine/arrange.mjs`: the deal, pure. `engine/buildPlacements.js` applies it after the marks are bound and keeps the deal beside that cache.
- `gl/dialWeight.mjs`, `gl/liveLoop.mjs`: the dial has weight, like CLEAR.
- The number `morph` in `curator/stageMeasures.mjs` reads it: from under 0.1 as dealt to over 0.6 at the last stop.

## Choices for Matt

- How far place decides over chance: 60%, so the families overlap in the middle instead of meeting at a border.
- Thirds.

## Not in it

ESCHER does not turn the dial yet; that comes with his answers.

## Checks

`engine/arrange.selfcheck.mjs`, four groups: the deal, the change, the seed, where it stands aside. Filmed in the built app on GRID and SCATTER: `escher/arrange-grid-and-scatter.mp4` in the project files.
