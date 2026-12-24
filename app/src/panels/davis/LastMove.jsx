// The last move a persona made on its own (persona plan, step 4): what it did, the entry of its library behind it, and
// one tap to take it back. It shares the PERFORM label's row, so the panel's no-scroll fit does not change.
import { useEffect, useState } from 'react';
import { emit, Events } from '../../composition/eventBus.js';
import { lastMover } from '../../curator/lastMove.mjs';
import { getGardenView, subscribeGarden } from '../../curator/gardenGodsLive.js';
import { getGhostView, subscribeGhosts } from '../../curator/ghostsLive.js';
import { getCutView, subscribeCut } from '../../curator/loisCutLive.js';
import { getSceneView, subscribeScene } from '../../curator/sceneMovesLive.js';
import { getSpecialtyView, subscribeSpecialty } from '../../curator/specialtyLive.js';
import { hornLabel } from '../../curator/hornFaces.js';
import { getTrioView, subscribeTrio } from '../../curator/trioLive.js';

/** The newest of the personas' last moves: the one the undo takes back. */
function newest() {
  if (lastMover() === 'lois') return { who: 'cover', ...getCutView() };
  if (lastMover() === 'scene' || lastMover() === 'garden') {
    const move = lastMover() === 'scene' ? getSceneView() : getGardenView();
    return move && { ...move, who: hornLabel(move.who) };
  }
  if (lastMover() === 'specialist' || lastMover() === 'ghost') {
    const move = lastMover() === 'ghost' ? getGhostView() : getSpecialtyView();
    return move && { ...move, who: hornLabel(move.who) }; // the callsign, never the name
  }
  const last = getTrioView()?.last ?? null;
  return last && { who: 'overlap', ...last };
}

export function LastMove() {
  const [last, setLast] = useState(newest);
  useEffect(() => {
    const look = () => {
      const next = newest();
      setLast((cur) => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
    };
    const stops = [
      subscribeTrio(look),
      subscribeCut(look),
      subscribeScene(look),
      subscribeGarden(look),
      subscribeGhosts(look),
      subscribeSpecialty(look),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, []);
  if (!last) return null;
  const from = last.why ? `, after “${last.why.title}”` : '';
  return (
    <div className="davis-last-move">
      <span title={`${last.who}, bar ${last.bar}: ${last.words}${from}`}>
        {last.who}: {last.words}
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
