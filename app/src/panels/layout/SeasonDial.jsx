// SeasonDial — teamLab TL7.2 (#2750): the SET dial, at the end of BUILD ③ MOTION & BEHAVIOR. How long one set's season runs; OFF by
// default, and off is every frame exactly as before. The dial rides the project (state.seasonMinutes, one undo step a change); the arc
// it starts is engine/seasonArc.mjs. Nothing about the season is shown here or on the stage: its readout is DEV → SEASON.
import { useStore } from '../../state/store.js';
import { SET_MINUTES } from '../../engine/seasons.mjs';
import { TeaMatrix } from '../build/te/TeaMatrix.jsx';

const STOPS = SET_MINUTES.map((m) =>
  m === 0
    ? { id: 0, label: 'OFF', title: 'No season — the Look stands exactly as you set it' }
    : {
        id: m,
        label: String(m),
        title: `A ${m}-minute season: warmer and fuller, then cooler and sparser, then home to your Look`,
      },
);

export function SeasonDial() {
  const minutes = useStore((s) => s.seasonMinutes);
  const setSeasonMinutes = useStore((s) => s.setSeasonMinutes);
  return (
    <div className="season-dial" data-testid="season-dial">
      <div className="davis-label lbl" style={{ marginBottom: 2, whiteSpace: 'nowrap' }}>
        set · min
      </div>
      <TeaMatrix
        ariaLabel="Set length in minutes"
        columns={SET_MINUTES.length}
        options={STOPS}
        value={minutes}
        onChange={setSeasonMinutes}
      />
    </div>
  );
}
