// choreo/stage.mjs — the stage's one call into CHOREO (#3060). Every mover file is imported here, and nowhere else.
//
// Garden law 12 and up is CHOREO. A take stamped under an older law replays with the garden it was made with.
import { BREEZE_GARDEN_LAW } from '../garden.js';
import { applyGarden } from '../gardenOscillate.mjs';
import { applyChoreo, listForces, listMovers } from './index.mjs';
import './breeze.mjs';
import './beatPulse.mjs';
import './moves.mjs';
import './places.mjs';
import './godMoves.mjs';
import './ghostMoves.mjs';
import { seeMarks } from './seen.mjs';

/** The layer's placed marks, moved. `frame` is applyGarden's options plus `choreo` (choreo/score.mjs). */
export const moveStage = (items, frame) => {
  if ((frame?.gardenLaw | 0) < BREEZE_GARDEN_LAW) return applyGarden(items, frame);
  seeMarks(items, frame);
  return applyChoreo(items, frame);
};

/** The movers on the stage, weakest layer first. */
export const listStageMovers = listMovers;
/** The forces that run after the sum, in order. None has moved in yet: nudge, rift, math pull and ferrofluid come next. */
export const listStageForces = listForces;
