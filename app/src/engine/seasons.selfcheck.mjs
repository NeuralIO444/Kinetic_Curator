// node src/engine/seasons.selfcheck.mjs
// teamLab TL7.1 (#2749, epic #2717, slice #2724) — seasons: the pure arc. SET length and loop time in, a phase and bounded leans out.
//
//   A  the phase: the dial's stops, 0..1 across the set, the two endings, loop time only
//   B  SET off is zero, exactly, and a zero lean hands everything back as it came
//   C  every lean is bounded at its cap, starts and ends at 0, and never steps
//   D  the Look is untouched: no hex moves, nothing handed in is written, over every palette in the library
//   E  the leans stay inside the caps they lean within: the chapters' cast ranges, the governor's tiers, the bloom effect's range
//   F  the content lean favours the standing chapter's own material and bans nothing
//   G  pure: imports, no clock, no dice; who uses it
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  NO_SEASON,
  SEASON_CAPS,
  SEASON_ENDS,
  SEASON_END_DEFAULT,
  SET_MINUTES,
  leanBloom,
  leanCount,
  leanSwatchWeights,
  sanitizeSet,
  seasonAt,
  seasonChapter,
  seasonDealWeight,
  seasonPhase,
  seasonSwell,
  seasonYear,
} from './seasons.mjs';
import { PALETTES } from '../data/palettes.js';
import { deriveSwatchWeights, swatchWarmth, swatchWeights } from '../data/swatchWeights.js';
import { CHAPTERS, chapterAssets, dealableAssetRecords } from '../data/chapters.js';
import { castForChapter } from '../data/castChapter.js';
import { QUALITY_PRESETS } from '../data/quality.js';
import { FX_EFFECT_DEFS } from '../fx/fxFilters.js';
import { CAST_MAX } from './cast.js';

