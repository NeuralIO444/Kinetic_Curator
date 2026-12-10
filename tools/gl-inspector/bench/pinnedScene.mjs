// pinnedScene.mjs — the pinned bench scene (epic #2703 slice 4): the
// stage-measurement target scene, as a recipe that loads exactly.
//
// The scene (Ember's spec for #2703, after docs/STAGE_MEASUREMENT_CHECKLIST.md §0):
// SWARM BOIDS layout, BONE DUST palette, seed d3bc97b4, 264 nodes, DISH LIFE on,
// FERROFLUID on, Evolve OFF — plus MAGNETS (Matt's ruling, 2026-12-10, on #2703).
// Without magnets the fluid moves nothing visible and the snapshot could not see
// DISH LIFE or FERROFLUID at all (measured on the first baseline: either one off left
// the picture within noise). The stage-measurement checklist keeps its original,
// magnet-free recipe; only the bench scene adds them.
//
// There is no set-seed control in the UI, so the recipe goes through the agent-UI
// bridge (window.__KC_UI__) only — every write is a registered control acting on
// its own channel, never a direct store write:
//   1. transport.run → off. The live loop must not advance between the recipe's
//      writes and the measured still: free-running frames are paced by the wall
//      clock, so two runs would see different sim states (measured: node counts
//      252 vs 198 after the same recipe with the loop left running).
//   2. shelf.load with a keep record (the DAVIS shelf's own RECALL_FAVORITE door):
//      seed, zero seed offsets, the live layoutParams with mode 'swarm' and count
//      264, palette 'bone-dust' — one atomic write, the same one a kept Look uses.
//      (The layout tile's MODE_LOAD is not used: it opens a timed MIX that only
//      lands while the loop runs, which step 1 forbids.)
//   — settle: the stage stays paused for a fixed wall time (default 5 s) so the atlas
//      bake for the new palette and layout finishes. The mode/palette change rides the
//      MIX crossfade, whose start waits on the bake (paletteMix bakeReady); a bake that
//      lands at a wall-paced frame inside the still starts the dissolve and the swarm's
//      morph at a different frame each run, and the chaotic swarm amplifies that
//      (measured: identical at frame 0, 32 /255 mean apart by frame 120). Settled
//      first, the runs converge to identical frames once the MIX lands (≤ 120 frames).
//   3. transport.dish-life → on, transport.ferro → on — in the SAME task as the
//      still's start: a paused stage still ticks its loop clock, which DISH LIFE's
//      idle clock and field cycle ride, so the forces must not see any paused frames.
//      Then the magnets, one transport.ferro-magnet-place act each (#2790 — the same
//      store action the stage gesture performs), in that same task. The dish must be
//      empty first: the bridge has no clear control, so a dish that already holds
//      magnets is a refusal, never a guess. A factory boot holds none.
//   4. directors.evolve → only if evolve is on (it is a toggle with no explicit-off
//      payload); the readback asserts evolveMode === false and the exact magnet list.
// Then the fixed-step still (window.__kcStill, a test hook) renders frames at 1/60 s
// from t = 0, and the readback (verifyPinned) compares the registered read surface to
// the recipe, field by field. The governor is held off (window.__KC_GOVERNOR_OFF, the
// #655 test hook): its sheds are driven by wall-clock FPS, so it would cut a
// different scene on every machine and every run — the bench measures the scene's
// full cost, not the governor's reaction to it.
//
// Two optional recipe fields serve the capture rig (#2781) and stay absent from the bench's
// own PINNED_SCENE: `assets` (the keep record's asset list, applied by the same shelf.load
// write) and `cast` (the CAST gate, #2792, flipped in the forces phase). verifyPinned
// checks each one only when the recipe carries it.
//
// Everything page-side here is a self-contained function: Playwright serializes it
// into the page, so it may not close over module scope.

