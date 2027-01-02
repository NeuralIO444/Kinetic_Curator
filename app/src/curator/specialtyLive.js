// specialtyLive.js — the persona the artist picked works in its own area: touch and the ACCUM shader effects (specialties.mjs).
//
// Matt, 2026-12-23: "Only the one I pick"; touch is "How the stage answers my finger"; shaders "Also bring one effect in".
//
//   TOUCH     a standing setting. On the phrase after it is picked the swarm's answer to the finger eases to the persona's,
//             and it stays until the artist lets the persona go. The finger itself is always the artist's.
//   SHADERS   once in 16 bars one effect moves for one phrase and goes home. With ACCUM off it is brought in alone: the
//             effect rises from nothing, and at the end it falls to nothing before ACCUM goes off again.
//
//   FIT       INTERLOCK, the third director, needs no picking: he answers the others with one small step (escherFit.mjs).
//
// EVERY DIAL IS BORROWED. The artist's own value is kept beside the one written, and it goes back when the phrase is over,
// when the persona is let go, on undo, and on a layer switch. An undo entry holds the artist's value.
//
// THE ARTIST WINS. A dial they move, by hand or by a new Look, is theirs for 32 bars. A locked dial is never touched. The
// Director's rest keeps the persona still, and a take plays back without it.
import { on, Events } from '../composition/eventBus.js';
import { addUndoSettle } from '../state/history.js';
import { GLIDE_BEATS, GLIDE_STEP_MS, admitDoorwayMove, createRoomGate, easeInOut } from './stageDoorway.mjs';
import { ANSWER_BARS, FIT_BEATS, FIT_DIALS, FIT_REST_BARS, PHRASE, answersOn, mayStep, nextFit } from './escherFit.mjs';
import { getGardenView } from './gardenGodsLive.js';
import { lastMoveBar, lastMoveBut, lastMover, noteLastMove } from './lastMove.mjs';
import {
  BRING_IN_HOLD,
  SPECIALTY_CONTROLS,
  dialNow,
  effectWords,
  nextEffect,
  specialtyOf,
  touchMoves,
} from './specialties.mjs';

/** Shader moves land every 16 bars, on phrases DAVIS (12, 28), LOIS (8, 24) and the scene moves (4, 20, 36, 52) leave free. */
export const SHADER_EVERY_BARS = 16;
export const SPECIALTY_PHRASE_BARS = 4;
/** An effect is in for one phrase, its way out included, so it is gone before the next persona's move lands. */
export const EFFECT_HOLD_BARS = 3;
/** The way home is a beat shorter than a bar, so it is over when the next bar begins. */
const HOME_BEATS = 3;
export const SPECIALTY_HANDS_OFF_BARS = 32;

const AREAS = Object.freeze(['touch', 'shader', 'fit']);
const FITTER = 'escher';
const ACCUM = 'accumulation';
const HOLD = 'accumulationFade';
const EFFECT_KEYS = Object.freeze(
  Object.keys(SPECIALTY_CONTROLS).filter((key) => SPECIALTY_CONTROLS[key].area === 'shader' && key !== HOLD),
);
const areaOf = (key) => (key === ACCUM ? 'shader' : SPECIALTY_CONTROLS[key]?.area);

let view = null;
const subs = new Set();
/** The specialist's last move: { who, bar, words, why, undoable } or null. */
export const getSpecialtyView = () => view;
export function subscribeSpecialty(fn) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

/**
 * @param getWho      () => string[]   the personas the artist has picked, the one with the stage first
 * @param getStage    () => { params, locked, layerId, swarm, shaders } | null   null = a crossfade owns the dials. `swarm`: this
 *                    layer's marks answer the finger. `fits`: which of INTERLOCK's dials this layout takes. `totem`: it is TOTEM. `shaders`: ACCUM can show (not shed, no scan or stamp trail on it)
 * @param setParam    (key, value) => void   a programmatic layout write, no undo entry
 * @param mendLayer   (layerId, fix) => void   `fix(params)` gives a layer the artist has left its own values back
 * @param getWhy      (persona, tags) => { cite, title } | null   an entry of its library, when it has one for this
 * @param getSeed     () => number
 * @param getBpm      () => number
 * @param isReplaying () => boolean
 * @param every       (fn, ms) => cancel   the ease's timer; absent = a move lands whole
 * @returns { stop() }
 */
