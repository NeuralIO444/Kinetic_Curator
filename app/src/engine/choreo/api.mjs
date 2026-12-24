// choreo/api.mjs — CHOREO in the core API (#3060): window.__KC_UI__.choreo, next to act() and read().
//
//   describe()                       everything there is to ask for: layers, movers, moves, limits (plain data)
//   level('breeze', 1.4)             "sway more"; level('all', 0.5) is the master
//   move('lean', { beats: 8, strength: 1, dir: 180 })     "lean left over two bars"
//   calm(16)                         "breathe slower for four bars"
//   read()                           what stands now
//   reset()                          CHOREO as made
//
// Every call answers { ok, … } and never throws, like act(). The words go through choreo/score.mjs, the door the
// personas and the dials use too, so a call from here is eased, limited and recorded like any other.
import { CHOREO_LAYERS, CHOREO_LIMIT, CHOREO_YIELDS } from './index.mjs';
import { listMoves } from './moves.mjs';
import { listStageForces, listStageMovers } from './stage.mjs';
import {
  LEVEL_LAYERS,
  LEVEL_MAX,
  MOVE_BEATS,
  MOVE_STRENGTH_MAX,
  MOVES_MAX,
  askCalm,
  askLevel,
  askMove,
  choreoLevels,
  choreoMoves,
  resetChoreo,
} from './score.mjs';

export const CHOREO_API = 'kc-choreo/1';

const read = () => ({ levels: choreoLevels(), moves: choreoMoves() });
const say = (fn) => {
  try {
    const refused = fn() === false;
    return refused ? { ok: false, error: 'not now: too many moves at once, or a persona asked inside the 16 bars after a big one', ...read() } : { ok: true, ...read() };
  } catch (e) {
    return { ok: false, error: String(e?.message ?? e), ...read() };
  }
};

export const choreoApi = Object.freeze({
  schema: CHOREO_API,
  describe: () => ({
    schema: CHOREO_API,
    layers: [...CHOREO_LAYERS],
    yields: JSON.parse(JSON.stringify(CHOREO_YIELDS)),
    limit: JSON.parse(JSON.stringify(CHOREO_LIMIT)),
    forces: listStageForces().map(({ id, layer, source, says, order }) => ({ id, layer, source, says, order })),
    movers: listStageMovers().map(({ id, layer, source, says }) => ({ id, layer, source, says })),
    moves: listMoves().map(({ id, says }) => ({ id, says })),
    level: { layers: [...LEVEL_LAYERS], min: 0, max: LEVEL_MAX, asMade: 1 },
    move: { beats: [...MOVE_BEATS], strength: [0, MOVE_STRENGTH_MAX], dir: 'degrees, 0 right, 90 down', atOnce: MOVES_MAX },
  }),
  read: () => ({ ok: true, ...read() }),
  level: (layer, amount) => say(() => askLevel(layer, amount)),
  move: (id, how) => say(() => askMove(id, how ?? {})),
  calm: (beats) => say(() => askCalm(beats)),
  reset: () => say(() => resetChoreo()),
});
