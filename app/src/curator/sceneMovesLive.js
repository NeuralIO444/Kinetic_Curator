// sceneMovesLive.js — DAVIS recolors the stage and LOIS plays a cover of its Look, on their own (persona plan step 7).
//
// Each moves once every 64 bars, on a phrase no other persona move uses, through the doorway's rules: silent while the
// Director rests the room, with an entry of his library behind it, and one tap to undo. The change itself is the app's own
// crossfade (the MIX dial), so it comes on as smoothly as the artist's own tap. The move after goes home.
//
// THE ARTIST WINS. A hand on the colours keeps DAVIS off them for 32 bars, a hand on the layout keeps LOIS off it, and
// colours the artist mixed themselves are never replaced. Coming home from a cover brings back their own dials, not the
// Look as it was dealt. Nothing here pushes an undo entry (#2095).
import { on, Events } from '../composition/eventBus.js';
import { createRoomGate } from './stageDoorway.mjs';
import { pickEntry } from './stageMoves.mjs';
import { lastMover, noteLastMove } from './lastMove.mjs';
import { nextCover, nextPalette, uncover } from './sceneMoves.mjs';

export const SCENE_EVERY_BARS = 64;
/** Phrases his stage moves (12 and 28 of 32) and LOIS's (8 and 24 of 32) never use. */
export const PALETTE_LANDS_AT = 36;
export const COVER_LANDS_AT = 52;
export const SCENE_HANDS_OFF_BARS = 32;
export const PALETTE_TAGS = Object.freeze(['color']);
export const COVER_TAGS = Object.freeze(['looks', 'layout']);
const TIERS = Object.freeze(['t3', 't4']);

let view = null;
const subs = new Set();
/** The last scene move: { who, bar, words, why, undoable } or null. */
export const getSceneView = () => view;
export function subscribeScene(fn) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

/**
 * @param getTier     (persona) => 't1'..'t4' | null
 * @param getColours  (standing) => { id, name } | null   the palette on stage; null = the artist's own colours, or a mix
 *                    is running (with `standing`, a mix does not hide it)
 * @param setPalette  (id) => void   no undo entry
 * @param getLook     (landing) => { composition, params } | null   null = the artist locked it, or a mix is running;
 *                    with `landing`, a persona's own Look still fading in counts as the one on stage
 * @param wearLook    (preset) => params   the layout it lands on; no undo entry
 * @param putBack     (params) => void   the artist's own layout again, by the same crossfade, no undo entry
 * @param getEntries  (persona, context, { seed, bar }, tags) => entries of his library, best first
 * @returns { stop() }
 */