let passed = 0;
function ok(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
console.log('seasons.selfcheck');

const MIN = 60000;
const LEANS = ['temperature', 'density', 'bloom', 'content'];
const swiss = CHAPTERS.find((c) => c.id === 'swiss');
const at = (phase, o = {}) =>
  seasonAt({ setMinutes: 20, loopMs: phase * 20 * MIN, bloomInStack: true, chapter: swiss, ...o });

// ── A ──
ok('A1 the dial has Matt’s five stops; anything else is off', () => {
  assert.deepEqual([...SET_MINUTES], [0, 20, 40, 60, 90]);
  for (const m of SET_MINUTES) assert.equal(sanitizeSet(m), m);
  for (const bad of [undefined, null, NaN, -20, 30, '20', Infinity, {}]) assert.equal(sanitizeSet(bad), 0, String(bad));
});
ok('A2 the phase runs 0..1 over exactly the set’s length', () => {
  for (const m of [20, 40, 60, 90]) {
    assert.equal(seasonPhase(m, 0), 0);
    assert.equal(seasonPhase(m, (m * MIN) / 2), 0.5);
    assert.ok(seasonPhase(m, m * MIN - 1) < 1);
    assert.equal(seasonPhase(m, m * MIN), 1);
  }
  for (const bad of [-5, NaN, undefined, null])
    assert.equal(seasonPhase(20, bad), 0, 'before the set, or junk, is its beginning');
});
ok('A3 the end of a set: hold stays on the last phase (the default), cycle begins again', () => {
  assert.deepEqual([...SEASON_ENDS], ['hold', 'cycle']);
  assert.equal(SEASON_END_DEFAULT, 'hold');
  assert.equal(seasonPhase(20, 25 * MIN), 1);
  assert.equal(seasonPhase(20, Infinity), 1);
  assert.equal(seasonPhase(20, 25 * MIN, 'cycle'), 0.25);
  assert.equal(seasonPhase(20, 20 * MIN, 'cycle'), 0);
  assert.equal(seasonPhase(20, 5 * MIN, 'cycle'), seasonPhase(20, 5 * MIN), 'the same set until it ends');
});
ok('A4 the same inputs give the same season, in any order', () => {
  const times = Array.from({ length: 500 }, (_, i) => ((i * 7919) % 500) * 3000);
  const once = times.map((t) => seasonAt({ setMinutes: 20, loopMs: t, bloomInStack: true, chapter: swiss }));
  const again = [...times]
    .reverse()
    .map((t) => seasonAt({ setMinutes: 20, loopMs: t, bloomInStack: true, chapter: swiss }));
  assert.deepEqual(again.reverse(), once);
});

// ── B ──
ok('B1 SET off is the one frozen zero season, whatever else is asked', () => {
  for (const setMinutes of [0, undefined, null, 30, 'x'])
    for (const loopMs of [0, 1, 5 * MIN, 1e12, NaN])
      assert.equal(seasonAt({ setMinutes, loopMs, atEnd: 'cycle', bloomInStack: true, chapter: swiss }), NO_SEASON);
  assert.equal(seasonAt(), NO_SEASON);
  assert.ok(Object.isFrozen(NO_SEASON));
  for (const k of ['phase', ...LEANS]) assert.ok(Object.is(NO_SEASON[k], 0), `${k} is +0`);
});
ok('B2 under no season every value comes back as it went in', () => {
  const s = NO_SEASON;
  for (const p of PALETTES) assert.deepEqual(leanSwatchWeights(p, s.temperature), swatchWeights(p), p.id);
  for (const n of [0, 1, 7, 150, 4.5, 9999, NaN, undefined])
    assert.ok(Object.is(leanCount(n, s.density, { min: 1, max: 200 }), n), String(n));
  for (const i of [0, 0.35, 1, 2, 5, undefined]) assert.ok(Object.is(leanBloom(i, s.bloom), i), String(i));
  for (const r of dealableAssetRecords()) assert.equal(seasonDealWeight(r, swiss, s.content), 1);
});

// ── C ──
ok('C1 the caps are the modest defaults, and each lean reaches its cap and no further', () => {
  assert.deepEqual({ ...SEASON_CAPS }, { temperature: 0.2, density: 0.12, bloom: 0.2, content: 0.5 });
  const hi = Object.fromEntries(LEANS.map((k) => [k, -Infinity]));
  const lo = Object.fromEntries(LEANS.map((k) => [k, Infinity]));
  for (let i = 0; i <= 4000; i++) {
    const s = at(i / 4000);
    for (const k of LEANS) {
      hi[k] = Math.max(hi[k], s[k]);
      lo[k] = Math.min(lo[k], s[k]);
    }
  }
  for (const k of LEANS) {
    assert.equal(hi[k], SEASON_CAPS[k], `${k} reaches its cap`);
    assert.equal(lo[k], k === 'content' ? 0 : -SEASON_CAPS[k], `${k} at its lowest`);
  }
});
ok('C2 a lean pushed past its cap by a caller is held at the cap; junk is no lean', () => {
  const p = PALETTES[0];
  assert.deepEqual(leanSwatchWeights(p, 99), leanSwatchWeights(p, SEASON_CAPS.temperature));
  assert.deepEqual(leanSwatchWeights(p, -99), leanSwatchWeights(p, -SEASON_CAPS.temperature));
  assert.equal(leanCount(100, 99, { max: 1000 }), 112);
  assert.equal(leanCount(100, -99, { max: 1000 }), 88);
  assert.equal(leanBloom(1, 99), 1.2);
  const own = { style: 'swiss', family: 'x' };
  assert.equal(seasonDealWeight(own, swiss, 99), 1.5);
  assert.equal(seasonDealWeight(own, swiss, -99), 1, 'the content lean never turns against the chapter');
  for (const junk of [NaN, undefined, 'x', Infinity]) {
    assert.equal(leanCount(100, junk, { max: 1000 }), 100);
    assert.equal(leanBloom(1, junk), 1);
    assert.equal(seasonDealWeight(own, swiss, junk), 1);
    assert.deepEqual(leanSwatchWeights(p, junk), swatchWeights(p));
  }
});
ok(
  'C3 a set opens and closes on the Look as it stands: every lean is 0 at both ends, so holding or cycling has no step',
  () => {
    for (const phase of [0, 1]) for (const k of LEANS) assert.ok(at(phase)[k] === 0, `${k} at ${phase}`);
    for (const atEnd of SEASON_ENDS)
      for (const d of [-16, 0, 16]) {
        const s = seasonAt({ setMinutes: 20, loopMs: 20 * MIN + d, atEnd, bloomInStack: true, chapter: swiss });
        for (const k of LEANS) assert.ok(Math.abs(s[k]) < 1e-9, `${atEnd}, ${d} ms from the end: ${k}`);
      }
  },
);
ok('C4 felt, never watched: in the shortest set no lean moves 2 % of its cap in a second', () => {
  let most = 0;
  let before = at(0);
  for (let sec = 1; sec <= 1200; sec++) {
    const now = at(sec / 1200);
    for (const k of LEANS) most = Math.max(most, Math.abs(now[k] - before[k]) / SEASON_CAPS[k]);
    before = now;
  }
  assert.ok(most > 0 && most < 0.02, String(most));
});
ok('C5 the curves: warm then cool, one swell, flat where they turn', () => {
  assert.deepEqual([0, 0.25, 0.5, 0.75, 1].map(seasonYear), [0, 1, 0, -1, 0]);
  assert.deepEqual([0, 0.5, 1].map(seasonSwell), [0, 1, 0]);
  for (let i = 0; i <= 1000; i++) {
    const p = i / 1000;
    assert.ok(seasonSwell(p) >= 0 && seasonSwell(p) <= 1 && Math.abs(seasonYear(p)) <= 1);
    if (p > 0 && p < 0.5)
      assert.ok(seasonYear(p) > 0 && seasonYear(p + 0.5) < 0, `warm at ${p}, cool half a set later`);
  }
  for (const f of [seasonSwell, seasonYear]) for (const bad of [NaN, -1, undefined]) assert.equal(f(bad), 0);
});

// ── D ──
const deepFreeze = (o) => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    Object.values(o).forEach(deepFreeze);
  }
  return o;
};
ok('D1 no hex ever changes, and the palette, baked weights included, is never written', () => {
  for (const palette of PALETTES) {
    const before = JSON.stringify(palette);
    const p = deepFreeze(JSON.parse(before)); // a write would throw
    for (const t of [0.2, 0.07, 0, -0.2]) {
      const w = leanSwatchWeights(p, t);
      assert.notEqual(w, p.weights, 'a new array');
      assert.equal(w.length, p.swatches.length);
      assert.ok(
        w.every((v) => typeof v === 'number'),
        'weights only: no colour comes out',
      );
    }
    assert.equal(JSON.stringify(p), before, palette.id);
    leanSwatchWeights(palette, 0.2);
    assert.equal(JSON.stringify(palette), before, `${palette.id}: the library record`);
  }
});
ok(
  'D2 only the palette’s own swatches lean, by their warmth: warm gains what cool loses, neutral stays, none is silenced',
  () => {
    let moved = 0;
    for (const p of PALETTES) {
      const base = swatchWeights(p);
      const warm = leanSwatchWeights(p, 0.2);
      const cool = leanSwatchWeights(p, -0.2);
      base.forEach((b, i) => {
        const h = swatchWarmth(p.swatches[i]);
        for (const v of [warm[i], cool[i]]) {
          assert.ok(v >= 0 && v <= 1 && Math.abs(v - b) <= b * 0.2 + 1e-12, `${p.id} ${i}`);
          assert.equal(v > 0, b > 0, 'a swatch with weight keeps some');
        }
        if (h === 0.5) assert.ok(warm[i] === b && cool[i] === b, 'neutral');
        if (h > 0.5) assert.ok(warm[i] >= b && cool[i] <= b, 'warm');
        if (h < 0.5) assert.ok(warm[i] <= b && cool[i] >= b, 'cool');
        if (warm[i] !== b) moved += 1;
      });
    }
    assert.ok(moved > 100, `${moved} swatches lean across the library`);
  },
);
ok('D3 a palette with no baked weights, an all-neutral one and an empty one are safe', () => {
  const bare = { bg: '#000000', swatches: ['#ff2200', '#0066ff', '#888888'] };
  const [red, blue, grey] = leanSwatchWeights(bare, 0.2);
  const base = deriveSwatchWeights(bare);
  assert.ok(blue < base[1] && red >= base[0] && grey === base[2]);
  const greys = { bg: '#000000', swatches: ['#222222', '#eeeeee'] };
  assert.deepEqual(leanSwatchWeights(greys, 0.2), deriveSwatchWeights(greys));
  for (const none of [{ swatches: [] }, null, undefined]) assert.deepEqual(leanSwatchWeights(none, 0.2), []);
  assert.equal(swatchWarmth('not a colour'), null);
});
ok('D4 the season carries no Look: numbers and a flag, nothing else, frozen', () => {
  const chapter = deepFreeze({ ...swiss });
  const s = at(0.3, { chapter });
  assert.deepEqual(Object.keys(s), ['on', 'phase', ...LEANS]);
  assert.ok(Object.isFrozen(s) && Object.entries(s).every(([k, v]) => (k === 'on' ? v === true : Number.isFinite(v))));
});

