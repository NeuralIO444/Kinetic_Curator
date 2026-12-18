// #2709 (final half) — the BEATS mood leans: the ruled kind→mood table, the leans read from what stands on the stage,
// added into the BEATS pick with the ruled weights; same candidates, same dice; an empty stage picks as before; and the
// replay law — the same recorded stage, run again and again, makes the identical choice.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KIND_MOOD,
  BEATS_MOODS,
  LEAN_PER_KIND,
  LEAN_PER_MOOD,
  LEAN_CAP,
  LEAN_FAMILY_VOCABS,
  unmappedKinds,
  moodOfKind,
  standingKinds,
  moodVotes,
  leanFor,
} from './beatsLeans.mjs';
import { choosePattern, createSet, HOLD_BARS } from './setLive.js';
import { BEATS, BEAT_CRATE } from './beatLibrary.js';
import { IDLE_MS } from './sourceArbiter.mjs';
import { observeClock, resetClock } from '../composition/clockLive.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const here = dirname(fileURLToPath(import.meta.url));
const flat = (s) => s.replace(/\s+/g, '');

// The ruling, transcribed from #2709 comment 7641590007 (Matt, 2026-12-11) as its own text lists it — the table in
// code must equal this, kind for kind.
const RULING = {
  creature: 'moth→lift dish→calm assembled→weird',
  beast: 'strandbeest→drive',
  pattern: 'QUILT→calm TIDES→calm GLYPH→weird FIELD→sparse REWRITE→shift BLOCKS→drive PICTURE→lift',
  math:
    'gain→drive contrast→drive lift→lift saturate→lift knee→calm vignette→calm threshold→sparse levelsFixed→sparse ' +
    'tempTint→shift hueRotate→shift quantize→weird channelMix→weird',
  fx:
    'grade→calm haze→calm grain→calm sharpen→drive slice→drive posterize→drive halo→lift bloom→lift riso→lift scanlines→sparse ' +
    'dither→sparse stipple→sparse edge→sparse displace→shift gradientMap→shift tear→shift rgbSplit→weird ' +
    'feedbackWarp→weird invert→weird solarize→weird',
};
// teamLab TL4.4 (#2745): the trail kind joined AFTER the ruling. Its row is the builder's draft — a Choice for Matt,
// not a ruling — so it is pinned apart from the transcribed ruling above, and named a draft here.
const TRAIL_DRAFT = 'line→shift';
const parse = (s) => Object.fromEntries(s.split(' ').map((p) => p.split('→')));

ok(
  'the table mirrors the ruling kind for kind: 43 ruled kinds in five families, plus the one drafted trail row',
  () => {
    assert.deepEqual(Object.keys(KIND_MOOD).sort(), [...Object.keys(RULING), 'trail'].sort());
    assert.deepEqual(
      { ...KIND_MOOD.trail },
      parse(TRAIL_DRAFT),
      'the trail row is the draft, kept apart from the ruling',
    );
    let total = 0;
    for (const fam of Object.keys(RULING)) {
      assert.deepEqual({ ...KIND_MOOD[fam] }, parse(RULING[fam]), `${fam}: the code's rows equal the ruling's`);
      total += Object.keys(KIND_MOOD[fam]).length;
    }
    assert.equal(total, 43); // #2736: +bloom
    assert.equal(LEAN_PER_KIND, 0.1);
    assert.equal(LEAN_PER_MOOD, 0.3);
    assert.equal(LEAN_CAP, 0.3, 'the cap ruled 2026-12-11 (comment 7644059052)');
  },
);

ok('drift guard: every kind on the six shared lists has a row, and every row names a listed kind', () => {
  assert.deepEqual(unmappedKinds(), [], 'a listed kind with no ruled mood goes back to Matt — never assigned in code');
  for (const [fam, vocab] of Object.entries(LEAN_FAMILY_VOCABS))
    assert.deepEqual(Object.keys(KIND_MOOD[fam]).sort(), [...vocab].sort(), `${fam}: rows == list`);
});

ok("every mood in the table is one of the shelf's own moods, and the shelf's moods are exactly the six", () => {
  const shelf = new Set([...BEATS, ...BEAT_CRATE].flatMap((p) => p.vibes));
  assert.deepEqual([...shelf].sort(), [...BEATS_MOODS].sort());
  for (const row of Object.values(KIND_MOOD)) for (const m of Object.values(row)) assert.ok(BEATS_MOODS.includes(m));
  assert.equal(moodOfKind('fx', 'nope'), null);
  assert.equal(moodOfKind('type', 'QUILT'), null, 'type is never a content kind');
});

