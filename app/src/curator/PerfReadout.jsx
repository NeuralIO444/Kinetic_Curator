// PerfReadout.jsx — #1719: the DEV-ONLY stage-measurement readout. It
// mounts only with ?perf=1 on the URL (the TrailReadout/AgeReadout
// pattern), so the shipped instrument has no extra chrome. While it is
// mounted the perfLive capture records one window of frame gaps; this
// shows the running state and, at the end, the probe's statistics, the
// governor events inside the window, and the GPU flag states — all as
// page text, readable without a console, with the full result as JSON
// in #kc-perf-result for machine reading.
import { useEffect, useState } from 'react';
import { getPerfCapture, startPerfCapture } from '../gl/perfLive.mjs';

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
      </div>
    );
  }
  return (
    <div style={box} id="kc-perf-capture">
      PERF CAPTURE — ARMED
    </div>
  );
}
