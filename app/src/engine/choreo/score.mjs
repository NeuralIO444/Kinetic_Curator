// choreo/score.mjs — how anyone talks to CHOREO (#3060): the dials, the personas, sound, MIDI, the agent API. Pure.
//
//   askLevel(layer, amount)         how much of a layer plays: 1 as made, 0 none, 2 twice ("sway more"); 'all' is the master over them
//   askMove(id, { beats, … })       one move over so many beats, from the next beat ("lean left over two bars")
//   askCalm(beats)                  the breeze and the beat step back to a slow breath, then return
//
// An ask touches no mark. The live loop turns the asks into one recorded input per frame, so a take replays them:
//
//   input.choreo = { levels?: { breeze: 1.4 }, moves?: [{ id, at, beats, strength, dir, spot?, off? }], loud? }
//
// at and off are motion beats. `loud` is how loud the music has been lately, 0..1: the breeze reads it (gl/stageBreath.mjs windStep).
//
// With nothing asked the frame carries no key, exactly the older input shape. A level is never set at once: it eases
// there over LEVEL_EASE_BEATS, whoever asked.
import { CHOREO_LAYERS } from './index.mjs';
import { LET_GO_BEATS, getMove } from './moves.mjs';

export const LEVEL_MAX = 2;
export const LEVEL_EASE_BEATS = 4;
/** How long a move takes to ease out when it is called off. */
export { LET_GO_BEATS };
export const CALM_LEVEL = 0.25;
export const MOVE_BEATS = Object.freeze([1, 64]);
export const MOVE_STRENGTH_MAX = 1.5;
/** Moves at once: a fifth ask waits for nobody and is refused, so a runaway caller cannot pile them up. */
export const MOVES_MAX = 4;
/** Gestures of one mark (`local` moves) are counted apart, so a mark that flickers never keeps a persona's move out. */
export const LOCAL_MOVES_MAX = 8;
/** What a level may turn: the master, then each layer. The hand is the artist's own and has no level. */
export const LEVEL_LAYERS = Object.freeze(['all', ...CHOREO_LAYERS.filter((l) => l !== 'hand')]);

const NO_INPUT = Object.freeze({});
const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (x) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