// ── stages built from the real layer and pool shapes ────────────────────────────────────────────────────────────
const EMPTY = Object.freeze({ layers: [], enabledAssets: { creature: false }, assetOptions: {} });
const fx = (id, kinds, visible = true) => ({ id, type: 'fx', visible, effects: kinds.map((kind) => ({ kind })) });
const math = (id, kinds) => ({ id, type: 'math', visible: true, effects: kinds.map((kind) => ({ kind })) });
const pattern = (id, mode, visible = true) => ({ id, type: 'pattern', visible, pattern: { mode } });
const stage = (layers, pool = {}) => ({ ...EMPTY, layers, enabledAssets: { creature: false, ...pool } });

ok(
  'the leans read what stands: tracks on the stack, the pool’s creatures and beasts; hidden or absent kinds vote nothing',
  () => {
    assert.deepEqual(standingKinds(EMPTY), []);
    assert.deepEqual(moodVotes(EMPTY), {});
    assert.deepEqual(standingKinds(null), []);
    const s = stage([fx('f', ['grain', 'invert']), pattern('p', 'GLYPH'), math('m', ['gain'])]);
    assert.deepEqual(standingKinds(s).sort(), ['fx:grain', 'fx:invert', 'math:gain', 'pattern:GLYPH'].sort());
    assert.deepEqual({ ...moodVotes(s) }, { drive: 1, calm: 1, weird: 2 });
    // a hidden track is not standing
    assert.deepEqual(moodVotes(stage([fx('f', ['grain'], false), pattern('p', 'GLYPH', false)])), {});
    // the creature citizen: on (the default, family both) → moth and dish stand; a family narrows it; off → none
    const citizen = { ...EMPTY, enabledAssets: {} };
    assert.deepEqual(standingKinds(citizen), ['creature:moth', 'creature:dish']);
    assert.deepEqual({ ...moodVotes(citizen) }, { calm: 1, lift: 1 });
    assert.deepEqual(standingKinds({ ...citizen, assetOptions: { creature: { family: 'moth' } } }), ['creature:moth']);
    // an assembled creature tile and a beast tile in the pool
    const tiles = stage([], { 'user:cr-0a1b2c3d': true });
    assert.deepEqual(standingKinds(tiles), ['creature:assembled']);
    const beast = stage([], { 'user:beast-0a1b2c3d': true });
    assert.deepEqual(standingKinds(beast), ['beast:strandbeest']);
    assert.deepEqual({ ...moodVotes(beast) }, { drive: 1 });
    // one kind counts once however many tracks carry it
    assert.deepEqual({ ...moodVotes(stage([fx('a', ['grain']), fx('b', ['grain'])])) }, { calm: 1 });
  },
);

ok(
  'the weights: per distinct matched mood 0.3 + 0.1 per standing kind, the total capped at +0.3; nothing matched → 0',
  () => {
    assert.equal(leanFor(['calm', 'sparse'], {}), 0);
    assert.equal(leanFor(['calm', 'sparse'], null), 0);
    assert.equal(leanFor(['drive'], { calm: 3 }), 0);
    // uncapped these would be 0.4, 0.5 and 0.9 — the cap holds every one at +0.3
    assert.equal(leanFor(['calm'], { calm: 1 }), 0.3);
    assert.equal(leanFor(['calm', 'sparse'], { calm: 2 }), 0.3);
    assert.equal(leanFor(['calm', 'sparse'], { calm: 2, sparse: 1 }), 0.3);
    assert.equal(leanFor(['calm', 'calm'], { calm: 1 }), 0.3, 'a mood a pattern names twice matches once');
    // never above the cap, whatever stands
    const all = Object.fromEntries(BEATS_MOODS.map((m) => [m, 19]));
    for (const p of [...BEATS, ...BEAT_CRATE]) assert.ok(leanFor(p.vibes, all) <= LEAN_CAP);
  },
);

// the grid the identity and replay proofs sweep: every room's vibes, tempos in and out of range, many seeds and slots
const VIBE_SETS = [undefined, ['drive'], ['calm', 'sparse'], ['shift', 'weird'], ['sparse', 'calm'], ['lift', 'drive']];
const BPMS = [72, 96, 120, 124, 140, 172];
const SEEDS = Array.from({ length: 24 }, (_, i) => (i * 2654435761) >>> 0);
const SLOTS = [0, 1, 2, 3, 7, 31];
const LIBS = [BEATS, [...BEATS, ...BEAT_CRATE]];
const sweep = (fn) => {
  for (const lib of LIBS)
    for (const vibes of VIBE_SETS)
      for (const bpm of BPMS) for (const seed of SEEDS) for (const slot of SLOTS) fn({ vibes, bpm, seed, slot, lib });
};

