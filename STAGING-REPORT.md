# STAGING REPORT — #2709 Canon slice (part 1): content kinds on file in Canon

Branch `agent2/2709-canon-content-kinds`, off main `0c675d1`. Refs #2709 (the epic stays open).

## Scope change
The plan had one Canon PR for all four families. Only the pattern and creature lists are on main; beasts (#2712) and math (#2713) are still open. **This PR files patterns and creatures.** Beasts and math each join as one row in a follow-up once their lists land.

## What it does
- **`data/canon/content.js`** follows `motion.js`'s rules. Every record derives from the family's own shared list, with no new list, and a descriptor table sits beside it. The build fails if a list gains a kind without a descriptor, or a descriptor outlives its kind.
- **Records:** `pattern:QUILT` … `pattern:PICTURE` (7) and `creature:moth`, `creature:dish`, `creature:assembled` (3). Each record has:
  - a name
  - `tradition`: a named lineage, or null
  - `reference`: the loot the kind's code header cites, or null
  - `styles`: empty
  - an owner
  - for patterns, a `dealt` flag: QUILT, GLYPH and FIELD are true, the other 4 false, per the ruling
- **Honest absence:**
  - Only REWRITE carries a tradition (MarkovJunior, Maxim Gumin, 2022); its code names MarkovJunior.
  - BLOCKS and PICTURE cite their loot (Sai Karlen; Tim Wingert), as their headers do.
  - Every other tradition is null; none is invented.
  - Style lists are empty, because no Canon style's Look or voice names a pattern mode or creature kind. Styles are never hand-assigned.
- Exported from the Canon index. No render or deal path imports it, so the Canon hash pins are untouched.

## Verified
- `data/canon/content.selfcheck.mjs`, 6 checks:
  - one record per listed kind, in list order
  - namespaced ids that resolve
  - the dealt flags match the ruling
  - the honest-absence shape
  - type is never a record
  - the index exports the records
- The other Canon suites pass unchanged. Full selfcheck, lint (0 errors, 11 warnings), format and build all pass.

## For Matt
- The names and the two cited references are the only authored text. Rename freely.
- FX isn't on file here either. It was "in Canon" only through BLOCK TEAR's Look. I recommend an `fx:` row in the same follow-up as beasts and math.
