// FillShapeButton.jsx — SHAPE: which mark the FILL layout fills (#2980). Gated to its mode like DIVERGENCE and HEAD.
// The player's own marks come first (Matt, 2026-12-22), then the marks switched on in the pool. NEWEST is the absent key:
// the newest uploaded mark, or one the seed deals when nothing has been uploaded.
import { useEffect, useRef, useState } from 'react';
import { ASSETS } from '../../data/assets/index.js';
import { mergePool } from '../../assets/overlay.js';
import { fillChoices, outlineOf, outlinePaths } from '../../engine/fillShape.mjs';
import { isPicture, pictureShape } from '../../engine/totemPicture.mjs';
import { readPicture } from './readPicture.js';
import { emit, Events } from '../../composition/eventBus.js';
import { useStore } from '../../state/store.js';
import { ValueButton } from '../build/te/ValueButton.jsx';
import { TeaMatrix } from '../build/te/TeaMatrix.jsx';

/** The most marks the picker shows; an uploaded mark is never pushed out by the pool. */
const SHOWN = 23;
const AUTO = 'auto';
const PICTURE = 'picture';
const nameOf = (id) => (isPicture(id) ? 'your image' : id.replace(/^user:/, '').replace(/[_:.]+/g, ' '));
const choose = (value) => emit(Events.LAYOUT_PARAM, { key: 'fillShape', value });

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

/** What is kept of the image: its net, one square a place. */
function PictureNet({ value }) {
  const shape = pictureShape(value);
  if (!shape) return null;
  const { at, cols, rows } = shape.net;
  const d = Array.from(at, (v, k) => (v > 0.4 ? `M${k % cols} ${Math.floor(k / cols)}h1v1h-1Z` : '')).join('');
  return (
    <svg className="fill-shape-thumb" viewBox={`0 0 ${cols} ${rows}`}>
      <path d={d} fill="currentColor" />
    </svg>
  );
}

/** TOTEM's image slot. Only the newest file counts, and only while the picker is open: a large one may take seconds to open. */
function LoadPicture() {
  const fileRef = useRef(null);
  const [said, setSaid] = useState(null);
  const turn = useRef(0);
  useEffect(
    () => () => {
      turn.current = -1;
    },
    [],
  );
  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        aria-label="Image for the shape"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const mine = ++turn.current;
          const ifStill = (then) => (v) => turn.current === mine && then(v);
          setSaid('Reading your image');
          readPicture(file).then(
            ifStill((v) => {
              setSaid(null);
              choose(v);
            }),
            ifStill((err) => setSaid(err.message)),
          );
        }}
      />
      <button type="button" className="chip-btn act" onClick={() => fileRef.current?.click()}>
        load an image
      </button>
      <div className="te-editor-hint" role="status">
        {said ??
          'A small grey copy is kept as the shape. It goes into saves and share links, so do not load anything private'}
      </div>
    </>
  );
}

function Picker({ value, orElse, pictures }) {
  const customAssets = useStore((s) => s.customAssets);
  const enabled = useStore((s) => s.enabledAssets);
  const library = mergePool(ASSETS, customAssets || []);
  const pool = library.filter((a) => enabled?.[a.id]);
  const shown = fillChoices(customAssets, pool, SHOWN);
  const picture = pictures && isPicture(value) ? value : null;
  const picked = value && !shown.some((a) => a.id === value) ? library.find((a) => a.id === value) : null;
  const chosen = picked && outlineOf(picked) ? picked : null;
  const options = [
    { id: AUTO, label: 'newest', glyph: 'AUTO', title: `Your newest uploaded mark, or ${orElse}` },
    ...(picture
      ? [{ id: PICTURE, label: 'your image', title: 'Your image', glyph: <PictureNet value={picture} /> }]
      : []),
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
        value={picture ? PICTURE : (value ?? AUTO)}
        onChange={(id) => id !== PICTURE && choose(id === AUTO ? undefined : id)}
      />
      <div className="te-editor-hint">Your uploaded marks come first, then the marks you have switched on</div>
      {pictures ? <LoadPicture /> : null}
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
      onOpen={() => (
        <Picker
          value={value}
          orElse={mode === 'totem' ? 'a plain column' : 'one the seed deals'}
          pictures={mode === 'totem'}
        />
      )}
    />
  );
}