ok('the cap: a stage stacked with one mood (six weird kinds) adds exactly +0.3, not the uncapped +0.9', () => {
  const stacked = stage([
    fx('f', ['invert', 'solarize', 'rgbSplit', 'feedbackWarp']),
    pattern('p', 'GLYPH'),
    math('m', ['quantize']),
  ]);
  const votes = moodVotes(stacked);
  assert.deepEqual({ ...votes }, { weird: 6 });
  const weird = [...BEATS, ...BEAT_CRATE].filter((p) => p.vibes.includes('weird'));
  assert.ok(weird.length > 0);
  for (const p of weird) assert.equal(leanFor(p.vibes, votes), 0.3, `${p.id}: capped (uncapped would be 0.9)`);
  // and in the pick itself: the stacked stage picks exactly as a stage with ONE weird kind standing. Uncapped those
  // add +0.9 and +0.4 (different picks); capped, both add +0.3, so every pick over the grid agrees.
  const one = moodVotes(stage([fx('f', ['invert'])]));
  assert.deepEqual({ ...one }, { weird: 1 });
  let count = 0;
  sweep((a) => {
    assert.equal(choosePattern({ ...a, leans: votes }), choosePattern({ ...a, leans: one }));
    count++;
  });
  assert.ok(count > 10000);
});

ok(
  'a stage with no leanable kind standing picks exactly as today (every room, tempo, seed, slot, both shelves)',
  () => {
    let count = 0;
    sweep((a) => {
      const today = choosePattern(a);
      assert.equal(choosePattern({ ...a, leans: moodVotes(EMPTY) }), today);
      assert.equal(choosePattern({ ...a, leans: null }), today);
      assert.equal(choosePattern({ ...a, leans: moodVotes(stage([fx('f', ['grain'], false)])) }), today);
      count++;
    });
    assert.ok(count > 10000);
  },
);

ok(
  'same candidates, same dice: every leaned pick is from the shelf it was given; the leans tilt picks toward their mood',
  () => {
    const weird = moodVotes(
      stage([fx('f', ['invert', 'solarize', 'rgbSplit', 'feedbackWarp']), pattern('p', 'GLYPH')]),
    );
    let base = 0;
    let leaned = 0;
    sweep((a) => {
      const p0 = choosePattern(a);
      const p1 = choosePattern({ ...a, leans: weird });
      assert.ok(a.lib.includes(p1), 'never a pattern outside the candidates');
      if (p0.vibes.includes('weird')) base++;
      if (p1.vibes.includes('weird')) leaned++;
    });
    assert.ok(leaned > base, `the weird lean shows over time (${base} → ${leaned} weird picks)`);
    console.log(`      (weird picks over the sweep: ${base} today → ${leaned} with five weird kinds standing)`);
  },
);

ok('purity: reading the leans never changes the stage', () => {
  const deepFreeze = (o) => {
    if (o && typeof o === 'object') {
      Object.values(o).forEach(deepFreeze);
      Object.freeze(o);
    }
    return o;
  };
  const s = deepFreeze(
    stage([fx('f', ['grain']), pattern('p', 'BLOCKS'), math('m', ['knee'])], { 'user:cr-0a1b2c3d': true }),
  );
  const before = JSON.stringify(s);
  moodVotes(s);
  standingKinds(s);
  assert.equal(JSON.stringify(s), before);
});

// ── the replay law ───────────────────────────────────────────────────────────────────────────────────────────────
// A take's stage, as recorded: serialized and read back. The same record, run again and again, makes the same
// choice — in the pure pick and end to end through the set, which reads the stage only at the pick.
const RECORDED = JSON.stringify(
  stage([fx('f', ['halo', 'grain', 'scanlines']), pattern('p', 'QUILT'), math('m', ['gain', 'hueRotate'])], {
    creature: true,
    'user:cr-0a1b2c3d': true,
  }),
);

ok('replay law, the pick: the same recorded stage gives the identical choice across 5 independent runs', () => {
  const run = () => {
    const leans = moodVotes(JSON.parse(RECORDED)); // a fresh read of the record every run
    const out = [];
    sweep((a) => out.push(choosePattern({ ...a, leans }).id));
    return out.join(',');
  };
  const first = run();
  for (let i = 0; i < 4; i++) assert.equal(run(), first);
});

