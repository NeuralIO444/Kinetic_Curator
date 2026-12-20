# agent2/2896-organism-bands — WEAVE DO2: the organism path on the bands (#2896)

**Grant.** Matt, 2026-12-20: `gl/liveResolve.mjs`, the organism path's mirror and small-first sort, under `drawLaw: 1`, byte-identical when absent. Merge if clean.

**Change.** 7 added and 2 removed lines in `liveResolve.mjs`:

- `interleaveMirror` joins the existing `drawBands` import;
- the swarm ctx carries `drawLaw: frameDrawLaw`, so a played take keeps its own law;
- `swarmItems`' mirror interleaves each copy right after its original under law 1 (spec D1/W3). Law 0 still appends the copies.

The organism path's small-first sort (`baseScale`, #451) already covers marks only, because the path has no heroes or type. So D4 holds as-is and is left untouched.

**Proof.**

- `gl/drawLawLive.selfcheck.mjs` E (a live murmuration layer, mirror x, 300 items):
  - law 1 is a permutation of law 0;
  - the order moved;
  - every original is followed by its reflected copy (x' = `CANVAS_W` − x, same y);
  - law 0 is today's originals-then-copies.
- 138 resolver-related node suites pass. Lint has 0 errors.
