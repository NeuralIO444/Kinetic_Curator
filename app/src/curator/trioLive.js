// trioLive.js — #1483 trio audio direction, stage 1 PR 2: the live driver of Davis's conducting.
//
//   audio:input / energy / tempo / onset / silence   what the show is doing (the `show` block the personas are told)
//   clock:bar                                        samples the bands (LOIS's flatness), lands a held proposal
//   mind:request { persona: davis, reply.route }     his proposal: the conductor's gate, then held to the phrase boundary
//   the artist's route and dial edits                owned targets; an edit of his row clears his mark; reverts back him off
//
// Everything he does is announced (`mind:route`: applied with its delta, or dropped with its reason), tagged on the row
// (`by: 'davis'`), and handed to the take's recorder. Muted while a take plays: the take's own record speaks.
// It never invents an edit: the proposal came from a persona decision (rules or Apple), validated by the contract.
import { lastMover, noteLastMove } from './lastMove.mjs';
import { on, emit, Events } from '../composition/eventBus.js';
import {
  createConductor,
  createFlatness,
  applyRouteOp,
  describeOp,
  flatBias,
  DAVIS_TAG,
  LEFT_BARS,
  PHRASE_BARS,
  SPECTRUM_PARAMS,
  spectrumTarget,
  ownableTargets,
  opTargets,
} from './mindConduct.js';
import {
  GLIDE_BEATS,
  GLIDE_STEP_MS,
  admitDoorwayMove,
  capMark,
  capRetarget,
  capRouteOp,
  capStage,
  createRoomGate,
  easeInOut,
  easeWithWeight,
  noteBigMove,
  moveTags,
  moveWords,
  routesDuring,
  routesUndone,
} from './stageDoorway.mjs'; // persona plan step 4: the rules every persona move shares
import {
  STAGE_CONTROLS,
  alongWay,
  asksAt,
  entriesWithMove,
  nextStageMove,
  paramTarget,
  pickEntry,
  stageControl,
  wayTo,
  withRests,
  leash,
} from './stageMoves.mjs'; // persona plan step 5: the BUILD and colour controls he may move
import { setUndoSettle } from '../state/history.js';
import { personaTuning } from '../personas/tuning.mjs';
import { notePersonaAction } from '../personas/personaActionRecord.mjs'; // #2362 slice 1 — the attributed action record
import { DEFAULT_ROUTES } from '../gl/audioRoutes.mjs';

/** Which dial of the artist's belongs to which route target: moving it by hand owns the target (decision 3). */
export const DIAL_FOR_TARGET = Object.freeze({
  'render.squash': ['squash'],
  'render.alpha': ['audioAlphaMod'],
  'render.scale': ['audioScaleMod'],
  'render.breath': ['breath'],
  'render.glow': ['audioSwell'],
  'render.accum': ['accumulation', 'accumulationFade'],
  'color.hue': ['hueRotate'],
  'clock.kinemeRate': ['kinemeRate'],
  // stage 2 — the spectrum marks: moving a marks dial by hand owns it (STIMULI -> SPECTRUM)
  ...Object.fromEntries(Object.entries(SPECTRUM_PARAMS).map(([k, param]) => [spectrumTarget(k), [param]])),
  // persona plan step 5 — each BUILD or colour control he may move is owned by its own dial
  ...Object.fromEntries(STAGE_CONTROLS.map((c) => [paramTarget(c.key), [c.key]])),
});
/** The `spectrum` op key a layout key belongs to (spectrumScale -> 'scale'), or null. */
const SPECTRUM_KEY_OF = Object.freeze(Object.fromEntries(Object.entries(SPECTRUM_PARAMS).map(([k, p]) => [p, k])));

const pairKey = (r) => `${r.input}>${r.target}`;
const effective = (routes) => (Array.isArray(routes) ? routes : DEFAULT_ROUTES);

/** Where a stage control is on its way at `t`: a shape has weight, a hue only eases. Never past what the control can hold. */
const glideAt = (c, before, way, t) =>
  c.wraps
    ? alongWay(c, before, way, easeInOut(t))
    : Math.min(c.top, Math.max(0, alongWay(c, before, way, easeWithWeight(t))));

/** The app's glide timer: it runs only while a landed move eases in, and starts nothing on its own. */
export const glideTimer = (fn, ms) => {
  const timer = setInterval(fn, ms);
  return () => clearInterval(timer);
};

let tap = null;
/** #2096: how many times the take recorder's tap threw. Data for the DEV view; the tap itself is never dropped. */
let tapErrors = 0;
/** Observe every outcome (applied / dropped) for the take's record. One listener (or null). */
export function setConductTap(fn) {
  tap = typeof fn === 'function' ? fn : null;
}
let handbackTap = null;
/** #2092 PR 3: observe every hand-back ({ targets, bar }) for the take's record. One listener (or null). */
export function setHandbackTap(fn) {
  handbackTap = typeof fn === 'function' ? fn : null;
}