export function createChoreoScore() {
  const chosen = new Map(); // layer → the level asked for
  const rides = new Map(); // layer → { from, to, at } in motion beats
  let asked = []; // moves waiting for the next frame
  let calmAsk = 0;
  let calmUntil = null;
  let playing = [];
  let last = null;
  let letGo = false; // a reset waits for the next frame
  const dropped = new Set(); // moves called off, until the next frame
  let held = null; // { loop, input }: what the last loop capture holds from its first frame to its last

  const levelAt = (r, t) => r.from + (r.to - r.from) * smooth((t - r.at) / LEVEL_EASE_BEATS);
  const wanted = (layer, t) => {
    const own = chosen.get(layer) ?? 1;
    return calmUntil !== null && t < calmUntil && (layer === 'breeze' || layer === 'beat')
      ? Math.min(own, CALM_LEVEL)
      : own;
  };

  return {
    /** @returns the level that was taken */
    askLevel(layer, amount) {
      if (!LEVEL_LAYERS.includes(layer))
        throw new RangeError(`[choreo] no level for "${String(layer)}" (${LEVEL_LAYERS.join(' | ')})`);
      if (!fin(amount)) throw new TypeError('[choreo] a level is a number, 0 to 2');
      chosen.set(layer, clamp(amount, 0, LEVEL_MAX));
      return chosen.get(layer);
    },
    /**
     * `spot`: where on the stage, { x, y } from its middle in short sides, for a move that has a place.
     * @returns true when the move will play
     */
    askMove(id, { beats = 8, strength = 1, dir = 0, spot = null } = {}) {
      if (!getMove(id)) throw new RangeError(`[choreo] no move called "${String(id)}"`);
      if (![beats, strength, dir].every(fin))
        throw new TypeError('[choreo] beats, strength and dir are numbers');
      if (spot && !(fin(spot.x) && fin(spot.y))) throw new TypeError('[choreo] a spot is { x, y }, in short sides');
      const { local } = getMove(id);
      const beside = [...asked, ...playing].filter((m) => getMove(m.id).local === local).length;
      if (beside >= (local ? LOCAL_MOVES_MAX : MOVES_MAX)) return false;
      asked.push({
        id,
        beats: clamp(beats, ...MOVE_BEATS),
        strength: clamp(strength, 0, MOVE_STRENGTH_MAX),
        dir: ((dir % 360) + 360) % 360,
        ...(spot ? { spot: Object.freeze({ x: spot.x, y: spot.y }) } : {}),
      });
      return true;
    },
    /** One move called off: it eases out from where it is, and the others play on. */
    dropMove(id) {
      asked = asked.filter((m) => m.id !== id);
      dropped.add(id);
    },
    askCalm(beats = 16) {
      if (!fin(beats)) throw new TypeError('[choreo] calm takes a number of beats');
      calmAsk = clamp(beats, ...MOVE_BEATS);
    },
    levels: () => Object.fromEntries(LEVEL_LAYERS.map((l) => [l, chosen.get(l) ?? 1])),
    moves: () => [...playing, ...asked].map((m) => m.id),
    /** Back to CHOREO as made: the levels ease home, and a move under way eases out from where it is. */
    reset() {
      chosen.clear();
      asked = [];
      calmAsk = 0;
      calmUntil = null;
      letGo = true;
    },
    /**
     * One frame: what the resolver's input gains. `beats` is the STAGE's motionBeats, never a loop's (null = no v1 clock).
     * `loop`: the loop capture this frame is for (its anchor, one object per capture), or null on the live stage. A loop
     * has to end where it began, so all its frames hold the levels of its first and carry no move. The live stage runs
     * between them, and its own score goes on. `loud`: the loudness the wind rides on.
     */
    frame(beats, loop = null, loud = 0) {
      const asks = this.input(beats);
      const now = fin(beats) && loud > 0 ? { choreo: { ...asks.choreo, loud: Math.min(1, loud) } } : asks;
      if (!loop) return now;
      if (held?.loop !== loop) {
        const { moves: _moves, ...steady } = now.choreo ?? {};
        held = { loop, input: Object.keys(steady).length ? { choreo: steady } : NO_INPUT };
      }
      return held.input;
    },
    input(beats) {
      if (!fin(beats)) return NO_INPUT;
      if (last !== null && beats < last - 1) {
        // the clock started over: what was playing means nothing there, and the levels stand where they were going
        playing = [];
        calmUntil = null;
        for (const r of rides.values()) r.from = r.to;
      }
      last = beats;
      if (calmAsk) calmUntil = beats + calmAsk;
      calmAsk = 0;
      if (calmUntil !== null && beats >= calmUntil) calmUntil = null;
      if (letGo || dropped.size)
        playing = playing
          .filter((m) => m.at < beats || !(letGo || dropped.has(m.id)))
          .map((m) => (m.off === undefined && (letGo || dropped.has(m.id)) ? Object.freeze({ ...m, off: beats }) : m));
      letGo = false;
      dropped.clear();
      playing = playing.filter((m) => beats < m.at + m.beats && !(beats >= m.off + LET_GO_BEATS));
      for (const m of asked) playing.push(Object.freeze({ id: m.id, at: Math.ceil(beats), ...m }));
      asked = [];
      let levels = null;
      for (const layer of LEVEL_LAYERS) {
        const to = wanted(layer, beats);
        const r = rides.get(layer) ?? { from: 1, to: 1, at: beats };
        if (r.to !== to) rides.set(layer, { from: levelAt(r, beats), to, at: beats });
        const now = levelAt(rides.get(layer) ?? r, beats);
        if (now !== 1) (levels ??= {})[layer] = now;
      }
      if (!levels && !playing.length) return NO_INPUT;
      return { choreo: { ...(levels ? { levels } : {}), ...(playing.length ? { moves: [...playing] } : {}) } };
    },
  };
}

const live = createChoreoScore(); // one stage, one score
export const askLevel = live.askLevel;
export const askMove = live.askMove;
export const dropMove = live.dropMove;
export const askCalm = live.askCalm;
export const choreoLevels = live.levels;
export const choreoMoves = live.moves;
export const resetChoreo = live.reset;
/** The live loop's call: {} unless something was asked or music is playing. */
export const choreoInput = (beats, loop, loud) => live.frame(beats, loop, loud);
/** The frame's score with the whole picture's part of the hit, as drawn: a take plays it back (gl/stageBreath.mjs beatStep). */
export const withLift = (input, lift) => (lift ? { choreo: { ...input.choreo, lift } } : input);