ok('replay law, end to end: two sets fed the same recorded stage and world play the identical pattern sequence', () => {
  const play = () => {
    resetClock();
    const world = { bpm: 124, room: { lois: 'VIBE', davis: 'STUCK' }, seed: 4242 };
    const set = createSet({
      getBpm: () => world.bpm,
      getIdleMs: () => IDLE_MS * 2,
      getRealLevel: () => 0,
      getRoom: () => world.room,
      getBand: () => 'normal',
      getSeed: () => world.seed,
      getStage: () => JSON.parse(RECORDED),
    });
    const barMs = (60000 / world.bpm) * 4;
    const seq = [];
    for (let t = 0; t < barMs * HOLD_BARS * 6; t += 50) {
      observeClock(t, world.bpm);
      const f = set.feed(t);
      if (f && seq[seq.length - 1] !== f.pattern) seq.push(f.pattern);
    }
    return seq;
  };
  const a = play();
  assert.ok(a.length >= 2, 'the set moved through several slots');
  for (let i = 0; i < 4; i++) assert.deepEqual(play(), a);
});

ok('a stage reader that throws or answers nothing leaves the pick as it was', () => {
  const pick = (getStage) => {
    resetClock();
    const set = createSet({
      getBpm: () => 120,
      getIdleMs: () => IDLE_MS * 2,
      getRealLevel: () => 0,
      getRoom: () => ({ lois: 'VIBE', davis: 'FLOW' }),
      getBand: () => 'normal',
      getSeed: () => 7,
      ...(getStage ? { getStage } : {}),
    });
    let last = null;
    for (let t = 0; t < 8000; t += 50) {
      observeClock(t, 120);
      const f = set.feed(t);
      if (f) last = f.pattern;
    }
    return last;
  };
  const today = pick(null);
  assert.ok(today);
  assert.equal(
    pick(() => {
      throw new Error('no stage');
    }),
    today,
  );
  assert.equal(
    pick(() => null),
    today,
  );
});

ok('the live wiring: the app hands the set the standing stage, read the way TASTE reads it', () => {
  const app = flat(readFileSync(join(here, '..', 'App.jsx'), 'utf8'));
  assert.ok(app.includes(flat('getStage: () => liveScene(useStore.getState()),')));
  const src = readFileSync(join(here, 'beatsLeans.mjs'), 'utf8');
  assert.ok(!/\bset\(|setState|hashU01|Math\.random/.test(src), 'the leans write nothing and draw no dice');
});

// ── teamLab TL4.4 (#2745): the shelf reads TRAILS as a mood input — only ────────────────────────────────────────
ok('the trail votes its drafted mood while the TRAILS dial is up, and votes nothing when it is off', () => {
  const trailing = (trails) => ({ ...EMPTY, trails });
  assert.deepEqual(standingKinds(trailing(0.55)), ['trail:line']);
  assert.deepEqual({ ...moodVotes(trailing(0.55)) }, { shift: 1 });
  assert.deepEqual(standingKinds(trailing(0)), []);
  assert.deepEqual(standingKinds(trailing(undefined)), []);
  assert.deepEqual({ ...moodVotes(trailing(0)) }, {}, 'off adds exactly nothing: the pick is the one it was');
  assert.equal(moodOfKind('trail', 'line'), 'shift');
  // it stacks like any kind (same weights, same cap), never above +0.3
  const both = { ...stage([fx('f', ['displace'])]), trails: 1 };
  assert.deepEqual({ ...moodVotes(both) }, { shift: 2 });
  assert.ok(leanFor(['shift'], moodVotes(both)) <= LEAN_CAP);
});

ok(
  'BEATS only reads the trail: the lean module imports nothing that deals, draws or drives it, and mutates nothing',
  () => {
    const src = readFileSync(join(here, 'beatsLeans.mjs'), 'utf8');
    assert.ok(
      !/trailRoll|trailStage|engine\/trail\.mjs|rollTrailsParams|setLayoutParam|set\(/.test(src),
      'no deal, stage or setter',
    );
    assert.ok(/from '\.\.\/engine\/trailKinds\.mjs'/.test(src), 'the kind comes from the one shared list');
    const scene = Object.freeze({ ...EMPTY, trails: 0.8 });
    moodVotes(scene); // a frozen scene: any write would throw
    assert.equal(scene.trails, 0.8);
  },
);

console.log(`beatsLeans selfcheck: ${n} checks passed`);
