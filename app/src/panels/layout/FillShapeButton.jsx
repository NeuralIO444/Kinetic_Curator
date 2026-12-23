// FillShapeButton.jsx — SHAPE: which mark the FILL layout fills (#2980). Gated to its mode like DIVERGENCE and HEAD.
// The player's own marks come first (Matt, 2026-12-22), then the marks switched on in the pool. NEWEST is the absent key:
// the newest uploaded mark, or one the seed deals when nothing has been uploaded.
import { ASSETS } from '../../data/assets/index.js';
import { mergePool } from '../../assets/overlay.js';
import { fillChoices } from '../../engine/fillShape.mjs';
import { useStore } from '../../state/store.js';
import { ValueButton } from '../build/te/ValueButton.jsx';
import { TeaMatrix } from '../build/te/TeaMatrix.jsx';

/** The most marks the picker shows; an uploaded mark is never pushed out by the pool. */
const SHOWN = 23;
const AUTO = 'auto';
const nameOf = (id) => id.replace(/^user:/, '').replace(/[_:.]+/g, ' ');

function Picker({ value, onPick }) {
  const customAssets = useStore((s) => s.customAssets);
  const enabled = useStore((s) => s.enabledAssets);
  const pool = mergePool(ASSETS, customAssets || []).filter((a) => enabled?.[a.id]);
  const all = fillChoices(customAssets, pool);
  const shown = all.slice(0, SHOWN);
  const chosen = value && !shown.some((a) => a.id === value) ? all.find((a) => a.id === value) : null;
  const options = [
    { id: AUTO, label: 'newest', glyph: 'AUTO', title: 'Your newest uploaded mark, or one the seed deals' },
    ...(chosen ? [chosen, ...shown.slice(0, -1)] : shown).map((a) => ({
      id: a.id,
      label: nameOf(a.id),
      title: nameOf(a.id),
      glyph: <svg className="fill-shape-thumb" viewBox="0 0 100 100" dangerouslySetInnerHTML={{ __html: a.svg }} />,
    })),
  ];
  return (
    <div className="te-editor">
      <TeaMatrix
        ariaLabel="Shape to fill"
        columns={4}
        options={options}
        value={value ?? AUTO}
        onChange={(id) => onPick(id === AUTO ? undefined : id)}
      />
      <div className="te-editor-hint">Your uploaded marks come first, then the marks you have switched on</div>
    </div>
  );
}

export function FillShapeButton({ mode, value, locked, onToggleLock, onPick }) {
  return (
    <ValueButton
      label="SHAPE"
      display={value ? nameOf(value) : 'newest'}
      locked={locked}
      onToggleLock={onToggleLock}
      disabled={mode !== 'fill'}
      disabledReason="Fill a shape mode only"
      onOpen={() => <Picker value={value} onPick={onPick} />}
    />
  );
}
