# Staging — gpuSwarm (shadow) on by default (#2801)

Branch: `ember/2801-swarm-default` · Base: origin/main 5778f4a6 · Builder: Ember subagent · Not pushed, no PR (coordinator publishes).

## The ruling

Matt, 2026-12-10 (issue #2801, comment 7612807048): flip gpuSwarm — the SHADOW flag — on by default. The 2026-12-10 real-GPU stage measurement (Mac Studio, pinned scene) ran the shadow alone at 52.7 fps against the 40.4 fps all-off baseline. Scope exactly: the shadow's default only. gpuSwarmLive (the takeover), gpuFluid, gpuCulture, gpuContacts stay off.

## Where the default lived

There was no default value anywhere — the flag was pure absence. `gpuSwarmWanted(layoutParams, win)` in `app/src/gl/gpuSwarmHost.mjs` returned true only when asked (per-Look layout param, truthy `window.__KC_GPU_SWARM`, or `?gpuSwarm=1`), and `perfFlagStates` in `app/src/gl/perfLive.mjs` mirrored that rule for the ?perf=1 panel's display and toggle row. The default therefore lives in those two mirror-image rules, and the flip lands in both, in lockstep.

## The change (4 files)

- `app/src/gl/gpuSwarmHost.mjs` — `gpuSwarmWanted` keeps every existing ask path in its existing order (layout param → window property → URL `gpuSwarm=1`) and gains two lines at the end: an explicit `__KC_GPU_SWARM === false` returns false, otherwise the function returns true. No window at all still returns false (node/headless: no GPU to shadow on). Header comments updated to the new law.
- `app/src/gl/perfLive.mjs` — the gpuSwarm row of `PERF_FLAGS` gains `defaultOn: true`; `perfFlagStates` adds the mirror term (`defaultOn && win && win[prop] !== false`), so the panel shows the effective state and a capture's recorded flag states stay honest. `setPerfFlag` is untouched — the toggle row's off writes an explicit false, which is exactly the new off state, and its documented honesty (a URL ask keeps the effective state on) is preserved in both readers.
- `app/src/gl/parity/gpuSwarmHost.selfcheck.mjs` — the flag block re-pinned to the new law at full strength: fresh window → on; explicit false → off; explicit false + URL ask → on; explicit false + layout param → on; no window → off; a non-1 URL value neither asks nor vetoes.
- `app/src/gl/perfLive.selfcheck.mjs` — the #2783 toggle suite re-pinned: a fresh window's states are pinned as a named FRESH_STATES object (gpuSwarm on, the other four off), the per-flag flip loop now asserts full-state equality after every flip (stronger than the old "no other flag on" check, which the new default would have made vacuous for the other four), and the two deepEqual pins that asserted a fresh gpuSwarm:false now assert true with the reason in a comment.

No new suite was needed — the two extended suites already sit at the two places the semantics live, and both are already registered in `app/selfcheck.manifest` (gpuSwarmHost at its parity position, perfLive at its position). Manifest unchanged.

Not touched, deliberately: `liveResolve.mjs` / `liveLoop.mjs` (one-writer files). Their import-site comments still say "OFF unless asked for" — now stale by one line each; flagged here for a future coordinator wiring pass rather than edited from this branch.

## Output-equivalence (the stop rule)

The shadow is non-authoritative by design (JS stays the reference; nothing the shadow computes reaches the screen or the take), and its parity half — run against a real GL context in the gpuSwarmHost suite — still passes on this branch: the GPU step agrees with the JS step to float noise and the JS swarm is never changed. No test showed a GPU/CPU shadow output difference, so the flip ships.

## Verification

- gpuSwarmHost.selfcheck: ok (incl. the GL parity half) · perfLive.selfcheck: OK
- Swarm family, all ok: swarmSim, cultureSwarmSim, cultureSwarmHost (7 groups), cultureSwarm (8 groups), particles.seekFleeSwarm, swarm.inventory (engine), swarm.inventory (kernel bake)
- Full manifest sweep on this branch: **947/951**. The four failures are all accounted for and none is this change: swarmWasm, rollSafety, accum — the standing sandbox-environmental trio (fail identically on clean main) — plus liveLoop.dishFluid, which failed only under sweep load and passes re-run alone on this branch (7 groups).
- Lint: 0 errors (11 pre-existing warnings) · format:check clean · build green.
- One sweep interruption: a service restart killed the first sweep at 265/1; it was resumed from its persistent progress log with every manifest command accounted for exactly once (951 total).

## Draft PR body

---

**gpuSwarm (the swarm shadow) now runs by default** — Matt's ruling after the stage measurement showed the shadow alone beating the all-off baseline (52.7 fps vs 40.4 fps on the Mac Studio).

In plain terms: KC-1 has a GPU "shadow" that re-computes each swarm layer's step on the graphics card and checks it against the normal CPU computation, without ever putting the GPU result on screen. Until now it only ran when someone explicitly asked for it. It now runs on every fresh load. Turning it off still works exactly as before — the ?perf=1 panel's GPU FLAGS row flips it off, and every way of asking for it (per-Look layout param, window flag, `?gpuSwarm=1`) still works, with the same precedence as before.

Nothing else changes: the takeover switch (gpuSwarmLive), gpuFluid, gpuCulture and gpuContacts stay off by default, and because the shadow is a checker rather than the driver, what the stage draws and what a take records are unchanged — the parity suite that pins GPU-vs-CPU agreement passes, and the full selfcheck sweep is 947/951 with every failure accounted for (the three standing sandbox-environmental suites plus one load-only failure that passes alone).

References the investigation in issue 2801, which stays open for the fluid/culture re-measurement and the all-three flip decision.

No issue

---
