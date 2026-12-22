# Dead lazy imports, and a startup size line (#2941)

- **Four dead splits removed.** The build no longer prints `INEFFECTIVE_DYNAMIC_IMPORT`. In each case the module is
  already loaded at startup by something else (the live loop, the Shell), so the plain import is the honest one.
  - `state/recipeFidelity.js` imports the resolver, the contract builder and the frame hash directly.
  - The recipe codec only needs the shape of the hash, so `isFrame0Hash` moved to `state/frame0Hash.js`. The codec still
    does not load the resolver.
  - `BackendIndicator.jsx` imports `requestDevPanel` directly. The click does the same thing, one tick sooner.
- **The build prints what a launch loads.** `scripts/startupSize.mjs` adds one line: the entry chunk plus its static
  imports. It is a report, not a limit.
- **Finding.** Startup JS is 4,824 kB (1,571 kB gzip) in 31 chunks. The issue lists the 1.7 MB `chapters` chunk as
  separate and fine, but the entry imports it statically, so every launch loads it. It holds the art tables
  (`assets-wear.js` alone is 554 kB of source).

**What this does not do.** Startup is not smaller. The big win is loading the art tables after the first frame, and that
changes how the app starts, because art lookups are synchronous today. `stbnData.mjs` (180 kB) is uploaded when the
renderer is created, so moving it has the same cost for less. Both wait for Matt, and #2941 stays open for them.
