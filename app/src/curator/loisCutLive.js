// loisCutLive.js — LOIS cuts on his own (persona plan, step 6; Matt, 2026-12-22: "Clear the stage to a few big marks").
//
// Once every 32 bars the small marks fade for one phrase and come back. He walks the doorway DAVIS walks
// (stageDoorway.mjs): on a phrase, eased over a bar, sized by how intense the room is, silent while the Director rests it,
// with the entry of his library behind it, and one tap to undo. DAVIS's stage moves land on other phrases.
//
// THE CUT IS NOT IN THE DOCUMENT. It is the store's `stageClear` (0..1), which only he writes: a saved project, a kept hit
// and an undo entry never hold a half-empty stage. A take records it frame by frame, so a replay needs no persona.
//
// THE ARTIST WINS. A hand on any stage control, a roll, or the undo brings the marks back at once, and he keeps off the
// stage for 32 bars.
import { on, Events } from '../composition/eventBus.js';
import { GLIDE_BEATS, GLIDE_STEP_MS, createRoomGate, easeWithWeight, noteBigMove } from './stageDoorway.mjs';
import { lastMover, noteLastMove } from './lastMove.mjs';
import { pickEntry } from './stageMoves.mjs';

export const CUT_EVERY_BARS = 32;
/** Where in each stretch it lands: a phrase DAVIS's stage moves (12 and 28) never use. */
export const CUT_LANDS_AT = 24;
export const CUT_PHRASE_BARS = 4;
export const CUT_HANDS_OFF_BARS = 32;
/** How far the small marks fade: gone at the peak, a trace of them when it is quieter. */
export const CUT_AMOUNT = Object.freeze({ low: 0.7, mid: 0.85, peak: 1 });
/** The systems of his library a cut speaks to. */
export const CUT_TAGS = Object.freeze(['layout', 'marks']);
const TIERS = Object.freeze(['t3', 't4']);

let view = null;
const subs = new Set();
/** His last cut: { bar, words, why, undoable } or null. */
export const getCutView = () => view;
export function subscribeCut(fn) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

/**
 * @param getTier     () => 't1'..'t4' | null   his engagement tier
 * @param getClear    () => number   the store's stageClear
 * @param setClear    (v) => void
 * @param isTaken     () => boolean   the artist's own CLEAR dial is up or locked: he leaves the stage alone
 * @param getEntries  (context, { seed, bar }) => [{ cite, title, tags }]   his library's entries for this room, best first
 * @param getSeed     () => number
 * @param getBpm      () => number
 * @param isReplaying () => boolean
 * @param every       (fn, ms) => cancel   the ease's timer; absent = it lands whole
 * @returns { stop() }
 */
export function startLoisCut({
  getTier,
  getClear,
  setClear,
  isTaken = () => false,
  getEntries,
  getSeed,
  getBpm,
  isReplaying = () => false,
  every = null,
}) {
  const gate = createRoomGate();
  let room = null;
  let bar = 0;
  let cut = null; // { until } while the stage is clear
  let quietUntil = -Infinity;
  let cancel = null;
  const publish = (next) => {
    view = next;
    noteLastMove('lois', next ? next.bar : null);
    for (const f of [...subs]) f();
  };
  const stopEase = () => {
    if (cancel) cancel();
    cancel = null;
    noteBigMove('lois', false);
  };
  const easeTo = (to) => {
    stopEase();
    const from = Number(getClear()) || 0;
    if (from === to) return;
    if (typeof every !== 'function') {
      setClear(to);
      return;
    }
    const bpm = Number(getBpm && getBpm());
    const steps = Math.max(1, Math.round((GLIDE_BEATS * 60000) / (bpm > 0 ? bpm : 120) / GLIDE_STEP_MS));
    let k = 0;
    noteBigMove('lois', true);
    cancel = every(() => {
      k++;
      try {
        setClear(k >= steps ? to : from + (to - from) * easeWithWeight(k / steps));
      } catch (e) {
        stopEase(); // a move that broke is over: nothing stays calmed for it
        throw e;
      }
      if (k >= steps) stopEase();
    }, GLIDE_STEP_MS);
  };
  const comeBack = () => {
    if (!cut) return;
    cut = null;
    easeTo(0);
    if (view) publish({ ...view, undoable: false });
  };
  /** The artist took the stage: the marks come back now, and he stays off it for a while. */
  const handsOff = (_, meta) => {
    if (!cut || isReplaying() || meta?.cause === 'lean') return; // the lean is the room's own hand, not the artist's
    quietUntil = bar + CUT_HANDS_OFF_BARS;
    comeBack();
  };
  const maybeCut = () => {
    if (cut || bar < quietUntil || gate.resting(bar)) return;
    if (((bar % CUT_EVERY_BARS) + CUT_EVERY_BARS) % CUT_EVERY_BARS !== CUT_LANDS_AT) return;
    let why;
    try {
      if (!TIERS.includes(getTier()) || isTaken()) return;
      const seed = Number(getSeed()) >>> 0;
      const context = {
        layers: { content: 1 },
        palette: 'any',
        intensity: gate.intensity(),
        room: { lois: room?.lois ?? null },
      };
      why = pickEntry(getEntries(context, { seed, bar }), seed, bar);
    } catch {
      return;
    }
    if (!why) return; // no entry, no move
    cut = { until: bar + CUT_PHRASE_BARS };
    easeTo(CUT_AMOUNT[gate.intensity()] ?? CUT_AMOUNT.mid);
    publish({ bar, words: 'cleared the stage', why: { cite: why.cite, title: why.title }, undoable: true });
  };
  const forget = () => {
    stopEase();
    cut = null;
    setClear(0);
    publish(null);
  };
  const stops = [
    on(Events.DIRECTOR_ROOM, (said) => {
      room = said;
      gate.hear(said, bar);
    }),
    on(Events.CLOCK_BAR, (p) => {
      if (!p || !Number.isInteger(p.bar)) return;
      const back = p.bar < bar; // the counter started over: what was planned in the old numbers is off
      bar = p.bar;
      if (back) {
        gate.rebase();
        quietUntil = -Infinity;
        forget();
      }
      if (isReplaying()) {
        // the take speaks for itself; what the live stage was doing is over when it ends
        if (cut) forget();
        return;
      }
      if (cut && bar >= cut.until) comeBack();
      else maybeCut();
    }),
    on(Events.LAYOUT_PARAM, handsOff),
    on(Events.LAYOUT_PRESET, handsOff),
    on(Events.LAYOUT_CURATE, handsOff),
    on(Events.DICE_CAST, handsOff),
    on(Events.MODE_LOAD, handsOff),
    on(Events.MODE_REROLL, handsOff),
    on(Events.LAYOUT_VARY, handsOff),
    on(Events.DAVIS_FAVORITE, (p, meta) => {
      if (p?.action === 'recall' || p?.action === 'morph') handsOff(p, meta);
    }),
    on(Events.PERSONA_UNDO, () => {
      if (lastMover() === 'lois') handsOff();
    }),
    on(Events.PROJECT_LOADED, () => {
      quietUntil = -Infinity;
      forget();
    }),
  ];
  return {
    stop() {
      for (const s of stops) s();
      forget();
    },
  };
}
