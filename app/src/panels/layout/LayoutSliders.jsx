// LAYOUT values on the shelf (#1202; mode rows #1607). Continuous values
// render as mode rows — OFF · LOW · MID · HIGH detents under the exact
// readout, which opens the dock editor (Strata Q Phase 1). The Phase 0
// exemptions keep the value button: SCALE / ROTATE / ALPHA (dual ranges —
// a mode row cannot express a span) and DIVERGENCE (a precision param).
// Discrete = ink/red, values = amber (r5/r6). Locks ride on the row; the
// tap-name dialogs for SCALE/ROTATE/ALPHA live in the dock as range editors.
import {
  RANGE_HARD,
  PARAM_SPEC,
  DEFAULT_LAYOUT_PARAMS,
  ROTATE_SPIN_START,
  MIRROR_STATES,
  mirrorMultiplier,
} from '../../data/layout-modes.js';
import { emit, Events } from '../../composition/eventBus.js';
import { ValueButton } from '../build/te/ValueButton.jsx';
import { ModeRow } from '../build/te/ModeRow.jsx';
import { stopsFor } from '../build/te/modeStops.mjs';
import { GAUSS_SIGMA_FRAC } from '../../engine/kernel/sample/gaussian.js';
import { SliderEditor, DualEditor } from '../build/te/editors.jsx';
import { TeaMatrix } from '../build/te/TeaMatrix.jsx';
import { TotemButton } from './TotemButton.jsx';
import { FillShapeButton } from './FillShapeButton.jsx';
import { PHYLLO_FORMS, PHYLLO_LABELS } from '../../engine/phylloDrift.mjs';

const pct = (v) => `${Math.round(v * 100)}%`;
const fmt1 = (v) => (Math.round(v * 10) / 10).toString();

// The canonical scale is { x:[lo,hi], y:[lo,hi] } (#1202); a legacy array
// reads as linked. Linked (the default) is today's behavior — a provable
// no-op in the engine.
function scaleRanges(scale) {
  if (Array.isArray(scale)) return { x: scale, y: scale, linked: true };
  const x = scale?.x ?? [0.4, 1.6];
  const y = scale?.y ?? x;
  const linked = JSON.stringify(x) === JSON.stringify(y);
  return { x, y, linked };
}

function scaleDisplay(scale) {
  const { x, y, linked } = scaleRanges(scale);
  const f = ([a, b]) => `${fmt1(a)}–${fmt1(b)}`;
  return linked ? f(x) : `X ${f(x)} / Y ${f(y)}`;
}

