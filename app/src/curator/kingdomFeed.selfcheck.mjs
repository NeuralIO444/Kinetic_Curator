// kingdomFeed.selfcheck.mjs — #3086 slice 1: kc-news/1 backstage classifier & §12 proofs.
//   node src/curator/kingdomFeed.selfcheck.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Events } from '../composition/eventBus.js';
import {
  KINGDOM_FEED_MAX,
  KINGDOM_KINDS,
  KINGDOM_NEWS_SCHEMA,
  classifyNewsEvent,
  classifyStoryBeat,
  createKingdomFeed,
  foldTakeToKingdomLog,
  isPromotedStoryBeat,
} from './kingdomFeed.mjs';

let passed = 0;
const ok = (name, fn) => {
  fn();
  passed += 1;
  console.log(`  [ok] ${name}`);
};

const isScalar = (v) => v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
const assertValidRecord = (rec) => {
  assert.equal(rec.schema, KINGDOM_NEWS_SCHEMA);
  assert.ok(KINGDOM_KINDS.includes(rec.kind));
  assert.equal(typeof rec.actor, 'string');
  assert.equal(typeof rec.subject, 'string');
  assert.equal(typeof rec.text, 'string');
  assert.ok(rec.text.length > 0);
  assert.ok(rec.fact && typeof rec.fact === 'object' && !Array.isArray(rec.fact));
  for (const [k, v] of Object.entries(rec.fact)) {
    assert.ok(isScalar(v), `fact.${k} must be scalar, got ${typeof v}`);
  }
};

console.log('kingdomFeed.selfcheck (#3086 slice 1: backstage kc-news/1 classifier):');

