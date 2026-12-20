# agent2/2911-bounded-build — the browser suites' build is bounded (#2911)

**Defect.** Nine browser suites built the app with `execFileSync('npm', ['run', 'build'])` and no deadline. On #2923's CI, `stillBakeWait` printed its two source pins (16:02) and then sat silent for 57 min until the job was cancelled. That is the build that runs right after the pins. A healthy `vite build` takes about 2 s, so a build still running after minutes is stuck.

**Fix.** New `app/scripts/buildDist.mjs` runs vite directly with `node node_modules/vite/bin/vite.js build`, the same build as `npm run build`. The direct call means the timeout kills the process doing the work, not an npm wrapper. It has a 3-min deadline with SIGKILL, retries once after a stuck or failed build, and then throws `[buildDist] vite build stuck past 180 s on all 2 attempts` with the stderr tail. All nine suites call `buildDist(APP)`.

**Proof.** `app/scripts/buildDist.selfcheck.mjs` (7 checks, injected runner):

- the bounds;
- a healthy build runs vite once, bounded and SIGKILL'd;
- a stuck build is retried and then builds;
- stuck every time throws by name;
- a compile error is named with its stderr;
- `npm run build` is `vite build`;
- no manifest suite builds unbounded, and all 9 go through `buildDist`.

A live run of `pausedStillCoalesce` builds and passes (21 s). Lint has 0 errors.
