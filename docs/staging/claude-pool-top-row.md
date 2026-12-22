# Staging: the ASSET POOL's filter rows are whole again

Branch `claude/pool-top-row`. No issue: Matt's photos, 2026-12-22 ("you could see that the top line isn't fully drawing").

The tile grid is several thousand pixels tall. With an automatic flex basis, the panel took nearly all of the squeeze out of the block above the grid, so the categories, kits, search and tag filters were cut to 20 pixels out of 160. The grid now starts from nothing and takes what is left, so the block above keeps its height. On a short panel the grid keeps its 200 pixels and the block scrolls, as before.

Only where the panel stands beside the stage (1024 pixels and wider). Stacked under it the page scrolls, as before.

Measured in the running app at 1500 by 1000: the block is 160 of 160 pixels (it was 20). At 1500 by 700: 123, and it scrolls. At 900 and 390 wide the grid keeps its full height.