ok('carried §2.1 NEWS rows classify cleanly with scalar-only facts; uncarried/unknown return null', () => {
  const dice = classifyNewsEvent(Events.DICE_CAST, { assetIds: ['a', 'b', 'c'] }, { seq: 1, bar: 1, beat: 0 });
  assertValidRecord(dice);
  assert.equal(dice.fact.n, 3);
  assert.equal(dice.text, 'crown landed · 3');

  const diceEmpty = classifyNewsEvent(Events.DICE_CAST, {}, { seq: 2, bar: 1, beat: 1 });
  assertValidRecord(diceEmpty);
  assert.equal(diceEmpty.text, 'crown landed');

  const room = classifyNewsEvent(
    Events.DIRECTOR_ROOM,
    { verdict: 'THE ROOM', intensity: 'mid', phase: 'build' },
    { seq: 3, bar: 2, beat: 0 },
  );
  assertValidRecord(room);
  assert.equal(room.text, '— the room, working —');
  assert.equal(
    classifyNewsEvent(
      Events.DIRECTOR_ROOM,
      { verdict: 'THE ROOM', intensity: 'mid', phase: 'build' },
      { seq: 4, bar: 2, beat: 1 },
      { lastRoom: { verdict: 'THE ROOM', intensity: 'mid', phase: 'build' } },
    ),
    null,
    'unchanged DIRECTOR_ROOM publish produces no duplicate record',
  );
  const roomChange = classifyNewsEvent(
    Events.DIRECTOR_ROOM,
    { verdict: 'THE ROOM', intensity: 'peak', phase: 'peak' },
    { seq: 5, bar: 2, beat: 2 },
    { lastRoom: { verdict: 'THE ROOM', intensity: 'mid', phase: 'build' } },
  );
  assertValidRecord(roomChange);
  assert.equal(roomChange.fact.intensity, 'peak');

  const moved = classifyNewsEvent(
    Events.MIND_ROUTE,
    { status: 'applied', persona: 'davis', op: { op: 'param', key: 'density', value: 0.5 } },
    { seq: 6, bar: 3, beat: 0 },
  );
  assertValidRecord(moved);
  assert.equal(moved.fact.outcome, 'moved');
  assert.equal(moved.subject, 'davis');

  const landed = classifyNewsEvent(
    Events.MIND_ROUTE,
    { status: 'applied', persona: 'lois', op: { op: 'add', input: 'bass', target: 'scale', depth: 0.5 } },
    { seq: 7, bar: 3, beat: 1 },
  );
  assertValidRecord(landed);
  assert.equal(landed.fact.outcome, 'landed');

  const dropped = classifyNewsEvent(
    Events.MIND_ROUTE,
    { status: 'dropped', persona: 'davis', reason: 'stale route' },
    { seq: 8, bar: 3, beat: 2 },
  );
  assertValidRecord(dropped);
  assert.equal(dropped.fact.outcome, 'dropped');
  assert.equal(dropped.text, 'route dropped · stale route');

  const bloom = classifyNewsEvent(Events.BLOOM, { rolls: 42 }, { seq: 9, bar: 4, beat: 0 });
  assertValidRecord(bloom);
  assert.equal(bloom.fact.rolls, 42);
  assert.equal(bloom.text, 'bloom · a voice earned after 42 rolls');

  const critique = classifyNewsEvent(
    Events.MIND_DECISION,
    { persona: 'lois', reply: { critique: { target: 'contrast', delta: 0.15 } } },
    { seq: 10, bar: 5, beat: 0, cause: 9 },
  );
  assertValidRecord(critique);
  assert.equal(critique.fact.delta, 0.15);
  assert.equal(critique.cause, 9);
  assert.equal(critique.text, 'verdict · lois +0.15 on contrast');

  const burn = classifyNewsEvent(
    Events.MIND_DECISION,
    { persona: 'lois', reply: { state: { id: 'BURN' } } },
    { seq: 11, bar: 5, beat: 1 },
  );
  assertValidRecord(burn);
  assert.equal(burn.fact.burn, true);
  assert.equal(burn.text, 'verdict · lois burned the show');

  const keep = classifyNewsEvent(
    Events.KEEP_ADD,
    { keep: { seed: 98765, config: { palette: { id: 'transit' } } } },
    { seq: 12, bar: 6, beat: 0 },
  );
  assertValidRecord(keep);
  assert.equal(keep.actor, 'artist');
  assert.equal(keep.fact.seed, 98765);
  assert.equal(keep.fact.palette, 'transit');

  // Uncarried Slice-2 events & unknown events return null (honest omission)
  for (const ev of ['NEW_SEED', 'GOVERNOR_SHED', 'ARRIVAL', 'DEPARTURE', 'UNKNOWN_EVENT', Events.CLOCK_BAR]) {
    assert.equal(classifyNewsEvent(ev, { seed: 1, rung: 'trimmed', cast: 'moth' }, { seq: 99, bar: 9, beat: 0 }), null);
  }
});

ok('Queen non-import & deniability proof (§3.3 & §12)', () => {
  const src = readFileSync(new URL('./kingdomFeed.mjs', import.meta.url), 'utf8');
  const code = src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const banned of [
    'queenView',
    'queenLean',
    'queenChannel',
    'rhythmRecord',
    'useStore',
    'Date.now',
    'performance.now',
    'Math.random',
    'localStorage',
  ]) {
    assert.ok(!code.includes(banned), `kingdomFeed.mjs must not reference ${banned}`);
  }
  assert.equal(
    classifyNewsEvent(Events.MIND_DECISION, { persona: 'queen', reply: { lean: { contrast: 0.4 } } }, { seq: 1 }),
    null,
  );
  assert.equal(
    classifyNewsEvent(Events.MIND_DECISION, { persona: 'davis', reply: { lean: { contrast: 0.4 } } }, { seq: 2 }),
    null,
  );
  assert.equal(classifyNewsEvent(Events.MIND_DECISION, { reply: { lean: { contrast: 0.4 } } }, { seq: 3 }), null);
  assert.equal(
    classifyStoryBeat({ kind: 'grudge', persona: 'queen', form: 'name-it', referent: 'show' }, { seq: 4, bar: 1 }),
    null,
  );
  // MIND_ROUTE rejects non-public / queen / whitespace-only persona attributions (both applied and dropped)
  assert.equal(
    classifyNewsEvent(
      Events.MIND_ROUTE,
      { status: 'applied', persona: 'queen', op: { op: 'param', key: 'density', value: 0.5 } },
      { seq: 5 },
    ),
    null,
  );
  assert.equal(
    classifyNewsEvent(Events.MIND_ROUTE, { status: 'dropped', persona: 'queen', reason: 'blocked' }, { seq: 6 }),
    null,
  );
  assert.equal(
    classifyNewsEvent(
      Events.MIND_ROUTE,
      { status: 'applied', persona: '   ', op: { op: 'param', key: 'density', value: 0.5 } },
      { seq: 7 },
    ),
    null,
  );
});