// The dev readout (DEV -> MIND): what the trio is doing, for tuning. Not state: a holder, like the presence view.
const LOG_MAX = 12;
let view = null;
const subs = new Set();
/** The latest conducting view, or null when the trio is not running. */
export function getTrioView() {
  return view;
}
/** Called when the view changes; returns the unsubscribe. */
export function subscribeTrio(fn) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}
const notify = () => {
  for (const f of subs) {
    try {
      f();
    } catch {
      /* a listener must not stop the trio */
    }
  }
};

/**
 * @param getRoutes   () => the scene's route table (null = the default table)
 * @param getTier     () => 't1'..'t4' | null   Davis's engagement tier
 * @param getBands    () => number[7] | null    the band levels now (null: audio off)
 * @param getActivity () => { keeps, rolls } in the recent window (LOIS's keep-rate read); absent = no bias
 * @param getSpectrum () => {centroid, flux, flatness} | null   the spectrum summary now (absent / null: none)
 * @param getTrail    () => {energy, channels, saturation} | null   the ACCUM buffer statistics now (#1807; absent / null: none)
 * @param getWet      () => {mode, shed} | null   the wet field's shed line now (#1841: 'degraded' | 'shed' while the field is not whole; null: whole or none)
 * @param isReplaying () => boolean
 * @param subscribe   (fn(state, prev)) => unsubscribe   the store's subscribe: the artist's route and dial edits
 * @param getMarks    () => { map, scale, displace, colour, locked: string[] } | null   stage 2: the spectrum marks now
 *                    (locked = the `spectrum` keys whose dial the artist has locked: treated as owned)
 * @param setMarkParam (layoutKey, value) => void   stage 2: a programmatic layout write (the store's setLayoutParam —
 *                    NOT the slider's layout:param event, which is the artist's hand: learn mode, the honest feed)
 * @param getBpm      () => number   the loop's beat: how long a glide takes (persona plan step 4)
 * @param getWhy      (tags) => { cite, title } | null   the entry of his library behind a move on these systems
 * @param getParams   () => { params, locked } | null   the active layer's layout parameters and the artist's locks (step 5)
 * @param setParam    (key, value) => void   a programmatic layout write, like setMarkParam
 * @param getEntries  (context, { seed, bar }) => [{ cite, title, tags }]   his library's entries for this room, best first
 * @param getSeed     () => number   the document seed
 * @param every       (fn, ms) => cancel   the glide's timer; absent = a move lands whole, at once
 * @returns { showBlock(), conductor, undoLast(), stop() }
 */
