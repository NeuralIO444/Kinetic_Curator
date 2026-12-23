// choreo/breeze.mjs — the breeze as CHOREO's first mover (#3060; the wind itself is engine/gardenBreeze.mjs). Pure.
//
// The wind blows on every mark, of a Canon style or not. The style, the cast role and the season's judge set how much; a
// tap and a passing centre wave are gusts on top; the governor's relax and the lifecycle scale it (the couplings).
import { registerMover, isRest } from './index.mjs';
import {
  GARDEN_BREEZE_SOURCE_ID,
  gardenBreezePose,
  meanSize,
  tapGust,
  weightOf,
  windOf,
} from '../gardenBreeze.mjs';
import { judgeMarks, markAmp, poolLeaders, tapSwell } from '../gardenOscillate.mjs';
import { POSE_IDENTITY } from '../motionCore/index.js';
import { CANON_BREEZE } from '../../data/canon/garden.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

export const breezeMover = registerMover({
  id: 'breeze',
  source: GARDEN_BREEZE_SOURCE_ID,
  says: 'One gentle wind over the whole stage: marks lean and come back.',
  prepare(items, o) {
    const { W, H } = o;
    const unitPx = Math.min(W, H);
    const wind = windOf(o.seed);
    const mean = meanSize(items);
    const styleAt = (it) => (typeof o.styleOf === 'function' ? o.styleOf(it) : null);
    // GD7 (#2843): the phrase shape per style pool; the judge asks for the marks only when a new phrase opens
    const shapeAt = o.judge
      ? o.judge({
          seed: o.seed >>> 0,
          unitPx,
          secPerBeat: o.secPerBeat,
          law: o.law,
          gardenLaw: 2,
          stackLaw: o.gardenLaw | 0,
          marks: () => judgeMarks(items, o.styleOf, poolLeaders(items, o.styleOf), 2),
        })
      : null;
    const poolOf = (it) => (it && fin(it.x) && fin(it.y) ? { style: styleAt(it) } : null);
    // law 13: DRIFT, BREATH and LIFE are the wind's own dials, and the loudness as heard lifts it
    const idle = o.idle ? { ...o.idle, loud: o.choreo?.loud ?? 0 } : null;
    const swellAt = tapSwell(items, o, poolOf, Math.hypot(W, H), tapGust);
    return {
      pose(it) {
        if (idle?.still?.has(it.assetId)) return POSE_IDENTITY; // told to hold still
        const style = styleAt(it);
        const mark = {
          wind,
          unitPx,
          px: (it.x - W / 2) / unitPx,
          py: (it.y - H / 2) / unitPx,
          weight: weightOf(fin(it.scale) ? Math.abs(it.scale) / mean : 1),
          key: it.key,
          amp: markAmp(it),
          gain: CANON_BREEZE[style],
          swell: swellAt ? swellAt(it, style) : 0,
          ...(idle ? { idle: idle.breathAt ? { ...idle, breath: idle.breath * idle.breathAt(it) } : idle } : {}),
          ...(shapeAt ? { shape: (phrase) => shapeAt(style, phrase) } : {}),
        };
        const p = o.couplings ? o.couplings.pose(it, style, o.t, mark, gardenBreezePose) : gardenBreezePose(o.t, mark);
        return isRest(p) ? POSE_IDENTITY : p;
      },
    };
  },
});
