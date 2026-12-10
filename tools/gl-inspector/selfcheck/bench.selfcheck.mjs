// bench.selfcheck.mjs — #2703 slice 4: the bench's pure parts. The browser half
// (scene replay, effect timing) is proven by running `npm run bench`; this pins the
// math that decides "regression" and the recipe's readback check, with no browser.
import {
  summarizeGaps,
  summarizeRuns,
  envKey,
  gpuSlug,
  isSoftwareRenderer,
  judge,
  gridDiff,
  judgeSnapshot,
  median,
  effectDrift,
} from '../bench/lib/stats.mjs';
import { PINNED_SCENE, VARIANTS, verifyPinned, sceneFingerprint } from '../bench/pinnedScene.mjs';

let n = 0;
let failed = 0;
function ok(cond, msg) {
  n++;
  if (cond) console.log(`ok ${n} - ${msg}`);
  else {
    failed++;
    console.log(`not ok ${n} - ${msg}`);
  }
}

// --- frame statistics: the probe's own math ---------------------------------
{
  const s = summarizeGaps([999, 10, 20, 30, 40]);
  ok(s.frames === 4, 'first gap dropped (settle artifact)');
  ok(s.p50 === 30 && s.p95 === 40 && s.max === 40, 'p50/p95/max by the probe index rule');
  ok(s.mean === 25, 'mean of the kept gaps');
  ok(summarizeGaps([5]) === null && summarizeGaps(null) === null, 'nothing to summarize → null');
  const t = summarizeGaps([0, 16, 18.5, 40]);
  ok(t.over16_7 === 2 && t.over33 === 1, 'over16_7 counts beyond 17.7 ms, over33 beyond 33.4 ms');
  const pooled = summarizeRuns([
    [100, 10, 20],
    [100, 30, 40],
  ]);
  ok(pooled.frames === 4 && pooled.max === 40, "runs pool with each run's first gap dropped");
  ok(median([3, 1, 2]) === 2 && median([4, 1, 3, 2]) === 2.5 && median([]) === null, 'median');
}

// --- environment keys: a different machine is a different baseline -----------
{
  const sw = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)';
  const metal = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version)';
  ok(gpuSlug(sw) === 'swiftshader', 'SwiftShader is named as itself');
  ok(gpuSlug(metal).includes('apple-m2-max'), `a real GPU keeps its part name (${gpuSlug(metal)})`);
  ok(isSoftwareRenderer(sw) && !isSoftwareRenderer(metal), 'software renderer detection');
  const a = envKey({
    renderer: sw,
    platform: 'linux',
    arch: 'x64',
    cpu: 'Intel Xeon',
  });
  const b = envKey({
    renderer: metal,
    platform: 'darwin',
    arch: 'arm64',
    cpu: 'Apple M2 Max',
  });
  const c = envKey({
    renderer: sw,
    platform: 'linux',
    arch: 'x64',
    cpu: 'AMD EPYC',
  });
  ok(a !== b && a !== c, 'GPU, OS and CPU each split the key');
  ok(/^[a-z0-9-]+$/.test(a.replace(/--/g, '-')), `keys are filename-safe (${a})`);
}

// --- the verdict -----------------------------------------------------------
{
  ok(judge(130, 100, { tol: 0.25 }).verdict === 'slower', '+30% past a 25% tolerance is slower');
  ok(judge(120, 100, { tol: 0.25 }).verdict === 'same', '+20% inside tolerance is same');
  ok(judge(70, 100, { tol: 0.25 }).verdict === 'faster', '−30% is faster (reported, never a failure)');
  ok(
    judge(1.5, 1, { tol: 0.25, floorMs: 0.5 }).verdict === 'same',
    'a change under the absolute floor is never called',
  );
  ok(judge(1.6, 1, { tol: 0.25, floorMs: 0.5 }).verdict === 'slower', 'past both tolerance and floor → slower');
  ok(
    judge(5, undefined).verdict === 'new' && judge(NaN, 5).verdict === 'missing',
    'no baseline → new; no number → missing',
  );
  const j = judge(150, 100);
  ok(j.deltaMs === 50 && j.pct === 50, 'delta and percent reported');
}

// --- effect drift: the whole machine's speed change, divided out -------------
{
  const base = { a: { ms: 2 }, b: { ms: 4 }, c: { ms: 10 } };
  ok(
    effectDrift({ a: { ms: 2.2 }, b: { ms: 4.4 }, c: { ms: 11 } }, base) === 1.1,
    'every effect 10% slower → drift 1.1',
  );
  ok(
    effectDrift({ a: { ms: 2 }, b: { ms: 4 }, c: { ms: 30 } }, base) === 1,
    'one effect 3× slower is not drift (median)',
  );
  ok(effectDrift({ a: { ms: 2 } }, null) === 1 && effectDrift({ z: { ms: 2 } }, base) === 1, 'nothing comparable → 1');
}

