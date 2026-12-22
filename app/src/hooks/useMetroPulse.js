// useMetroPulse — the BEAT dial's honest pulse (#1144). While the artist has the metro on, the instrument is running
// and audio is not the beat, fire `onBeat` (the SAME callback an audio onset fires: one attack, one ordered spike,
// routed through the beat arbiter) once per beat at the tempo in force. Audio on, paused, or the switch off: no timer at all.
//
// BC4 (#2816): a hand's BPM stands at once, but the QUEEN's glides, and the store holds its target from the start. While
// `gliding`, each beat is timed by the BPM the frame clock has reached (`readBpm`), so the metro stays with the stage.
import { useEffect } from 'react';
import { metroIntervalMs, metroRunning, nextBeatDelayMs } from '../gl/beatClock.mjs';

export function useMetroPulse({ beatMetro, audioEnabled, running, beatBpm, gliding = false, readBpm, onBeat }) {
  const on = metroRunning({ beatMetro, audioEnabled, running });
  useEffect(() => {
    if (!on) return undefined;
    const interval = () => metroIntervalMs((gliding && readBpm?.()) || beatBpm);
    let due = performance.now() + interval();
    let id = setTimeout(function attack() {
      // test hook (same shape as __KC_EXPOSE_STORE): count the attacks, which a starved CI page cannot read back from a decaying value
      if (typeof window !== 'undefined' && window.__KC_EXPOSE_STORE === true)
        window.__kcMetroBeats = (window.__kcMetroBeats || 0) + 1;
      const step = interval();
      const now = performance.now();
      const wait = nextBeatDelayMs(due, step, now);
      due = now + wait;
      id = setTimeout(attack, wait);
      onBeat();
    }, interval());
    return () => clearTimeout(id);
  }, [on, beatBpm, gliding, readBpm, onBeat]);
}
