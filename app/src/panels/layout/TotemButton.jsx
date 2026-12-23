// TotemButton.jsx — LITERAL: how plainly the shape shows in the TOTEM field, and what it is made of (#3022). Gated to its mode
// like DIVERGENCE. The shape itself is picked under SHAPE.
import { PARAM_SPEC, TOTEM_LITERAL, TOTEM_SENSES } from '../../data/layout-modes.js';
import { emit, Events } from '../../composition/eventBus.js';
import { ValueButton } from '../build/te/ValueButton.jsx';
import { SliderEditor } from '../build/te/editors.jsx';
import { TeaMatrix } from '../build/te/TeaMatrix.jsx';

const LABELS = { shape: 'SHAPE', hole: 'HOLE', outline: 'OUTLINE' };
const pct = (v) => `${Math.round(v * 100)}%`;
const set = (key, value) => emit(Events.LAYOUT_PARAM, { key, value });

export function TotemButton({ mode, literal = TOTEM_LITERAL, sense = 'shape', locked }) {
  return (
    <ValueButton
      label="LITERAL"
      display={pct(literal)}
      locked={locked}
      onToggleLock={() => emit(Events.LAYOUT_LOCK, { key: 'totemLiteral' })}
      disabled={mode !== 'totem'}
      disabledReason="Totem mode only"
      onOpen={() => (
        <div className="te-editor">
          <SliderEditor
            ariaLabel="Literal"
            value={literal}
            min={PARAM_SPEC.totemLiteral.min}
            max={PARAM_SPEC.totemLiteral.max}
            step={0.01}
            format={pct}
            defaultValue={TOTEM_LITERAL}
            onChange={(v) => set('totemLiteral', v)}
          />
          <div className="te-editor-hint">Low, it is a rumor in the field. High, it is a poster</div>
          <TeaMatrix
            ariaLabel="Shape made of"
            options={TOTEM_SENSES.map((id) => ({ id, label: LABELS[id] }))}
            value={sense}
            onChange={(id) => set('totemSense', id)}
          />
        </div>
      )}
    />
  );
}
