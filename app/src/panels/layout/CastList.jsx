// CastList — Casting C11 (#2606): at the top of BUILD ② CAST. The CAST on/off toggle, then one row per kind of thing on
// the stage — LEAD · HEROES · TYPE · CONSTRUCTS · CREATURES · BEASTS · MARKS — each with a live count, a mute and a
// lock, in the te-cell language (discrete = ink). Counts read the standing cast (and the stage's marks) a few times a
// second; mute and lock ride the bus (emit → wireEventBus → dispatch → slice), one undo step each.
import { useEffect, useState } from 'react';
import { emit, Events } from '../../composition/eventBus.js';
import { useStore } from '../../state/store.js';
import { TeaMatrix } from '../build/te/TeaMatrix.jsx';
import { getCastBase, getCastMarks } from '../../curator/castTasteLive.js';
import { castListRows } from './castList.mjs';

const POLL_MS = 250;

/** The standing cast of the active layer (else the first), from the loop's hand-off. */
function readStage(activeLayerId) {
  const casts = getCastBase();
  const ids = casts ? Object.keys(casts) : [];
  const id = casts && casts[activeLayerId] ? activeLayerId : ids[0];
  const marks = getCastMarks();
  return { cast: id ? casts[id].cast : null, marks: id && marks && Number.isFinite(marks[id]) ? marks[id] : 0 };
}

export function CastList() {
  const castOn = useStore((s) => s.castOn === true);
  const hand = useStore((s) => s.castHand);
  const activeLayerId = useStore((s) => s.activeLayerId);
  const [stage, setStage] = useState(() => readStage(activeLayerId));
  useEffect(() => {
    if (!castOn) return undefined;
    const t = setInterval(
      () =>
        setStage((prev) => {
          const next = readStage(activeLayerId);
          return prev.cast === next.cast && prev.marks === next.marks ? prev : next;
        }),
      POLL_MS,
    );
    return () => clearInterval(t);
  }, [castOn, activeLayerId]);
  const shown = castOn ? stage : { cast: null, marks: 0 }; // off: nothing stands, nothing is counted
  const rows = castListRows({ cast: shown.cast, marks: shown.marks, hand });

  return (
    <div
      className="cast-list"
      data-testid="cast-list"
      style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}
    >
      <div className="davis-label lbl" style={{ marginBottom: 2 }}>
        cast
      </div>
      <TeaMatrix
        ariaLabel="Cast on or off"
        columns={2}
        value={castOn ? 'on' : 'off'}
        onChange={(id) => emit(Events.CAST_TOGGLE, id === 'on')}
        options={[
          {
            id: 'on',
            label: 'CAST ON',
            title: 'Place a cast of heroes — the lead, supporting heroes and the type — and give them room',
          },
          { id: 'off', label: 'OFF', title: 'No cast: the layout deals every mark as it always has' },
        ]}
      />
      {castOn && (
        <div role="table" aria-label="Cast list" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {rows.map((r) => (
            <div
              key={r.row}
              role="row"
              data-row={r.row}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) 28px 52px 52px',
                gap: 2,
                alignItems: 'stretch',
              }}
            >
              <span className="davis-label lbl" role="rowheader" style={{ alignSelf: 'center' }}>
                {r.label}
              </span>
              <span
                className="te-cell-label"
                role="cell"
                data-count={r.count}
                style={{ alignSelf: 'center', textAlign: 'right' }}
              >
                {r.count}
              </span>
              <button
                type="button"
                className={`te-cell${r.muted ? ' sel' : ''}`}
                aria-pressed={r.muted}
                aria-label={`Mute ${r.label}`}
                disabled={!r.canMute}
                title={r.whyMute}
                style={!r.canMute ? { opacity: 0.35, cursor: 'not-allowed' } : undefined}
                onClick={() => emit(Events.CAST_MUTE, r.row)}
              >
                <span className="te-cell-label">MUTE</span>
              </button>
              <button
                type="button"
                className={`te-cell${r.locked ? ' sel' : ''}`}
                aria-pressed={r.locked}
                aria-label={`Lock ${r.label}`}
                disabled={!r.canLock || r.slots.length === 0}
                title={r.whyLock}
                style={!r.canLock || r.slots.length === 0 ? { opacity: 0.35, cursor: 'not-allowed' } : undefined}
                onClick={() => emit(Events.CAST_LOCK, r.slots)}
              >
                <span className="te-cell-label">LOCK</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
