// node src/engine/lifecycle.selfcheck.mjs
// teamLab TL3.1 (#2739, epic #2717, slice #2720) — the pure lifecycle record. Wired by TL3.2 (engine/lifecycleStage.mjs).
//
//   A  the table: phases, the spec's beat lengths, sanitising, frozen
//   B  phase transitions: a full life by each route, to the exact beat
//   C  the rules: what each input may and may not act on
//   D  carry: progress does not depend on how coarsely time was stepped
//   E  determinism: seed + recorded inputs → one record; seeds keyed by (seed, id, generation), never by order
//   F  no pop: every phase has length, progress is 0 → 1 and monotone, nothing appears or vanishes in one step
//   G  time: first advance adopts, a rewind empties, junk is ignored; runs on the loop clock's beat position
//   H  the snapshot: null when empty, round-trips, junk-proof; active() is the early-return test
//   I  pure, and reached only through engine/lifecycleStage.mjs (TL3.2): no clock or Math.random in the source
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PHASES,
  LIFECYCLE_BEATS,
  MIN_PHASE_BEATS,
  sanitizeBeats,
  lifecycleSeedFor,
  createLifecycle,
} from './lifecycle.mjs';
import { createMusicalClock } from '../gl/musicalClock.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const at = (lc, id, pos) => {
  lc.advance(pos);
  const g = lc.get(id);
  return g && `${g.phase}`;
};

// ── A ──────────────────────────────────────────────────────────────────────
ok('A: the phases and the spec lengths (grow 2, wither 8, scatter 2, rest 4, regrow 2 beats), frozen', () => {
  assert.deepEqual([...PHASES], ['grow', 'live', 'wither', 'scatter', 'rest', 'regrow']);
  assert.deepEqual({ ...LIFECYCLE_BEATS }, { grow: 2, wither: 8, scatter: 2, rest: 4, regrow: 2 });
  assert.ok(Object.isFrozen(PHASES) && Object.isFrozen(LIFECYCLE_BEATS));
  assert.ok(Object.isFrozen(createLifecycle().beats));
});
ok('A: sanitizeBeats keeps good values, floors tiny ones, drops junk to the default', () => {
  const b = sanitizeBeats({ grow: 4, rest: 0, scatter: -3, wither: NaN, regrow: 'x' });
  assert.equal(b.grow, 4);
  assert.equal(b.rest, MIN_PHASE_BEATS);
  assert.equal(b.scatter, MIN_PHASE_BEATS);
  assert.equal(b.wither, LIFECYCLE_BEATS.wither);
  assert.equal(b.regrow, LIFECYCLE_BEATS.regrow);
  assert.deepEqual({ ...sanitizeBeats(null) }, { ...LIFECYCLE_BEATS });
  assert.deepEqual({ ...sanitizeBeats(7) }, { ...LIFECYCLE_BEATS });
});

// ── B ──────────────────────────────────────────────────────────────────────
ok('B: deal → grow → live at exactly 2 beats; live waits however long', () => {
  const lc = createLifecycle({ seed: 5 });
  lc.advance(0);
  assert.equal(lc.deal('a'), true);
  assert.equal(at(lc, 'a', 0), 'grow');
  assert.equal(at(lc, 'a', 1.999), 'grow');
  assert.equal(at(lc, 'a', 2), 'live');
  assert.equal(at(lc, 'a', 500), 'live');
  assert.equal(lc.get('a').progress, 1);
});
ok('B: cut → wither (8) → rest (4) → regrow (2) → live: the slow, non-touch life, generation 0 → 1', () => {
  const lc = createLifecycle({ seed: 5 });
  lc.advance(0);
  lc.deal('a');
  lc.advance(2);
  assert.equal(lc.cut('a'), true);
  assert.equal(at(lc, 'a', 9.99), 'wither');
  assert.equal(at(lc, 'a', 10), 'rest');
  assert.equal(at(lc, 'a', 13.99), 'rest');
  assert.equal(lc.get('a').generation, 0);
  assert.equal(at(lc, 'a', 14), 'regrow');
  assert.equal(lc.get('a').generation, 1, 'regrow is a new life of the citizen');
  assert.equal(at(lc, 'a', 15.99), 'regrow');
  assert.equal(at(lc, 'a', 16), 'live');
  assert.equal(lc.get('a').generation, 1);
});
ok('B: touch → scatter (2, fast) → rest (4) → regrow (2) → live', () => {
  const lc = createLifecycle({ seed: 5 });
  lc.advance(0);
  lc.deal('a');
  lc.advance(2);
  assert.equal(lc.touch('a'), true);
  assert.equal(at(lc, 'a', 3.99), 'scatter');
  assert.equal(at(lc, 'a', 4), 'rest');
  assert.equal(at(lc, 'a', 8), 'regrow');
  assert.equal(at(lc, 'a', 10), 'live');
  assert.equal(lc.get('a').generation, 1);
});
ok('B: scatter is fast, wither is slow: the same citizen leaves 6 beats sooner by touch than by cut', () => {
  assert.ok(LIFECYCLE_BEATS.scatter < LIFECYCLE_BEATS.wither);
});
ok('B: a touch or a cut can reach a citizen still growing or regrowing, mid-phase', () => {
  const lc = createLifecycle();
  lc.advance(0);
  lc.deal('g');
  lc.advance(1);
  assert.equal(lc.touch('g'), true, 'touch mid-grow');
  assert.equal(lc.get('g').phase, 'scatter');
  assert.equal(lc.get('g').beats, 0, 'the new phase starts at 0');
  lc.deal('r');
  lc.cut('r'); // wither immediately
  lc.advance(1 + 8 + 4); // r withers, rests, and is regrowing at its beat 0
  assert.equal(lc.get('r').phase, 'regrow');
  assert.equal(lc.cut('r'), true, 'cut mid-regrow');
  assert.equal(lc.get('r').phase, 'wither');
});