export function startSceneMoves({
  getTier,
  getColours,
  setPalette,
  getLook,
  wearLook,
  putBack,
  getEntries,
  getSeed,
  isReplaying = () => false,
}) {
  const gate = createRoomGate();
  let room = null;
  let bar = 0;
  let last = null; // { move, back() } — what one tap takes back
  let writing = false; // our own write: not the artist
  const publish = (next) => {
    view = next;
    noteLastMove('scene', next ? next.bar : null);
    for (const f of [...subs]) f();
  };
  const own = (fn) => {
    writing = true;
    try {
      fn();
    } finally {
      writing = false;
    }
  };

  const palette = {
    who: 'davis',
    at: PALETTE_LANDS_AT,
    tags: PALETTE_TAGS,
    quietUntil: -Infinity,
    home: null, // { id, mine }: the artist's palette, and the one he put there
    plan(seed) {
      const now = getColours();
      if (!now) return null;
      if (palette.home && palette.home.mine !== now.id) palette.home = null; // the stage has moved on
      const { home } = palette;
      const to = home ? { id: home.id, name: home.name } : nextPalette({ id: now.id, seed, bar });
      if (!to) return null;
      return {
        words: home ? `back to ${to.name}` : `colours to ${to.name}`,
        go() {
          setPalette(to.id);
          palette.home = home ? null : { id: now.id, name: now.name, mine: to.id };
        },
        stands: () => getColours(true)?.id === to.id,
        back() {
          setPalette(now.id);
          palette.home = home;
        },
      };
    },
  };
  const cover = {
    who: 'lois',
    at: COVER_LANDS_AT,
    tags: COVER_TAGS,
    quietUntil: -Infinity,
    home: null, // { was, put }: the artist's layout before the cover, and the layout the cover made
    plan(seed) {
      const now = getLook();
      if (!now) return null;
      if (cover.home && cover.home.put.composition !== now.composition) cover.home = null;
      const { home } = cover;
      if (home)
        return {
          words: 'back to your Look',
          go() {
            putBack(uncover(now.params, home.was, home.put));
            cover.home = null;
          },
          stands: () => getLook(true)?.composition === home.was.composition,
          back() {
            putBack(uncover(getLook(true).params, home.put, home.was));
            cover.home = home;
          },
        };
      const to = nextCover({ composition: now.composition, seed, bar });
      if (!to) return null;
      return {
        words: `a cover: ${to.name}`,
        go() {
          cover.home = { was: now.params, put: wearLook(to) };
        },
        stands: () => getLook(true)?.composition === to.id,
        back() {
          putBack(uncover(getLook(true).params, cover.home.was, cover.home.put));
          cover.home = null;
        },
      };
    },
  };
  const MOVES = [palette, cover];

  const maybeMove = () => {
    const move = MOVES.find((m) => ((bar % SCENE_EVERY_BARS) + SCENE_EVERY_BARS) % SCENE_EVERY_BARS === m.at);
    if (!move || bar < move.quietUntil || gate.resting(bar)) return;
    try {
      if (!TIERS.includes(getTier(move.who))) return;
      const seed = Number(getSeed()) >>> 0;
      const step = move.plan(seed);
      if (!step) return;
      const context = {
        layers: { content: 1 },
        palette: 'any',
        canon: {},
        intensity: gate.intensity(),
        room: { [move.who]: room?.[move.who] ?? null },
      };
      const why = pickEntry(getEntries(move.who, context, { seed, bar }, move.tags), seed, bar);
      if (!why) return; // no entry, no move
      own(step.go);
      last = { move, step };
      publish({
        who: move.who,
        bar,
        words: step.words,
        why: { cite: why.cite, title: why.title },
        undoable: true,
      });
    } catch (e) {
      console.error('[scene moves]', e);
    }
  };
  /** The artist's hand on what `move` changes: it is theirs now, and he keeps off it for a while. */
  const handOn = (move) => (_, meta) => {
    if (writing || isReplaying() || meta?.cause === 'lean') return;
    move.quietUntil = bar + SCENE_HANDS_OFF_BARS;
    move.home = null;
    if (last?.move === move) {
      last = null;
      if (view) publish({ ...view, undoable: false });
    }
  };
  const forget = () => {
    for (const m of MOVES) {
      m.home = null;
      m.quietUntil = -Infinity;
    }
    last = null;
    publish(null);
  };
  const undo = () => {
    if (lastMover() !== 'scene' || !last) return;
    const { move, step } = last;
    last = null;
    move.quietUntil = bar + SCENE_HANDS_OFF_BARS;
    if (step.stands()) own(step.back);
    publish({ ...view, undoable: false });
  };

  const colours = handOn(palette);
  const layout = handOn(cover);
  const both = (p, meta) => {
    colours(p, meta);
    layout(p, meta);
  };
  const stops = [
    on(Events.DIRECTOR_ROOM, (said) => {
      room = said;
      gate.hear(said, bar);
    }),
    on(Events.CLOCK_BAR, (p) => {
      if (!p || !Number.isInteger(p.bar)) return;
      if (p.bar < bar) {
        gate.rebase();
        for (const m of MOVES) m.quietUntil = -Infinity;
        // the panel and the undo tell moves apart by their bar: an old one must not hide a new one on the same number
        last = null;
        publish(null);
      }
      bar = p.bar;
      // Cmd-Z, a roll or a lock took the move off the stage: there is nothing left to take back
      if (last && !last.step.stands()) {
        last = null;
        publish({ ...view, undoable: false });
      }
      if (!isReplaying()) maybeMove();
    }),
    ...[
      Events.PALETTE_SET_ID,
      Events.PALETTE_SWATCH,
      Events.PALETTE_BG,
      Events.PALETTE_INK,
      Events.PALETTE_OVERRIDES,
      Events.PALETTE_CLEAR_OVERRIDES,
      Events.PALETTE_COLOR_MODE,
      Events.PALETTE_LOCK,
      Events.PALETTE_HARMONY,
    ].map((e) => on(e, colours)),
    ...[
      Events.LAYOUT_PARAM,
      Events.LAYOUT_PRESET,
      Events.LAYOUT_CURATE,
      Events.LAYOUT_VARY,
      Events.MODE_LOAD,
      Events.MODE_REROLL,
    ].map((e) => on(e, layout)),
    ...[Events.DICE_CAST, Events.VOICE_LOAD].map((e) => on(e, both)),
    on(Events.DAVIS_FAVORITE, (p, meta) => {
      if (p?.action === 'recall' || p?.action === 'morph') both(p, meta);
    }),
    on(Events.PERSONA_UNDO, undo),
    on(Events.PROJECT_LOADED, forget),
  ];
  return {
    stop() {
      for (const s of stops) s();
      forget();
    },
  };
}
