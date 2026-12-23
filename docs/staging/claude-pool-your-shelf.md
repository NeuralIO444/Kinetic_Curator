# The pool is your own shelf (asset library plan, steps 1 and 2)

Matt, 2026-12-22, approved the plan "as written": hide every premade mark, and nudge people to import or build their own.

**What changes in ASSET POOL**
- It opens on USER: the marks the player made or imported. The marks that come with KC1 sit behind one chip, STARTERS, which brings them and their categories back into the grid. They still play in KINETIC, CURATE and ROLL, and every project keeps its marks. Nothing is deleted.
- The counts are honest: the 66 constructs KC1 ships have `user:` ids and were counted as the player's.
- Two tiles come first: BUILD IN WET LAB opens the lab on its first rung, SHAPE; IMPORT A MARK takes a file (drop and paste work as before).
- What the player imports or draws lands on USER, switched on and selected.
- START FROM THIS ONE in a starter's inspector makes a copy of their own and opens it in the wet lab.
- A search on USER that finds starters says how many and shows them on a tap.
- A black import gets a hairline of light in its tile, so it can be seen.

**What stays.** The store's `catFilter` values are the same (`all` is the view with the starters); only the start value moved to `user`. ALL ON on USER lights only the player's marks and ALL OFF clears the stage, as those already did.

**Choice for Matt.** The chip's name, STARTERS. Own marks being dealt twice as often comes with a later step of the plan.

**Checks.** `e2e/pool-shelf.spec.js` (3), the pool and wet lab browser specs (updated where they expected the starters first), and the 43 suites that touch the pool, the store or the lab.
