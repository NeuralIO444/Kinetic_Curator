// MotionDial — CHOREO (#3060): MOTION, the one dial over everything that moves by itself, at the top of BUILD ③. STILL keeps the
// beat, the persona moves and the hand; BREEZE is the stage as made; WILD sends the breeze further, never faster. The dial is the
// scene's (state.stageMotion), so no deal turns it. DRIFT, BREATH and LIFE belong to the layer in hand and are what the
// breeze is made of: they sit under it, closed. What the dial does: engine/choreo/motionDial.mjs.
import { useStore } from '../../state/store.js';
import { emit, Events } from '../../composition/eventBus.js';
import { DEFAULT_LAYOUT_PARAMS } from '../../data/layout-modes.js';
import { RangeRow } from '../../components/RangeRow.jsx';
import { TeaMatrix } from '../build/te/TeaMatrix.jsx';
import { MOTION_BREEZE, MOTION_STILL, MOTION_WILD, isBreeze, sanitizeMotion } from '../../engine/choreo/motionDial.mjs';

const STOPS = [
  { id: 'still', at: MOTION_STILL, label: 'STILL', title: 'Nothing moves by itself. The beat and your hand still do' },
  { id: 'breeze', at: MOTION_BREEZE, label: 'BREEZE', title: 'As made: one gentle wind' },
  { id: 'wild', at: MOTION_WILD, label: 'WILD', title: 'The wind carries the marks further, never faster' },
];
const PARTS = [
  { key: 'kinemeDrift', label: 'DRIFT', hint: 'How far the breeze carries this layer’s marks.' },
  { key: 'kinemeBreath', label: 'BREATH', hint: 'How much they swell and settle in it.' },
  { key: 'lifeDrift', label: 'LIFE', hint: 'How far they sway and turn in it.' },
];
const pct = (v) => `${Math.round(v * 100)}%`;

export function MotionDial({ layoutParams, lockedParams }) {
  const motion = useStore((s) => sanitizeMotion(s.stageMotion));
  const setStageMotion = useStore((s) => s.setStageMotion);
  const standing = isBreeze(motion) ? STOPS[1] : STOPS.find((s) => Math.abs(s.at - motion) < 0.005);
  return (
    <div className="motion-dial" data-testid="motion-dial">
      <div className="davis-label lbl" style={{ marginBottom: 2 }}>
        motion
      </div>
      <TeaMatrix
        ariaLabel="Motion"
        columns={STOPS.length}
        options={STOPS}
        value={standing?.id ?? null}
        onChange={(id) => setStageMotion(STOPS.find((s) => s.id === id).at)}
      />
      <RangeRow
        layout="bare"
        ariaLabel="Motion, from still to wild"
        min={0}
        max={1}
        step={0.01}
        value={motion}
        defaultValue={MOTION_BREEZE}
        onChange={(v) => setStageMotion(v, { drag: true })}
      />
      <details className="motion-dial-parts">
        <summary className="ttl">drift, breath, life</summary>
        {PARTS.map(({ key, label, hint }) => {
          const value = layoutParams[key] ?? DEFAULT_LAYOUT_PARAMS[key];
          return (
            <RangeRow
              key={key}
              label={label}
              hint={hint}
              min={0}
              max={1}
              step={0.05}
              value={value}
              readout={pct(value)}
              defaultValue={DEFAULT_LAYOUT_PARAMS[key]}
              locked={lockedParams?.[key]}
              onToggleLock={() => emit(Events.LAYOUT_LOCK, { key })}
              onChange={(v, how) =>
                emit(Events.LAYOUT_PARAM, { key, value: v, ...(how?.reset ? { reset: true } : {}) })
              }
            />
          );
        })}
      </details>
    </div>
  );
}
