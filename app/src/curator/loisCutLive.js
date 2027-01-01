// loisCutLive.js — LOIS cuts on his own (persona plan, step 6; Matt, 2026-12-22: "Clear the stage to a few big marks").
//
// Once every 32 bars the small marks fade for one phrase and come back. He walks the doorway DAVIS walks
// (stageDoorway.mjs): on a phrase, eased over a bar, sized by how intense the room is, silent while the Director rests it,
// with the entry of his library behind it, and one tap to undo. DAVIS's stage moves land on other phrases.
//
// THE CUT IS NOT IN THE DOCUMENT. It is the store's `stageClear` (0..1), which only he writes: a saved project, a kept hit
// and an undo entry never hold a half-empty stage. A take records it frame by frame, so a replay needs no persona.
//
// HIS OTHER MOVE IS WITH THE SOUND (step 7; Matt, 2026-12-23: DAVIS and LOIS get sound reactions first). DAVIS adds and turns
// the reactions; LOIS takes away. Sixteen bars from the cut, one part of the music leads for a phrase and the rest of the
// reactions fall back (gl/soundHush.mjs), then return. It is the store's `soundHush`, and like the cut it is not in the
// document: the route table is never written.
//
// THE ARTIST WINS. A hand on any stage control, a roll, or the undo brings the marks back at once, and he keeps off the
// stage for 32 bars.
import { on, Events } from '../composition/eventBus.js';
import {
  GLIDE_BEATS,
  GLIDE_STEP_MS,
  admitDoorwayMove,
  createRoomGate,
  easeWithWeight,
  noteBigMove,
} from './stageDoorway.mjs';
import { lastMover, noteLastMove } from './lastMove.mjs';
import { pickEntry } from './stageMoves.mjs';
import { leadName } from '../gl/soundHush.mjs';

export const CUT_EVERY_BARS = 32;
/** Where in each stretch it lands: a phrase DAVIS's stage moves (12 and 28) never use. */
export const CUT_LANDS_AT = 24;
export const CUT_PHRASE_BARS = 4;
export const CUT_HANDS_OFF_BARS = 32;
/** How far the small marks fade: gone at the peak, a trace of them when it is quieter. */
export const CUT_AMOUNT = Object.freeze({ low: 0.7, mid: 0.85, peak: 1 });
/** Where his sound move lands: sixteen bars from the cut, on a phrase DAVIS's own stage moves never use. */
export const HUSH_LANDS_AT = 8;
/** How far the other reactions fall back: never quite gone, so nothing looks broken. */
export const HUSH_AMOUNT = Object.freeze({ low: 0.6, mid: 0.75, peak: 0.9 });
export const HUSH_TAGS = Object.freeze(['audio', 'beat']);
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
 * @param getEntries  (context, { seed, bar }, tags) => [{ cite, title, tags }]   his library's entries for this room, best first
 * @param getHush     () => number   the store's soundHush; absent = he leaves the sound alone
 * @param setHush     (v, lead) => void   `lead` is named as a hush begins
 * @param isLeading   () => boolean   the lead still moves the stage; false = the others ease back early
 * @param getLead     () => string | null   the part of the music that would lead; null = no sound, or nothing to quiet
 * @param getSeed     () => number
 * @param getBpm      () => number
 * @param isReplaying () => boolean
 * @param mayMove     () => boolean        CHOREO's word on a big move: the personas share one every 16 bars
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
  getHush = null,
  setHush = null,
  getLead = () => null,
  isLeading = () => true,
  mayMove = () => true,
}) {
  /** What he can do, each on its own phrase. `ready` = the words of the move, or null when it is not his to make. */
  const MOVES = [
    {
      at: CUT_LANDS_AT,
      tags: CUT_TAGS,
      big: true,
      amount: CUT_AMOUNT,
      get: getClear,
      set: setClear,
      ready: () => (isTaken() ? null : 'cleared the stage'),
    },
  ];
  if (typeof getHush === 'function' && typeof setHush === 'function')
    MOVES.push({
      at: HUSH_LANDS_AT,
      tags: HUSH_TAGS,
      every: true, // about the sound and the beat both: a reason to take sound away, not any note on music
      hears: { show: {} },
      holds: isLeading,
      amount: HUSH_AMOUNT,
      get: getHush,
      set: setHush,
      ready: () => {
        const lead = getLead();
        if (!lead) return null;
        setHush(0, lead);
        return `let the ${leadName(lead)} lead`;
      },
    });
  const gate = createRoomGate();
  let room = null;
  let bar = 0;
  let cut = null; // { until, move } while one of his moves stands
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
  const easeTo = ({ get, set, big }, to) => {
    stopEase();
    const from = Number(get()) || 0;
    if (from === to) return;
    if (typeof every !== 'function') {
      set(to);
      return;
    }
    const bpm = Number(getBpm && getBpm());
    const steps = Math.max(1, Math.round((GLIDE_BEATS * 60000) / (bpm > 0 ? bpm : 120) / GLIDE_STEP_MS));
    let k = 0;
    noteBigMove('lois', big === true); // the cut is a big move the rest makes room for; the hush is quiet already
    cancel = every(() => {
      k++;
      try {
        set(k >= steps ? to : from + (to - from) * easeWithWeight(k / steps));
      } catch (e) {
        stopEase(); // a move that broke is over: nothing stays calmed for it
        throw e;
      }
      if (k >= steps) stopEase();
    }, GLIDE_STEP_MS);
  };
  const comeBack = () => {
    if (!cut) return;
    const { move } = cut;
    cut = null;
    easeTo(move, 0);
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
    const move = MOVES.find((m) => ((bar % CUT_EVERY_BARS) + CUT_EVERY_BARS) % CUT_EVERY_BARS === m.at);
    if (!move) return;
    let why;
    let words;
    try {
      if (!TIERS.includes(getTier())) return;
      words = move.ready();
      if (!words) return;
      const seed = Number(getSeed()) >>> 0;
      const context = {
        layers: { content: 1 },
        palette: 'any',
        intensity: gate.intensity(),
        room: { lois: room?.lois ?? null },
        ...move.hears,
      };
      why = pickEntry(
        (getEntries(context, { seed, bar }, move.tags) || []).filter(
          (e) => !move.every || move.tags.every((t) => e.tags.includes(t)),
        ),
        seed,
        bar,
      );
    } catch {
      return;
    }
    if (!why) return; // no entry, no move
    if (!admitDoorwayMove({ by: 'lois', big: move.big === true, gate, bar, mayMove }).ok) return; // CHOREO step 5 (#3081)
    cut = { until: bar + CUT_PHRASE_BARS, move };
    easeTo(move, move.amount[gate.intensity()] ?? move.amount.mid);
    publish({ bar, words, why: { cite: why.cite, title: why.title }, undoable: true });
  };
  const forget = () => {
    stopEase();
    cut = null;
    for (const m of MOVES) m.set(0);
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
      if (cut && (bar >= cut.until || cut.move.holds?.() === false)) comeBack();
      else maybeCut();
    }),
    on(Events.LAYOUT_PARAM, handsOff),
    // the artist's own hand on the reactions; DAVIS turning one meanwhile (skipUndo) is not a hand
    on(Events.AUDIO_ROUTES_SET, (p, meta) => {
      if (p?.skipUndo !== true) handsOff(p, meta);
    }),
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