export function LayoutSliders({ layoutParams, lockedParams }) {
  const set = (key, value) => emit(Events.LAYOUT_PARAM, { key, value });
  const lock = (key) => emit(Events.LAYOUT_LOCK, { key });
  const mode = layoutParams.mode;

  const { x: sx, y: sy, linked } = scaleRanges(layoutParams.scale);
  const setScale = (x, y) => set('scale', { x, y });
  const mirrorMult = mirrorMultiplier(layoutParams.mirror ?? 'off');
  const rotateSpin = layoutParams.rotateSpin ?? 0;

  return (
    <div className="slider-stack">
      <ModeRow
        label="COUNT"
        display={`${Math.round(layoutParams.count)}${mirrorMult > 1 ? ` ×${mirrorMult}` : ''}`}
        title={mirrorMult > 1 ? `Count ×${mirrorMult} with mirror — tap to edit` : 'Count — tap to edit'}
        value={layoutParams.count}
        stops={stopsFor('count')}
        onSelect={(v) => set('count', v)}
        locked={lockedParams.count}
        onToggleLock={() => lock('count')}
        onOpen={() => (
          <SliderEditor
            ariaLabel="Count"
            value={Math.round(layoutParams.count)}
            min={10}
            max={800}
            step={1}
            defaultValue={DEFAULT_LAYOUT_PARAMS.count}
            onChange={(v) => set('count', Math.round(v))}
          />
        )}
      />

      <ValueButton
        label="SCALE"
        display={scaleDisplay(layoutParams.scale)}
        locked={lockedParams.scale}
        onToggleLock={() => lock('scale')}
        onOpen={() => (
          <div className="te-editor">
            <div className="te-link-row">
              <button
                type="button"
                className={`te-link-btn${linked ? ' linked' : ''}`}
                aria-pressed={linked}
                title={linked ? "X/Y linked (today's behavior) — tap to split" : 'X/Y split — tap to link'}
                onClick={() => {
                  if (linked) setScale(sx, [...sx]);
                  else setScale(sx, sx);
                }}
              >
                {linked ? 'LINKED' : 'SPLIT'}
              </button>
            </div>
            <div className="te-editor-hint">
              {linked ? 'one range drives X and Y' : 'X and Y ranges drive independently'}
            </div>
            <DualEditor
              ariaLabel={linked ? 'Scale' : 'Scale X'}
              low={sx[0]}
              high={sx[1]}
              min={RANGE_HARD.scale.min}
              max={RANGE_HARD.scale.max}
              step={0.05}
              format={fmt1}
              onChange={(lo, hi) => {
                const x = [lo, hi];
                setScale(x, linked ? x : sy);
              }}
            />
            {!linked && (
              <DualEditor
                ariaLabel="Scale Y"
                low={sy[0]}
                high={sy[1]}
                min={RANGE_HARD.scale.min}
                max={RANGE_HARD.scale.max}
                step={0.05}
                format={fmt1}
                onChange={(lo, hi) => setScale(sx, [lo, hi])}
              />
            )}
            <div className="te-editor-hint">full hard range — tap-name dialog range, no separate dialog needed</div>
          </div>
        )}
      />

      <ValueButton
        label="ROTATE"
        display={`${Math.round(layoutParams.rotate?.[0] ?? -180)}°–${Math.round(layoutParams.rotate?.[1] ?? 180)}°${rotateSpin !== 0 ? ` ⟳${rotateSpin.toFixed(2)}` : ''}`}
        locked={lockedParams.rotate}
        onToggleLock={() => lock('rotate')}
        onOpen={() => (
          <div className="te-editor">
            <DualEditor
              ariaLabel="Rotate"
              low={layoutParams.rotate?.[0] ?? -180}
              high={layoutParams.rotate?.[1] ?? 180}
              min={RANGE_HARD.rotate.min}
              max={RANGE_HARD.rotate.max}
              step={1}
              unit="°"
              onChange={(lo, hi) => set('rotate', [lo, hi])}
            />
            <div className="te-editor-hint">full hard range — tap-name dialog range, no separate dialog needed</div>
            <div className="te-editor-readout" style={{ fontSize: 14 }}>
              SPIN {rotateSpin !== 0 ? `${rotateSpin.toFixed(2)} rev/s` : 'OFF'}
            </div>
            <TeaMatrix
              ariaLabel="Spin"
              options={['OFF', 'ON'].map((id) => ({ id, label: id }))}
              value={rotateSpin !== 0 ? 'ON' : 'OFF'}
              onChange={(id) => set('rotateSpin', id === 'ON' ? ROTATE_SPIN_START : 0)}
            />
            {rotateSpin !== 0 && (
              <SliderEditor
                ariaLabel="Spin speed"
                value={rotateSpin}
                min={0}
                max={PARAM_SPEC.rotateSpin.max}
                step={0.01}
                format={(v) => v.toFixed(2)}
                defaultValue={DEFAULT_LAYOUT_PARAMS.rotateSpin}
                onChange={(v) => set('rotateSpin', v)}
              />
            )}
          </div>
        )}
      />

      <ValueButton
        label="ALPHA"
        display={`${Math.round(layoutParams.alpha?.[0] ?? 60)}–${Math.round(layoutParams.alpha?.[1] ?? 100)}%`}
        locked={lockedParams.alpha}
        onToggleLock={() => lock('alpha')}
        onOpen={() => (
          <DualEditor
            ariaLabel="Alpha"
            low={layoutParams.alpha?.[0] ?? 60}
            high={layoutParams.alpha?.[1] ?? 100}
            min={RANGE_HARD.alpha.min}
            max={RANGE_HARD.alpha.max}
            step={1}
            unit="%"
            onChange={(lo, hi) => set('alpha', [lo, hi])}
          />
        )}
      />

      <ModeRow
        label="JITTER"
        display={`${Math.round(layoutParams.jitter ?? 0)}`}
        value={layoutParams.jitter ?? 0}
        stops={stopsFor('jitter')}
        onSelect={(v) => set('jitter', v)}
        locked={lockedParams.jitter}
        onToggleLock={() => lock('jitter')}
        onOpen={() => (
          <SliderEditor
            ariaLabel="Jitter"
            value={layoutParams.jitter ?? 0}
            min={0}
            max={200}
            step={1}
            defaultValue={DEFAULT_LAYOUT_PARAMS.jitter}
            onChange={(v) => set('jitter', Math.round(v))}
          />
        )}
      />

      <ModeRow
        label="DENSITY"
        display={`${Math.round(layoutParams.density ?? 80)}%`}
        value={layoutParams.density ?? 80}
        stops={stopsFor('density')}
        onSelect={(v) => set('density', v)}
        locked={lockedParams.density}
        onToggleLock={() => lock('density')}
        onOpen={() => (
          <SliderEditor
            ariaLabel="Density"
            value={layoutParams.density ?? 80}
            min={10}
            max={100}
            step={1}
            unit="%"
            defaultValue={DEFAULT_LAYOUT_PARAMS.density}
            onChange={(v) => set('density', Math.round(v))}
          />
        )}
      />

      {/* #585: phyllotaxis divergence — mode-gated per #272: visible but
            inert outside phyllotaxis, with the reason. */}
      <ValueButton
        label="DIVERGENCE"
        display={`${fmt1(layoutParams.phylloDivergence ?? 0)}°`}
        locked={lockedParams.phylloDivergence}
        onToggleLock={() => lock('phylloDivergence')}
        disabled={mode !== 'phyllotaxis'}
        disabledReason="Phyllotaxis mode only"
        onOpen={() => (
          <SliderEditor
            ariaLabel="Phyllotaxis divergence"
            value={layoutParams.phylloDivergence ?? 0}
            min={-20}
            max={20}
            step={0.1}
            unit="°"
            format={fmt1}
            onChange={(v) => set('phylloDivergence', v)}
          />
        )}
      />

      {/* #2931: PHYLLO's three named heads, and its slow drift. Gated like DIVERGENCE. */}
      <ValueButton
        label="HEAD"
        display={PHYLLO_LABELS[layoutParams.phylloForm ?? 'seed']}
        locked={lockedParams.phylloForm}
        onToggleLock={() => lock('phylloForm')}
        disabled={mode !== 'phyllotaxis'}
        disabledReason="Phyllotaxis mode only"
        onOpen={() => (
          <div className="te-editor">
            <TeaMatrix
              ariaLabel="Phyllotaxis head"
              options={PHYLLO_FORMS.map((id) => ({ id, label: PHYLLO_LABELS[id] }))}
              value={layoutParams.phylloForm ?? 'seed'}
              onChange={(id) => set('phylloForm', id)}
            />
            <div className="te-editor-hint">DRIFT: the arms wind and let go, once every two minutes</div>
            <TeaMatrix
              ariaLabel="Phyllotaxis drift"
              options={['OFF', 'ON'].map((id) => ({ id, label: id }))}
              value={layoutParams.phylloDrift > 0 ? 'ON' : 'OFF'}
              onChange={(id) => set('phylloDrift', id === 'ON' ? 1 : 0)}
            />
          </div>
        )}
      />

      {/* #2980: the shape the FILL layout fills, and the one in TOTEM's field. Gated like DIVERGENCE. */}
      <FillShapeButton mode={mode} value={layoutParams.fillShape} locked={lockedParams.fillShape} />
      <TotemButton
        mode={mode}
        literal={layoutParams.totemLiteral}
        sense={layoutParams.totemSense}
        locked={lockedParams.totemLiteral}
      />

      {/* #2930: GAUS spread, from tight knots to a wide nebula. Gated like DIVERGENCE. */}
      <ValueButton
        label="SPREAD"
        display={pct(layoutParams.gaussianSigma ?? GAUSS_SIGMA_FRAC)}
        locked={lockedParams.gaussianSigma}
        onToggleLock={() => lock('gaussianSigma')}
        disabled={mode !== 'gaussian'}
        disabledReason="Gaussian mode only"
        onOpen={() => (
          <SliderEditor
            ariaLabel="Gaussian spread"
            value={layoutParams.gaussianSigma ?? GAUSS_SIGMA_FRAC}
            min={PARAM_SPEC.gaussianSigma.min}
            max={PARAM_SPEC.gaussianSigma.max}
            step={0.01}
            format={pct}
            defaultValue={GAUSS_SIGMA_FRAC}
            onChange={(v) => set('gaussianSigma', v)}
          />
        )}
      />
    </div>
  );
}

// Re-exported for the audit: the mirror states the COUNT readout accounts for.
export { MIRROR_STATES };