export const PINNED_SCENE = Object.freeze({
  id: 'stage-measurement-target',
  layoutMode: 'swarm', // LAYOUT_MODES 'swarm' — on screen "swarm boids"
  paletteId: 'bone-dust', // on screen "BONE DUST"
  seed: 0xd3bc97b4,
  count: 264,
  dishLife: true,
  dishFluid: true,
  evolve: false,
  // Dish coordinates (0..1, y down), the placement act's own. Placed in this order.
  magnets: Object.freeze([
    Object.freeze({ x: 0.3, y: 0.38 }),
    Object.freeze({ x: 0.7, y: 0.42 }),
    Object.freeze({ x: 0.5, y: 0.7 }),
  ]),
});

/** The stage-measurement checklist runs (§2) as URL flags + console flags. The bench
 *  measures A by default; the others are opt-in (--variants) and each files its own
 *  baseline. A GPU run only counts if its flags are still on after the run — a GPU
 *  path that fails switches itself off (checklist §2), and the bench says so. */
export const VARIANTS = Object.freeze({
  A: { query: '', console: {} },
  B: { query: 'gpuSwarm=1', console: {} },
  C: { query: 'gpuSwarmLive=1', console: {} },
  D: { query: 'gpuSwarmLive=1&gpuContacts=1', console: {} },
  E: {
    query: 'gpuSwarmLive=1&gpuContacts=1',
    console: { __KC_GPU_FLUID: true, __KC_GPU_CULTURE: true },
  },
});

/** Page-side: apply the recipe through window.__KC_UI__, in two phases (see the header):
 *  'scene' = pause + the keep record (seed, layout, palette); 'forces' = DISH LIFE,
 *  FERROFLUID, Evolve. Resolves the act() results. No await inside, so a caller can
 *  start the still in the same task. */
export async function applyPinnedInPage(recipe, phase) {
  const ui = window.__KC_UI__;
  if (!ui) throw new Error('window.__KC_UI__ is missing — the agent-UI bridge did not install');
  const acts = [];
  const must = (r) => {
    acts.push({ id: r.id, ok: r.ok, noop: !!r.noop, error: r.error || null });
    if (!r.ok) throw new Error(`bridge act ${r.id} failed: ${r.error}`);
    return r;
  };
  if (phase === 'scene') {
    must(ui.act('transport.run', false));
    const snap = ui.state(['layoutParams']);
    if (!snap || snap.ok === false) throw new Error(`bridge state() refused: ${snap && snap.error}`);
    const layout = { ...snap.layoutParams, mode: recipe.layoutMode, count: recipe.count };
    must(
      ui.act('shelf.load', undefined, {
        seed: recipe.seed,
        seedOffsets: {},
        // `assets` (optional): the keep record's cast — the assets on stage — exactly as a kept Look carries it.
        config: { layout, palette: { id: recipe.paletteId }, ...(recipe.assets ? { assets: [...recipe.assets] } : {}) },
      }),
    );
  } else if (phase === 'forces') {
    must(ui.act('transport.dish-life', recipe.dishLife));
    must(ui.act('transport.ferro', recipe.dishFluid));
    const magnets = recipe.magnets || [];
    if (magnets.length) {
      const already = ui.state(['dishFluidMagnets']);
      if (!already || already.ok === false) throw new Error(`bridge state() refused: ${already && already.error}`);
      if ((already.dishFluidMagnets || []).length) {
        throw new Error(
          `the dish already holds ${already.dishFluidMagnets.length} magnet(s) and the bridge has no clear control — boot fresh`,
        );
      }
      for (const m of magnets) must(ui.act('transport.ferro-magnet-place', undefined, { x: m.x, y: m.y }));
    }
    if (!!ui.state(['evolveMode']).evolveMode !== recipe.evolve) must(ui.act('directors.evolve'));
    // `cast` (optional, #2792): the CAST gate, flipped through its own control — on, the loop's
    // deal-on-enable deals a cast exactly as a performer's flip does (in this task, so the deal is
    // the still's first frame, not a wall-paced paused one).
    if (typeof recipe.cast === 'boolean') must(ui.act('build.cast', recipe.cast));
  } else throw new Error(`unknown recipe phase ${phase}`);
  return acts;
}

/** Page-side: the scene state the recipe is judged by, from the registered read
 *  surface plus the stage readout. */
