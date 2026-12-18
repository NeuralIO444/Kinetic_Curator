// node src/engine/obstacle.selfcheck.mjs
// teamLab TL6.1 (#2752, epic #2717, slice #2723) — the performer as a rock in the stream: the pure force.
//
//   A  d = 0 is today's attractor, bit for bit: the reference is particles.js's own attractor block, compiled from the source
//   B  the rock deflects what approaches: it keeps its speed, loses what points at the rock, goes round on the side it was passing
//   C  the wake: downstream only, a seeded side that alternates
//   D  the dial: lerp(attract, part, d); falloff over RADIUS; by inverse mass; still water adds nothing
//   E  bodies carried past it part on both sides, and all of them get past
//   F  pure, deterministic, imported by the swarm, its GPU gate and the dish alone
//
// WHAT MOVED IN TL6.2 (#2753), AND WHY. TL6.1 pinned a rock that turned the stream tangent on the way in AND on the way out, with
// the wind as the stream. Matt ruled (2026-12-16) that the stream is the body's own velocity, so the rock parts a swarm that flocks
// with no wind. On that stream the way-out half holds bodies at the pointer: hype cruise averaged 1.93 bodies within 50 units, against
// 1.30 with no pointer and 1.12 turning only what approaches. He approved approach only. So:
//   B1  the way-out half now pins that leaving motion is untouched (it pinned that it turned)
//   E1  no longer asks the stream to close again behind: that was the way-out turn at work. The stream is the body's velocity
//   A1  finds the engine's block by its new first line, the `!rock.on` guard; the block itself is as it was
//   F2  names the importers (it pinned that there were none)
// The wired swarm is pinned in particles.obstacle.selfcheck.mjs.
// TL6.3 (#2748) moved F2 again: the dish deals the same deflection as a hand current, so its hand, world and shell import it too
// (pinned in cultureRock.selfcheck.mjs).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ATTRACTOR_GAIN } from './particles.js';
import {
  ATTRACTOR_DRIFT_SPEED,
  CURRENT_SPEED,
  NO_CURRENTS,
  advectAxis,
  attractorDriftSign,
  dishCurrentsFor,
} from './dishCurrents.mjs';
import {
  NO_OBSTACLE,
  OBSTACLE_COUPLING,
  OBSTACLE_MAX_SHARE,
  OBSTACLE_RADIUS,
  SHED_STEPS,
  WAKE_CURL,
  clampObstacle,
  deflectStream,
  obstacleFor,
  pointerForce,
} from './obstacle.mjs';

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} vs ${b}`);
console.log('obstacle.selfcheck');

/** A seeded stream of numbers for the fuzz. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── A ──
// The engine's own block, run as written, with the rock off. If particles.js changes its attractor this stops matching, by name.
const engineAttractor = (() => {
  const src = readFileSync(new URL('./particles.js', import.meta.url), 'utf8');
  const from = src.indexOf(
    '      if (\n        !rock.on &&\n        attractor &&\n        Number.isFinite(attractor.x)',
  );
  assert.ok(from > 0, 'particles.js still holds the attractor block');
  assert.equal(
    src.indexOf('        attractor &&\n        Number.isFinite(attractor.x)', from + 60),
    -1,
    'one attractor block',
  );
  const block = src.slice(from, src.indexOf('\n      }\n', from) + 9);
  assert.ok(block.includes('fax += ((dx / d) * forceMag) / m;') && block.includes('advectAxis((dy / d) * drift'));
  const names = 'attractor gravityWells attractMul seekMul attractorCurrents pxi pyi VX VY i m fax fay'.split(' ');
  const deps = { rock: NO_OBSTACLE, ATTRACTOR_DRIFT_SPEED, attractorDriftSign, advectAxis, ATTRACTOR_GAIN };
  const fn = new Function(...Object.keys(deps), ...names, `${block}\nreturn [fax, fay];`);
  return (o) => fn(...Object.values(deps), ...names.map((n) => o[n]));
})();
/** The well as a caller builds it from the same knobs the engine reads. */
const wellOf = ({ attractor, gravityWells, attractMul, seekMul, attractorCurrents }) =>
  attractor && {
    x: attractor.x,
    y: attractor.y,
    pulls: gravityWells > 0 && attractMul > 0,
    strength: gravityWells * attractMul * ATTRACTOR_GAIN * seekMul,
    drift: ATTRACTOR_DRIFT_SPEED * attractorDriftSign(seekMul),
    currents: attractorCurrents,
  };

/** A current that throws when anything reads it: at 0 the call must return before the rock's arithmetic, not lerp by 0. */
const UNREAD = {
  valueOf() {
    throw new Error('the current was read with the dial at 0');
  },
};

ok('A1 d = 0 is bit-identical to the engine’s attractor over 200,000 bodies, legacy and in the dish', () => {
  const r = rng(2752);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const out = { x: 0, y: 0 };
  const seen = { pulled: 0, dish: 0, flee: 0, none: 0 };
  for (let n = 0; n < 200000; n++) {
    const gravityWells = pick([0, 1, r() * 3]);
    const attractMul = pick([0, 1, r() * 2]);
    const seekMul = pick([1, 1.6, -1.6, 0, r() * 4 - 2]);
    const c = {
      attractor: pick([null, { x: r() * 1000, y: r() * 700 }, { x: r() * 1000, y: r() * 700 }, { x: NaN, y: 3 }]),
      gravityWells,
      attractMul,
      seekMul,
      attractorCurrents: r() < 0.5 ? NO_CURRENTS : dishCurrentsFor(gravityWells * attractMul * Math.abs(seekMul)),
      pxi: r() * 1000,
      pyi: r() * 700,
      VX: [r() * 16 - 8],
      VY: [r() * 16 - 8],
      i: 0,
      m: 0.2 + r() * 4,
      fax: pick([0, -0, r() - 0.5]),
      fay: pick([0, -0, r() - 0.5]),
    };
    if (c.attractor && r() < 0.15) {
      // standing on the well, inside the 5 px dead zone, or level with it (a -0 / +0 axis)
      c.pxi = c.attractor.x + pick([0, 3, -4, 5, 5.0001]);
      c.pyi = c.attractor.y;
    }
    const want = engineAttractor(c);
    const rock = obstacleFor({ dial: pick([0, -1, NaN, undefined, null, 'x']), seed: n, step: n });
    const got = [c.fax, c.fay];
    const hit = pointerForce(rock, wellOf(c), c.pxi, c.pyi, c.VX[0], c.VY[0], c.m, UNREAD, UNREAD, out);
    if (hit) {
      got[0] += out.x;
      got[1] += out.y;
    }
    assert.ok(Object.is(got[0], want[0]) && Object.is(got[1], want[1]), `case ${n}: ${got} vs ${want}`);
    if (!hit) seen.none += 1;
    else {
      seen.pulled += 1;
      if (c.attractorCurrents.on) seen.dish += 1;
      if (seekMul < 0) seen.flee += 1;
    }
  }
  for (const [k, v] of Object.entries(seen)) assert.ok(v > 5000, `${k} covered (${v})`);
});
ok('A2 a dial at 0 resolves to one frozen rock that is off', () => {
  for (const dial of [0, -0, -2, NaN, undefined, null, 'x', Infinity]) assert.equal(obstacleFor({ dial }), NO_OBSTACLE);
  assert.equal(obstacleFor(), NO_OBSTACLE);
  assert.ok(Object.isFrozen(NO_OBSTACLE));
  assert.equal(clampObstacle(0.4), 0.4);
  assert.equal(clampObstacle(7), 1);
});

// ── B ──
const calm = { ...obstacleFor({ dial: 1, radius: 100, seed: 1 }), swell: 0 }; // a rock between two sheds: no wake curl
const at = (rock, rx, ry, ux, uy) => {
  const out = { x: 0, y: 0 };
  const fall = deflectStream(rock, rx, ry, ux, uy, out);
  return { ...out, fall };
};
ok('B1 what approaches keeps its speed and turns by the falloff; what leaves is untouched', () => {
  const r = rng(7);
  const seen = { in: 0, out: 0 };
  for (let n = 0; n < 5000; n++) {
    const [rx, ry, ux, uy] = [r() * 400 - 200, r() * 400 - 200, r() * 4 - 2, r() * 4 - 2];
    const w = at(calm, rx, ry, ux, uy);
    const d = Math.hypot(rx, ry);
    const un = (ux * rx + uy * ry) / d;
    near(Math.hypot(w.x, w.y), Math.hypot(ux, uy), 1e-9, 'speed');
    if (un < 0) {
      near((w.x * rx + w.y * ry) / d, un * (1 - w.fall), 1e-9, 'what is left toward the rock');
      seen.in += 1;
    } else {
      near(w.x, ux, 1e-9, 'leaving, x');
      near(w.y, uy, 1e-9, 'leaving, y');
      seen.out += 1;
    }
  }
  assert.ok(seen.in > 1000 && seen.out > 1000);
});
ok('B2 it goes round on the side it was passing; dead ahead the seeded side decides', () => {
  assert.ok(at(calm, -40, 10, 1, 0).y > 0, 'below the axis goes below');
  assert.ok(at(calm, -40, -10, 1, 0).y < 0, 'above the axis goes above');
  const sides = new Set();
  for (let seed = 0; seed < 32; seed++) {
    const rock = obstacleFor({ dial: 1, radius: 100, seed });
    const w = at(rock, -40, 0, 1, 0);
    assert.equal(Math.sign(w.y), -rock.side, 'the seeded side');
    sides.add(rock.side);
  }
  assert.equal(sides.size, 2, 'both sides turn up over seeds');
});
ok('B3 beside the rock the stream is already tangent and passes untouched; the centre is finite', () => {
  const w = at(calm, 0, 50, 1, 0);
  near(w.x, 1, 1e-12, 'x');
  near(w.y, 0, 1e-12, 'y');
  const c = at(calm, 0, 0, 1, 0);
  near(Math.hypot(c.x, c.y), 1, 1e-12, 'centre speed');
  near(c.x, 0, 1e-12, 'on the centre the stream turns fully sideways');
});
ok('B4 it deflects, it does not push: a body already going round at the stream’s speed feels nothing', () => {
  const out = { x: 0, y: 0 };
  const w = at(calm, -40, 10, 1.2, 0);
  assert.equal(pointerForce(calm, { x: 500, y: 350, pulls: false }, 460, 360, w.x, w.y, 1, 1.2, 0, out), true);
  near(out.x, 0, 1e-15, 'x');
  near(out.y, 0, 1e-15, 'y');
});

// ── C ──
ok('C1 the wake curl is downstream only', () => {
  const full = { ...calm, swell: 1 };
  for (const [rx, ry] of [
    [-60, 20],
    [-30, -50],
    [0, 70],
  ])
    assert.deepEqual(at(full, rx, ry, 1, 0), at(calm, rx, ry, 1, 0), `upstream (${rx}, ${ry})`);
  const behind = at(full, 60, 20, 1, 0);
  assert.notDeepEqual(behind, at(calm, 60, 20, 1, 0), 'behind it curls');
  assert.ok(Math.hypot(behind.x, behind.y) <= 1 + WAKE_CURL, 'by at most WAKE_CURL of the stream');
});
ok('C2 the side alternates every SHED_STEPS from a seeded parity, and the curl is 0 at each change', () => {
  for (const seed of [0, 1, 2, 3, 99]) {
    const first = obstacleFor({ dial: 1, seed, step: 0 }).side;
    for (let s = 0; s < SHED_STEPS * 6; s++) {
      const rock = obstacleFor({ dial: 1, seed, step: s });
      assert.equal(rock.side, Math.floor(s / SHED_STEPS) % 2 === 0 ? first : -first, `seed ${seed} step ${s}`);
      assert.ok(rock.swell >= 0 && rock.swell <= 1);
      if (s % SHED_STEPS === 0) assert.equal(rock.swell, 0, 'no jump when it changes side');
    }
  }
  assert.equal(obstacleFor({ dial: 1, step: SHED_STEPS / 2 }).swell, 1, 'fullest mid-turn');
});

// ── D ──
const WELL = {
  x: 500,
  y: 350,
  pulls: true,
  strength: ATTRACTOR_GAIN,
  drift: ATTRACTOR_DRIFT_SPEED,
  currents: NO_CURRENTS,
};
const forceAt = (
  dial,
  { x = 440, y = 340, vx = 0.3, vy = -0.2, m = 1, ux = 1, uy = 0.1, well = WELL, radius = 120 } = {},
) => {
  const out = { x: 0, y: 0 };
  const hit = pointerForce(obstacleFor({ dial, radius, seed: 4, step: 30 }), well, x, y, vx, vy, m, ux, uy, out);
  return hit ? out : null;
};
ok('D1 force = lerp(attract, part, d): attract alone at 0, the rock alone at 1', () => {
  const attract = forceAt(0);
  const part = forceAt(1);
  assert.deepEqual(part, forceAt(1, { well: { ...WELL, pulls: false } }), 'at 1 the pull is gone');
  for (const d of [0.1, 0.25, 0.5, 0.9]) {
    const f = forceAt(d);
    near(f.x, attract.x * (1 - d) + part.x * d, 1e-12, `x at ${d}`);
    near(f.y, attract.y * (1 - d) + part.y * d, 1e-12, `y at ${d}`);
  }
});
ok('D2 part is advectAxis toward the deflected stream, falling off as a gaussian over RADIUS, by inverse mass', () => {
  const rock = obstacleFor({ dial: 1, radius: 120, seed: 4, step: 30 });
  const w = at(rock, -60, -10, 1, 0.1);
  near(w.fall, Math.exp(-(60 * 60 + 10 * 10) / (120 * 120)), 1e-12, 'falloff');
  const k = OBSTACLE_COUPLING * w.fall * (Math.hypot(1, 0.1) / CURRENT_SPEED);
  near(forceAt(1).x, advectAxis(w.x, 0.3, k, 1), 1e-12, 'x');
  near(forceAt(1).y, advectAxis(w.y, -0.2, k, 1), 1e-12, 'y');
  near(forceAt(1, { m: 3 }).x * 3, forceAt(1).x, 1e-12, 'three times the mass, a third of the response');
  const far = forceAt(1, { x: 500 - 6 * 120 });
  assert.ok(Math.hypot(far.x, far.y) < 1e-12, 'six radii out it is gone');
  const reach = (radius) => Math.hypot(...Object.values(forceAt(1, { x: 350, y: 350, vx: 0, vy: 0, radius })));
  assert.ok(reach(240) > reach(120) && reach(120) > reach(60), 'a wider RADIUS reaches further');
});
ok('D2b no body closes more than OBSTACLE_MAX_SHARE of the gap in one step, however light', () => {
  assert.equal(OBSTACLE_COUPLING, 0.6);
  assert.equal(OBSTACLE_MAX_SHARE, 0.5);
  const rock = obstacleFor({ dial: 1, seed: 4 }); // step 0: no wake
  for (const m of [0.05, 0.4, 1, 1.2, 3]) {
    const out = { x: 0, y: 0 };
    // dead on the rock's edge of centre, at full speed, so the falloff is all but 1
    const w = at(rock, -1, 0.1, 4, 0);
    pointerForce(rock, { ...WELL, pulls: false }, 499, 350.1, 4, 0, m, 4, 0, out);
    const share = out.x / (w.x - 4);
    near(share, Math.min((0.6 * w.fall) / m, 0.5), 1e-9, `mass ${m}`);
  }
});
ok('D3 still water adds nothing: no brake, only what is left of the pull', () => {
  assert.equal(forceAt(1, { ux: 0, uy: 0, well: { ...WELL, pulls: false } }), null, 'nothing to add, says so');
  const half = forceAt(0.5, { ux: 0, uy: 0 });
  near(half.x, forceAt(0).x * 0.5, 1e-15, 'half the pull');
  const slow = forceAt(1, { ux: 1e-6, uy: 0 });
  assert.ok(Math.hypot(slow.x, slow.y) < 1e-6, 'and it fades in with the current');
});
ok('D4 no pointer, no rock; junk never reaches a body', () => {
  assert.equal(forceAt(1, { well: null }), null);
  assert.equal(forceAt(1, { well: { ...WELL, x: NaN } }), null);
  assert.equal(forceAt(1, { ux: NaN, well: { ...WELL, pulls: false } }), null);
  for (const radius of [0, -5, NaN, undefined, null, 'wide'])
    assert.equal(obstacleFor({ dial: 1, radius }).radius, OBSTACLE_RADIUS, String(radius));
  for (const step of [NaN, -3, undefined, Infinity]) assert.equal(obstacleFor({ dial: 1, step }).swell, 0);
  const on = forceAt(1, { x: 500, y: 350 });
  assert.ok(Number.isFinite(on.x) && Number.isFinite(on.y), 'a body on the pointer itself');
});

// ── E ──
/** Bodies carried left to right by a dish wind past a pointer at (500, 350); `force(x, y, vx, vy, step)` is the pointer's. */
function tracers(force) {
  const runs = [];
  for (let y0 = -80; y0 <= 80; y0 += 8) {
    let [x, y, vx, vy, closest, abreast] = [100, 350 + y0, 0.6, 0, Infinity, null];
    for (let s = 0; s < 2500 && x < 900; s++) {
      const f = force(x, y, vx, vy, s);
      vx = (vx + advectAxis(CURRENT_SPEED, vx, 0.02, 1) + f.x) * 0.98;
      vy = (vy + advectAxis(0, vy, 0.02, 1) + f.y) * 0.98;
      x += vx;
      y += vy;
      closest = Math.min(closest, Math.hypot(x - 500, y - 350));
      if (abreast === null && x >= 500) abreast = y - 350;
    }
    runs.push({ y0, closest, abreast, through: x >= 900 });
  }
  return runs;
}
const rockStream = (dial, seed = 5) =>
  tracers((x, y, vx, vy, step) => {
    const out = { x: 0, y: 0 };
    const rock = obstacleFor({ dial, seed, step });
    return pointerForce(rock, { x: 500, y: 350, pulls: false }, x, y, vx, vy, 1, vx, vy, out) ? out : { x: 0, y: 0 };
  });
ok('E1 a stream parts round the rock on both sides and every body gets past', () => {
  const open = rockStream(0);
  assert.ok(
    open.some((t) => t.closest < 1),
    'with no rock the middle runs straight through the pointer',
  );
  const runs = rockStream(1);
  assert.ok(
    runs.every((t) => t.through),
    'nothing is stopped or thrown back',
  );
  assert.ok(Math.min(...runs.map((t) => t.closest)) > 50, 'and nothing crosses the middle');
  assert.ok(runs.some((t) => t.abreast > 0) && runs.some((t) => t.abreast < 0), 'both sides');
  for (const t of runs) {
    if (t.y0 !== 0) assert.equal(Math.sign(t.abreast), Math.sign(t.y0), `y0 ${t.y0}: round its own side`);
    assert.ok(Math.abs(t.abreast) > Math.abs(t.y0) + 10, `y0 ${t.y0}: moved aside`);
  }
});
ok('E2 halfway up the dial it already parts, less', () => {
  const mid = Math.min(...rockStream(0.5).map((t) => t.closest));
  assert.ok(mid > 30 && mid < Math.min(...rockStream(1).map((t) => t.closest)), String(mid));
});

// ── F ──
ok('F1 deterministic: the same bodies, seed and steps give the same stream', () => {
  assert.deepEqual(rockStream(1, 9), rockStream(1, 9));
});
ok(
  'F2 pure: it imports the currents law alone, reads no clock or dice; the swarm, its GPU gate and the dish are the only importers',
  () => {
    const src = readFileSync(new URL('./obstacle.mjs', import.meta.url), 'utf8');
    assert.deepEqual(
      [...src.matchAll(/^import .* from '(.*)';$/gm)].map((m) => m[1]),
      ['./dishCurrents.mjs'],
    );
    assert.ok(!/Math\.random|Date\.now|performance\.now/.test(src));
    const root = new URL('../', import.meta.url);
    const users = readdirSync(root, { recursive: true })
      .map(String)
      .filter((f) => /\.(mjs|js|jsx)$/.test(f) && !f.endsWith('.selfcheck.mjs'))
      .filter((f) => /from '[^']*\/obstacle\.mjs'/.test(readFileSync(new URL(f.replaceAll('\\', '/'), root), 'utf8')));
    assert.deepEqual(users.map((f) => f.replaceAll('\\', '/')).sort(), [
      'engine/cultureHand.mjs',
      'engine/cultureWorld.mjs',
      'engine/particles.js',
      'engine/stillness.mjs', // TL8.1 (#2755): the wither reach is the rock's RADIUS default, nothing else
      'gl/gpuSwarmHost.mjs',
      'hooks/useCultureWorld.js',
    ]);
  },
);

console.log(`obstacle.selfcheck: ${passed} checks passed`);
