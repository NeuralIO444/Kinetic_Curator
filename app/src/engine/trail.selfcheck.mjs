// node src/engine/trail.selfcheck.mjs
// teamLab TL4.1 (#2742, epic #2717, slice #2721) — the pure `kc-trail/1` record.
//   A  the cap holds: per-citizen ring, citizens tracked, the total budget (and the governor's shedTo)
//   B  dissolve reaches zero: exactly 0 at the linger, monotone, exponential by default; nothing outlives the linger
//   C  same inputs → same buffer (and a snapshot restores to the same continuation); no randomness in the source
//   D  taper: widest at the head by default; the alternatives; the tail floor
//   E  sample spacing is frame-rate independent; a jump starts a new stroke; a long step is filled at the spacing
//   F  off (amount 0) is inert: nothing recorded, snapshot null; a rewind empties; hostile input is safe
//   G  stills: no trail = an empty record; rehearsing K steps equals stepping them; both stay possible
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  TRAIL_RECORD,
  TRAIL_DEFAULTS,
  BREAK_SPACINGS,
  MAX_FILL,
  createTrailRecord,
  dissolveAlpha,
  taperWidth,
  rehearseTrails,
  sanitizeTrailParams,
} from './trail.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
/** A citizen walking +x at `v` px per frame, one frame per `dBeat`. */
const walk = (rec, id, frames, v, dBeat = 0.05, y = 0, beat0 = 0, x0 = 0) => {
  for (let f = 0; f <= frames; f++) {
    rec.advance(beat0 + f * dBeat);
    rec.step(id, x0 + f * v, y);
  }
};

/** Several citizens walking together (one clock): ids with their own y and start beat offset (a citizen joins late). */
const walkMany = (rec, ids, frames, v, dBeat = 0.05, joinEvery = 0) => {
  for (let f = 0; f <= frames; f++) {
    rec.advance(f * dBeat);
    ids.forEach((id, i) => {
      if (f >= i * joinEvery) rec.step(id, (f - i * joinEvery) * v, i * 50);
    });
  }
};

ok('names the record kc-trail/1 and defaults are modest and valid', () => {
  assert.equal(TRAIL_RECORD, 'kc-trail/1');
  assert.equal(TRAIL_DEFAULTS.dissolve, 'exponential');
  assert.equal(TRAIL_DEFAULTS.taper, 'head');
  const s = sanitizeTrailParams({
    spacing: -3,
    lingerBeats: NaN,
    dissolve: 'x',
    taper: 'y',
    maxPoints: 1e9,
    maxCitizens: 0,
  });
  assert.equal(s.spacing, TRAIL_DEFAULTS.spacing);
  assert.equal(s.lingerBeats, TRAIL_DEFAULTS.lingerBeats);
  assert.equal(s.dissolve, 'exponential');
  assert.equal(s.taper, 'head');
  assert.ok(s.maxPoints <= 256 && s.maxCitizens >= 1);
});

ok('A: the per-citizen ring holds at maxPoints however far it walks (the oldest is overwritten)', () => {
  const rec = createTrailRecord({ params: { maxPoints: 20, lingerBeats: 1000 } });
  walk(rec, 'a', 400, 12);
  assert.equal(rec.size(), 20);
  const line = rec.read('a');
  assert.equal(line.length, 20);
  assert.ok(line[0].x > line[19].x, 'head first: the newest is furthest along');
  assert.equal(line[0].x, 400 * 12, 'the head is the citizen exactly');
});

ok('A: at most maxCitizens are tracked — a newcomer past the cap is ignored, first come', () => {
  const rec = createTrailRecord({ params: { maxCitizens: 5, maxPoints: 8, lingerBeats: 1000 } });
  walkMany(
    rec,
    Array.from({ length: 12 }, (_, i) => `c${i}`),
    30,
    12,
  );
  assert.equal(rec.ids().length, 5);
  assert.deepEqual(rec.ids(), ['c0', 'c1', 'c2', 'c3', 'c4']);
  assert.ok(rec.size() <= 5 * 8, 'citizens × points');
});

