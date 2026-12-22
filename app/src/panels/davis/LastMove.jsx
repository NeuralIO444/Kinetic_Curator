// The last move a persona made on its own (persona plan, step 4): what it did, the entry of its library behind it, and
// one tap to take it back. It shares the PERFORM label's row, so the panel's no-scroll fit does not change.
import { useEffect, useState } from 'react';
import { emit, Events } from '../../composition/eventBus.js';
import { getTrioView, subscribeTrio } from '../../curator/trioLive.js';

export function LastMove() {
  const [last, setLast] = useState(() => getTrioView()?.last ?? null);
  useEffect(
    () =>
      subscribeTrio(() => {
        const next = getTrioView()?.last ?? null;
        setLast((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
      }),
    [],
  );
  if (!last) return null;
  const from = last.why ? `, after “${last.why.title}”` : '';
  return (
    <div className="davis-last-move">
      <span title={`OVERLAP, bar ${last.bar}: ${last.words}${from}`}>
        overlap: {last.words}
        {from}
      </span>
      <button
        type="button"
        className="micro-btn"
        disabled={!last.undoable}
        title={
          last.undoable
            ? 'Take this move back. The control is yours for the next 32 bars'
            : 'You have changed this control since, so there is nothing to take back'
        }
        onClick={() => emit(Events.PERSONA_UNDO)}
      >
        undo
      </button>
    </div>
  );
}
