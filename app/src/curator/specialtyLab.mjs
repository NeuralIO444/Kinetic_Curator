// specialtyLab.mjs — what WET LAB deals while a specialist is picked (Matt, 2026-12-23: "Shape what the lab deals").
//
// The lab still deals, and the artist still chooses what to keep: a persona only makes its own kind of thing come up more
// often. It saves nothing. With nobody picked (or DAVIS or LOIS) every hand is the one the lab always dealt.
//
// `styles` and `tags` are the library's own words (data/assetStyle.js), read off each persona file.
//
// Pure: no store, no clock, no random. The same seed, press and persona deal the same hand.
import { assetRecord, assetStyle } from '../data/assetStyle.js';

const lean = (styles, tags) => Object.freeze({ styles: Object.freeze(styles), tags: Object.freeze(tags) });

/** One row per specialist. QUEEN, GOVERNOR, TASTE and TE have none: they hold no brush. */
export const LAB_LEANS = Object.freeze({
  anadol: lean(['organic'], ['wave', 'dot', 'network']),
  stock: lean(['organic', 'op'], ['spiral', 'wave', 'ring']),
  oxman: lean(['organic'], ['blob', 'leaf', 'root', 'branch']),
  menkman: lean(['pixel', 'techno'], ['pixel', 'grid', 'dash']),
  reas: lean(['op', 'organic'], ['circle', 'line', 'network']),
  molnar: lean(['swiss', 'op'], ['square', 'line', 'grid']),
  mohr: lean(['swiss', 'techno'], ['line', 'polygon', 'cross']),
  benjamin: lean(['bauhaus', 'swiss'], ['triangle', 'polygon', 'square']),
  haeckel: lean(['engraved', 'organic'], ['organism', 'crystal', 'seed']),
  carson: lean(['grunge'], ['print', 'letter', 'doodle']),
  ashworth: lean(['swiss', 'grunge'], ['print', 'glyph', 'arrow']),
  greiman: lean(['memphis', 'techno'], ['hud', 'grid', 'arrow']),
});

/** A leaning hand is chosen from a deal this many times wider. */
export const LEAN_WIDER = 3;
/** The share of a hand that may lean. The rest stays as it was dealt, so there is always something unexpected. */
export const LEAN_SHARE = 2 / 3;
/** With the style pill on ANY, one press in this many is dealt as ever. */
export const LEAN_OPEN_EVERY = 3;

/** Who leans on this press: { id, styles, tags } or null. With a voice and a horn both picked, they take turns. */
export function leanFor(picked, press) {
  const ids = (picked || []).filter((id) => typeof id === 'string' && Object.hasOwn(LAB_LEANS, id));
  if (!ids.length) return null;
  const id = ids[press % ids.length];
  return { id, ...LAB_LEANS[id] };
}

/** How much one library shape is the persona's kind of thing: 0 = not at all. */
export function assetLean(who, asset) {
  if (!who || !asset) return 0;
  const tags = assetRecord(asset).tags.filter((t) => who.tags.includes(t)).length;
  return (who.styles.includes(assetStyle(asset)) ? 2 : 0) + Math.min(2, tags);
}

/**
 * `want` candidates out of a wider hand: up to two thirds are the ones that lean most, best first, and the rest are the next
 * ones as they were dealt. When nothing leans it is the hand the narrower deal gives.
 */
export function leanHand(wide, want, scoreOf) {
  const scored = wide.map((candidate, i) => ({ candidate, i, score: scoreOf(candidate) }));
  const own = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, Math.round(want * LEAN_SHARE));
  const rest = scored.filter((s) => !own.includes(s)).slice(0, want - own.length);
  return [...own, ...rest].map((s) => s.candidate);
}

/** The style to deal when the pill stands on ANY: one of the persona's own that can be dealt, or `scope` itself. */
export function leanScope(who, scope, any, open, press) {
  if (!who || scope !== any || press % LEAN_OPEN_EVERY === LEAN_OPEN_EVERY - 1) return scope;
  const own = who.styles.filter((s) => open.includes(s));
  return own.length ? own[press % own.length] : scope;
}
