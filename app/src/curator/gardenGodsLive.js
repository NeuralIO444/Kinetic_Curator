// gardenGodsLive.js — DAVIS and LOIS at work in the garden, and INTERLOCK between them (the garden game, step 1). The rules are gardenGods.mjs, the
// gestures engine/choreo/godMoves.mjs.
//
// They walk the doorway every persona move walks: on a phrase, sized by the room, silent while the Director rests it, with
// an entry of the god's own library behind it, and one tap to undo. The motion is CHOREO's (askMove), so it is eased,
// limited and recorded in the take, and nothing here touches the document.
//
// THE ARTIST WINS. A hand on the layout, a roll or the undo lets the marks go home at once, and both gods keep off for 32 bars.
// A keep is not a hand: it is the artist taking a side.
import { on, Events } from '../composition/eventBus.js';
import { askLevel, askMove, choreoLevels, resetChoreo } from '../engine/choreo/score.mjs';
import { ANSWER_BARS, GODS, evenOut, godOf, leanTo, moveOf, placeOf, reachOf, sideWith } from './gardenGods.mjs';
import { lastMover, noteLastMove } from './lastMove.mjs';
import { createRoomGate } from './stageDoorway.mjs';
import { pickEntry } from './stageMoves.mjs';

export const GARDEN_HANDS_OFF_BARS = 32;
export const GARDEN_TAGS = Object.freeze(['layout', 'marks']);
const TIERS = Object.freeze(['t3', 't4']);
const BEATS_PER_BAR = 4;

let view = null;
const subs = new Set();
/** The last god's move: { who, bar, words, why, undoable } or null. */
export const getGardenView = () => view;
export function subscribeGarden(fn) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

/** The moves under way ease out; the levels anyone asked for stay where they are. */
function letMovesGo() {
  const levels = choreoLevels();
  resetChoreo();
  for (const [layer, v] of Object.entries(levels)) if (v !== 1) askLevel(layer, v);
}

/**
 * @param getTier     (persona) => 't1'..'t4' | null
 * @param isTaken     () => boolean   the artist locked the layout: the marks stay where they put them
 * @param getEntries  (persona, context, { seed, bar }, tags) => entries of his library, best first
 * @param ask         askMove; a test passes its own
 * @param letGo       () => void   call off what is under way
 * @returns { busy(), balance(), lean(by), stop() }   busy: a god's move stands, so no other big move may start
 */
export function startGardenGods({
  getTier,
  isTaken = () => false,
  getEntries,
  getSeed,
  isReplaying = () => false,
  ask = askMove,
  letGo = letMovesGo,
}) {
  const gate = createRoomGate();
  let room = null;
  let bar = 0;
  let balance = 0;
  let quietUntil = -Infinity;
  let act = null; // { god, until, off }: the last move, until a keep can no longer answer it
  let grewAt = null; // where DAVIS last grew, which LOIS answers

  const publish = (next) => {
    view = next;
    noteLastMove('garden', next ? next.bar : null);
    for (const f of [...subs]) f();
  };
  const stands = () => !!act && !act.off && bar < act.until;
  const callOff = () => {
    if (!stands()) return;
    act.off = true;
    letGo();
    if (view) publish({ ...view, undoable: false });
  };
  const forget = () => {
    callOff();
    act = null;
    grewAt = null;
    publish(null);
  };

  const maybeAct = () => {
    const god = godOf(bar, balance);
    if (!god || stands() || bar < quietUntil || gate.resting(bar)) return;
    try {
      // INTERLOCK is known through the two he stands between
      const known = GODS[god].side ? [god] : ['davis', 'lois'];
      if (!known.every((p) => TIERS.includes(getTier(p))) || isTaken()) return;
      const seed = Number(getSeed()) >>> 0;
      const context = {
        layers: { content: 1 },
        palette: 'any',
        intensity: gate.intensity(),
        room: { [god]: room?.[god] ?? null },
      };
      const why = pickEntry(getEntries(god, context, { seed, bar }, GARDEN_TAGS), seed, bar);
      if (!why) return; // no entry, no move
      const { move, beats, words, placed } = moveOf(god, seed, bar);
      const dir = placeOf(god, seed, bar, god === 'lois' ? grewAt : null); // for INTERLOCK: across the border
      if (ask(move, { beats, strength: reachOf(god, balance, gate.intensity()), dir, by: god }) === false) return;
      if (GODS[god].side) grewAt = god === 'davis' && placed ? dir : null; // a ring or a wave is the whole stage: nothing to answer across from
      act = { god, until: bar + Math.ceil(beats / BEATS_PER_BAR), off: false };
      publish({ who: god, bar, words, why: { cite: why.cite, title: why.title }, undoable: true });
    } catch (e) {
      console.error('[garden]', e);
    }
  };
  const handsOff = (_, meta) => {
    if (isReplaying() || meta?.cause === 'lean') return; // the lean is the room's own hand, not the artist's
    if (!stands()) return;
    quietUntil = bar + GARDEN_HANDS_OFF_BARS;
    callOff();
  };
  const kept = () => {
    if (isReplaying() || !act || act.off || bar >= act.until + ANSWER_BARS) return;
    balance = sideWith(balance, act.god);
  };

  const stops = [
    on(Events.DIRECTOR_ROOM, (said) => {
      room = said;
      gate.hear(said, bar);
    }),
    on(Events.CLOCK_BAR, (p) => {
      if (!p || !Number.isInteger(p.bar)) return;
      if (p.bar < bar) {
        // the counter started over: what was planned in the old numbers is off, the side the artist took is not
        gate.rebase();
        quietUntil = -Infinity;
        forget();
      } else balance = evenOut(balance, p.bar - bar);
      bar = p.bar;
      if (isReplaying()) {
        if (act) forget(); // the take speaks for itself
        return;
      }
      if (view?.undoable && !stands()) publish({ ...view, undoable: false });
      maybeAct();
    }),
    on(Events.KEEP_ADD, kept),
    ...[
      Events.LAYOUT_PARAM,
      Events.LAYOUT_PRESET,
      Events.LAYOUT_CURATE,
      Events.LAYOUT_VARY,
      Events.DICE_CAST,
      Events.MODE_LOAD,
      Events.MODE_REROLL,
    ].map((e) => on(e, handsOff)),
    on(Events.DAVIS_FAVORITE, (p, meta) => {
      if (p?.action === 'add') kept();
      if (p?.action === 'recall' || p?.action === 'morph') handsOff(p, meta);
    }),
    on(Events.PERSONA_UNDO, () => {
      if (lastMover() === 'garden') handsOff();
    }),
    on(Events.PROJECT_LOADED, () => {
      balance = 0;
      quietUntil = -Infinity;
      forget();
    }),
  ];
  return {
    busy: stands,
    balance: () => balance,
    /** A ghost the artist let in, or sided with, leans the garden a little. */
    lean(by) {
      balance = leanTo(balance, by);
    },
    stop() {
      for (const s of stops) s();
      forget();
    },
  };
}