export function startTrio({
  getRoutes,
  getTier,
  getBands,
  getActivity = null,
  getSpectrum = null,
  getTrail = null,
  getWet = null,
  isReplaying = () => false,
  subscribe = null,
  getMarks = null,
  setMarkParam = null,
  getBpm = null,
  getWhy = null,
  getParams = null,
  setParam = null,
  getEntries = null,
  getSeed = null,
  every = null,
  mayMove = null, // CHOREO step 5 (#3081): shared 16-bar big-move admission
}) {
  const conductor = createConductor();
  const gate = createRoomGate(); // the Director's word: how big a move may be, and when to rest
  let glide = null; // the move easing in now: { pairs, cancel }
  const homes = new Map(); // key -> { home, mine }: where the artist left a stage control he has moved, and where he put it
  let lastStage = null; // the stage control he moved last
  let room = null; // the Director's last word, for what his library hears
  const leftAt = new Map(); // target -> the bar he moved a row off it (mindConduct.js LEFT_BARS)
  const justLeft = () => [...leftAt].filter(([, at]) => bar - at < LEFT_BARS).map(([t]) => t);
  let last = null; // his last landed move, for the one-tap undo: { op, delta, why, bar }
  const flatness = createFlatness();
  const mineMarks = new Set(); // stage 2: the marks dials (spectrum keys) Davis set and the artist has not touched since
  /** The spectrum marks now, or null (no reader, or it threw / gave nothing usable). */
  const readMarks = () => {
    if (typeof getMarks !== 'function') return null;
    try {
      const m = getMarks();
      return m && typeof m === 'object' ? m : null;
    } catch {
      return null;
    }
  };
  const marksLocked = (m, key) => Array.isArray(m.locked) && m.locked.includes(key);
  const audio = {
    on: false,
    energy: null,
    bpm: null,
    confidence: 0,
    silent: false,
    onsets: 0,
    onsetsThisBar: 0,
    sinceBars: 0,
  };
  let pending = null; // { op, landBar, bar }
  const log = []; // the last LOG_MAX outcomes, newest first
  let applying = false; // our own table write: not the artist
  let fromLoad = false; // #2095: the load action announced itself; the table change landing with it is the document's, not a hand
  let bar = 0;
  let spectrum = null; // the latest spectrum summary, or null
  let trail = null; // #1807: the latest buffer statistics, or null (ACCUM off / no reading yet)
  let wet = null; // #1841: the wet field's shed line, or null (the field whole / no reading yet)
  let bias = 0; // LOIS's keep-rate read, -1..+1
  const stops = [];

  const publish = () => {
    let tier;
    try {
      tier = getTier();
    } catch {
      tier = null;
    }
    const table = effective(getRoutes());
    noteLastMove('davis', last ? last.bar : null);
    view = {
      on: audio.on,
      energy: audio.energy,
      bpm: audio.bpm,
      silent: audio.silent,
      sinceBars: audio.sinceBars,
      flatBars: flatness.flatBars(),
      flatBelow: flatness.threshold(),
      flatBy: flatness.reading().source, // 'spectrum' | 'bands' | null — what LOIS is judging the show on
      flatWhy: flatness.why(),
      bias,
      brake: bias >= personaTuning().personas.lois.knobs.brake.at,
      tier,
      cooling: conductor.cooling(bar),
      owned: conductor.owned(bar),
      ownable: ownableTargets().length, // #2092: how many targets the artist's hand could own, for the owned-of-ownable readout
      tapErrors,
      routes: table.length,
      mine: table.filter((r) => r.by === DAVIS_TAG).length,
      marksMine: [...mineMarks].sort(),
      pending: pending ? { desc: describeOp(pending.op), landBar: pending.landBar } : null,
      log: log.slice(),
      last: last ? { bar: last.bar, words: moveWords(last.op), why: last.why, undoable: canUndo() } : null,
    };
    notify();
  };
  const ownWrite = (fn) => {
    applying = true;
    try {
      fn();
    } finally {
      applying = false;
    }
  };
  // #2095: his edit is not the artist's action: it never lands on the artist's undo stack (Cmd-Z walks only the artist's own)
  const writeRoutes = (routes, cause) =>
    ownWrite(() => emit(Events.AUDIO_ROUTES_SET, { routes, continuous: false, skipUndo: true }, { cause }));
  const stopGlide = () => {
    if (!glide) return;
    const g = glide;
    glide = null;
    g.cancel();
    noteBigMove('davis', false);
  };
  /** The move before finishes first, so the next one starts from the value he announced, not from half of it. */
  const finishGlide = () => {
    try {
      if (glide && !isReplaying() && glide.stands() === glide.left) glide.step(1);
    } finally {
      stopGlide();
    }
  };
  /**
   * Ease one landed move in over a bar of the beat. move.step(t) writes the stage t (0..1) of the way and answers false
   * when there is nothing left to write. move.stands() reads what the move wrote: when it is no longer what the last step
   * left, someone else (the artist, an undo, a preset, a recalled hit) has set it, and the move stops there. The timer is
   * wall time; a take records what each step wrote, frame by frame.
   */
  const startGlide = (move) => {
    const { step } = move;
    finishGlide();
    if (typeof every !== 'function') {
      step(1);
      return;
    }
    if (step(0) === false) return;
    let bpm;
    try {
      bpm = Number(getBpm && getBpm());
    } catch {
      bpm = NaN;
    }
    const steps = Math.max(1, Math.round((GLIDE_BEATS * 60000) / (bpm > 0 ? bpm : 120) / GLIDE_STEP_MS));
    let k = 0;
    const g = { ...move, left: move.stands(), cancel: () => {} };
    glide = g;
    if (!move.unseen) noteBigMove('davis', true);
    g.cancel = every(() => {
      if (glide !== g) return;
      k++;
      // a take took the stage: its own record speaks
      let on;
      try {
        on = !isReplaying() && g.stands() === g.left && step(k / steps) !== false && k < steps;
      } catch (e) {
        stopGlide(); // a move that broke is over: nothing stays calmed for it
        throw e;
      }
      if (glide !== g) return;
      g.left = g.stands();
      if (on) return;
      stopGlide();
      publish(); // what may be taken back has settled
    }, GLIDE_STEP_MS);
  };
  const whyFor = (op) => {
    try {
      return (getWhy && getWhy(moveTags(op))) || null;
    } catch {
      return null;
    }
  };
  // an undo entry the artist's action takes while his move eases holds where the move ends, not the half-way value
  setUndoSettle((state) => (glide && !isReplaying() && glide.stands() === glide.left ? glide.settled(state) : null));
  /** The write that takes his last move back, or null when the stage has moved on from it. */
  const undoWrite = () => {
    if (!last || isReplaying()) return null;
    const { delta } = last;
    if (delta.op === 'param') {
      const s = readParams();
      const { key, value } = delta.before;
      if (!s || s.locked[key] || (!glide && s.params[key] !== delta.after.value)) return null;
      return () => {
        ownWrite(() => setParam(key, value));
        homes.delete(key);
      };
    }
    if (delta.op === 'spectrum') {
      const m = readMarks();
      const { key, value } = delta.before;
      if (!m || typeof setMarkParam !== 'function' || !mineMarks.has(key) || marksLocked(m, key)) return null;
      if (!glide && m[key] !== delta.after.value) return null;
      return () => {
        ownWrite(() => setMarkParam(SPECTRUM_PARAMS[key], value));
        mineMarks.delete(key);
      };
    }
    const table = glide ? routesDuring(effective(getRoutes()), delta, 1, DAVIS_TAG) : effective(getRoutes());
    const back = table && routesUndone(table, delta);
    return back ? () => writeRoutes(back, 'persona:undo') : null;
  };
  const canUndo = () => undoWrite() !== null;
  /**
   * One tap takes his last move back. It is the artist's word on that move: the control is theirs for 32 bars and it
   * counts as a revert, so taking several back makes him sit out for a while.
   */
  const undoLast = () => {
    const write = undoWrite();
    if (!write) return false;
    stopGlide();
    write();
    conductor.touch(opTargets(last.op), bar);
    conductor.revert(bar);
    log.unshift({ bar, landBar: null, status: 'undone', reason: null, desc: describeOp(last.op) });
    if (log.length > LOG_MAX) log.length = LOG_MAX;
    last = null;
    publish();
    return true;
  };
  const announce = (e) => {
    emit(Events.MIND_ROUTE, e, { cause: 'mind' });
    if (tap !== null) {
      try {
        tap(e);
      } catch (err) {
        // #2096: one recorder throw must not silence the rest of the take's conducting. Count it, say so, keep the tap.
        tapErrors += 1;
        console.error('[trio] conduct tap', err);
      }
    }
    log.unshift({
      bar: e.bar,
      landBar: e.landBar ?? null,
      status: e.status,
      reason: e.reason || null,
      desc: describeOp(e.op),
    });
    if (log.length > LOG_MAX) log.length = LOG_MAX;
    publish();
  };
  const resetShow = () => {
    audio.on = false;
    audio.energy = null;
    audio.bpm = null;
    audio.confidence = 0;
    audio.silent = false;
    audio.onsets = 0;
    audio.onsetsThisBar = 0;
    audio.sinceBars = 0;
    spectrum = null;
    trail = null; // #1807
    wet = null; // #1841
    flatness.reset();
    pending = null;
  };

  stops.push(
    on(Events.AUDIO_INPUT, (p) => {
      resetShow();
      audio.on = !!(p && p.source && p.source !== 'none');
      publish();
    }),
  );
  stops.push(
    on(Events.AUDIO_ENERGY, (p) => {
      if (p && ['low', 'mid', 'high'].includes(p.level)) audio.energy = p.level;
    }),
  );
  stops.push(
    on(Events.AUDIO_TEMPO, (p) => {
      if (p && Number.isFinite(p.bpm)) {
        audio.bpm = p.bpm;
        audio.confidence = Number(p.confidence) || 0;
      }
    }),
  );
  stops.push(
    on(Events.AUDIO_ONSET, () => {
      audio.onsetsThisBar++;
    }),
  );
  stops.push(
    on(Events.AUDIO_SILENCE_START, () => {
      audio.silent = true;
    }),
  );
  stops.push(
    on(Events.AUDIO_SILENCE_END, () => {
      audio.silent = false;
    }),
  );

  // stage 2: a `spectrum` op lands as one programmatic write of the marks dial (the take records it like any move)
  const landMarks = (p, landBar) => {
    const marks = readMarks();
    const param = SPECTRUM_PARAMS[p.op.key];
    const before = marks ? marks[p.op.key] : undefined;
    // the artist moved or locked this dial while the proposal waited for the boundary: it is theirs, not his to write
    if (conductor.isOwned(spectrumTarget(p.op.key), bar) || (marks && marksLocked(marks, p.op.key))) {
      announce({ status: 'dropped', reason: 'owned', op: p.op, bar: p.bar, landBar });
      return;
    }
    if (!marks || typeof setMarkParam !== 'function' || !param || !Number.isFinite(before) || before === p.op.value) {
      announce({ status: 'dropped', reason: 'stale', op: p.op, bar: p.bar, landBar });
      return;
    }
    if (!admitDoorwayMove({ by: 'davis', big: true, gate, bar: landBar, mayMove }).ok) {
      pending = { ...p, landBar: landBar + PHRASE_BARS };
      return;
    }
    const key = p.op.key;
    const value = capMark(key, before, p.op.value, gate.intensity());
    const op = value === p.op.value ? p.op : { ...p.op, value };
    const delta = { op: 'spectrum', before: { key, value: before }, after: { key, value } };
    last = { op, delta, why: whyFor(op), bar: landBar };
    mineMarks.add(key);
    startGlide({
      targets: opTargets(op),
      stands: () => readMarks()?.[key],
      settled: (state) => ({ layoutParams: { ...state.layoutParams, [param]: value } }),
      step(t) {
        const now = readMarks();
        if (!now || marksLocked(now, key)) return false; // locked while it moved: it stops where it is
        ownWrite(() => setMarkParam(param, key === 'map' || t >= 1 ? value : before + (value - before) * easeInOut(t)));
        return key !== 'map';
      },
    });
    conductor.commit(landBar);
    announce({
      status: 'applied',
      op,
      delta,
      bar: p.bar,
      landBar,
    });
    // #2362 slice 1 — the landed mark move is DAVIS's adjustment of a standing parameter.
    notePersonaAction({ persona: 'davis', parameter: param, before, after: value });
  };

  // #2362 slice 1 — an applied route op is DAVIS's adjustment of a standing route, noted off the
  // op's own delta: a depth moved, a route added (before null) or removed (after null), a retarget.
  const noteRouteAction = (d) => {
    if (!d) return;
    if (d.op === 'retarget') {
      notePersonaAction({
        persona: 'davis',
        parameter: `route:${d.before?.input}>target`,
        before: d.before?.target ?? null,
        after: d.after?.target ?? null,
      });
      return;
    }
    const r = d.after ?? d.before;
    if (r) {
      notePersonaAction({
        persona: 'davis',
        parameter: `route:${r.input}>${r.target}`,
        before: d.before?.depth ?? null,
        after: d.after?.depth ?? null,
      });
    }
  };

  /** The stage controls and the artist's locks now, or null (no reader, or it threw). */
  const readParams = () => {
    if (typeof getParams !== 'function' || typeof setParam !== 'function') return null;
    try {
      const s = getParams();
      return s && s.params ? { params: withRests(s.params), locked: s.locked || {}, idle: s.idle || [] } : null;
    } catch {
      return null;
    }
  };
  /** Forget a home the stage has moved on from: a roll, a preset, an undo or a hand put the control somewhere else. */
  const keepHomes = (params) => {
    for (const [key, h] of homes) if (params[key] !== h.mine) homes.delete(key);
  };
  /** Nothing on the stage would show it, and it is home: not worth a move. One he has moved he may always bring home. */
  const idles = (s, key) => s.idle.includes(key) && !homes.has(key);
  /**
   * Persona plan step 5: once every 16 bars his library may move one BUILD or colour control. The entry comes first; the
   * control is one of the systems it speaks to. Sound is not needed. It walks the same door as everything else he does.
   */
  const thinkOfStage = (now) => {
    if (pending || !asksAt(now) || typeof getEntries !== 'function') return;
    const s = readParams();
    if (!s) return;
    keepHomes(s.params);
    let entries;
    let seed;
    let tier;
    try {
      tier = getTier();
      seed = Number(getSeed && getSeed()) >>> 0;
      entries = getEntries(
        {
          layers: { content: 1 },
          palette: 'any',
          intensity: gate.intensity(),
          room: { davis: room?.davis ?? null },
          show: showBlock(),
        },
        { seed, bar: now },
      );
    } catch {
      return;
    }
    const open = (key) => !s.locked[key] && !idles(s, key) && !conductor.isOwned(paramTarget(key), now);
    // never the same control twice running, unless it is the only one he may touch
    const fresh = (key) => key !== lastStage && open(key);
    const free = entriesWithMove(entries, fresh).length ? fresh : open;
    const why = pickEntry(entriesWithMove(entries, free), seed, now);
    if (!why) return;
    const op = nextStageMove({
      tags: why.tags,
      params: s.params,
      homes: new Map([...homes].map(([k, h]) => [k, h.home])),
      free,
      seed,
      bar: now,
    });
    if (!op) return;
    const v = conductor.consider(op, { bar: now, tier });
    if (!v.ok) return; // not his to make yet: he says nothing about it
    pending = { op, landBar: v.landBar, bar: now, why: { cite: why.cite, title: why.title } };
    publish();
  };
  const landParam = (p, landBar) => {
    const { key } = p.op;
    const c = stageControl(key);
    const s = readParams();
    const drop = (reason) => announce({ status: 'dropped', reason, op: p.op, bar: p.bar, landBar });
    if (conductor.isOwned(paramTarget(key), bar) || (s && s.locked[key])) {
      drop('owned');
      return;
    }
    const before = s ? s.params[key] : undefined;
    if (s) keepHomes(s.params);
    if (s && idles(s, key)) {
      drop('stale');
      return;
    }
    const home = homes.get(key)?.home ?? before;
    const aim = c && Number.isFinite(before) ? leash(c, home, p.op.value) : null;
    const value = aim === null ? before : capStage(c, before, aim, gate.intensity());
    if (value === before || (c?.say && value !== home && c.say(value) === c.say(before))) {
      drop('stale');
      return;
    }
    if (!admitDoorwayMove({ by: 'davis', big: true, gate, bar: landBar, mayMove }).ok) {
      pending = { ...p, landBar: landBar + PHRASE_BARS };
      return;
    }
    const op = value === p.op.value ? p.op : { ...p.op, value };
    const delta = { op: 'param', before: { key, value: before }, after: { key, value } };
    last = { op, delta, why: p.why ?? whyFor(op), bar: landBar };
    lastStage = key;
    const way = wayTo(c, before, value);
    startGlide({
      targets: opTargets(op),
      stands: () => readParams()?.params[key],
      settled: (state) => ({ layoutParams: { ...state.layoutParams, [key]: value } }),
      step(t) {
        const now = readParams();
        if (!now || now.locked[key]) return false; // locked while it moved: it stops where it is
        const v = t >= 1 ? value : glideAt(c, before, way, t);
        ownWrite(() => setParam(key, v));
        // kept step by step, so a move that is cut short still knows where home is
        if (v === home) homes.delete(key);
        else homes.set(key, { home, mine: v });
        return true;
      },
    });
    conductor.commit(landBar);
    announce({ status: 'applied', op, delta, bar: p.bar, landBar });
    notePersonaAction({ persona: 'davis', parameter: key, before, after: value });
  };

  /** Land what waits, when its phrase has come and the Director is not resting the room. */
  const landDue = (now) => {
    if (!pending || now < pending.landBar) return;
    // the Director rests the room after a peak: the move waits for the next phrase boundary, it is not lost
    if (gate.resting(now)) while (pending.landBar <= now) pending.landBar += PHRASE_BARS;
    else land(now);
  };

  const land = (landBar) => {
    const p = pending;
    pending = null;
    if (!p) return;
    finishGlide();
    if (p.op.op === 'param') {
      landParam(p, landBar);
      return;
    }
    if (p.op.op === 'spectrum') {
      landMarks(p, landBar);
      return;
    }
    // the artist moved one of its controls while the proposal waited for the boundary: it is theirs now
    if (opTargets(p.op).some((t) => conductor.isOwned(t, bar))) {
      announce({ status: 'dropped', reason: 'owned', op: p.op, bar: p.bar, landBar });
      return;
    }
    const table = effective(getRoutes());
    const op = capRouteOp(table, p.op, gate.intensity());
    const res = capRetarget(applyRouteOp(table, op, DAVIS_TAG), gate.intensity());
    if (!res) {
      announce({ status: 'dropped', reason: 'stale', op, bar: p.bar, landBar });
      return;
    }
    // Route edits are unseen (exempt from noteBigMove); check resting gate only so they never burn big-move budget.
    if (!admitDoorwayMove({ by: 'davis', big: false, gate, bar: landBar, mayMove }).ok) {
      pending = { ...p, landBar: landBar + PHRASE_BARS };
      return;
    }
    last = { op, delta: res.delta, why: whyFor(op), bar: landBar };
    const pairs = [res.delta.before, res.delta.after].filter(Boolean).map(pairKey);
    let begun = false;
    startGlide({
      targets: opTargets(op),
      unseen: true, // a route is what the sound drives: nothing on stage moves for it by itself
      stands: () => JSON.stringify(effective(getRoutes()).filter((r) => pairs.includes(pairKey(r)))),
      settled: (state) => {
        const routes = routesDuring(effective(state.audioRoutes), res.delta, 1, DAVIS_TAG);
        return routes && { audioRoutes: routes };
      },
      step(t) {
        const routes = begun || t < 1 ? routesDuring(effective(getRoutes()), res.delta, t, DAVIS_TAG) : res.routes;
        begun = true;
        if (!routes) return false;
        writeRoutes(routes, 'persona:davis');
        return true;
      },
    });
    conductor.commit(landBar);
    announce({ status: 'applied', op, delta: res.delta, bar: p.bar, landBar });
    if (op.op === 'retarget') leftAt.set(op.from, landBar);
    noteRouteAction(res.delta); // #2362 slice 1 — the landed route op, into the take's action record
  };

  stops.push(
    on(Events.DIRECTOR_ROOM, (said) => {
      room = said;
      gate.hear(said, bar);
    }),
  );
  stops.push(
    on(Events.PERSONA_UNDO, () => {
      if (lastMover() === 'davis') undoLast(); // the newer move is the one on screen (curator/lastMove.mjs)
    }),
  );
  stops.push(
    on(Events.CLOCK_BAR, (p) => {
      if (!p || !Number.isInteger(p.bar)) return;
      if (p.bar < bar) {
        // #2093: the bar counter went backwards (REC restarted the scene). What is held, the phrase ledger and the
        // cool-down are all in the old numbering: announce the stranded proposal as stale, then rebase the conductor.
        // the revert count stays (rebase, not reset), and so does mineMarks; owned is cleared (#2092: its stamps are old numbers).
        if (pending) {
          const stranded = pending;
          pending = null;
          announce({
            status: 'dropped',
            reason: 'stale',
            op: stranded.op,
            bar: stranded.bar,
            landBar: stranded.landBar,
          });
        }
        const gone = justLeft(); // by the old count, so one that has run out stays out
        leftAt.clear();
        for (const t of gone) leftAt.set(t, p.bar);
        conductor.rebase();
        gate.rebase();
      }
      bar = p.bar;
      if (isReplaying()) return; // a take plays: its own record speaks for the trio
      if (!audio.on) {
        landDue(p.bar);
        thinkOfStage(p.bar);
        return;
      }
      audio.sinceBars++;
      audio.onsets = audio.onsetsThisBar;
      audio.onsetsThisBar = 0;
      let bands;
      try {
        bands = audio.silent ? null : getBands();
      } catch {
        bands = null;
      }
      if (audio.silent || !getSpectrum) spectrum = null;
      else {
        try {
          spectrum = getSpectrum() || null;
        } catch {
          spectrum = null;
        }
      }
      // #1807: the buffer statistics ride the same bar cadence — the trail
      // is a visual signal, not an audio one, so silence does not void it;
      // ACCUM off voids it (the sampler returns null, and stays honest).
      if (!getTrail) trail = null;
      else {
        try {
          trail = getTrail() || null;
        } catch {
          trail = null;
        }
      }
      // #1841: the wet field's shed line rides the same cadence, on
      // the same honesty: the getter returns a line only while the
      // field is degraded or a wanting consumer stands shed — a
      // whole field is silence, not a zero.
      if (!getWet) wet = null;
      else {
        try {
          wet = getWet() || null;
        } catch {
          wet = null;
        }
      }
      let act;
      try {
        act = getActivity ? getActivity() : null;
      } catch {
        act = null;
      }
      bias = flatBias(act || {});
      flatness.setBias(bias);
      flatness.push(bands, spectrum); // stage 2: LOIS judges the spectrum when every bar of the phrase carried one
      landDue(p.bar);
      thinkOfStage(p.bar);
      publish();
    }),
  );

  stops.push(
    on(Events.MIND_REQUEST, (p) => {
      if (!p || p.persona !== 'davis' || !p.reply || !p.reply.route) return;
      if (isReplaying() || !audio.on) return;
      const op = p.reply.route;
      let tier;
      try {
        tier = getTier();
      } catch {
        tier = null;
      }
      const v = conductor.consider(op, { bar: Number.isInteger(p.bar) ? p.bar : bar, tier });
      if (!v.ok) {
        announce({ status: 'dropped', reason: v.reason, op, bar: p.bar, landBar: null });
        return;
      }
      if (op.op === 'retarget' && justLeft().includes(op.to)) {
        // whoever speaks for him, the rules or a model: he does not go back to what he just left (LEFT_BARS)
        announce({ status: 'dropped', reason: 'just-left', op, bar: p.bar, landBar: null });
        return;
      }
      if (op.op === 'spectrum') {
        // a marks dial the artist locked is theirs, even if they never moved it this session
        const m = readMarks();
        if (m && marksLocked(m, op.key)) {
          announce({ status: 'dropped', reason: 'owned', op, bar: p.bar, landBar: null });
          return;
        }
      }
      if (pending) return; // one is already held for the boundary: the same conducting, said again on the next bar
      pending = { op, landBar: v.landBar, bar: p.bar };
      publish();
    }),
  );

  // The artist: an edit of a route row (not ours) owns the row's targets; an edit of his row clears his mark and, if it
  // undoes what he did, counts as a revert.
  // Moving a target's own dial owns that target too (decision 3). That is read from the slider's own event
  // (layout:param), never from a diff of the layout: a recalled hit, a morph, an evolve or a preset rewrites many dials
  // at once, and none of that is the artist moving a dial by hand.
  const handOn = (targets) => {
    conductor.touch(targets, bar);
    if (glide && glide.targets.some((t) => targets.includes(t))) stopGlide(); // their hand is on it: his move stops where it is
  };
  const owns = (key) => {
    for (const [target, keys] of Object.entries(DIAL_FOR_TARGET)) if (keys.includes(key)) handOn([target]);
  };
  // #2092 PR 3 (Matt, 2026-11-17): the double-tap reset IS the hand-back. A reset releases the dial's targets at once
  // instead of owning them. A locked marks dial stays owned while locked: the lock is read from getMarks, not from here.
  // It announces on the bus and to the take (Matt's ruling, 2026-11-11: "it announces on the bus so the take records it").
  const handsBack = (key) => {
    const targets = [];
    for (const [target, keys] of Object.entries(DIAL_FOR_TARGET))
      if (keys.includes(key)) {
        if (conductor.isOwned(target, bar)) targets.push(target);
        conductor.release(target);
      }
    if (!targets.length) return; // nothing was owned: nothing was handed back
    const e = { targets, bar };
    emit(Events.TRIO_HANDBACK, e, { cause: 'artist' });
    if (handbackTap !== null) {
      try {
        handbackTap(e);
      } catch (err) {
        tapErrors += 1;
        console.error('[trio] handback tap', err);
      }
    }
  };
  stops.push(
    on(Events.LAYOUT_PARAM, (p) => {
      if (!p || typeof p.key !== 'string') return;
      if (p.reset === true) {
        handsBack(p.key);
        publish();
      } else owns(p.key);
      // the artist moving a stage control he had moved: it is theirs now, and it counts as a revert
      // (a double-tap reset hands it back to him, which is no complaint)
      if (homes.delete(p.key) && p.reset !== true) conductor.revert(bar);
      // stage 2: the artist moving a marks dial Davis set undoes his move — it is theirs now, and it counts as a revert
      const k = SPECTRUM_KEY_OF[p.key];
      if (k && mineMarks.has(k)) {
        mineMarks.delete(k);
        conductor.revert(bar);
        publish();
      }
    }),
  );
  stops.push(
    on(Events.FEEL_APPLY, () => {
      for (const k of ['audioModDepth', 'audioScaleMod', 'audioAlphaMod', 'audioSwell']) owns(k);
    }),
  ); // a FEEL pill sets the audio feel
  // #2095 (Matt's ruling, 2026-11-11): a project load is a fresh start for the Trio. The load action announces
  // itself before the state lands (applyProject -> PROJECT_LOADED — the action is hooked, never a diff of the
  // table): a held proposal is announced dropped/stale, and the books are wiped — ownership, the revert count
  // and cool-down, the phrase ledger (conductor.reset) and mineMarks. The load never counts as the artist's
  // hand and never as a revert: the subscription sits its table change out (fromLoad, consumed by the load's
  // own store notification, which the set in applyProject always makes).
  stops.push(
    on(Events.PROJECT_LOADED, () => {
      if (pending) {
        const held = pending;
        pending = null;
        announce({ status: 'dropped', reason: 'stale', op: held.op, bar: held.bar, landBar: held.landBar });
      }
      stopGlide();
      last = null;
      conductor.reset();
      mineMarks.clear();
      homes.clear();
      leftAt.clear();
      lastStage = null;
      fromLoad = true;
      publish();
    }),
  );
  if (typeof subscribe === 'function') {
    stops.push(
      subscribe((state, prev) => {
        if (!state || !prev || applying) return;
        const load = fromLoad; // #2095: this notification is the announced load landing — read no hand from it
        fromLoad = false;
        if (state.audioRoutes !== prev.audioRoutes && !load) {
          const was = new Map(effective(prev.audioRoutes).map((r) => [pairKey(r), r]));
          const now = effective(state.audioRoutes);
          const nowKeys = new Set(now.map(pairKey));
          const changed = new Set(); // pairs the artist added or re-set
          const touched = new Set(); // targets that are now theirs
          let reverted = false; // they undid or changed something Davis did
          for (const r of now) {
            const b = was.get(pairKey(r));
            if (b && Math.abs(b.depth - r.depth) <= 1e-9) continue;
            changed.add(pairKey(r));
            touched.add(r.target);
            if (b && b.by === DAVIS_TAG) reverted = true;
          }
          for (const [k, b] of was) {
            if (nowKeys.has(k)) continue;
            touched.add(b.target);
            if (b.by === DAVIS_TAG) reverted = true;
          }
          if (touched.size) handOn([...touched]);
          if (reverted) conductor.revert(bar);
          // an edited row of his is the artist's now: clear the mark, once, as a plain table write
          if (Array.isArray(state.audioRoutes) && now.some((r) => r.by === DAVIS_TAG && changed.has(pairKey(r)))) {
            const routes = now.map((r) =>
              r.by === DAVIS_TAG && changed.has(pairKey(r)) ? { input: r.input, target: r.target, depth: r.depth } : r,
            );
            applying = true;
            try {
              // #2095: bookkeeping, not an artist action: the artist's own edit already pushed its step
              emit(Events.AUDIO_ROUTES_SET, { routes, continuous: false, skipUndo: true }, { cause: 'ownership' });
            } finally {
              applying = false;
            }
          }
          if (touched.size) publish(); // what he may still take back has changed
        }
      }),
    );
  }

  /** The `show` block for the personas' context, or null while audio is off or a take plays. */
  function showBlock() {
    if (!audio.on || isReplaying()) return null;
    return {
      energy: audio.energy,
      bpm: audio.bpm,
      confidence: audio.confidence,
      onsets: audio.onsets,
      silent: audio.silent,
      sinceBars: audio.sinceBars,
      flatBars: flatness.flatBars(),
      // LOIS's brake: passes piling up — he holds Davis to the safe moves until keeps come back (the tuning table's brake.at, #2382)
      ...(bias >= personaTuning().personas.lois.knobs.brake.at ? { brake: true } : {}),
      routes: effective(getRoutes()).map((r) => ({
        input: r.input,
        target: r.target,
        depth: r.depth,
        ...(r.by ? { by: r.by } : {}),
      })),
      left: justLeft(),
      owned: [
        ...new Set([
          ...conductor.owned(bar),
          // a marks dial the artist locked is theirs too (stage 2)
          ...((m) =>
            m && Array.isArray(m.locked) ? m.locked.filter((k) => SPECTRUM_PARAMS[k]).map(spectrumTarget) : [])(
            readMarks(),
          ),
        ]),
      ],
      ...(spectrum ? { spectrum } : {}),
      ...(trail ? { trail } : {}), // #1807: beside the spectrum summary, per the issue
      ...(wet ? { wet } : {}), // #1841: the wet field's shed line, beside the trail — present only while the field is not whole
      ...((m) => (m ? { marks: { map: m.map, scale: m.scale, displace: m.displace, colour: m.colour } } : {}))(
        readMarks(),
      ),
    };
  }

  return {
    conductor,
    undoLast,
    showBlock,
    stop() {
      for (const s of stops) {
        try {
          s();
        } catch {
          /* best effort */
        }
      }
      stopGlide();
      setUndoSettle(null);
      last = null;
      pending = null;
      mineMarks.clear();
      homes.clear();
      lastStage = null;
      conductor.reset();
      fromLoad = false;
      view = null;
      notify();
    },
  };
}

export { PHRASE_BARS };