// ── C ──────────────────────────────────────────────────────────────────────
ok('C: what each input may act on (a leaving citizen ignores a second cut/touch; the dealt id stands once)', () => {
  const lc = createLifecycle();
  lc.advance(0);
  assert.equal(lc.cut('nobody'), false);
  assert.equal(lc.touch('nobody'), false);
  assert.equal(lc.deal('a'), true);
  assert.equal(lc.deal('a'), false, 'a standing id is not dealt twice');
  lc.advance(2);
  lc.cut('a');
  assert.equal(lc.cut('a'), false, 'already withering');
  assert.equal(lc.touch('a'), true, 'a touch hurries a wither');
  assert.equal(lc.touch('a'), false, 'already scattering');
  assert.equal(lc.cut('a'), false, 'a scatter is not cut');
  lc.advance(4); // scatter done → rest
  assert.equal(lc.get('a').phase, 'rest');
  assert.equal(lc.touch('a'), false, 'a resting slot is empty: nothing to touch');
  assert.equal(lc.cut('a'), false);
  assert.equal(lc.deal('a'), false, 'a resting slot is not re-dealt by deal(): regrow re-deals it');
});
ok('C: ids are strings: 7 and "7" are the same citizen; null/undefined are no citizen', () => {
  const lc = createLifecycle();
  assert.equal(lc.deal(7), true);
  assert.equal(lc.deal('7'), false);
  assert.equal(lc.deal(null), false);
  assert.equal(lc.deal(undefined), false);
  assert.equal(lc.get(null), null);
  assert.deepEqual(lc.ids(), ['7']);
});
ok('C: release drops a citizen; an unknown id reads null', () => {
  const lc = createLifecycle();
  lc.deal('a');
  assert.equal(lc.release('a'), true);
  assert.equal(lc.release('a'), false);
  assert.equal(lc.get('a'), null);
  assert.equal(lc.snapshotState(), null);
});

// ── D ──────────────────────────────────────────────────────────────────────
ok('D: one 40-beat jump equals forty 1-beat steps, equals 160 quarter-beat steps (carry is exact)', () => {
  const run = (stepBeats) => {
    const lc = createLifecycle({ seed: 3 });
    lc.advance(0);
    for (const id of ['a', 'b', 'c']) lc.deal(id);
    lc.advance(2);
    lc.cut('a');
    lc.touch('b');
    for (let p = 2 + stepBeats; p <= 42 + 1e-9; p += stepBeats) lc.advance(p);
    return JSON.stringify(lc.snapshotState().cit);
  };
  const big = run(40);
  assert.equal(run(1), big);
  assert.equal(run(0.25), big);
  assert.equal(run(7), run(0.5), 'any granularity agrees (7 does not divide 40; compare at the common end)');
});

