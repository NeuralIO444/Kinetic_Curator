// node src/data/castChapter.selfcheck.mjs
// #2602 (Casting C7) — Book → Look → Voice: precedence (chapter > Look > Voice, lock > all), clamping, re-derivation.
import assert from 'node:assert/strict';
import { CHAPTERS } from './chapters.js';
import { CAST_MAX } from '../engine/cast.js';
import {
  HOUSE_CHAPTER_CAST,
  castForChapter,
  sanitizeChapterCast,
  clampLookCast,
  heroStyleWeights,
  castBookLookVoice,
  CHAPTER_STYLE_WEIGHT,
  CHAPTER_CAST_STOCK,
  VOICE_STYLE_LEAN,
} from './castChapter.js';

let n = 0;
const ok = (m) => console.log(`  ok ${++n} — ${m}`);
const id = 'now'; // no stock entry: the house default (ruled 2026-12-07)

{
  const a = castForChapter(id);
  assert.deepEqual(a, castForChapter(id), 'same chapter, same cast');
  assert.deepEqual(a.countRange, HOUSE_CHAPTER_CAST.countRange, 'the house default until C8 stock');
  assert.ok(a !== castForChapter(id) || Object.isFrozen(a));
  assert.equal(castForChapter(null), null);
  assert.equal(castForChapter('no-such-chapter'), null);
  assert.equal(castForChapter(undefined), null);
  ok('castForChapter: derived from the chapter alone (re-derives identically); no/unknown chapter → null');
}
{
  const s = sanitizeChapterCast({ style: 'swiss', countRange: [9, -3], roomRange: [2, 0.5] });
  assert.deepEqual([...s.countRange], [0, 9]);
  assert.deepEqual([...s.roomRange], [0.5, 1]);
  assert.equal(sanitizeChapterCast('x'), null);
  assert.deepEqual([...sanitizeChapterCast({ countRange: [0, 99] }).countRange], [0, 12], 'capped at CAST_MAX');
  ok('the door: ranges ordered and clamped, junk → null');
}
{
  const c = castForChapter(id); // count 1..5, room 0.2..0.6
  const lp = { castCount: 9, castRoom: 0.05, mode: 'grid' };
  const out = clampLookCast(lp, c);
  assert.equal(out.castCount, 5);
  assert.equal(out.castRoom, 0.2);
  assert.equal(lp.castCount, 9, 'the input is not mutated');
  const inside = { castCount: 3, castRoom: 0.4 };
  assert.equal(clampLookCast(inside, c), inside, 'already inside → same object');
  const bare = { mode: 'grid' };
  assert.equal(clampLookCast(bare, c), bare, 'a Look without cast keys gets none added');
  assert.equal(clampLookCast(lp, null), lp, 'no chapter → unclamped');
  ok('a Look is clamped into the chapter ranges; no chapter → unclamped; no key is added');
}
{
  const c = castForChapter(id);
  const lp = { castCount: 9, castRoom: 0.05 };
  const out = clampLookCast(lp, c, { castCount: true });
  assert.equal(out.castCount, 9, 'a locked count is never clamped');
  assert.equal(out.castRoom, 0.2, 'the unlocked dial still clamps');
  assert.equal(clampLookCast(lp, c, { castCount: true, castRoom: true }), lp);
  ok('a locked dial beats the chapter');
}
{
  const c = sanitizeChapterCast({ style: 'swiss', countRange: [1, 4], roomRange: [0.1, 0.5] });
  const w = heroStyleWeights(c, ['swiss', 'op']);
  assert.equal(w.swiss, CHAPTER_STYLE_WEIGHT + VOICE_STYLE_LEAN);
  assert.equal(w.op, VOICE_STYLE_LEAN);
  assert.deepEqual({ ...heroStyleWeights(null, null) }, {});
  assert.deepEqual({ ...heroStyleWeights(null, ['op']) }, { op: VOICE_STYLE_LEAN });
  ok('a Voice only leans hero-style weights; the chapter sets the base');
}
{
  const lp = { castCount: 9, castRoom: 0.9 };
  const r = castBookLookVoice({ chapterId: id, layoutParams: lp, voiceStyleIds: ['op', 'x'] });
  assert.deepEqual([r.layoutParams.castCount, r.layoutParams.castRoom], [5, 0.6], 'chapter range wins over the Look');
  assert.ok(!('castCount' in r.styleWeights) && !('castRoom' in r.styleWeights), 'a Voice never sets count or room');
  const noChapter = castBookLookVoice({ chapterId: null, layoutParams: lp, voiceStyleIds: ['op'] });
  assert.equal(noChapter.layoutParams, lp, 'CHAOS / the opener (no chapter) leave the Look alone');
  const locked = castBookLookVoice({ chapterId: id, layoutParams: lp, locked: { castCount: true, castRoom: true } });
  assert.equal(locked.layoutParams, lp, 'lock beats all three');
  ok('precedence: chapter > Look > Voice, lock > all; no chapter clears the clamp');
}
{
  // C8 (#2603) — the stock: every chapter id is dealt a cast; each entry validates against CAST_MAX and its chapter
  for (const c of CHAPTERS) {
    const got = castForChapter(c.id);
    assert.ok(got, `${c.id} deals a cast`);
    const entry = CHAPTER_CAST_STOCK[c.id];
    if (!entry) {
      assert.equal(c.id, 'now', 'only Now (no style, the whole library) rides the house default');
      assert.deepEqual([...got.countRange], [...HOUSE_CHAPTER_CAST.countRange]);
      assert.deepEqual([...got.roomRange], [...HOUSE_CHAPTER_CAST.roomRange]);
      assert.equal(got.style, null);
      continue;
    }
    assert.equal(entry.style, c.style, `${c.id}: the style is the chapter's own Canon style`);
    const [cl, ch] = entry.countRange;
    const [rl, rh] = entry.roomRange;
    assert.ok(
      Number.isInteger(cl) && Number.isInteger(ch) && cl >= 0 && cl <= ch && ch <= CAST_MAX,
      `${c.id}: count within 0..CAST_MAX`,
    );
    assert.ok(rl >= 0 && rl <= rh && rh <= 1, `${c.id}: room within 0..1`);
    assert.deepEqual(
      [[...got.countRange], [...got.roomRange], got.style],
      [[cl, ch], [rl, rh], entry.style],
      `${c.id}: the door keeps the entry`,
    );
  }
  assert.deepEqual(
    Object.keys(CHAPTER_CAST_STOCK).sort(),
    CHAPTERS.filter((c) => c.style)
      .map((c) => c.id)
      .sort(),
    'one entry per styled chapter',
  );
  ok("the stock: every chapter deals a cast; entries valid against CAST_MAX; style = the chapter's own");
}
console.log(`castChapter.selfcheck: ${n} checks ok`);
