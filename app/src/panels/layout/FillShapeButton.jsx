// FillShapeButton.jsx — SHAPE: which mark the FILL layout fills (#2980). Gated to its mode like DIVERGENCE and HEAD.
// The player's own marks come first (Matt, 2026-12-22), then the marks switched on in the pool. NEWEST is the absent key:
// the newest uploaded mark, or one the seed deals when nothing has been uploaded.
import { ASSETS } from '../../data/assets/index.js';
import { mergePool } from '../../assets/overlay.js';
import { fillChoices, outlineOf, outlinePaths } from '../../engine/fillShape.mjs';
import { emit, Events } from '../../composition/eventBus.js';
import { useStore } from '../../state/store.js';
import { ValueButton } from '../build/te/ValueButton.jsx';
import { TeaMatrix } from '../build/te/TeaMatrix.jsx';

/** The most marks the picker shows; an uploaded mark is never pushed out by the pool. */
const SHOWN = 23;
const AUTO = 'auto';
const nameOf = (id) => id.replace(/^user:/, '').replace(/[_:.]+/g, ' ');

/** The very outline that is filled, in the cell's own ink. */
function Silhouette({ outline }) {
  return (
    <svg className="fill-shape-thumb" viewBox={`${outline.x} ${outline.y} ${outline.w} ${outline.h}`}>
      {outlinePaths(outline).map((p, i) => (
        <path key={i} d={p.d} fillRule={p.rule} fill="currentColor" />
      ))}
    </svg>
  );
}

function Picker({ value, orElse }) {
  const customAssets = useStore((s) => s.customAssets);
  const enabled = useStore((s) => s.enabledAssets);
  const library = mergePool(ASSETS, customAssets || []);
  const pool = library.filter((a) => enabled?.[a.id]);
  const shown = fillChoices(customAssets, pool, SHOWN);
  const picked = value && !shown.some((a) => a.id === value) ? library.find((a) => a.id === value) : null;
  const chosen = picked && outlineOf(picked) ? picked : null;
  const options = [
    { id: AUTO, label: 'newest', glyph: 'AUTO', title: `Your newest uploaded mark, or ${orElse}` },
    ...(chosen ? [chosen, ...shown.slice(0, -1)] : shown).map((a) => ({
      id: a.id,
      label: nameOf(a.id),
      title: nameOf(a.id),
      glyph: <Silhouette outline={outlineOf(a)} />,
    })),
  ];
  return (
    <div className="te-editor">
      <TeaMatrix
        ariaLabel="Shape"
        columns={4}
        options={options}
        value={value ?? AUTO}
        onChange={(id) => emit(Events.LAYOUT_PARAM, { key: 'fillShape', value: id === AUTO ? undefined : id })}
      />
      <div className="te-editor-hint">Your uploaded marks come first, then the marks you have switched on</div>
    </div>
  );
}

export function FillShapeButton({ mode, value, locked }) {
  return (
    <ValueButton
      label="SHAPE"
      display={value ? nameOf(value) : 'newest'}
      locked={locked}
      onToggleLock={() => emit(Events.LAYOUT_LOCK, { key: 'fillShape' })}
      disabled={mode !== 'fill' && mode !== 'totem'}
      disabledReason="Fill a shape and totem modes only"
      onOpen={() => <Picker value={value} orElse={mode === 'totem' ? 'a plain column' : 'one the seed deals'} />}
    />
  );
}