// ── E ──────────────────────────────────────────────────────────────────────
const script = (lc) => {
  lc.advance(0);
  lc.deal('a');
  lc.deal('b');
  lc.advance(3);
  lc.cut('a');
  lc.advance(5.5);
  lc.touch('b');
  lc.advance(21);
};
ok('E: the same seed and recorded inputs give the same record, twice', () => {
  const a = createLifecycle({ seed: 99 });
  const b = createLifecycle({ seed: 99 });
  script(a);
  script(b);
  assert.deepEqual(a.snapshotState(), b.snapshotState());
  assert.deepEqual(a.get('a'), b.get('a'));
  assert.deepEqual(a.get('b'), b.get('b'));
});
ok('E: the seed is a pure hash of (seed, id, generation): changes with each, never with deal order', () => {
  assert.equal(lifecycleSeedFor(1, 'a', 0), lifecycleSeedFor(1, 'a', 0));
  assert.notEqual(lifecycleSeedFor(1, 'a', 0), lifecycleSeedFor(2, 'a', 0));
  assert.notEqual(lifecycleSeedFor(1, 'a', 0), lifecycleSeedFor(1, 'b', 0));
  assert.notEqual(lifecycleSeedFor(1, 'a', 0), lifecycleSeedFor(1, 'a', 1), 'a regrown citizen draws a new life');
  const x = createLifecycle({ seed: 7 });
  const y = createLifecycle({ seed: 7 });
  x.deal('p');
  x.deal('q');
  y.deal('q');
  y.deal('p');
  assert.equal(x.get('p').seed, y.get('p').seed);
  assert.equal(x.get('q').seed, y.get('q').seed);
  const u = lifecycleSeedFor(1, 'a', 0);
  assert.ok(Number.isInteger(u) && u >= 0 && u <= 0xffffffff);
});
ok('E: keyed by citizen id, not position: ids kept, in deal order, whatever the phase', () => {
  const lc = createLifecycle();
  script(lc);
  assert.deepEqual(lc.ids(), ['a', 'b']);
});
ok('E: citizens are independent: touching one never moves another', () => {
  const lc = createLifecycle();
  lc.advance(0);
  lc.deal('a');
  lc.deal('b');
  lc.advance(2);
  const before = JSON.stringify(lc.get('b'));
  lc.touch('a');
  assert.equal(JSON.stringify(lc.get('b')), before);
});

// ── F ──────────────────────────────────────────────────────────────────────
ok('F: no pop: every timed phase has length; progress runs 0 → 1, monotone, within each phase', () => {
  for (const ph of ['grow', 'wither', 'scatter', 'rest', 'regrow']) assert.ok(LIFECYCLE_BEATS[ph] >= MIN_PHASE_BEATS);
  const lc = createLifecycle();
  lc.advance(0);
  lc.deal('a');
  assert.equal(lc.get('a').progress, 0, 'a dealt citizen starts at 0, not at full');
  let prev = 0;
  for (let p = 0.1; p < 2.0; p += 0.1) {
    lc.advance(p);
    const g = lc.get('a');
    assert.equal(g.phase, 'grow');
    assert.ok(g.progress >= prev && g.progress < 1, `grow progress rises (${g.progress})`);
    prev = g.progress;
  }
  lc.advance(2);
  assert.equal(lc.get('a').phase, 'live');
  lc.cut('a');
  assert.equal(lc.get('a').progress, 0, 'a withering citizen starts at 0 of its decay');
  prev = 0;
  for (let p = 2.25; p < 10; p += 0.25) {
    lc.advance(p);
    const g = lc.get('a');
    assert.equal(g.phase, 'wither');
    assert.ok(g.progress >= prev);
    prev = g.progress;
  }
  assert.ok(prev > 0.95, 'wither reaches (nearly) 1 before it ends');
});
ok('F: the eased progress is the law ease: 0 at 0, 1 at the end, smootherstep shape between', () => {
  const lc = createLifecycle();
  lc.advance(0);
  lc.deal('a');
  lc.advance(1); // half of grow
  assert.ok(Math.abs(lc.get('a').progress - 0.5) < 1e-9, 'smootherstep(0.5) = 0.5');
  lc.advance(1.5);
  const q = lc.get('a').progress;
  assert.ok(q > 0.5 && q < 1);
});

// ── G ──────────────────────────────────────────────────────────────────────
ok('G: the first advance only adopts the position; junk positions are ignored', () => {
  const lc = createLifecycle();
  lc.deal('a');
  lc.advance(100);
  assert.equal(lc.get('a').beats, 0, 'adopting 100 does not age the citizen 100 beats');
  lc.advance(NaN);
  lc.advance(Infinity);
  lc.advance('x');
  assert.equal(lc.get('a').beats, 0);
  lc.advance(101);
  assert.equal(lc.get('a').beats, 1);
});
ok('G: a rewind (loop restart) empties the record; nothing is mid-flight in a take that restarted', () => {
  const lc = createLifecycle();
  lc.advance(10);
  lc.deal('a');
  lc.advance(11);
  lc.advance(4);
  assert.equal(lc.get('a'), null);
  assert.equal(lc.snapshotState(), null);
  lc.deal('a');
  lc.advance(5);
  assert.equal(lc.get('a').beats, 1, 'time counts from the re-adopted position');
});
ok('G: driven by the loop clock: 2 beats at 120 BPM is exactly 1000 ms, and grow ends there', () => {
  const clock = createMusicalClock();
  const lc = createLifecycle();
  const feed = (ms) => lc.advance(clock.advance(ms, 120).pos);
  feed(0);
  lc.deal('a');
  feed(999);
  assert.equal(lc.get('a').phase, 'grow');
  feed(1000);
  assert.equal(lc.get('a').phase, 'live');
  // the tempo bends the future, never the past: at 60 BPM a beat is 1000 ms, so regrow's 2 beats are 2000 ms
  lc.cut('a');
  const slow = (ms) => lc.advance(clock.advance(ms, 60).pos);
  slow(1000 + 8000);
  assert.equal(lc.get('a').phase, 'rest', 'wither: 8 beats at 60 BPM = 8 s');
});

