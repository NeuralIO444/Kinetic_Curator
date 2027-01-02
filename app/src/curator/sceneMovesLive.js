// sceneMovesLive.js — DAVIS recolors the stage and LOIS plays a cover of its Look, on their own (persona plan step 7);
// DAVIS also evolves the layout and plays a phrase of pictures, and LOIS brings one of the artist's keeps back (its last part).
//
// Each moves once every 64 bars, on a phrase no other persona move uses, through the doorway's rules: silent while the
// Director rests the room, with an entry of his library behind it, and one tap to undo. The change itself is the app's own
// crossfade (the MIX dial), so it comes on as smoothly as the artist's own tap. The move after goes home.
//
// THE ARTIST WINS. A hand on the colours keeps DAVIS off them for 32 bars, a hand on the layout keeps LOIS off it, and
// colours the artist mixed themselves are never replaced. Coming home from a cover brings back their own dials, not the
// Look as it was dealt. Nothing here pushes an undo entry (#2095).
import { on, Events } from '../composition/eventBus.js';
import { admitDoorwayMove, createRoomGate } from './stageDoorway.mjs';
import { pickEntry } from './stageMoves.mjs';
import { lastMover, noteLastMove } from './lastMove.mjs';
import { evolved, nextCover, nextKeep, nextPalette, uncover, wears } from './sceneMoves.mjs';

export const SCENE_EVERY_BARS = 64;
/** Phrases his stage moves (12 and 28 of 32) and LOIS's (8 and 24 of 32) never use. */
export const PALETTE_LANDS_AT = 36;
export const COVER_LANDS_AT = 52;
/** DAVIS evolves two dials of the layout, and LOIS lays one of the artist's keeps under today's colours. */
export const EVOLVE_LANDS_AT = 4;
export const KEEP_LANDS_AT = 20;
/** DAVIS plays a phrase: three turns of the picture, two bars each, and home. Once in 128 bars. */
export const PHRASE_LANDS_AT = 13;
export const PHRASE_EVERY_BARS = 128;
export const PHRASE_TURNS = 3;
export const PHRASE_STEP_BARS = 2;
export const SCENE_HANDS_OFF_BARS = 32;
export const PALETTE_TAGS = Object.freeze(['color']);
export const COVER_TAGS = Object.freeze(['looks', 'layout']);
export const EVOLVE_TAGS = Object.freeze(['layout', 'marks']);
export const KEEP_TAGS = Object.freeze(['keep']);
export const PHRASE_TAGS = Object.freeze(['motion', 'beat']);
const TIERS = Object.freeze(['t3', 't4']);