// ── E ──
ok('E1 a leaned cast stays in the standing chapter’s own range and under CAST_MAX', () => {
  for (const c of CHAPTERS) {
    const [min, max] = castForChapter(c.id).countRange;
    for (let n = min; n <= max; n++)
      for (const d of [0.12, -0.12]) {
        const got = leanCount(n, d, { min, max });
        assert.ok(Number.isInteger(got) && got >= min && got <= Math.min(max, CAST_MAX), `${c.id}: ${n} → ${got}`);
      }
  }
});
ok('E2 leaned counts and particles stay under every governor tier’s cap', () => {
  for (const q of Object.values(QUALITY_PRESETS))
    for (const max of [q.maxCount, q.maxCountMirrored, q.maxParticles, q.maxParticlesGpu])
      for (const n of [0, 1, max - 1, max]) {
        const got = leanCount(n, 0.12, { max });
        assert.ok(got >= n && got <= max, `${q.id}: ${n} of ${max} → ${got}`);
      }
  assert.equal(leanCount(100, 0.12, { max: 100.5 }), 100, 'a fractional cap is never rounded past');
});
ok('E3 a count already past its cap is left for the cap, and a missing cap means no lean', () => {
  assert.equal(leanCount(500, -0.12, { max: 350 }), 500);
  assert.equal(leanCount(0, 0.12, { min: 1, max: 9 }), 0);
  assert.equal(leanCount(100, -0.12, { min: 95, max: 200 }), 95, 'held at the floor');
  assert.equal(leanCount(100, 0.12), 100, 'with no cap named there is nothing to stay within');
  assert.equal(leanCount(100, 0.12, { min: 9, max: 1 }), 100);
});
ok(
  'E4 bloom leans only when one stands in the stack, inside the effect’s own range, and an unlit one stays unlit',
  () => {
    const { min, max } = FX_EFFECT_DEFS.bloom.params.intensity;
    assert.deepEqual([min, max], [0, 2], 'leanBloom’s default range is the effect’s');
    for (const p of [0.1, 0.25, 0.6, 0.75]) {
      for (const bloomInStack of [false, undefined, null, 0, 1, 'yes'])
        assert.ok(Object.is(at(p, { bloomInStack }).bloom, 0));
      assert.notEqual(at(p).bloom, 0);
    }
    for (const b of [0.2, -0.2]) {
      assert.equal(leanBloom(0, b), 0, 'unlit');
      for (const i of [0.05, 1, 1.9, 2]) assert.ok(leanBloom(i, b) > 0 && leanBloom(i, b) <= max);
    }
    assert.equal(leanBloom(1, 0.2), 1.2);
    assert.equal(leanBloom(1, -0.2), 0.8);
  },
);

