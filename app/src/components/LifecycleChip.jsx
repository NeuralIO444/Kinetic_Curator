import { useStore } from '../state/store.js';

// LifecycleChip — the footer's LIFECYCLE switch (teamLab TL3.2, #2740): off by default. On, a deal GROWS in, a cut WITHERS
// (it is held, fading, for the full decay) and the performer's touch SCATTERS what it lands on; the freed slot regrows nearby
// (engine/lifecycleStage.mjs). The choice rides the project (state.lifecycle) and the take's input, so a take replays the
// stage it ran; off, every frame is exactly as it was.
export function LifecycleChip() {
  const on = useStore((s) => s.lifecycle === true);
  const setLifecycle = useStore((s) => s.setLifecycle);
  return (
    <div className="undo-group lifecycle" role="group" aria-label="Lifecycle">
      <button
        type="button"
        className={`undo-btn lifecycle-chip ${on ? '' : 'disabled'}`}
        data-lifecycle={on ? 'on' : 'off'}
        onClick={() => setLifecycle(!on)}
        aria-pressed={on}
        aria-label={on ? 'Lifecycle on: marks grow in, wither out and scatter' : 'Lifecycle off'}
        title={
          on
            ? 'LIFECYCLE on — marks grow in, wither when cut and scatter when touched. Click to turn off.'
            : 'LIFECYCLE off — click to let marks grow in, wither out and scatter, then regrow.'
        }
      >
        LIFECYCLE
      </button>
    </div>
  );
}
