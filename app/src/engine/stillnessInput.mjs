// stillnessInput.mjs — teamLab TL8.2 (#2756, slice #2720): the live loop's one call for stillness. The store and the loop, read for
// engine/stillness.mjs, which is the pure lean.
//
// LIFECYCLE off returns one frozen empty object: the resolver's input has exactly the keys it always had. On, the input gains optional keys
// only, and a take replays them:
//   stillness       the two leans, while they are not 0
//   lifecycleSweep  the line a moving hand travelled, on the frames it moved
//   season          the season as it stands, with the share of slots the layouts hold empty (engine/vacancies.mjs)
//
// WHY THE SEASON. The marks read one density, the season's composed with stillness's, and they read it from the season. With SET off there is
// none, so the season stamped here is one at rest: every lean 0, which TL7.2 pins as no season at all, frame for frame. It must be called
// after seasonInput, whose `season` it repeats and extends.

import { createStillness } from './stillness.mjs';
import { touchCount } from './dishLifeTouch.mjs';
import { standingSeason } from './seasonArc.mjs';
import { VACANCY_SHARE } from './vacancies.mjs';

const NO_INPUT = Object.freeze({});

export function createStillnessInput({ seasonNow = standingSeason, touchesNow = touchCount } = {}) {
  const stillness = createStillness();
  let from = null; // the standing season the stamp below was made from
  let season = null;
  return (s, loopMs, { hand = null, pressed = false } = {}) => {
    const lean = stillness.input({
      lifecycle: s?.lifecycle,
      loopMs,
      hasMarks: !!s?.running,
      touches: touchesNow(),
      hand,
      pressed,
      deal: `${s?.kineticChapterId}|${s?.kineticLanding?.seq}|${s?.kineticVoiceId}`,
      roll: `${s?.seed}`,
    });
    if (s?.lifecycle !== true) return NO_INPUT;
    const standing = seasonNow();
    if (standing !== from) {
      from = standing;
      const recorded = { ...standing, vacancy: VACANCY_SHARE };
      delete recorded.on;
      season = Object.freeze(recorded);
    }
    return { ...lean, season };
  };
}

/** The live loop's call: one stage, one clock. */
export const stillnessInput = createStillnessInput();