export function startSpecialty({
  getWho,
  getStage,
  setParam,
  mendLayer = () => {},
  getWhy = () => null,
  getSeed,
  getBpm,
  isReplaying = () => false,
  every = null,
  mayMove = null, // CHOREO step 5 (#3081): shared 16-bar big-move admission
}) {
  const gate = createRoomGate();
  let bar = 0;
  const loans = new Map(); // key -> { home, mine, who, layerId }: what is borrowed, and the value we last wrote
  const quiet = new Map(); // key -> the bar until which it is the artist's
  const glides = new Map(); // area -> cancel
  const homing = new Set(); // the areas whose glide is on its way home
  const fit = { seq: 0, heard: -Infinity, stepped: -Infinity, turn: 0 }; // whose move he heard last, and his own place
  let effect = null; // { until, who, brought } while a shader move stands

  const publish = (next) => {
    view = next;
    noteLastMove('specialist', next ? next.bar : null);
    for (const f of [...subs]) f();
  };
  const spent = (area) => {
    if (view?.area === area && view.undoable) publish({ ...view, undoable: false });
  };
  const at = (params, key) => (key === ACCUM ? params[ACCUM] === true : dialNow(params, key));
  const borrowed = (area) => [...loans].filter(([key]) => areaOf(key) === area);

  /** A dial that no longer reads what we wrote has been moved by someone else: it is theirs now. */
  const checkLoans = (stage) => {
    let dealt = false;
    for (const [key, loan] of loans) {
      // INTERLOCK's dial, locked: it stays where the artist locked it
      if (areaOf(key) === 'fit' && stage.locked[key]) {
        loans.delete(key);
        spent('fit');
        continue;
      }
      if (loan.layerId !== stage.layerId || Object.is(at(stage.params, key), loan.mine)) continue;
      loans.delete(key);
      quiet.set(key, bar + SPECIALTY_HANDS_OFF_BARS);
      spent(areaOf(key));
      if (areaOf(key) === 'shader') dealt = true;
    }
    // a new Look dealt the effects: a dial that stands at 0 may be the Look's own 0 now, and an ACCUM
    // that is on may be its own too, so nothing is put over either
    if (dealt) for (const [key, loan] of borrowed('shader')) if (loan.mine === 0 || key === ACCUM) loans.delete(key);
  };
  const read = () => {
    const stage = getStage();
    if (stage) {
      mend(stage);
      checkLoans(stage);
    }
    return stage;
  };
  const write = (key, value, who, stage) => {
    if (!loans.has(key)) loans.set(key, { home: at(stage.params, key), mine: null, who, layerId: stage.layerId });
    const loan = loans.get(key);
    setParam(key, value);
    loan.mine = at(getStage()?.params ?? { [key]: value }, key);
  };
  const stopGlide = (area) => {
    homing.delete(area);
    glides.get(area)?.();
    glides.delete(area);
  };

  /** Ease borrowed dials to `moves` ([{ key, value }]) over `beats`, then `done`. */
  const ease = (area, moves, beats = GLIDE_BEATS, done = () => {}) => {
    stopGlide(area);
    const from = new Map(moves.map(({ key }) => [key, loans.get(key).mine]));
    const step = (t) => {
      const stage = read();
      if (!stage) return false; // a crossfade has the dials: this waits until it is over
      for (const { key, value } of moves) {
        const loan = loans.get(key);
        if (!loan || loan.layerId !== stage.layerId) continue; // it went back to the artist on the way
        write(key, t >= 1 ? value : from.get(key) + (value - from.get(key)) * easeInOut(t), loan.who, stage);
      }
      return true;
    };
    if (typeof every !== 'function') {
      if (step(1)) done();
      return;
    }
    const bpm = Number(getBpm());
    const steps = Math.max(1, Math.round((beats * 60000) / (bpm > 0 ? bpm : 120) / GLIDE_STEP_MS));
    let k = 0;
    const cancel = every(() => {
      try {
        if (step((k + 1) / steps)) k++;
      } catch (e) {
        stopGlide(area);
        throw e;
      }
      if (k < steps || glides.get(area) !== cancel) return;
      stopGlide(area);
      done();
    }, GLIDE_STEP_MS);
    glides.set(area, cancel);
  };

  /** Everything borrowed in one area goes back to the artist's own values, eased. */
  const goHome = (area) => {
    if (homing.has(area)) return;
    const back = borrowed(area);
    if (area === 'shader') effect = null;
    if (!back.length) {
      stopGlide(area);
      return;
    }
    const dials = back.filter(([key]) => key !== ACCUM);
    if (!loans.has(ACCUM) || area !== 'shader') {
      ease(
        area,
        dials.map(([key, loan]) => ({ key, value: loan.home })),
        HOME_BEATS,
        () => {
          for (const [key] of dials) loans.delete(key);
        },
      );
      if (glides.has(area)) homing.add(area);
      return;
    }
    // brought in: the effect falls to nothing first, ACCUM goes off, and the dials take their own values out of sight
    ease(
      area,
      dials.filter(([key]) => key !== HOLD).map(([key]) => ({ key, value: 0 })),
      HOME_BEATS,
      settle,
    );
    if (glides.has(area)) homing.add(area);
  };
  /** The end of a bring-in: ACCUM off, then its dials as the artist had them. */
  const settle = () => {
    const stage = read();
    if (!stage) return;
    if (loans.has(ACCUM)) write(ACCUM, false, null, stage);
    loans.delete(ACCUM);
    for (const [key, loan] of borrowed('shader')) {
      if (loan.layerId === stage.layerId) write(key, loan.home, loan.who, stage);
      loans.delete(key);
    }
  };

  /** The artist left the layer the dials were borrowed on: hand them back there, whole, out of sight. */
  const mend = (stage) => {
    const away = [...loans].filter(([, loan]) => loan.layerId !== stage.layerId);
    if (!away.length) return;
    for (const area of AREAS) stopGlide(area);
    effect = null;
    mendLayer(away[0][1].layerId, (params) => withHomes(params, away));
    for (const [key] of away) loans.delete(key);
    if (view?.undoable) publish({ ...view, undoable: false });
  };
  const withHomes = (params, rows) => {
    const own = { ...params };
    for (const [key, { home, mine }] of rows) if (Object.is(at(params, key), mine)) own[key] = home;
    return own;
  };

  const freeOn = (stage) => (key) => !stage.locked[key] && !(bar < (quiet.get(key) ?? -Infinity));
  const say = (who, area, words, tags) => {
    let why = null;
    try {
      why = getWhy(who, tags);
    } catch {
      // a library that is not ready is no reason to stop
    }
    publish({ who, bar, area, words, why: why ? { cite: why.cite, title: why.title } : null, undoable: true });
  };

  const setTouch = (stage, who) => {
    const id = who.find((w) => Object.keys(specialtyOf(w).touch).length > 0);
    const held = borrowed('touch');
    if (held.length && held[0][1].who !== id) {
      goHome('touch'); // the next one starts from the artist's own dials
      return;
    }
    if (!id || held.length || !stage.swarm || bar % SPECIALTY_PHRASE_BARS || gate.resting(bar)) return;
    const moves = touchMoves(id, { params: stage.params, free: freeOn(stage) });
    if (!moves.length) return;
    if (!admitDoorwayMove({ by: id, big: true, gate, bar, mayMove }).ok) return; // CHOREO step 5 (#3081)
    for (const { key } of moves) write(key, at(stage.params, key), id, stage);
    ease('touch', moves);
    say(id, 'touch', specialtyOf(id).touchWords, SPECIALTY_CONTROLS[moves[0].key].tags);
  };
  const moveEffect = (stage, who) => {
    if (effect) {
      if (bar >= effect.until || !who.includes(effect.who) || !stage.shaders) goHome('shader');
      return;
    }
    if (bar % SHADER_EVERY_BARS || gate.resting(bar) || !stage.shaders || borrowed('shader').length) return;
    const painters = who.filter((w) => specialtyOf(w).effects.length > 0);
    if (!painters.length) return;
    const slot = bar / SHADER_EVERY_BARS + (Number(getSeed()) >>> 0);
    const id = painters[slot % painters.length];
    const free = freeOn(stage);
    if (stage.params[ACCUM] !== true && !free(ACCUM)) return;
    const move = nextEffect(id, {
      params: stage.params,
      free,
      intensity: gate.intensity(),
      turn: Math.floor(slot / painters.length),
    });
    if (!move) return;
    const up = move.value > at(stage.params, move.key);
    if (!move.on) {
      // the other effects step aside while ACCUM is off, so only this one comes in
      if (EFFECT_KEYS.some((key) => key !== move.key && at(stage.params, key) !== 0 && !free(key))) return;
      if (!admitDoorwayMove({ by: id, big: true, gate, bar, mayMove }).ok) return; // CHOREO step 5 (#3081)
      for (const key of EFFECT_KEYS) if (key === move.key || at(stage.params, key) !== 0) write(key, 0, id, stage);
      if (free(HOLD) && at(stage.params, HOLD) < BRING_IN_HOLD) write(HOLD, BRING_IN_HOLD, id, stage);
      write(ACCUM, true, id, stage);
    } else {
      if (!admitDoorwayMove({ by: id, big: true, gate, bar, mayMove }).ok) return; // CHOREO step 5 (#3081)
      write(move.key, at(stage.params, move.key), id, stage);
    }
    effect = { until: bar + EFFECT_HOLD_BARS, who: id };
    ease('shader', [{ key: move.key, value: move.value }]);
    say(id, 'shader', effectWords({ ...move, up }), SPECIALTY_CONTROLS[move.key].tags);
  };

  /** INTERLOCK's answer: one small step in the middle of the phrase after somebody else's move. */
  const answer = (stage) => {
    if (!answersOn(bar) || gate.resting(bar)) return;
    const move = lastMoveBut('specialist', 'ghost'); // the ghosts of the garden are let in by the artist
    const own = move?.who === 'garden' && getGardenView()?.who === FITTER; // a god's move he made himself
    if (move && move.seq > fit.seq && !own) {
      fit.seq = move.seq;
      fit.heard = move.who === 'lois' ? bar - ANSWER_BARS : bar; // to her cut he has no answer
    }
    if (bar - fit.heard >= FIT_REST_BARS && borrowed('fit').length) goHome('fit');
    const since = bar - (lastMoveBar('lois') ?? Infinity);
    if (since >= 0 && since < PHRASE) return; // he lays out while her cut stands, whoever moves inside it
    if (glides.has('fit')) return;
    if (!mayStep({ heard: bar - fit.heard, stepped: bar - fit.stepped, totem: stage.totem === true })) return;
    const free = freeOn(stage);
    const step = nextFit({
      now: (key) => at(stage.params, key),
      homes: (key) => loans.get(key)?.home ?? at(stage.params, key),
      homeward: (key) => loans.get(key)?.homeward === true,
      can: (key) => stage.fits?.[key] === true && free(key),
      intensity: gate.intensity(),
      turn: (Number(getSeed()) >>> 0) + fit.turn,
    });
    if (!step) return;
    const { key, value } = step;
    fit.turn += 1;
    fit.stepped = bar;
    write(key, at(stage.params, key), FITTER, stage);
    const loan = loans.get(key);
    loan.homeward = step.homeward || value === FIT_DIALS[key].top; // out as far as he goes: the next step is a way home
    ease('fit', [{ key, value }], FIT_BEATS, () => {
      if (value === loan.home) loans.delete(key);
    });
    say(FITTER, 'fit', step.words, SPECIALTY_CONTROLS[key].tags);
  };

  const onBar = () => {
    if (isReplaying()) return;
    const stage = read();
    if (!stage) return;
    const who = getWho().filter((id) => specialtyOf(id));
    setTouch(stage, who);
    moveEffect(stage, who);
    answer(stage);
    // a crossfade can cut a way home short: nothing stays borrowed without a move standing
    if (!effect && !glides.has('shader') && borrowed('shader').length) goHome('shader');
    if (view && view.who !== FITTER && !who.includes(view.who)) publish(null);
  };
  /** The artist's own hand on one dial. On ACCUM, everything the effect borrowed goes home around it. */
  const handOn = (p, meta) => {
    const area = areaOf(p?.key);
    if (!area || isReplaying() || meta?.cause === 'lean') return;
    quiet.set(p.key, bar + SPECIALTY_HANDS_OFF_BARS);
    const had = loans.delete(p.key);
    if (!had && p.key !== ACCUM) return;
    spent(area);
    if (area !== 'shader') return;
    stopGlide(area);
    loans.delete(ACCUM); // they are working on what they see: the trail stays, the rest returns
    quiet.set(ACCUM, bar + SPECIALTY_HANDS_OFF_BARS);
    goHome('shader');
  };
  const undo = () => {
    if (lastMover() !== 'specialist' || !view?.undoable || isReplaying()) return;
    const { area } = view;
    for (const [key] of borrowed(area)) quiet.set(key, bar + SPECIALTY_HANDS_OFF_BARS);
    goHome(area);
    publish({ ...view, undoable: false });
  };
  /** A loaded project brings its own dials: nothing borrowed on the old stage is owed to it. */
  const forget = () => {
    for (const area of AREAS) stopGlide(area);
    fit.seq = lastMoveBut('specialist')?.seq ?? fit.seq; // a move on the old stage is not his to answer here
    fit.heard = fit.stepped = -Infinity;
    loans.clear();
    quiet.clear();
    effect = null;
    publish(null);
  };
  const stops = [
    addUndoSettle((state) => {
      const here = [...loans].filter(([, loan]) => loan.layerId === state.activeLayerId);
      return here.length ? { layoutParams: withHomes(state.layoutParams, here) } : null;
    }),
    on(Events.DIRECTOR_ROOM, (said) => gate.hear(said, bar)),
    on(Events.CLOCK_BAR, (p) => {
      if (!p || !Number.isInteger(p.bar)) return;
      if (p.bar < bar) {
        gate.rebase(); // the counter started over: what was planned in the old numbers is off
        quiet.clear();
        fit.heard = fit.stepped = -Infinity;
        fit.seq = lastMoveBut('specialist')?.seq ?? fit.seq;
        if (effect) effect.until = -Infinity;
        publish(null);
      }
      bar = p.bar;
      onBar();
    }),
    on(Events.LAYOUT_PARAM, handOn),
    on(Events.PERSONA_UNDO, undo),
    on(Events.PROJECT_LOADED, forget),
  ];
  return {
    stop() {
      for (const s of stops) s();
      const stage = read();
      if (stage && !isReplaying()) {
        // no timer will run after this: what was borrowed goes back whole
        const here = [...loans].filter(([, loan]) => loan.layerId === stage.layerId);
        for (const [key, loan] of here) setParam(key, loan.home);
      }
      forget();
    },
  };
}
