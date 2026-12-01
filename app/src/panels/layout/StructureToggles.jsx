// Structure toggles — BLEED and STACK as two-cell matrices (#1202).
// MIRROR moved to the SYMMETRY block (now 4-state); the ACCUM trail family
// lives in MOTION & BEHAVIOR (AccumFamily.jsx).
// #2609 — the `overlap` param's toggle reads STACK: it never stopped marks overlapping, it only orders the draw
// (off sorts the marks small-first, so the BIG marks paint last, on top — engine/buildPlacements.js; on keeps the
// placement order, sizes mixed). The param, its values and saved projects are unchanged;
// only the words moved (and OVERLAP stays DAVIS's callsign alone).
import { emit, Events } from '../../composition/eventBus.js';
import { TeaMatrix } from '../build/te/TeaMatrix.jsx';

const TOGGLES = [
  {
    key: 'bleed',
    label: 'bleed',
    options: [
      { id: 'on', label: 'ON' },
      { id: 'off', label: 'OFF' },
    ],
  },
  {
    key: 'overlap',
    label: 'stack',
    options: [
      { id: 'on', label: 'AS PLACED', title: 'Draw order: the order the layout placed them — sizes mixed' },
      {
        id: 'off',
        label: 'BIG ON TOP',
        title: 'Draw order: sorted small-first, so the biggest marks paint last, on top',
      },
    ],
  },
];

export function StructureToggles({ layoutParams }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
      {TOGGLES.map(({ key, label, options }) => (
        <div key={key}>
          <div className="davis-label lbl" style={{ marginBottom: 2 }}>
            {label}
          </div>
          <TeaMatrix
            ariaLabel={label}
            columns={2}
            value={layoutParams[key] ? 'on' : 'off'}
            onChange={(id) => emit(Events.LAYOUT_PARAM, { key, value: id === 'on' })}
            options={options}
          />
        </div>
      ))}
    </div>
  );
}
