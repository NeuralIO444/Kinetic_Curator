import assert from 'node:assert';
import { tickPhraseBeat, frameBeatIndex, tickPhraseFromFrameClock, createPhraseFrameCursor } from './phraseTick.js';
import { createFrameClock } from '../gl/frameClock.mjs';
import { observeFrameClock, resetClock } from '../composition/clockLive.js';
import { on, Events } from '../composition/eventBus.js';

const base = {
  phraseEnabled: true,
  phraseLength: 4,
  phraseBeat: 0,
  phraseOriginSeed: 10,
  seed: 10,
  phraseWrapGen: 0,
  phraseMode: 'cycle-seed',
};

let s = { ...base };
s = { ...s, ...tickPhraseBeat(s) };
assert.strictEqual(s.phraseBeat, 1);
assert.ok(!s.phraseDidWrap);

// cycle-seed wrap: seed advances, origin follows
s = { ...s, ...tickPhraseBeat({ ...s, phraseBeat: 3 }) };
assert.strictEqual(s.phraseBeat, 0);
assert.strictEqual(s.seed, 11);
assert.strictEqual(s.phraseOriginSeed, 11);
assert.strictEqual(s.phraseDidWrap, true);

s = tickPhraseBeat({ ...base, phraseBeat: 3, phraseMode: 'cycle-seed' });
assert.strictEqual(s.seed, 11);
assert.strictEqual(s.phraseOriginSeed, 11);

let stepped = 0;
s = tickPhraseBeat(
  { ...base, phraseBeat: 3, phraseMode: 'step-ca', caGrid: { n: 1 } },
  {
    stepGrid: (g) => {
      stepped += 1;
      return { n: g.n + 1 };
    },
  },
);
assert.strictEqual(s.seed, 10);
assert.strictEqual(s.caGrid.n, 2);
assert.strictEqual(stepped, 1);

assert.deepStrictEqual(tickPhraseBeat({ ...base, phraseEnabled: false }), {});

// #3082 ONE COUNT: frameBeatIndex + tickPhraseFromFrameClock + createPhraseFrameCursor
assert.strictEqual(frameBeatIndex({ bar: 2, beat: 3 }), 11);
assert.strictEqual(frameBeatIndex({ pos: 7.9 }), 7);
assert.strictEqual(frameBeatIndex(null), null);

// Driving phraseTick from the real frameClock -> clockLive -> Events.CLOCK_BEAT under a tempo glide:
// phrase wraps land on the exact bar lines of the frame clock, never drifting to a second counter.
{
  resetClock();
  const fc = createFrameClock();
  const cursor = createPhraseFrameCursor();
  let st = { ...base, phraseLength: 8, phraseMode: 'cycle-seed' }; // 2 bars
  const wraps = [];
  const offBeat = on(Events.CLOCK_BEAT, (tick) => {
    const step = cursor.consume(tick);
    if (!step) return;
    const upd = tickPhraseFromFrameClock(st, tick, { lastAbsBeat: step.lastAbsBeat });
    st = { ...st, ...upd };
    if (upd.phraseDidWrap) {
      wraps.push({ bar: tick.bar, beat: tick.beat, seed: st.seed, wrapGen: st.phraseWrapGen });
    }
  });
  const offRestart = on(Events.CLOCK_RESTART, () => cursor.onRestart());
  try {
    // 15 seconds with QUEEN gliding tempo from 90 BPM toward 140 BPM (law 3 tempo authority)
    for (let ms = 0; ms <= 15000; ms += 50) {
      const bpm = ms < 2000 ? 90 : 140;
      const tempo = { by: ms < 2000 ? 'hand' : 'queen' };
      observeFrameClock(fc.tick({ loopTimeMs: ms, bpm, kinemeRate: 1, tempo }));
    }
    assert.ok(wraps.length >= 2, `expected at least 2 two-bar wraps over 15s glide, got ${wraps.length}`);
    for (let i = 0; i < wraps.length; i += 1) {
      assert.strictEqual(wraps[i].beat, 0, 'every wrap lands on beat 0 of the frame clock');
      assert.strictEqual(wraps[i].bar, (i + 1) * 2, `wrap ${i + 1} lands on exact 2-bar boundary`);
      assert.strictEqual(wraps[i].wrapGen, i + 1, 'phraseWrapGen increments once per boundary');
      assert.strictEqual(wraps[i].seed, 10 + i + 1, 'cycle-seed advances once per boundary');
    }

    // Duplicate beat tick is a no-op
    const last = cursor.last();
    assert.strictEqual(cursor.consume({ bar: Math.floor(last / 4), beat: last % 4 }), null);

    // Clock restart re-anchors without firing a spurious wrap
    const genBefore = st.phraseWrapGen;
    observeFrameClock(fc.tick({ loopTimeMs: 0, bpm: 90, kinemeRate: 1, tempo: { by: 'hand' } }));
    assert.strictEqual(cursor.last(), null, 'CLOCK_RESTART clears cursor');
    assert.strictEqual(st.phraseWrapGen, genBefore, 'CLOCK_RESTART does not fire a wrap');

    // Backwards jump without restart re-anchors phraseBeat without firing a wrap
    const back = tickPhraseFromFrameClock(st, { bar: 0, beat: 2 }, { lastAbsBeat: 9 });
    assert.deepStrictEqual(back, { phraseBeat: 2 });
  } finally {
    offBeat();
    offRestart();
    resetClock();
  }
}

console.log('phraseTick.selfcheck: OK');
