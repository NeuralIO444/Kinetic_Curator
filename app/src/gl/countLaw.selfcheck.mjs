// countLaw.selfcheck.mjs — COUNT (the asset library plan, step 5): stamps count the bars like a mechanical counter.
// Run: node src/gl/countLaw.selfcheck.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COUNT_CHARS, COUNT_LAW, COUNT_MARKS, isCountMark } from '../data/countMarks.mjs';
import { ASSETS } from '../data/assets/index.js';
import { DEFAULT_LAYOUT_PARAMS, PARAM_REST } from '../data/layout-modes.js';
import { COUNT_CELL, COUNT_COLS, COUNT_ROWS, countBeats, countFrame, countReads, countWords } from './countLaw.mjs';
import { CHARS_HIGH, GROW_COLS, GROW_ROWS } from './growLaw.mjs';
import { GROW_MAP_SIZE } from './growMap.mjs';
import { charMapOf } from './growStore.mjs';
import { LIVE_MARK_LAW } from './markSeed.mjs';
import { MOTION_SEC_PER_BEAT } from './frameClock.mjs';
import { INSTANCE_STRIDE, packInstanceData } from './renderer.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  ok ${name}`);
};
const at = (beat, more = {}) => countFrame({ kinemeTime: beat * MOTION_SEC_PER_BEAT, ...more });
const says = (id, bar) =>
  countReads(COUNT_MARKS[id], bar)
    .map((i) => COUNT_CHARS[i])
    .join('');

ok('the number is the bar, the dial makes it slower or faster, and zero is off', () => {
  assert.deepEqual(
    [0, 3.9, 4.01, 41].map((b) => at(b).n),
    [1, 1, 2, 11],
  );
  assert.equal(at(8.01, { amount: 0.5 }).n, 2);
  assert.equal(at(8.01, { amount: 2 }).n, 9);
  assert.equal(at(8, { amount: 0 }), null);
  assert.deepEqual([0.5, 1, 2].map(countBeats), [8, 4, 1]);
});

ok('it rolls in over a beat, quick then settling, and rests; the first bar and a still never roll', () => {
  const roll = [4, 4.25, 4.5, 4.75, 5].map((b) => at(b + 1e-6).roll);
  assert.ok(roll[0] < 0.01 && roll[4] > 0.999);
  for (let i = 1; i < roll.length; i++) assert.ok(roll[i] > roll[i - 1]);
  assert.ok(roll[2] > 0.6, 'past the middle by half time');
  assert.equal(at(0.1).roll, 1);
  assert.equal(at(4.2, { whole: true }).roll, 1);
  assert.ok(at(8.7, { amount: 2 }).roll === 1, 'a beat step is home before the next one');
});

ok('a loop counts its own bars, so it closes', () => {
  const loop = (p) => at(977, { loop: { p, sec: 16 * MOTION_SEC_PER_BEAT } });
  assert.equal(loop(0).n, 1);
  assert.equal(loop(0.99).n, 4);
});

ok('digits wrap, letters step from their own, words keep their letters', () => {
  assert.equal(says('stamp_num_01', 7), '07');
  assert.equal(says('stamp_num_01', 112), '12');
  assert.equal(says('stamp_num_03', 13), '3');
  assert.equal(says('stamp_num_05', 42), '042');
  assert.deepEqual(
    [1, 2, 27].map((b) => says('stamp_letter_01', b)),
    ['A', 'B', 'A'],
  );
  assert.deepEqual(
    [1, 2].map((b) => says('stamp_letter_03', b)),
    ['Z', 'A'],
  );
  assert.equal(says('stamp_label_02', 1), 'V01D');
  assert.equal(says('stamp_label_02', 23), 'V23D');
});

ok('every counting stamp exists, and its writing fits the field it rolls in', () => {
  for (const [id, m] of Object.entries(COUNT_MARKS)) {
    assert.ok(
      ASSETS.some((a) => a.id === id),
      id,
    );
    assert.ok((m.step * m.read.length) / 2 <= m.window[0] + 6 && m.high / 2 <= m.window[1], id);
    assert.ok(m.on !== m.ink && m.read.length <= 4, id);
  }
});

ok('the characters: inside is positive, outside negative, and they fit their part of the texture', () => {
  const zero = charMapOf(0);
  const read = (x, y) =>
    zero[(Math.floor((y / 100) * COUNT_CELL) * COUNT_CELL + Math.floor((x / 100) * COUNT_CELL)) * 2];
  assert.ok(read(35, 50) > 2, 'the left stroke of the 0');
  assert.ok(read(50, 50) < 0, 'its counter');
  assert.ok(read(5, 5) < -15);
  assert.equal(charMapOf(0), zero, 'made once');
  assert.equal(COUNT_ROWS * COUNT_CELL, CHARS_HIGH);
  assert.ok(COUNT_COLS * COUNT_CELL <= GROW_COLS * GROW_MAP_SIZE);
  assert.ok(
    GROW_ROWS * GROW_MAP_SIZE + CHARS_HIGH <= 4096 && GROW_COLS * GROW_MAP_SIZE <= 4096,
    'fits any WebGL2 device',
  );
});

ok('a stamp packs its words in the engraving block; an older take, or none of this, packs what it always did', () => {
  assert.ok(LIVE_MARK_LAW >= COUNT_LAW && !isCountMark('stamp_num_01', 4) && !isCountMark('toString'));
  const cells = { stamp_num_01: { u0: 0, v0: 0, u1: 1, v1: 1 } };
  const it = {
    asset: 'stamp_num_01',
    layer: 'L',
    key: 'a',
    x: 0,
    y: 0,
    scaleX: 1,
    scaleY: 1,
    rotation: 0,
    opacity: 1,
    tint: '#000000',
    accent: '#ff0000',
  };
  const pack = (count) =>
    packInstanceData([it], cells, 1, { motionTime: 1, countChars: (w) => w, ...(count ? { count } : {}) });
  const now = pack(at(9, { law: COUNT_LAW }));
  assert.equal(now.length, INSTANCE_STRIDE);
  assert.deepEqual(
    [...now.slice(29, 45)].map((v) => Math.round(v * 100) / 100),
    countWords('stamp_num_01', at(9)).map((v) => Math.round(v * 100) / 100),
  );
  assert.deepEqual([...pack(at(9, { law: 4 }))], [...pack(null)]);
});

ok('the dial rests at 1 with no default, and the loop hands the block on', () => {
  assert.equal(PARAM_REST.markCount, 1);
  assert.equal(DEFAULT_LAYOUT_PARAMS.markCount, undefined);
  const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(loop.includes('if (countNow) contract.count = countNow;'));
});

console.log(`countLaw.selfcheck: ${n} checks passed`);
