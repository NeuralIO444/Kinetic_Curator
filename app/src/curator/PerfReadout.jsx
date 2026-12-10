// PerfReadout.jsx — #1719: the DEV-ONLY stage-measurement readout. It
// mounts only with ?perf=1 on the URL (the TrailReadout/AgeReadout
// pattern), so the shipped instrument has no extra chrome. While it is
// mounted the perfLive capture records one window of frame gaps; this
// shows the running state and, at the end, the probe's statistics, the
// governor events inside the window, and the GPU flag states — all as
// page text, readable without a console, with the full result as JSON
// in #kc-perf-result for machine reading. A toggle row under the text
// flips the five GPU flags from the page (the hosts read the window
// properties live), so a sitting never needs the console at all.
import { useEffect, useState } from 'react';
import { getPerfCapture, perfFlagStates, setPerfFlag, startPerfCapture } from '../gl/perfLive.mjs';

const box = {
  position: 'fixed',
  top: 64,
  left: 12,
  zIndex: 9999,
  maxWidth: 460,
  padding: '10px 12px',
  background: 'rgba(10,10,12,0.92)',
  color: '#e8e6df',
  border: '1px solid #55534c',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 12,
  lineHeight: 1.5,
  whiteSpace: 'pre-wrap',
};

const flagBtn = (on) => ({
  fontFamily: 'inherit',
  fontSize: 12,
  padding: '2px 7px',
  marginRight: 6,
  marginTop: 4,
  background: on ? '#e8e6df' : 'transparent',
  color: on ? '#0a0a0c' : '#e8e6df',
  border: '1px solid #55534c',
  borderRadius: 0,
  cursor: 'pointer',
});

/** The GPU flag toggle row: one button per flag in PERF_FLAGS, drawn
 *  from perfFlagStates(window) so the label is the effective state the
 *  hosts see. The hosts read their window properties live, so a click
 *  is effective from the next frame — no console, no reload (this is
 *  what lets a measurement sitting run run E from the page). A flag
 *  asked for by URL param stays on until the URL changes; the label
 *  keeps saying so. Lives inside PerfReadout, so it mounts only under
 *  ?perf=1 like the rest of the surface. */
function PerfFlagToggles() {
  const [flags, setFlags] = useState(() => perfFlagStates(window));

  useEffect(() => {
    const id = setInterval(() => setFlags(perfFlagStates(window)), 250);
    return () => clearInterval(id);
  }, []);

  const flip = (key) => {
    setPerfFlag(window, key, !flags[key]);
    setFlags(perfFlagStates(window));
  };

  return (
    <div id="kc-perf-flags">
      {'\nGPU FLAGS — tap to flip (hosts read them live):\n'}
      {Object.keys(flags).map((key) => (
        <button key={key} type="button" style={flagBtn(flags[key])} onClick={() => flip(key)}>
          {`${key} ${flags[key] ? 'ON' : 'off'}`}
        </button>
      ))}
    </div>
  );
}

export function PerfReadout() {
  const [cap, setCap] = useState(() => getPerfCapture());

  useEffect(() => {
    startPerfCapture(window);
    const id = setInterval(() => setCap({ ...getPerfCapture() }), 250);
    return () => clearInterval(id);
  }, []);

  if (cap.state === 'running') {
    return (
      <div style={box} id="kc-perf-capture">
        {`PERF CAPTURE — RUNNING\nwindow ${cap.windowSecs}s · elapsed ${cap.elapsedSecs.toFixed(1)}s · frames ${cap.frames}`}
        <PerfFlagToggles />
      </div>
    );
  }
  if (cap.state === 'done') {
    const r = cap.result;
    const gov = r.governorEvents.length
      ? r.governorEvents.map((e) => `${e.t} ${e.type} ${e.label || e.cutKind}`).join('\n')
      : '(none)';
    return (
      <div style={box} id="kc-perf-capture">
        {`PERF CAPTURE — DONE\nframes ${r.frames} · p50 ${r.p50} ms · p95 ${r.p95} ms · max ${r.max} ms\nover 16.7 ms: ${r.over16_7} · over 33 ms: ${r.over33}\nflags gpuFluid ${r.flags.gpuFluid} · gpuCulture ${r.flags.gpuCulture} · gpuSwarm ${r.flags.gpuSwarm} · gpuSwarmLive ${r.flags.gpuSwarmLive} · gpuContacts ${r.flags.gpuContacts}\ngovernor events in window:\n${gov}`}
        <pre id="kc-perf-result" style={{ display: 'none' }}>
          {JSON.stringify(r)}
        </pre>
        <PerfFlagToggles />
      </div>
    );
  }
  return (
    <div style={box} id="kc-perf-capture">
      PERF CAPTURE — ARMED
      <PerfFlagToggles />
    </div>
  );
}