ok('story promotion & ≤1 published STORY per bar budget', () => {
  assert.equal(isPromotedStoryBeat({ kind: 'promotion', cls: 'peak', persona: 'lois', topic: 'contrast' }), true);
  assert.equal(isPromotedStoryBeat({ kind: 'grudge', persona: 'lois' }), true);
  assert.equal(isPromotedStoryBeat({ kind: 'truce', persona: 'davis' }), true);
  assert.equal(isPromotedStoryBeat({ kind: 'reversal', persona: 'lois' }), true);
  assert.equal(isPromotedStoryBeat({ kind: 'callback', form: 'onthisday' }), true);
  assert.equal(isPromotedStoryBeat({ kind: 'callback', form: 'grudge' }), true);
  assert.equal(isPromotedStoryBeat({ kind: 'milestone', persona: 'lois', referent: { evidence: 'secret' } }), false);
  assert.equal(isPromotedStoryBeat({ kind: 'milestone', promoted: true, persona: 'lois' }), false);
  assert.equal(isPromotedStoryBeat({ kind: 'note', persona: 'lois' }), false);
  assert.equal(isPromotedStoryBeat({ kind: 'streak', persona: 'davis' }), false);
  assert.equal(isPromotedStoryBeat({ kind: 'misread', persona: 'lois' }), false);
  assert.equal(isPromotedStoryBeat({ kind: 'callback', form: 'last-ending' }), false);

  // Real storyState.js object-referent shapes extract scalar referents cleanly (and drop suspicion milestones)
  const promoRec = classifyStoryBeat(
    { kind: 'promotion', cls: 'peak', persona: 'lois', topic: 'contrast', referent: { topic: 'contrast' } },
    { seq: 10, bar: 4, beat: 0 },
    null,
  );
  assertValidRecord(promoRec);
  assert.equal(promoRec.fact.beatKind, 'promotion');
  assert.equal(promoRec.fact.referent, 'contrast');

  const loreRec = classifyStoryBeat(
    { kind: 'callback', persona: 'davis', form: 'onthisday', referent: { loreId: 'lore-1998' } },
    { seq: 11, bar: 5, beat: 0 },
  );
  assertValidRecord(loreRec);
  assert.equal(loreRec.fact.referent, 'lore-1998');

  const scalarRec = classifyStoryBeat(
    { kind: 'truce', persona: 'davis', form: 'plain', referent: { scalar: 'esteem' } },
    { seq: 12, bar: 6, beat: 0 },
  );
  assertValidRecord(scalarRec);
  assert.equal(scalarRec.fact.referent, 'esteem');

  assert.equal(
    classifyStoryBeat({ kind: 'milestone', persona: 'lois', referent: { evidence: 'private' } }, { seq: 13, bar: 7 }),
    null,
  );
  // Null/coercion guards on KEEP_ADD & BLOOM
  assert.equal(classifyNewsEvent(Events.KEEP_ADD, { keep: { seed: null } }, { seq: 14 }), null);
  assert.equal(classifyNewsEvent(Events.KEEP_ADD, { keep: { seed: '' } }, { seq: 15 }), null);
  assert.equal(classifyNewsEvent(Events.BLOOM, { rolls: -3 }, { seq: 16 }).fact.rolls, undefined);
  assert.equal(classifyStoryBeat({ promoted: true, persona: 'lois' }, { seq: 17, bar: 8 }), null);

  const feed = createKingdomFeed();
  assert.equal(feed.pushStoryBeat({ kind: 'note', persona: 'lois', form: 'plain' }, { seq: 1, bar: 10 }), null);
  const first = feed.pushStoryBeat(
    { kind: 'grudge', persona: 'lois', form: 'name-it', referent: 'palette' },
    { seq: 2, bar: 10, beat: 0 },
    { cites: { book: 3, entry: 'g-1' } },
  );
  assertValidRecord(first);
  assert.deepEqual(first.cites, { book: 3, entry: 'g-1' });
  const secondSameBar = feed.pushStoryBeat(
    { kind: 'truce', persona: 'davis', form: 'plain', referent: 'tempo' },
    { seq: 3, bar: 10, beat: 2 },
  );
  assert.equal(secondSameBar, null, 'second promoted STORY in the same bar is dropped');
  const nextBar = feed.pushStoryBeat(
    { kind: 'truce', persona: 'davis', form: 'plain', referent: 'tempo' },
    { seq: 4, bar: 11, beat: 0 },
  );
  assertValidRecord(nextBar);
});

