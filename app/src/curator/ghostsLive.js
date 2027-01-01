// ghostsLive.js — the ghosts in the machine at work (the garden game, step 2). The rules are ghosts.mjs, the gestures
// engine/choreo/ghostMoves.mjs.
//
//   STIR   by itself, in one mark, for a few bars. It asks for nothing and changes nothing else. Left alone, it is gone.
//   IN     the artist touches that mark (a tap on the canvas; a drag pans the view). The ghost acts there for a phrase.
//   SIDE   with two rivals in, a touch on one of them sends the other home.
//
// The motion is CHOREO's, so it is eased, limited and recorded in the take, and nothing here touches the document.
//
// THE ARTIST WINS. A hand on the layout, a roll or the undo sends them away at once, for 32 bars. The Director's rest, a
// locked layout, a god's move and a playing take keep them still.
import { on, Events } from '../composition/eventBus.js';
import { askMove, dropMove } from '../engine/choreo/score.mjs';
import { takeSeenMarks } from '../engine/choreo/seen.mjs';
import { subscribeTap } from '../engine/pointerBus.mjs';
import {
  ACT_BARS,
  GHOSTS,
  GHOST_LEAN,
  SIDE_REACH,
  TOUCH_REACH,
  nearestSpot,
  pickSpot,
  spotsOf,
  stirAt,
  whoStirs,
} from './ghosts.mjs';
import { lastMover, noteLastMove } from './lastMove.mjs';
import { createRoomGate } from './stageDoorway.mjs';

export const GHOST_HANDS_OFF_BARS = 32;
const BEATS_PER_BAR = 4;
/** A mark that moves by itself is followed from bar to bar, as far as this (short sides). Past it, the ghost has lost it. */
const FOLLOW = 0.15;

let view = null;
const subs = new Set();
/** The ghost the panel speaks of: { who, bar, words, why, undoable } or null. */
export const getGhostView = () => view;
export function subscribeGhosts(fn) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

/**
 * @param isTaken     () => boolean   the artist locked the layout, or a crossfade owns the stage
 * @param isBusy      () => boolean   a god's move stands
 * @param getLayer    () => { id, turn }   the layer the artist works on, and the degrees it stands turned
 * @param getWhy      (persona, tags) => { cite, title } | null   an entry of its library
 * @param lean        (by) => void   the garden's balance, 1 all DAVIS
 * @param ask, drop   askMove and dropMove; takeMarks: takeSeenMarks. A test passes its own
 * @returns { here(), stop() }   here: [{ id, in, spot }]
 */
