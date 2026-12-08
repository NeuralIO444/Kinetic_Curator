// castChapter.js — Casting C7 (#2602): Book → Look → Voice. The chapter that lands sets the casting; a Look adjusts
// only inside the chapter's range; a Voice only leans which hero styles are picked; a locked dial beats all three
// (spec rule 11). Browser-safe, pure.
//
// The chapter cast is DERIVED from the chapter id alone (the world's chapter-memory pattern, data/world.js): nothing is
// stored, so a replay of the landing re-derives the same cast. No chapter standing (CHAOS / the opener) → no chapter
// cast → nothing clamps. Per-chapter stock is C8 (below); a chapter without an entry deals the house default.

import { chapterById } from './chapters.js';
import { CAST_MAX } from '../engine/cast.js';

/** The house default a chapter deals until C8's stock lands. Modest values — Choices for Matt. */
export const HOUSE_CHAPTER_CAST = Object.freeze({
  style: null, // no hero-style lean from the chapter
  countRange: Object.freeze([1, 5]),
  roomRange: Object.freeze([0.2, 0.6]),
});

/**
 * Per-chapter stock (C8, #2603), by chapter id: `{ style, countRange, roomRange }`. `style` is the chapter's own Canon
 * style; the ranges are modest drafts (Choices for Matt in the PR): a tight count with high room reads Swiss / Japan,
 * a wide count with little room reads Memphis / Grunge. `now` names no style and stands on the whole library, so it has
 * no entry and deals the house default (ruled 2026-12-07: count 1–5, room 0.2–0.6, no lean) — as does any chapter
 * without an entry.
 */
export const CHAPTER_CAST_STOCK = Object.freeze({
  marks: Object.freeze({ style: 'marks', countRange: Object.freeze([2, 6]), roomRange: Object.freeze([0.15, 0.5]) }),
  engraving: Object.freeze({
    style: 'engraved',
    countRange: Object.freeze([1, 4]),
    roomRange: Object.freeze([0.3, 0.7]),
  }),
  bauhaus: Object.freeze({
    style: 'bauhaus',
    countRange: Object.freeze([2, 5]),
    roomRange: Object.freeze([0.25, 0.6]),
  }),
  swiss: Object.freeze({ style: 'swiss', countRange: Object.freeze([1, 3]), roomRange: Object.freeze([0.45, 0.8]) }),
  'op-art': Object.freeze({ style: 'op', countRange: Object.freeze([2, 6]), roomRange: Object.freeze([0.15, 0.45]) }),
  japan: Object.freeze({ style: 'japanese', countRange: Object.freeze([1, 3]), roomRange: Object.freeze([0.4, 0.8]) }),
  memphis: Object.freeze({ style: 'memphis', countRange: Object.freeze([3, 8]), roomRange: Object.freeze([0.1, 0.4]) }),
  grunge: Object.freeze({ style: 'grunge', countRange: Object.freeze([3, 9]), roomRange: Object.freeze([0.05, 0.35]) }),
});
const num = (v, lo, hi, def) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};
function range(raw, lo, hi, def, int) {
  const a = Array.isArray(raw) ? raw : def;
  let x = num(a[0], lo, hi, def[0]);
  let y = num(a[1], lo, hi, def[1]);
  if (int) {
    x = Math.round(x);
    y = Math.round(y);
  }
  return Object.freeze(x <= y ? [x, y] : [y, x]);
}

/** The door: a raw chapter cast → `{ style, countRange, roomRange }`, or null for a non-object. */
export function sanitizeChapterCast(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return Object.freeze({
    style: typeof raw.style === 'string' && raw.style ? raw.style : null,
    countRange: range(raw.countRange, 0, CAST_MAX, HOUSE_CHAPTER_CAST.countRange, true),
    roomRange: range(raw.roomRange, 0, 1, HOUSE_CHAPTER_CAST.roomRange, false),
  });
}

/** The cast a chapter deals on landing; null for no chapter / an unknown one. Same chapter → same cast, always. */
export function castForChapter(chapterId) {
  if (typeof chapterId !== 'string' || !chapterById(chapterId)) return null;
  return sanitizeChapterCast(CHAPTER_CAST_STOCK[chapterId] || HOUSE_CHAPTER_CAST);
}

/**
 * A Look's castCount / castRoom clamped into the standing chapter's ranges. No chapter cast → the params come back
 * untouched (same object). A key the Look does not carry stays absent (no default key is added — no hash move), and a
 * LOCKED dial is never touched (lock beats the chapter).
 */
export function clampLookCast(layoutParams, chapterCast, locked = null) {
  if (!layoutParams || !chapterCast) return layoutParams;
  let out = layoutParams;
  const put = (k, v) => {
    if (out === layoutParams) out = { ...layoutParams };
    out[k] = v;
  };
  if (Number.isFinite(layoutParams.castCount) && !(locked && locked.castCount)) {
    const [lo, hi] = chapterCast.countRange;
    const v = Math.min(hi, Math.max(lo, layoutParams.castCount));
    if (v !== layoutParams.castCount) put('castCount', v);
  }
  if (Number.isFinite(layoutParams.castRoom) && !(locked && locked.castRoom)) {
    const [lo, hi] = chapterCast.roomRange;
    const v = Math.min(hi, Math.max(lo, layoutParams.castRoom));
    if (v !== layoutParams.castRoom) put('castRoom', v);
  }
  return out;
}

/** The weight a style gets from each source. The chapter sets the base; a Voice only leans on top of it. */
export const CHAPTER_STYLE_WEIGHT = 2;
export const VOICE_STYLE_LEAN = 1;

/**
 * Hero-style weights: the chapter's style leans CHAPTER_STYLE_WEIGHT, each of the Voice's `styles` adds VOICE_STYLE_LEAN
 * (the Voice never sets count or room — this returns weights only). `{ [styleId]: weight }`, frozen; {} when neither
 * leans, so a voiceless, chapterless stage is unweighted.
 */
export function heroStyleWeights(chapterCast, voiceStyleIds) {
  const w = {};
  if (chapterCast && chapterCast.style) w[chapterCast.style] = CHAPTER_STYLE_WEIGHT;
  for (const s of Array.isArray(voiceStyleIds) ? voiceStyleIds : []) {
    if (typeof s === 'string' && s) w[s] = (w[s] || 0) + VOICE_STYLE_LEAN;
  }
  return Object.freeze(w);
}

/**
 * Book → Look → Voice in one call: `{ castCount?, castRoom?, styleWeights }`. Precedence: chapter (the range) > Look
 * (the value inside it) > Voice (the style lean only); a locked dial beats all three (it keeps whatever stands).
 */
export function castBookLookVoice({ chapterId, layoutParams, locked = null, voiceStyleIds = null }) {
  const chapterCast = castForChapter(chapterId);
  const lp = clampLookCast(layoutParams, chapterCast, locked);
  return { layoutParams: lp, chapterCast, styleWeights: heroStyleWeights(chapterCast, voiceStyleIds) };
}