ok('fold purity & book-absent parity (§9 & §12)', () => {
  const take = [
    { type: 'event', event: Events.DICE_CAST, payload: { assetIds: ['a', 'b'] }, meta: { seq: 1, bar: 1, beat: 0 } },
    {
      type: 'event',
      event: Events.DIRECTOR_ROOM,
      payload: { verdict: 'THE ROOM', intensity: 'mid', phase: 'build' },
      meta: { seq: 2, bar: 1, beat: 1 },
    },
    {
      type: 'event',
      event: Events.DIRECTOR_ROOM,
      payload: { verdict: 'THE ROOM', intensity: 'mid', phase: 'build' },
      meta: { seq: 3, bar: 1, beat: 2 },
    },
    {
      type: 'event',
      event: Events.MIND_DECISION,
      payload: { persona: 'queen', reply: { lean: { glow: 0.9 } } },
      meta: { seq: 4, bar: 1, beat: 3 },
    },
    {
      type: 'story',
      beat: { kind: 'grudge', persona: 'lois', form: 'name-it', referent: 'contrast' },
      meta: { seq: 5, bar: 2, beat: 0 },
      cites: { book: 7, entry: 'grudge-contrast' },
    },
    {
      type: 'event',
      event: Events.KEEP_ADD,
      payload: { keep: { seed: 42, config: { palette: { id: 'bone' } } } },
      meta: { seq: 6, bar: 3, beat: 0 },
    },
  ];
  const run1 = foldTakeToKingdomLog(take, { includeBookCites: true });
  const run2 = foldTakeToKingdomLog(take, { includeBookCites: true });
  assert.equal(JSON.stringify(run1), JSON.stringify(run2), 'identical take folds byte-identically');
  assert.equal(run1.length, 4, 'duplicate room publish and queen lean both omitted');

  const noBook = foldTakeToKingdomLog(take, { includeBookCites: false });
  assert.equal(noBook.length, run1.length);
  for (let i = 0; i < run1.length; i += 1) {
    if (run1[i].kind === 'news') {
      assert.deepEqual(noBook[i], run1[i], 'NEWS records identical with book absent');
    } else {
      assert.ok(run1[i].cites, 'cited story carries cites when book present');
      assert.equal(noBook[i].cites, undefined, 'cited story omits cites when book absent');
      const { cites: _c, ...rest } = run1[i];
      void _c;
      assert.deepEqual(noBook[i], rest, 'STORY record identical except for cites');
    }
  }
});

ok('ring buffer enforces KINGDOM_FEED_MAX cap', () => {
  const feed = createKingdomFeed();
  for (let i = 0; i < KINGDOM_FEED_MAX + 25; i += 1) {
    feed.pushEvent(Events.DICE_CAST, { assetIds: ['a'] }, { seq: i, bar: i, beat: 0 });
  }
  assert.equal(feed.depth(), KINGDOM_FEED_MAX);
  assert.equal(feed.records()[0].seq, 25);
});

console.log(`kingdomFeed.selfcheck: ${passed} checks passed`);