// ── F ──
ok('F1 each chapter’s own material gains weight by the season, everything else keeps exactly 1', () => {
  const records = dealableAssetRecords();
  for (const c of CHAPTERS) {
    const content = at(0.5, { chapter: c }).content;
    const own = new Set(c.style ? chapterAssets(c, records) : []);
    assert.equal(content, c.style ? 0.5 : 0, c.id);
    for (const r of records) assert.equal(seasonDealWeight(r, c, content), own.has(r.id) ? 1.5 : 1, `${c.id}: ${r.id}`);
    assert.ok(c.style ? own.size >= 14 && own.size < records.length : own.size === 0, `${c.id}: ${own.size}`);
  }
});
ok('F2 no chapter standing, or Now, which claims the whole library: no content lean', () => {
  for (const chapter of [null, undefined, CHAPTERS.find((c) => c.id === 'now')])
    assert.ok(Object.is(at(0.5, { chapter }).content, 0));
  assert.equal(seasonDealWeight({ style: 'swiss' }, null, 0.5), 1);
  assert.equal(
    seasonDealWeight({ style: null, family: 'letterforms' }, swiss, 0.5),
    1.5,
    'a chapter claims by family too',
  );
  assert.equal(seasonDealWeight(null, swiss, 0.5), 1);
});
ok('F3 the phase reads along the chapters in order, each an equal share, first to last', () => {
  const n = CHAPTERS.length;
  const order = [];
  for (let i = 0; i <= 9000; i++) {
    const { index, local } = seasonChapter(i / 9000, n);
    assert.ok(local >= 0 && local <= 1);
    if (order.at(-1) !== index) order.push(index);
  }
  assert.deepEqual(
    order,
    CHAPTERS.map((_, i) => i),
  );
  assert.deepEqual(seasonChapter(1, n), { index: n - 1, local: 1 });
  for (const none of [0, -1, NaN, 2.5, undefined]) assert.equal(seasonChapter(0.5, none), null);
});

