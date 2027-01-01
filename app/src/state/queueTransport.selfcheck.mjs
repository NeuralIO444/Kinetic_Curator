// node src/state/queueTransport.selfcheck.mjs — #966, #3085: HITS queue transport helpers + frame clock fold.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  QUEUE_MAX_VISIBLE,
  visibleQueue,
  nextQueueIndex,
  clampQueueIndex,
  sanitizeQueueSeconds,
  sanitizeQueueBeats,
  sanitizeQueueSource,
  queueClockBpm,
  queueBeatIndex,
  createQueueBeatTracker,
  queueHoldMs,
  queuePositionLabel,
} from './queueTransport.js';
import { BEAT_DEFAULT_BPM } from '../gl/beatClock.mjs';
import { createFrameClock } from '../gl/frameClock.mjs';
import { observeFrameClock, resetClock, getMusicalTime } from '../composition/clockLive.js';
import { on, Events } from '../composition/eventBus.js';

const favs = (n) => Array.from({ length: n }, (_, i) => ({ id: `f${i}` }));

// visibleQueue: same window the tray shows (last 12, oldest→newest order kept)
assert.deepStrictEqual(
  visibleQueue(favs(5)).map((f) => f.id),
  ['f0', 'f1', 'f2', 'f3', 'f4'],
);
{
  const win = visibleQueue(favs(15));
  assert.strictEqual(win.length, QUEUE_MAX_VISIBLE, 'window caps at 12');
  assert.strictEqual(win[0].id, 'f3', 'window slides: oldest visible first');
  assert.strictEqual(win[11].id, 'f14', 'newest last');
}
assert.deepStrictEqual(visibleQueue([]), []);
assert.deepStrictEqual(visibleQueue(undefined), []);
assert.deepStrictEqual(visibleQueue(null), []);

// nextQueueIndex: loops at the end of the queue
assert.strictEqual(nextQueueIndex(0, 5), 1);
assert.strictEqual(nextQueueIndex(4, 5), 0, 'end of queue loops');
assert.strictEqual(nextQueueIndex(0, 1), 0, 'single-hit queue stays');
assert.strictEqual(nextQueueIndex(0, 0), 0, 'empty queue is safe');

// clampQueueIndex: favorites removed mid-play
assert.strictEqual(clampQueueIndex(7, 5), 4);
assert.strictEqual(clampQueueIndex(-3, 5), 0);
assert.strictEqual(clampQueueIndex(2, 5), 2);
assert.strictEqual(clampQueueIndex(0, 0), 0);

// sanitizers
assert.strictEqual(sanitizeQueueSeconds(8), 8);
assert.strictEqual(sanitizeQueueSeconds(0.5), 2, 'floor 2s');
assert.strictEqual(sanitizeQueueSeconds(999), 60, 'ceiling 60s');
assert.strictEqual(sanitizeQueueSeconds('junk'), 8, 'junk → default');
assert.strictEqual(sanitizeQueueBeats(4), 4);
assert.strictEqual(sanitizeQueueBeats(0), 1, 'floor 1 beat');
assert.strictEqual(sanitizeQueueBeats(99), 32, 'ceiling 32 beats');
assert.strictEqual(sanitizeQueueBeats('junk'), 4, 'junk → default');
assert.strictEqual(sanitizeQueueSource('beat'), 'beat');
assert.strictEqual(sanitizeQueueSource('time'), 'time');
assert.strictEqual(sanitizeQueueSource('junk'), 'time', 'unknown → time');

// queueClockBpm & queueHoldMs (#3085): reads frame clock record, no queue-local 120 constant
assert.strictEqual(queueClockBpm({ bpm: 96 }, 140), 96, 'frame clock record wins over fallback');
assert.strictEqual(queueClockBpm({ bpm: 0 }, 90), 90, 'invalid record falls back to supplied bpm');
assert.strictEqual(queueClockBpm(undefined, undefined), BEAT_DEFAULT_BPM, 'shared BEAT_DEFAULT_BPM fallback');
assert.strictEqual(queueHoldMs('time', 8, 4, 120), 8000);
assert.strictEqual(queueHoldMs('time', 2.5, 4, 120), 2500);
assert.strictEqual(queueHoldMs('beat', 8, 4, { bpm: 120 }), 2000, '4 beats @ 120 BPM = 2s');
assert.strictEqual(queueHoldMs('beat', 8, 4, { bpm: 90 }), 2667, '4 beats @ 90 BPM ≈ 2.67s');
assert.strictEqual(queueHoldMs('beat', 8, 8, 90), 5333, '8 beats @ 90 BPM');
assert.strictEqual(queueHoldMs('beat', 8, 4, undefined), Math.round((4 * 60000) / BEAT_DEFAULT_BPM));
assert.strictEqual(queueHoldMs('beat', 8, 4, 0), Math.round((4 * 60000) / BEAT_DEFAULT_BPM));
assert.strictEqual(queueHoldMs('junk', 8, 4, 120), 8000, 'unknown source → time');

