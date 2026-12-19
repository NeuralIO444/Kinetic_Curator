// node src/engine/trailStage.selfcheck.mjs
// teamLab TL4.2 (#2743) — the stage that folds the resolver's items into the kc-trail/1 record (pure).
//   A  only MOVERS leave a line (a standing mark never takes a citizen slot); a line follows its citizen, then dissolves alone
//   B  the TRAILS dial scales the linger only; 0 is an early return (nothing stepped, null snapshot, no lines)
//   C  the governor's shed holds nothing; releasing it lets the line draw again
//   D  lines read head-first with the taper and the dissolve and carry the citizen's colour, width and alpha
//   E  deterministic; a mid-line snapshot restores to the same lines; a rewind of the loop clock resets
import assert from 'node:assert';
import { createTrailStage, TRAIL_ALPHA, TRAIL_MIN_WIDTH } from './trailStage.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const BEAT = 500;
const item = (key, x, y, extra = {}) => ({ key, x, y, scale: 0.5, alpha: 80, color: '#ff0000', ...extra });
const frame = (st, beats, layers, opts = {}) => {
  st.begin({ loopMs: beats * BEAT, beatMs: BEAT, amount: 1, ...opts });
  for (const [id, items] of Object.entries(layers)) st.observe(id, items);
  st.end();
};
const run = (st, frames, mk, layer = 'L', opts = {}) => {
  for (let f = 0; f <= frames; f++) frame(st, f * 0.05, { [layer]: mk(f) }, opts);
};

ok('A: a standing mark leaves nothing and takes no slot; a mover leaves a line that follows it', () => {
  const st = createTrailStage();
  run(st, 60, (f) => [item('still', 500, 500), item('mover', f * 8, 100)]);
  assert.equal(st.record.has('L|still'), false);
  assert.equal(st.record.has('L|mover'), true);
  const lines = st.lines('L');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].key, 'mover');
  assert.equal(lines[0].pts[0].x, 60 * 8, 'the head is the citizen exactly');
});

ok('A: the line outlives its citizen and dissolves on its own (no observe needed)', () => {
  const st = createTrailStage();
  run(st, 40, (f) => [item('m', f * 8, 100)]);
  const a0 = st.lines('L')[0].pts[0].alpha;
  frame(st, 2 + 2, { L: [] }); // the citizen is gone
  const l = st.lines('L');
  assert.equal(l.length, 1);
  assert.ok(l[0].pts[0].alpha < a0, 'dissolving');
  assert.equal(l[0].color, '#ff0000', 'drawn in its last colour');
  frame(st, 2 + 5, { L: [] });
  assert.equal(st.lines('L').length, 0, 'gone after the linger');
  assert.equal(st.size, 0);
});

ok('A: keyless items are not citizens; two layers keep separate lines', () => {
  const st = createTrailStage();
  run(st, 30, (f) => [{ x: f * 8, y: 5 }, item('a', f * 8, 50)]);
  assert.equal(st.record.ids().length, 1);
  const s2 = createTrailStage();
  for (let f = 0; f <= 30; f++) frame(s2, f * 0.05, { A: [item('k', f * 8, 0)], B: [item('k', f * 9, 40)] });
  assert.equal(s2.lines('A').length, 1);
  assert.equal(s2.lines('B').length, 1);
  assert.notEqual(s2.lines('A')[0].pts[0].x, s2.lines('B')[0].pts[0].x);
});

ok('B: the dial scales the linger only; 0 is an early return', () => {
  const lingerAt = (d) => {
    const st = createTrailStage();
    run(st, 20, (f) => [item('m', f * 8, 0)], 'L', { amount: d });
    return st.record.lingerBeats;
  };
  assert.equal(lingerAt(1), 4);
  assert.equal(lingerAt(0.5), 2);
  assert.ok(lingerAt(0.01) >= 0.25, 'never below the record floor');
  const off = createTrailStage();
  run(off, 40, (f) => [item('m', f * 8, 0)], 'L', { amount: 0 });
  assert.equal(off.size, 0);
  assert.equal(off.active(), false);
  assert.equal(off.snapshotState(), null);
  assert.deepEqual(off.lines('L'), []);
});