// ── G ──
ok('G1 pure: two imports, no clock, no dice, no store, and only TL7.2 and TL8.1 use it', () => {
  const src = readFileSync(new URL('./seasons.mjs', import.meta.url), 'utf8');
  assert.deepEqual(
    [...src.matchAll(/from '(.*)';$/gm)].map((m) => m[1]),
    ['./kernel/easing.mjs', '../data/swatchWeights.js'],
  );
  assert.ok(!/Math\.random|Date\b|performance\.|setTimeout|requestAnimationFrame|window|document\./.test(src));
  const root = new URL('../', import.meta.url);
  const users = readdirSync(root, { recursive: true })
    .map((f) => String(f).replaceAll('\\', '/'))
    .filter((f) => /\.(mjs|js|jsx)$/.test(f) && !f.endsWith('.selfcheck.mjs'))
    .filter((f) => /from '[^']*\/seasons\.mjs'/.test(readFileSync(new URL(f, root), 'utf8')));
  assert.deepEqual(users.sort(), [
    'agentUi/uiRegistry.mjs',
    'engine/seasonArc.mjs',
    'engine/seasonStage.mjs',
    'engine/stillness.mjs', // TL8.1 (#2755): the stillness lean composes with the season's density
    'panels/layout/SeasonDial.jsx',
    'state/projectDocument.js',
    'state/sceneApply.js',
    'state/slices/globalSlice.js',
  ]); // wired by TL7.2 (#2750)
});

console.log(`seasons.selfcheck: ${passed} checks passed`);