ok('A: the total budget holds, and the governor rung sheds the OLDEST first (ties by id)', () => {
  const rec = createTrailRecord({ params: { maxCitizens: 8, maxPoints: 30, lingerBeats: 1000 } });
  walkMany(rec, ['c0', 'c1', 'c2', 'c3'], 80, 12, 0.05, 15); // c0 starts first, c3 last: c0's samples are the oldest
  const before = rec.size();
  rec.shedTo(60);
  assert.ok(rec.size() <= 60 && rec.size() < before);
  const ageOf = (id) => rec.read(id).length;
  assert.ok(ageOf('c3') >= ageOf('c0'), 'the older citizen lost more');
  rec.shedTo(0);
  assert.equal(rec.size(), 0);
  assert.equal(rec.active(), false);
  walk(rec, 'z', 50, 12, 0.05, 0, 5);
  assert.equal(rec.size(), 0, 'a budget of 0 holds against new samples too');
  rec.shedTo(1e9);
  walk(rec, 'z', 50, 12, 0.05, 0, 9);
  assert.ok(rec.size() > 0 && rec.size() <= 30 * 8);
});

ok(
  'B: the dissolve is 1 at birth, EXACTLY 0 at the linger, strictly decreasing, and exponential sits under linear',
  () => {
    for (const curve of ['exponential', 'linear']) {
      assert.equal(dissolveAlpha(curve, 0), 1);
      assert.equal(dissolveAlpha(curve, 1), 0, `${curve} reaches zero`);
      assert.equal(dissolveAlpha(curve, 7), 0);
      let prev = 1;
      for (let u = 0.05; u < 1; u += 0.05) {
        const a = dissolveAlpha(curve, u);
        assert.ok(a < prev && a > 0, `${curve} falls monotonically (u=${u.toFixed(2)})`);
        prev = a;
      }
    }
    assert.ok(
      dissolveAlpha('exponential', 0.5) < dissolveAlpha('linear', 0.5),
      'the exponential tail: quick then long',
    );
    assert.equal(dissolveAlpha('nonsense', 0.5), dissolveAlpha('exponential', 0.5), 'unknown = the default');
  },
);

ok('B: a trail lingers then is gone — every sample is removed once older than lingerBeats', () => {
  const rec = createTrailRecord({ params: { lingerBeats: 4 } });
  walk(rec, 'a', 40, 12, 0.05); // ends at beat 2
  assert.ok(rec.read('a').length > 5);
  rec.advance(2 + 3.9);
  assert.ok(rec.read('a').length >= 1, 'still dissolving');
  assert.ok(rec.read('a').every((p) => p.alpha > 0 && p.alpha < 1));
  rec.advance(2 + 4.01);
  assert.equal(rec.read('a').length, 0);
  assert.equal(rec.size(), 0);
  assert.equal(rec.active(), false);
  assert.equal(rec.snapshotState(), null, 'a dissolved record is an empty snapshot');
});

ok('B: a citizen that stopped (or left) is not forgotten at once: its line dissolves on its own', () => {
  const rec = createTrailRecord({});
  walk(rec, 'a', 30, 12, 0.05);
  const a0 = rec.read('a')[0].alpha;
  rec.advance(1.5 + 1);
  assert.ok(rec.read('a')[0].alpha < a0);
});

ok('C: same inputs → same buffer, byte for byte, and a restored snapshot continues identically', () => {
  const run = (upTo) => {
    const rec = createTrailRecord({ params: { maxPoints: 24 } });
    for (let f = 0; f <= upTo; f++) {
      rec.advance(f * 0.05);
      rec.step('a', f * 7, Math.sin(f / 9) * 40);
      rec.step('b', 300 - f * 5, f * 3);
    }
    return rec;
  };
  assert.equal(JSON.stringify(run(120).snapshotState()), JSON.stringify(run(120).snapshotState()));
  const whole = run(160);
  const first = run(80);
  const second = createTrailRecord({ params: { maxPoints: 24 } });
  second.restoreState(JSON.parse(JSON.stringify(first.snapshotState())));
  for (let f = 81; f <= 160; f++) {
    second.advance(f * 0.05);
    second.step('a', f * 7, Math.sin(f / 9) * 40);
    second.step('b', 300 - f * 5, f * 3);
  }
  assert.equal(JSON.stringify(second.snapshotState()), JSON.stringify(whole.snapshotState()));
  assert.deepEqual(second.read('a'), whole.read('a'));
});

