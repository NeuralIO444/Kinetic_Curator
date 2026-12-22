// WeaveReadout — WEAVE WV4 (#2902): the DEV X-ray's line on the weave (DEV only, no stage UI: spec G26).
// Reads what the last resolve published, twice a second. It sets nothing.
import { useEffect, useState } from 'react';
import { getLastWeave } from '../gl/liveResolve.mjs';
import { weaveLines } from '../engine/weave.mjs';

export function WeaveReadout() {
  const [lines, setLines] = useState(() => weaveLines(getLastWeave()));
  useEffect(() => {
    const id = setInterval(() => setLines(weaveLines(getLastWeave())), 500);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      <h4 style={{ margin: '10px 0 4px' }}>Weave</h4>
      <div style={{ fontSize: 11, color: '#8a93a6' }}>
        {lines.map((l) => (
          <div key={l}>{l}</div>
        ))}
      </div>
    </>
  );
}