// queueBeatIndex
assert.strictEqual(queueBeatIndex({ bar: 2, beat: 1 }), 9);
assert.strictEqual(queueBeatIndex({ pos: 5.7 }), 5);
assert.strictEqual(queueBeatIndex(null), null);

// #3085: createQueueBeatTracker driven by the real frameClock -> clockLive -> Events.CLOCK_BEAT path
{
  resetClock();
  const fc = createFrameClock();
  const tracker = createQueueBeatTracker(4);
  const firedAt = [];
  const offBeat = on(Events.CLOCK_BEAT, (tick) => {
    if (tracker.onBeat(tick)) firedAt.push({ bar: tick.bar, beat: tick.beat, bpm: tick.bpm });
  });
  const offRestart = on(Events.CLOCK_RESTART, () => tracker.onRestart());
  try {
    // At 90 BPM, 1 beat = 666.67 ms, 1 bar (4 beats) = 2666.67 ms.
    // Stepping at 100 ms per frame for 6 seconds crosses 8 whole beats (2 full bars).
    for (let ms = 0; ms <= 6000; ms += 100) {
      observeFrameClock(fc.tick({ loopTimeMs: ms, bpm: 90, kinemeRate: 1 }));
    }
    assert.strictEqual(getMusicalTime().bpm, 90, 'frame clock tempo is 90 BPM');
    assert.strictEqual(firedAt.length, 2, '4-beat queue fires exactly twice over 8 beats at 90 BPM');
    assert.deepStrictEqual(
      firedAt.map((x) => ({ bar: x.bar, beat: x.beat })),
      [
        { bar: 1, beat: 0 },
        { bar: 2, beat: 0 },
      ],
      'advances land on the exact bar lines of the frame clock at 90 BPM',
    );

    // Duplicate beat tick does not double-count (last tick at 6000 ms @ 90 BPM is bar 2, beat 1)
    const before = tracker.elapsed();
    assert.strictEqual(before, 1, '9th beat at 6000 ms leaves elapsed=1');
    assert.strictEqual(tracker.onBeat({ bar: 2, beat: 1 }), false);
    assert.strictEqual(tracker.elapsed(), before, 'duplicate beat index ignored');

    // Restart re-anchors cleanly without firing early
    tracker.onBeat({ bar: 2, beat: 2 });
    assert.strictEqual(tracker.elapsed(), 2);
    observeFrameClock(fc.tick({ loopTimeMs: 0, bpm: 144, kinemeRate: 1 }));
    assert.strictEqual(tracker.elapsed(), 0, 'CLOCK_RESTART clears elapsed beat count');

    // Manual jump reset clears elapsed
    tracker.onBeat({ bar: 0, beat: 1 });
    tracker.reset();
    assert.strictEqual(tracker.elapsed(), 0, 'reset clears elapsed count');
  } finally {
    offBeat();
    offRestart();
    resetClock();
  }
}

// #3085 wiring pin: QueueTransport reads the frame clock, not a 120 BPM fallback
{
  const here = dirname(fileURLToPath(import.meta.url));
  const qt = readFileSync(join(here, '..', 'panels', 'davis', 'QueueTransport.jsx'), 'utf8');
  const mod = readFileSync(join(here, 'queueTransport.js'), 'utf8');
  assert.ok(!mod.includes('QUEUE_BEAT_FALLBACK_BPM'), 'queueTransport.js must not keep QUEUE_BEAT_FALLBACK_BPM');
  assert.ok(!qt.includes('QUEUE_BEAT_FALLBACK_BPM'), 'QueueTransport.jsx must not read QUEUE_BEAT_FALLBACK_BPM');
  assert.ok(qt.includes('Events.CLOCK_BEAT'), 'QueueTransport.jsx must subscribe to Events.CLOCK_BEAT');
  assert.ok(qt.includes('getMusicalTime'), 'QueueTransport.jsx must read getMusicalTime');
}

// queuePositionLabel
assert.strictEqual(queuePositionLabel(0, 5), '1/5');
assert.strictEqual(queuePositionLabel(4, 5), '5/5');
assert.strictEqual(queuePositionLabel(9, 5), '5/5', 'clamped');
assert.strictEqual(queuePositionLabel(0, 0), '—', 'empty queue');

console.log('queueTransport.selfcheck: OK');
