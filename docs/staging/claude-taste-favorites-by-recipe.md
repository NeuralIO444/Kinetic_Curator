# Favorites that share a seed are separate likes

**Loop**
- Broken: `hits_bridge.py build` told favorites apart by seed alone. CURATE and the dials change a scene without its seed, so
  favorites that share one collapsed into the last of them. Matt's run ended with 2 likes and 200 passes, and no warning.
- Fix: a favorite is its whole recipe (seed, layout, palette, offsets, cast, tracks, creature family, beasts), read the same way
  from the favorite and from a picture's sidecar. Each different scene gets its own `hit-<seed>-<recipe>.png` and is one like.
- A `hit-` picture that matches no current favorite is left out of the labels, never counted as a pass. A pool picture that only
  shares a favorite's seed is now a pass.
- `build` opens with how many favorites it found, how many different scenes, on how many seeds.

**Checked**: three favorites on one seed, really rendered: 1 like before, 3 likes after, and a second run renders nothing. The
bridge's selfcheck covers the shared seed, the stale picture and the resume, and now runs in the battery.
**Not changed**: `bold` and `ledgers`, and the app's `keepsFromKeeps`, still go by seed.