export function readPinnedInPage() {
  const ui = window.__KC_UI__;
  const s = ui.state([
    'seed',
    'seedOffsets',
    'paletteId',
    'layoutParams',
    'dishLife',
    'dishFluid',
    'evolveMode',
    'running',
    'enabledAssets',
    'castOn',
    'dishFluidMagnets',
  ]);
  return {
    seed: s.seed,
    seedHex: (s.seed >>> 0).toString(16).padStart(8, '0'),
    seedOffsets: s.seedOffsets,
    paletteId: s.paletteId,
    layoutParams: s.layoutParams,
    dishLife: s.dishLife,
    dishFluid: s.dishFluid,
    evolveMode: s.evolveMode,
    dishFluidMagnets: s.dishFluidMagnets,
    running: s.running,
    enabledAssets: s.enabledAssets,
    castOn: s.castOn,
    stage: ui.stage(),
  };
}

/** Node-side: field-by-field check of a readback against the recipe. Returns the
 *  list of mismatches (empty = the scene loaded exactly). */
export function verifyPinned(read, recipe = PINNED_SCENE) {
  const bad = [];
  const eq = (name, got, want) => {
    if (got !== want) bad.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  };
  eq('seed', read.seed >>> 0, recipe.seed >>> 0);
  eq('layoutParams.mode', read.layoutParams && read.layoutParams.mode, recipe.layoutMode);
  eq('layoutParams.count', read.layoutParams && read.layoutParams.count, recipe.count);
  eq('paletteId', read.paletteId, recipe.paletteId);
  eq('dishLife', !!read.dishLife, recipe.dishLife);
  eq('dishFluid', !!read.dishFluid, recipe.dishFluid);
  eq('evolveMode', !!read.evolveMode, recipe.evolve);
  const offs = read.seedOffsets || {};
  for (const [k, v] of Object.entries(offs)) if (v !== 0) bad.push(`seedOffsets.${k}: got ${v}, want 0`);
  if (Array.isArray(recipe.assets)) {
    const on = read.enabledAssets && typeof read.enabledAssets === 'object' ? read.enabledAssets : null;
    const got = on
      ? Object.keys(on)
          .filter((k) => on[k])
          .sort()
      : null;
    const want = [...recipe.assets].sort();
    if (!got) bad.push('enabledAssets: unreadable');
    else if (got.join(',') !== want.join(','))
      bad.push(`enabledAssets: got [${got.join(', ')}], want [${want.join(', ')}]`);
  }
  if (typeof recipe.cast === 'boolean') eq('castOn', read.castOn === true, recipe.cast);
  const want = recipe.magnets || [];
  const got = Array.isArray(read.dishFluidMagnets) ? read.dishFluidMagnets : [];
  if (got.length !== want.length) bad.push(`dishFluidMagnets: got ${got.length} placed, want ${want.length}`);
  else
    want.forEach((m, i) => {
      if (got[i].x !== m.x || got[i].y !== m.y)
        bad.push(`dishFluidMagnets[${i}]: got ${JSON.stringify(got[i])}, want ${JSON.stringify({ x: m.x, y: m.y })}`);
    });
  return bad;
}

/** The scene-state fingerprint two runs must agree on exactly (determinism proof):
 *  the recipe fields, the full layoutParams, and the post-still node count. */
export function sceneFingerprint(read, extra = {}) {
  const sortKeys = (o) =>
    o && typeof o === 'object' && !Array.isArray(o)
      ? Object.fromEntries(
          Object.keys(o)
            .sort()
            .map((k) => [k, sortKeys(o[k])]),
        )
      : o;
  return JSON.stringify(
    sortKeys({
      seed: read.seed >>> 0,
      seedOffsets: read.seedOffsets,
      paletteId: read.paletteId,
      layoutParams: read.layoutParams,
      dishLife: !!read.dishLife,
      dishFluid: !!read.dishFluid,
      evolveMode: !!read.evolveMode,
      dishFluidMagnets: read.dishFluidMagnets || [],
      ...extra,
    }),
  );
}