// ── H ──────────────────────────────────────────────────────────────────────
ok('H: snapshotState is null when empty; round-trips; restore of junk empties; active() is the idle test', () => {
  const lc = createLifecycle({ seed: 11 });
  assert.equal(lc.snapshotState(), null);
  assert.equal(lc.active(), false);
  script(lc);
  const snap = lc.snapshotState();
  assert.ok(snap && Array.isArray(snap.cit));
  assert.deepEqual(JSON.parse(JSON.stringify(snap)), snap, 'JSON-safe');
  const re = createLifecycle({ seed: 11 });
  re.restoreState(snap);
  assert.deepEqual(re.snapshotState(), snap);
  for (const j of [null, undefined, 3, 'x', {}, { cit: 'no' }, { cit: [null, [1], ['a', 'nope', 1, 0]] }]) {
    re.restoreState(j);
    assert.equal(re.snapshotState(), null, `junk ${JSON.stringify(j)} → empty`);
  }
  // a restored record carries on exactly as the original would have
  const o = createLifecycle({ seed: 11 });
  script(o);
  o.advance(30);
  const r = createLifecycle({ seed: 11 });
  r.restoreState(snap);
  r.advance(30);
  assert.deepEqual(r.snapshotState(), o.snapshotState());
});
ok('H: active() is false when every citizen is merely live (the legacy early return), true otherwise', () => {
  const lc = createLifecycle();
  lc.advance(0);
  lc.deal('a');
  assert.equal(lc.active(), true, 'growing');
  lc.advance(2);
  assert.equal(lc.active(), false, 'all live');
  assert.notEqual(lc.snapshotState(), null, 'but a live citizen is still recorded');
  lc.touch('a');
  assert.equal(lc.active(), true);
});
ok('H: a restored snapshot is clamped: a phase never starts past its own length, live carries no progress', () => {
  const lc = createLifecycle();
  lc.restoreState({
    last: 5,
    cit: [
      ['a', 'grow', 99, 0],
      ['b', 'live', 3, -2],
      ['c', 'rest', -1, 2.5],
    ],
  });
  assert.equal(lc.get('a').beats, LIFECYCLE_BEATS.grow);
  assert.equal(lc.get('b').beats, 0);
  assert.equal(lc.get('b').generation, 0);
  assert.equal(lc.get('c').beats, 0);
  assert.equal(lc.get('c').generation, 0, 'a non-integer generation is dropped');
});

// ── I ──────────────────────────────────────────────────────────────────────
ok('I: PURE, and reached only through the stage: lifecycle.mjs has no clock, Math.random or DOM', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const importers = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(m?js|jsx)$/.test(e.name) && !/\.selfcheck\.|\.page\./.test(e.name)) {
        if (/from\s+['"][^'"]*\/lifecycle\.mjs['"]/.test(readFileSync(p, 'utf8'))) importers.push(relative(root, p));
      }
    }
  };
  walk(root);
  // TL3.2 (#2740) wired it: the one importer is the stage side (engine/lifecycleStage.mjs), which the resolver calls.
  assert.deepEqual(importers, ['engine/lifecycleStage.mjs'], `unexpected importers: ${importers.join(', ')}`);
  const src = readFileSync(join(root, 'engine/lifecycle.mjs'), 'utf8');
  const code = src.replace(/\/\/.*$/gm, '');
  for (const bad of [
    'Date.now',
    'performance.now',
    'Math.random',
    'setTimeout',
    'requestAnimationFrame',
    'document.',
    'window.',
    'import.meta',
  ]) {
    assert.ok(!code.includes(bad), `lifecycle.mjs must not use ${bad}`);
  }
});

console.log(`lifecycle selfcheck: ${n} passed`);