// --- the snapshot: the presented frame as a mean-colour grid ------------------
{
  const g = [10, 20, 30, 40, 50, 60];
  ok(gridDiff(g, g).mean === 0 && gridDiff(g, g).max === 0, 'identical grids differ by 0');
  const d = gridDiff(g, [10, 20, 30, 40, 50, 120]);
  ok(d.max === 60 && d.mean === 10, 'mean and max channel distance');
  ok(gridDiff(g, [1, 2]) === null, 'mismatched grids are not compared');
  const tol = { meanTol: 1, maxTol: 8 };
  ok(judgeSnapshot({ mean: 0.01, max: 0.55 }, tol) === 'same', 'measured run-to-run noise passes');
  ok(judgeSnapshot({ mean: 54, max: 190 }, tol) === 'changed', 'the seed + 1 control fails');
  ok(judgeSnapshot({ mean: 0.2, max: 40 }, tol) === 'changed', 'one cell moved by 40 fails (a local change)');
  ok(judgeSnapshot(null, tol) === 'missing', 'no grid → missing (a failure, never a pass)');
}

// --- the pinned recipe -------------------------------------------------------
{
  ok(
    PINNED_SCENE.layoutMode === 'swarm' &&
      PINNED_SCENE.paletteId === 'bone-dust' &&
      PINNED_SCENE.seed.toString(16) === 'd3bc97b4' &&
      PINNED_SCENE.count === 264 &&
      PINNED_SCENE.dishLife === true &&
      PINNED_SCENE.dishFluid === true &&
      PINNED_SCENE.evolve === false,
    'the recipe is the stage-measurement target scene',
  );
  ok(
    PINNED_SCENE.magnets.length === 3 &&
      PINNED_SCENE.magnets.every((m) => m.x > 0 && m.x < 1 && m.y > 0 && m.y < 1) &&
      Object.isFrozen(PINNED_SCENE.magnets) &&
      PINNED_SCENE.magnets.every((m) => Object.isFrozen(m)),
    'the bench scene adds 3 magnets, inside the dish, frozen (ruling 2026-12-10)',
  );
  ok(Object.isFrozen(PINNED_SCENE) && Object.isFrozen(VARIANTS), 'recipe and variants are frozen');
  ok(
    VARIANTS.A.query === '' && VARIANTS.C.query === 'gpuSwarmLive=1' && VARIANTS.E.console.__KC_GPU_FLUID === true,
    'checklist runs A–E',
  );
  const good = {
    seed: 0xd3bc97b4,
    seedOffsets: { spatial: 0, color: 0 },
    paletteId: 'bone-dust',
    layoutParams: { mode: 'swarm', count: 264, alpha: 1 },
    dishLife: true,
    dishFluid: true,
    evolveMode: false,
    dishFluidMagnets: PINNED_SCENE.magnets.map((m) => ({ ...m })),
  };
  ok(verifyPinned(good).length === 0, 'an exact readback passes');
  const two = verifyPinned({ ...good, dishFluidMagnets: good.dishFluidMagnets.slice(0, 2) });
  ok(two.length === 1 && /got 2 placed, want 3/.test(two[0]), 'a missing magnet is named by count');
  const moved = verifyPinned({
    ...good,
    dishFluidMagnets: [good.dishFluidMagnets[0], { x: 0.71, y: 0.42 }, good.dishFluidMagnets[2]],
  });
  ok(moved.length === 1 && /dishFluidMagnets\[1\]/.test(moved[0]), 'a moved magnet is named by index');
  ok(verifyPinned({ ...good, dishFluidMagnets: null }).length === 1, 'an unreadable magnet list fails the load check');
  ok(
    verifyPinned({ ...good, dishFluidMagnets: [] }, { ...PINNED_SCENE, magnets: [] }).length === 0,
    'a no-magnet control recipe verifies against an empty dish',
  );
  ok(verifyPinned({ ...good, seed: 0xd3bc97b4 | 0 }).length === 0, 'a signed-int seed readback is the same seed');
  const bad = verifyPinned({
    ...good,
    paletteId: 'praystation',
    layoutParams: { mode: 'fibonacci', count: 264 },
    evolveMode: true,
    seedOffsets: { color: 3 },
    dishFluidMagnets: [],
  });
  ok(bad.length === 5, `every wrong field is named (${bad.length}: ${bad.join('; ')})`);
  const fpA = sceneFingerprint(good, { frame0: 'abc' });
  const fpB = sceneFingerprint({ ...good, layoutParams: { alpha: 1, count: 264, mode: 'swarm' } }, { frame0: 'abc' });
  ok(fpA === fpB, 'the fingerprint ignores key order');
  ok(sceneFingerprint(good, { frame0: 'abd' }) !== fpA, 'the fingerprint sees the frame-0 hash');
  ok(
    sceneFingerprint({
      ...good,
      layoutParams: { ...good.layoutParams, alpha: 0.5 },
    }) !== sceneFingerprint(good),
    'the fingerprint sees every layout param',
  );
  ok(
    sceneFingerprint({ ...good, dishFluidMagnets: good.dishFluidMagnets.slice(1) }) !== sceneFingerprint(good),
    'the fingerprint sees the magnets',
  );
}

console.log(`\n${n - failed}/${n} checks ok`);
if (failed) process.exit(1);