export function startGhosts({
  isTaken = () => false,
  isBusy = () => false,
  getLayer,
  getWhy = () => null,
  getSeed,
  isReplaying = () => false,
  lean = () => {},
  ask = askMove,
  drop = dropMove,
  takeMarks = takeSeenMarks,
}) {
  const gate = createRoomGate();
  let bar = 0;
  let quietUntil = -Infinity;
  let last = null;
  let ghosts = []; // { id, spot, in, until }: it stirs, or acts, up to that bar

  const publish = (next) => {
    view = next;
    noteLastMove('ghost', next ? next.bar : null);
    for (const f of [...subs]) f();
  };
  const say = (id, words, why = null) => publish({ who: id, bar, words, why, undoable: true });
  const sendAway = () => {
    if (!ghosts.length) return;
    drop('stir');
    for (const g of ghosts) if (g.in) drop(GHOSTS[g.id].move);
    ghosts = [];
    publish(null);
  };

  const stir = (g) => {
    ask('stir', { beats: BEATS_PER_BAR, strength: 1, spot: g.spot });
  };
  const onBar = () => {
    const marks = takeMarks(getLayer().id);
    const acting = ghosts.some((g) => g.in);
    ghosts = ghosts.filter((g) => bar < g.until);
    if (acting && !ghosts.some((g) => g.in) && view?.undoable) publish({ ...view, undoable: false });
    if (ghosts.length && (isTaken() || isBusy() || gate.resting(bar))) sendAway();
    for (const g of ghosts) {
      if (g.in) continue;
      const mark = marks && nearestSpot(spotsOf(marks), g.spot);
      if (!mark || Math.hypot(mark.x - g.spot.x, mark.y - g.spot.y) > FOLLOW) g.until = bar;
      else {
        g.spot = { x: mark.x, y: mark.y };
        stir(g);
      }
    }
    ghosts = ghosts.filter((g) => bar < g.until);
    if (view && !ghosts.length && !acting && view.undoable) publish(null); // it left as it came
    const now = stirAt(bar);
    if (!now || ghosts.length || !marks || bar < quietUntil || isTaken() || isBusy() || gate.resting(bar)) return;
    const seed = Number(getSeed()) >>> 0;
    const ids = whoStirs(seed, bar, last);
    for (const id of ids) {
      const spot = pickSpot(marks, seed, bar, ghosts[0]?.spot ?? null);
      if (spot) ghosts.push({ id, spot, in: false, until: bar + now.bars });
    }
    if (!ghosts.length) return;
    last = ids[0];
    ghosts.forEach(stir);
    say(
      ghosts[0].id,
      ghosts.length > 1 ? 'stirs, and an old rival with it. Touch one, or both' : 'stirs. Touch the mark that flickers',
    );
  };

  const letIn = (g) => {
    const { move, lean: side, tags, words } = GHOSTS[g.id];
    if (ask(move, { beats: ACT_BARS * BEATS_PER_BAR, strength: 1, spot: g.spot }) === false) return;
    g.in = true;
    // the bar it is on is already running: the act ends inside the last one
    g.until = bar + ACT_BARS + 1;
    drop('stir');
    for (const other of ghosts) if (!other.in) stir(other); // the drop was for this one only
    if (side) lean(side * GHOST_LEAN);
    let why = null;
    try {
      why = getWhy(g.id, tags);
    } catch {
      // a library that is not ready is no reason to stop
    }
    const both = ghosts.filter((o) => o.in).length > 1;
    say(g.id, both ? `${words}. Touch the one you side with` : words, why && { cite: why.cite, title: why.title });
  };
  const sideWith = (g) => {
    const foe = ghosts.find((o) => o !== g);
    drop(GHOSTS[foe.id].move);
    ghosts = [g];
    lean(GHOSTS[g.id].lean * GHOST_LEAN);
    say(g.id, 'stays, and the rival has left');
  };
  /** A tap on the canvas (pointerBus.mjs). */
  const touched = ({ x, y, W, H }) => {
    if (!ghosts.length || isReplaying()) return;
    const unit = Math.min(W, H);
    const a = (-(getLayer().turn || 0) * Math.PI) / 180; // the marks were read before their layer was turned
    const [px, py] = [(x - W / 2) / unit, (y - H / 2) / unit];
    const at = { x: px * Math.cos(a) - py * Math.sin(a), y: px * Math.sin(a) + py * Math.cos(a) };
    const within = (list, reach) =>
      list
        .map((g) => ({ g, d: Math.hypot(g.spot.x - at.x, g.spot.y - at.y) }))
        .filter((r) => r.d <= reach)
        .sort((p, q) => p.d - q.d)[0]?.g;
    const waiting = within(
      ghosts.filter((g) => !g.in),
      TOUCH_REACH,
    );
    if (waiting) letIn(waiting);
    else if (ghosts.length > 1 && ghosts.every((g) => g.in)) {
      const one = within(ghosts, SIDE_REACH);
      if (one) sideWith(one);
    }
  };
  const handsOff = (_, meta) => {
    if (isReplaying() || meta?.cause === 'lean' || !ghosts.length) return; // the lean is the room's own hand
    quietUntil = bar + GHOST_HANDS_OFF_BARS;
    sendAway();
  };

  const stops = [
    subscribeTap(touched),
    on(Events.DIRECTOR_ROOM, (said) => gate.hear(said, bar)),
    on(Events.CLOCK_BAR, (p) => {
      if (!p || !Number.isInteger(p.bar)) return;
      if (p.bar < bar) {
        gate.rebase(); // the counter started over: what was planned in the old numbers is off
        quietUntil = -Infinity;
        sendAway();
      }
      bar = p.bar;
      if (isReplaying()) sendAway();
      else onBar();
    }),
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
      if (p?.action === 'recall' || p?.action === 'morph') handsOff(p, meta);
    }),
    on(Events.PERSONA_UNDO, () => {
      if (lastMover() === 'ghost') handsOff();
    }),
    on(Events.PROJECT_LOADED, () => {
      quietUntil = -Infinity;
      sendAway();
      publish(null);
    }),
  ];
  return {
    here: () => ghosts.map(({ id, in: isIn, spot }) => ({ id, in: isIn, spot })),
    stop() {
      for (const s of stops) s();
      sendAway();
      publish(null);
    },
  };
}
