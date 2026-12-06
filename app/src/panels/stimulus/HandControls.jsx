import { useStore } from '../../state/store.js';
import { HAND_MODES } from '../../engine/handTrack.mjs';

// #2153 — the HAND block in Stimulus: the camera hand's dial, beside the
// microphone's. One toggle (HAND on/off — off is the instrument exactly
// as it was) and the mode the stroke writes in: wet, scent, or marks
// (pinch lifts the pen; the mode is chosen here, before the phrase, like
// the mic's source). The status line is honest the way the audio block's
// is: a refused camera says refused, a lost camera says lost, and
// tracking says what the tracker sees — never a frozen "on".
const MODE_LABEL = { wet: 'wet', scent: 'scent', marks: 'marks' };

export function HandControls() {
  const handEnabled = useStore((s) => s.handEnabled);
  const handDenied = useStore((s) => s.handDenied);
  const handLost = useStore((s) => s.handLost);
  const handMode = useStore((s) => s.handMode);
  const handPresent = useStore((s) => s.handPresent);
  const setHandEnabled = useStore((s) => s.setHandEnabled);
  const setHandMode = useStore((s) => s.setHandMode);

  const status = handDenied
    ? 'camera refused — allow camera access, then switch HAND on again'
    : handLost
      ? `camera went away (${handLost.name}) — switch HAND on to reconnect`
      : handEnabled
        ? handPresent
          ? 'hand in the room — pinch lifts the pen'
          : 'watching — show the camera your hand'
        : 'off — the instrument is exactly as it was';

  return (
    <div className="stim-hand">
      <div className="stim-toggle-row">
        <button
          type="button"
          className={`stim-toggle act ${handEnabled ? 'on' : 'invite'}`}
          style={handEnabled ? { background: '#00d9ff', borderColor: '#00d9ff' } : {}}
          onClick={() => setHandEnabled(!handEnabled)}
          aria-pressed={handEnabled}
          title="The hand input: your index finger, tracked by the camera on this device, paints into the dish"
        >
          {handEnabled ? '◉' : '○'} hand
        </button>
        <div className="stim-modes" role="group" aria-label="What the stroke writes">
          {HAND_MODES.map((m) => (
            <button
              key={m}
              type="button"
              className={`stim-toggle ${handMode === m ? 'on' : ''}`}
              onClick={() => setHandMode(m)}
              aria-pressed={handMode === m}
              disabled={!handEnabled}
              title={
                m === 'wet'
                  ? 'The stroke wets the field where the fingertip passes'
                  : m === 'scent'
                    ? 'The stroke lays scent the dish\u2019s organisms follow'
                    : 'The stroke pushes the marks along its own motion'
              }
            >
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
      </div>
      <div className="stim-hand-status" role="status">
        {status}
      </div>
      <div className="stim-hand-note">tracked on this device — the video never leaves the machine</div>
    </div>
  );
}
