# agent2/2891-raster-deadline — an atlas bake can no longer hang forever (#2891)

**Defect.** `rasterizeSvg` (`gl/liveAtlas.mjs`) settled only on `onload` / `onerror`. A decode that fired neither left `bakeLiveAtlas` pending, so `startStaticBuild` never reached its `finally` and `building` stuck true for the session. The effects: no rebake on stage, every still held for good, and export refusing ("textures baking"). It was silent. Evidence: #2874's `stillBakeWait` sat 27 min, and it fits the slow-runner wedges on #2911.

**Fix.** `rasterizeSvg` gets a deadline, `RASTER_DEADLINE_MS = 15000`. Past it the promise rejects with `[liveAtlas] SVG rasterization timed out after 15 s`, the handlers are detached, and a late event is a no-op. The existing #266 catch in `liveLoop.mjs` backs off and retries, raises the RENDER FAULT pill after `RENDER_FAULT_FAILS`, and its `finally` clears `building`. `liveLoop.mjs` is untouched (one-writer), and the optional DEV `isBuilding` hook is not taken.

**Proof.** `gl/rasterDeadline.selfcheck.mjs` (6 checks, stubbed Image):

- the default is 15 s;
- a never-firing decode rejects by name at the deadline, with handlers detached;
- an error still rejects, with no second settle;
- a load still resolves the pixels;
- a late onload is a no-op;
- both bake call sites take the default, and `startStaticBuild`'s catch-then-fault and `finally { building = false }` are pinned.

Mutant check: with the timer removed, the suite never settles (exit 13). The five suites that use `liveAtlas` pass. Lint and prettier are clean.