ok(
  'C: the source reads no clock, no Math.random and nothing but the loop beat it is given; nothing imports it yet',
  () => {
    const src = readFileSync(new URL('./trail.mjs', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
    for (const bad of [
      'Math.random',
      'Date.now',
      'performance.now',
      'document.',
      'window.',
      'useStore',
      'requestAnimationFrame',
    ]) {
      assert.ok(!src.includes(bad), `no ${bad}`);
    }
    assert.ok(!/^import /m.test(src), 'a leaf: it imports nothing');
  },
);

ok('D: taper is widest at the head by default, thins to tailWidth at the tail, and the alternatives behave', () => {
  const rec = createTrailRecord({ params: { lingerBeats: 1000, tailWidth: 0.1 } });
  walk(rec, 'a', 80, 12);
  const line = rec.read('a');
  assert.equal(line[0].width, 1);
  assert.ok(Math.abs(line[line.length - 1].width - 0.1) < 1e-9);
  for (let i = 1; i < line.length; i++) assert.ok(line[i].width <= line[i - 1].width, 'never widens toward the tail');
  assert.equal(line[0].s, 0);
  assert.equal(line[line.length - 1].s, 1);
  assert.equal(taperWidth('none', 0.7), 1);
  assert.ok(taperWidth('tail', 1) > taperWidth('tail', 0), 'the reverse taper is widest at the tail');
  assert.ok(taperWidth('head', 0.5, 0.2) > taperWidth('head', 1, 0.2));
});

ok(
  'E: spacing is frame-rate independent (1 px a frame ≈ 6 px a frame ≈ one big step) and the line is never denser than it',
  () => {
    const count = (v, frames) => {
      const rec = createTrailRecord({ params: { spacing: 10, maxPoints: 256, lingerBeats: 1000 } });
      walk(rec, 'a', frames, v, 0.001);
      return rec.read('a').length;
    };
    const slow = count(1, 600);
    const mid = count(6, 100);
    const fast = count(30, 20);
    for (const c of [mid, fast]) assert.ok(Math.abs(c - slow) <= 2, `${c} vs ${slow}`);
    const rec = createTrailRecord({ params: { spacing: 10, maxPoints: 256, lingerBeats: 1000 } });
    walk(rec, 'a', 100, 4, 0.001);
    const xs = rec
      .read('a')
      .map((p) => p.x)
      .reverse();
    for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= 10 - 1e-9, 'never closer than the spacing');
  },
);

ok(
  'E: a jump longer than the break distance starts a NEW stroke (no line across the stage); a long step is filled',
  () => {
    const rec = createTrailRecord({ params: { spacing: 10, lingerBeats: 1000 } });
    rec.advance(0);
    rec.step('a', 0, 0);
    rec.advance(0.1);
    rec.step('a', 40, 0); // 4 spacings: filled
    let line = rec.read('a');
    assert.equal(line.length, 5);
    assert.ok(
      line.slice(0, 4).every((p) => !p.brk),
      'joined',
    );
    assert.equal(line[4].brk, true, 'the first sample of a stroke');
    rec.advance(0.2);
    rec.step('a', 40 + (BREAK_SPACINGS + 1) * 10, 0); // a teleport
    line = rec.read('a');
    assert.equal(line.length, 6);
    assert.equal(line[0].brk, true, 'the jump starts a new stroke');
    const far = createTrailRecord({ params: { spacing: 10, lingerBeats: 1000, maxPoints: 256 } });
    far.advance(0);
    far.step('a', 0, 0);
    far.advance(0.1);
    far.step('a', BREAK_SPACINGS * 10, 0);
    assert.ok(far.read('a').length <= 1 + MAX_FILL, 'a step is filled by at most MAX_FILL samples');
  },
);

ok('F: amount 0 (TRAILS off) is inert: nothing recorded, no snapshot, restore ignored', () => {
  const off = createTrailRecord({ amount: 0 });
  walk(off, 'a', 100, 12);
  assert.equal(off.size(), 0);
  assert.equal(off.active(), false);
  assert.equal(off.snapshotState(), null);
  assert.deepEqual(off.read('a'), []);
  const on = createTrailRecord({});
  walk(on, 'a', 40, 12);
  off.restoreState(JSON.parse(JSON.stringify(on.snapshotState())));
  assert.equal(off.size(), 0);
  assert.equal(createTrailRecord({ amount: NaN }).amount, 0);
});

ok('F: a rewind of the loop clock empties the record; hostile input and junk snapshots are safe', () => {
  const rec = createTrailRecord({});
  walk(rec, 'a', 40, 12, 0.05, 0, 5);
  assert.ok(rec.size() > 0);
  rec.advance(1);
  assert.equal(rec.size(), 0, 'a take that restarted has no history');
  for (const bad of [NaN, Infinity, {}, null, undefined]) {
    rec.advance(2);
    rec.step('a', bad, 0);
    rec.step('a', 0, bad);
    rec.step(bad, 0, 0);
  }
  assert.equal(rec.size(), 0);
  for (const j of [
    null,
    3,
    'x',
    {},
    { rings: 4 },
    { pos: 1, rings: { a: 'no' } },
    { pos: 1, rings: { a: [[1, 2]] } },
    { pos: 1, rings: { a: [[1, 2, 'x']] } },
  ]) {
    rec.restoreState(j);
    assert.equal(rec.size(), 0);
  }
  const big = {
    pos: 5,
    rings: { a: { cur: [1, 0, 4.9], pts: Array.from({ length: 999 }, (_, i) => [i, 0, 4.9, 0]) } },
  };
  rec.restoreState(big);
  assert.ok(rec.size() <= rec.params.maxPoints, 'a hostile snapshot cannot exceed the ring');
  assert.ok(rec.read('a').length <= rec.params.maxPoints + 1);
});

ok(
  'G: a still may draw NO trail (an untouched record is empty) or REHEARSE K steps — rehearsal equals stepping them',
  () => {
    const none = createTrailRecord({});
    assert.deepEqual(none.read('a'), []);
    assert.equal(none.snapshotState(), null);
    const at = (k) => [
      { id: 'a', x: k * 9, y: 5 },
      { id: 'b', x: 200 - k * 4, y: k },
    ];
    const K = 90;
    const re = rehearseTrails(createTrailRecord({}), K, 0.02, 10, at);
    const by = createTrailRecord({});
    for (let k = 0; k < K; k++) {
      by.advance(10 - (K - 1 - k) * 0.02);
      for (const c of at(k)) by.step(c.id, c.x, c.y);
    }
    assert.equal(JSON.stringify(re.snapshotState()), JSON.stringify(by.snapshotState()));
    assert.ok(re.size() > 0, 'the rehearsed still has a line');
    assert.equal(rehearseTrails(createTrailRecord({}), 0, 0.02, 10, at).size(), 0, 'K = 0 is no trail');
  },
);

ok('the dial seat: setLingerBeats shortens the linger (clamped to [0.25, the build]), has() reads membership', () => {
  const r = createTrailRecord({});
  assert.equal(r.lingerBeats, 4);
  r.setLingerBeats(2);
  assert.equal(r.lingerBeats, 2);
  r.setLingerBeats(0);
  assert.equal(r.lingerBeats, 0.25, 'floored');
  r.setLingerBeats(99);
  assert.equal(r.lingerBeats, 4, "never past the build's lingerBeats");
  r.setLingerBeats(NaN);
  assert.equal(r.lingerBeats, 4, 'junk is ignored');
  r.setLingerBeats(1);
  r.advance(0);
  for (let i = 0; i < 30; i++) r.step('a', i * 5, 0);
  assert.equal(r.has('a'), true);
  assert.equal(r.has('b'), false);
  r.advance(1.5);
  assert.equal(r.read('a').length, 0, 'older than the shortened linger: gone');
});

ok(
  'TL4.3: a ring may carry a signature hash — stamped once, kept, snapshotted; a ring without one is byte-identical',
  () => {
    const a = createTrailRecord({});
    const b = createTrailRecord({});
    a.advance(0);
    b.advance(0);
    for (let i = 0; i < 30; i++) {
      a.step('x', i * 5, 0, 0xdeadbeef);
      b.step('x', i * 5, 0);
    }
    a.step('y', 0, 0, -1);
    a.step('z', 0, 0, 1.5);
    assert.equal(a.signatureOf('x'), 0xdeadbeef >>> 0);
    assert.equal(b.signatureOf('x'), null);
    assert.equal(a.signatureOf('y'), null, 'a junk signature is not stamped');
    assert.equal(a.signatureOf('z'), null);
    const sa = a.snapshotState();
    const sb = b.snapshotState();
    assert.equal(sa.rings.x.sig, 0xdeadbeef >>> 0);
    assert.ok(!('sig' in sb.rings.x), 'no signature: no key — the snapshot is the TL4.1 shape');
    const c = createTrailRecord({});
    c.restoreState(JSON.parse(JSON.stringify(sa)));
    assert.equal(c.signatureOf('x'), 0xdeadbeef >>> 0, 'restored');
    assert.deepEqual(a.read('x'), b.read('x'), 'the signature never changes the line itself');
  },
);

console.log(`trail selfcheck: ${n} passed`);