ok('C: the shed rung holds nothing; releasing it lets lines draw again', () => {
  const st = createTrailStage();
  run(st, 40, (f) => [item('m', f * 8, 0)], 'L', { shed: true });
  assert.equal(st.size, 0);
  assert.deepEqual(st.lines('L'), []);
  for (let f = 41; f <= 80; f++) frame(st, f * 0.05, { L: [item('m', f * 8, 0)] });
  assert.ok(st.lines('L').length === 1 && st.size > 0);
});

ok("D: head-first, tapered, dissolving, carrying the citizen's colour / alpha / width", () => {
  const st = createTrailStage();
  run(st, 80, (f) => [item('m', f * 8, 0, { color: '#00ff88', alpha: 50, scale: 1 })]);
  const [line] = st.lines('L');
  assert.equal(line.color, '#00ff88');
  const p = line.pts;
  assert.ok(p.length > 10);
  assert.ok(
    Math.abs(p[0].alpha - 1 * 0.5 * TRAIL_ALPHA) < 1e-9,
    'head alpha = dissolve 1 × citizen alpha × TRAIL_ALPHA',
  );
  for (let i = 1; i < p.length; i++) {
    assert.ok(p[i].width <= p[i - 1].width, 'widest at the head');
    assert.ok(p[i].alpha <= p[i - 1].alpha, 'the older the fainter');
  }
  assert.ok(p[p.length - 1].width >= TRAIL_MIN_WIDTH * 0.1 - 1e-9);
  assert.ok(p[0].width >= TRAIL_MIN_WIDTH, 'a hairline never goes below the minimum at the head');
});

ok('E: deterministic; a mid-line snapshot restores to the same lines; a rewind resets', () => {
  const mk = (f) => [item('a', f * 7, Math.sin(f / 8) * 30), item('b', 300 - f * 5, f * 3)];
  const go = (st, a, b) => {
    for (let f = a; f <= b; f++) frame(st, f * 0.05, { L: mk(f) });
  };
  const x = createTrailStage();
  go(x, 0, 100);
  const y = createTrailStage();
  go(y, 0, 100);
  assert.equal(JSON.stringify(x.lines('L')), JSON.stringify(y.lines('L')));
  const first = createTrailStage();
  go(first, 0, 60);
  const snap = JSON.parse(JSON.stringify(first.snapshotState()));
  const second = createTrailStage();
  second.restoreState(snap);
  go(second, 61, 100);
  assert.equal(JSON.stringify(second.lines('L')), JSON.stringify(x.lines('L')));
  frame(x, 0.5, { L: mk(1) });
  assert.equal(x.size > 0 ? x.record.ids().length : 0, 0, 'rewound: history gone (the new frame has not moved yet)');
  const empty = createTrailStage();
  for (const j of [null, 3, 'x', { rec: 4 }, { meta: 5 }]) {
    empty.restoreState(j);
    assert.equal(empty.size, 0);
  }
});

ok('A: a creature leaves ONE line (its body); its rig/halo parts and shared-key pieces are not citizens', () => {
  const st = createTrailStage();
  run(st, 40, (f) => [
    item('creature:0:body', f * 8, 0),
    item('creature:0:rig:wing', f * 8, 10),
    item('creature:0:halo:ground', f * 8, 20),
    item('construct', f * 8, 30),
    item('construct', f * 8 + 5, 40),
  ]);
  assert.deepEqual(st.record.ids(), ['L|creature:0:body']);
});

ok('A: a SLOW mover (a tenth of a pixel a frame) still enters the record; a mark that never moves does not', () => {
  const st = createTrailStage();
  for (let f = 0; f <= 400; f++) frame(st, f * 0.02, { L: [item('slow', 100 + f * 0.1, 50), item('stand', 5, 5)] });
  assert.equal(st.record.has('L|slow'), true);
  assert.equal(st.record.has('L|stand'), false);
});

ok(
  "TL4.3: an item's `sig` is stamped on its ring and rides on its line; items without one publish lines exactly as before",
  () => {
    const st = createTrailStage();
    run(st, 40, (f) => [item('s', f * 8, 0, { sig: 12345 }), item('n', f * 8, 40)]);
    const lines = st.lines('L');
    assert.equal(lines.find((l) => l.key === 's').sig, 12345);
    assert.ok(!('sig' in lines.find((l) => l.key === 'n')), 'no signature: the line has no sig key');
  },
);

console.log(`trailStage selfcheck: ${n} passed`);
