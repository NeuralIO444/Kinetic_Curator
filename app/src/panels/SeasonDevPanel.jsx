// DEV → SEASON (teamLab TL7.2, #2750): where the set stands, read a few times a second from engine/seasonArc.mjs. Reads only.
import { useEffect, useState } from 'react';
import { standingSeason } from '../engine/seasonArc.mjs';
import { seasonReadout } from './seasonReadout.mjs';

const POLL_MS = 250;

export function SeasonDevPanel() {
  const [season, setSeason] = useState(standingSeason);
  useEffect(() => {
    const t = setInterval(() => setSeason(standingSeason()), POLL_MS);
    return () => clearInterval(t);
  }, []);
  return (
    <div style={{ padding: 12, fontSize: 12 }} data-testid="season-readout">
      {seasonReadout(season).map(([label, value]) => (
        <div key={label} style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span className="lbl">{label}</span>
          <span style={{ fontVariantNumeric: 'tabular-nums' }}>{value}</span>
        </div>
      ))}
    </div>
  );
}