const samePicture = (a, b) =>
  !!a && !!b && a.seed === b.seed && JSON.stringify(a.seedOffsets) === JSON.stringify(b.seedOffsets);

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
 * @param putBack     (params) => params   the artist's own layout again, by the same crossfade, no undo entry
 * @param getLocked   () => { key: true }   the dials the artist locked
 * @param getPicture  (whoever) => { seed, seedOffsets } | null   null = the artist's own EVOLVE, PHRASE or hits queue runs it
 *                    (with `whoever`, the picture all the same)
 * @param setPicture  ({ seed, seedOffsets }) => void   no undo entry
 * @param getKeeps    () => the artist's favorites
 * @param wearKeep    (keep) => params   its layout under today's colours and marks, by the same crossfade, no undo entry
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
  getLocked = () => ({}),
  getPicture = () => null,
  setPicture = () => {},
  getKeeps = () => [],
  wearKeep = (keep) => keep.config.layout,
  getEntries,
  getSeed,
  isReplaying = () => false,
  mayMove = null, // CHOREO step 5 (#3081): shared 16-bar big-move admission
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
      if (!now || borrowed(cover)) return null;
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
            cover.home = { ...home, since: bar };
          },
        };
      const to = nextCover({ composition: now.composition, seed, bar });
      if (!to) return null;
      return {
        words: `a cover: ${to.name}`,
        go() {
          cover.home = { was: now.params, put: wearLook(to), since: bar };
        },
        stands: () => getLook(true)?.composition === to.id,
        back() {
          putBack(uncover(getLook(true).params, cover.home.was, cover.home.put));
          cover.home = null;
        },
      };
    },
  };
  const evolve = {
    who: 'davis',
    at: EVOLVE_LANDS_AT,
    tags: EVOLVE_TAGS,
    quietUntil: -Infinity,
    home: null, // { was, put }
    plan(seed) {
      const now = getLook();
      if (!now || borrowed(evolve)) return null;
      const { home } = evolve;
      if (home && !wears(now.params, home.was, home.put)) {
        evolve.home = null; // everything he turned has been moved since
        return null;
      }
      const to = home
        ? uncover(now.params, home.was, home.put)
        : evolved(now.params, { seed, bar, intensity: gate.intensity(), locked: getLocked() });
      if (!to) return null;
      let put = null;
      return {
        words: home ? 'the layout back to yours' : 'evolves the layout a little',
        go() {
          put = putBack(to);
          evolve.home = home ? null : { was: now.params, put, since: bar };
        },
        stands() {
          const on = getLook(true);
          return !!on && wears(on.params, now.params, put);
        },
        back() {
          putBack(uncover(getLook(true).params, now.params, put));
          evolve.home = home && { ...home, since: bar };
        },
      };
    },
  };
  const keep = {
    who: 'lois',
    at: KEEP_LANDS_AT,
    tags: KEEP_TAGS,
    quietUntil: -Infinity,
    home: null, // { was, put, pic, worn, since }: the layout before and after, and the picture before and after
    plan(seed) {
      const now = getLook();
      const pic = getPicture();
      if (!now || !pic || borrowed(keep)) return null;
      if (keep.home && !samePicture(keep.home.worn, pic)) keep.home = null;
      const { home } = keep;
      const lay = (picture, wear) => {
        setPicture(picture);
        return wear();
      };
      if (home)
        return {
          words: 'back to your picture',
          go() {
            lay(home.pic, () => putBack(uncover(now.params, home.was, home.put)));
            keep.home = null;
          },
          stands: () => samePicture(getPicture(), home.pic) && !!getLook(true),
          back() {
            lay(pic, () => putBack(uncover(getLook(true).params, home.put, home.was)));
            keep.home = { ...home, since: bar };
          },
        };
      const to = nextKeep(getKeeps(), { seed, bar });
      if (!to) return null;
      return {
        words: 'one of your keeps, in these colours',
        go() {
          keep.home = { was: now.params, put: lay(to, () => wearKeep(to)), pic, worn: getPicture(), since: bar };
        },
        stands: () => samePicture(getPicture(), keep.home?.worn) && !!getLook(true),
        back() {
          const { was, put } = keep.home;
          lay(pic, () => putBack(uncover(getLook(true).params, was, put)));
          keep.home = null;
        },
      };
    },
  };
  /** One of them at a time has the artist's layout out on loan, so each goes home to what the artist left. */
  const borrowed = (me) => [cover, evolve, keep].some((m) => m !== me && m.home);

  let run = null; // the phrase being played: { from, pic, mine }, `mine` being the picture he put there
  const phrase = {
    who: 'davis',
    at: PHRASE_LANDS_AT,
    every: PHRASE_EVERY_BARS,
    tags: PHRASE_TAGS,
    quietUntil: -Infinity,
    home: null,
    plan() {
      const pic = getPicture();
      if (!pic) return null;
      const from = bar;
      return {
        words: `plays a phrase: ${PHRASE_TURNS} turns of your picture`,
        go() {
          run = { from, pic, mine: null };
          turn(1);
        },
        stands: () => !!run && samePicture(getPicture(true), run.mine),
        back: endPhrase,
      };
    },
  };
  const turn = (n) => {
    setPicture({ ...run.pic, seed: (run.pic.seed + n) % 1000000 });
    run.mine = getPicture(true);
  };
  /** The picture the phrase started from, unless the artist has rolled another one meanwhile. */
  const endPhrase = () => {
    if (run && samePicture(getPicture(true), run.mine)) setPicture(run.pic);
    run = null;
  };
  const stepPhrase = () => {
    if (!run || (bar - run.from) % PHRASE_STEP_BARS) return;
    const n = 1 + (bar - run.from) / PHRASE_STEP_BARS;
    if (!samePicture(getPicture(true), run.mine)) run = null;
    else if (n > PHRASE_TURNS || !getPicture())
      own(endPhrase); // the artist's own driver came on: home first
    else own(() => turn(n));
  };
  const MOVES = [palette, cover, evolve, keep, phrase];
  const landsNow = (m) => {
    const every = m.every ?? SCENE_EVERY_BARS;
    return ((bar % every) + every) % every === m.at;
  };

  /** A loan is always paid back: when its return was missed (its owner went off duty, or the room was resting), the layout
   *  goes home on the first bar it can, so it never keeps the others waiting. */
  const settleLoans = () => {
    const late = [cover, evolve, keep].find((m) => m.home && bar - m.home.since > SCENE_EVERY_BARS);
    if (!late || run || gate.resting(bar)) return; // a phrase holds the picture: it goes home first
    try {
      const step = late.plan(Number(getSeed()) >>> 0);
      if (!step || late.home === null) return; // the stage has moved on: there was nothing left to bring home
      own(step.go);
      if (last?.move !== late) return; // another move's line and its undo stay
      last = null;
      publish(null);
    } catch (e) {
      console.error('[scene moves]', e);
    }
  };
  const maybeMove = () => {
    const move = MOVES.find(landsNow);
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
      // Returning a loaned palette/layout home is never blocked by the 16-bar big-move cap
      if (!admitDoorwayMove({ by: move.who, big: !move.home, gate, bar, mayMove }).ok) return; // CHOREO step 5 (#3081)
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
    run = null;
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
  const layouts = [cover, evolve, keep].map(handOn);
  const layout = (p, meta) => {
    for (const f of layouts) f(p, meta);
  };
  const both = (p, meta) => {
    colours(p, meta);
    layout(p, meta);
  };
  const stops = [
    // REC starts the clock over before its first bar: the take opens on the artist's own picture
    on(Events.CLOCK_RESTART, () => {
      if (run && !isReplaying()) own(endPhrase);
    }),
    on(Events.DIRECTOR_ROOM, (said) => {
      room = said;
      gate.hear(said, bar);
    }),
    on(Events.CLOCK_BAR, (p) => {
      if (!p || !Number.isInteger(p.bar)) return;
      if (p.bar < bar) {
        gate.rebase();
        for (const m of MOVES) {
          m.quietUntil = -Infinity;
          if (m.home?.since !== undefined) m.home.since = p.bar; // counted from here, in the new bars
        }
        // the panel and the undo tell moves apart by their bar: an old one must not hide a new one on the same number
        last = null;
        if (isReplaying()) run = null;
        else own(endPhrase);
        publish(null);
      }
      bar = p.bar;
      if (!isReplaying()) {
        settleLoans();
        stepPhrase();
      }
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
