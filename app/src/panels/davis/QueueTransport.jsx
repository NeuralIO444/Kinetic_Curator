// QUEUE transport (#966, #3085) — autoplay for the HITS setlist, in the Play panel.
// Walks the FavoritesTray's visible queue in order (loops at the end).
// TIME mode holds each hit for seconds-per-hit; BEAT mode advances off the frame
// clock's beat/bar record (composition/clockLive.js -> Events.CLOCK_BEAT), so the
// queue's bars stay locked to the band's bars at every tempo and glide (#3085).
// Tap-to-jump lives in FavoritesTray: any tap sets queueIndex and the hold
// restarts from the jumped-to hit without pausing.
// Advances reuse the deterministic recipe path (recall), or the morph path
// when MORPH EVOLVE is on — playback is sequencing, not new rendering.
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '../../state/store.js';
import { LOIS_LINES } from '../loisLines.mjs';
import { emit, on, Events } from '../../composition/eventBus.js';
import { getMusicalTime } from '../../composition/clockLive.js';
import {
  visibleQueue,
  nextQueueIndex,
  clampQueueIndex,
  queueClockBpm,
  createQueueBeatTracker,
  queueHoldMs,
  queuePositionLabel,
  QUEUE_SECONDS_MIN,
  QUEUE_SECONDS_MAX,
  QUEUE_BEATS_MIN,
  QUEUE_BEATS_MAX,
} from '../../state/queueTransport.js';
import { RangeRow } from '../../components/RangeRow.jsx';

// module-level so their identity is stable (effects list them as deps): every queue write rides the bus
const toggleQueuePlaying = () => emit(Events.QUEUE_TOGGLE);
const setQueuePlaying = (on) => emit(Events.QUEUE_PLAYING, { on });
const setQueueIndex = (index) => emit(Events.QUEUE_INDEX, { index });
const setQueueSource = (source) => emit(Events.QUEUE_SOURCE, { source });
const setQueueSecondsPerHit = (seconds) => emit(Events.QUEUE_SECONDS, { seconds });
const setQueueBeatsPerHit = (beats) => emit(Events.QUEUE_BEATS, { beats });

export function QueueTransport() {
  const favorites = useStore((s) => s.favorites);
  const queuePlaying = useStore((s) => s.queuePlaying);
  const queueIndex = useStore((s) => s.queueIndex);
  const queueSource = useStore((s) => s.queueSource);
  const queueSecondsPerHit = useStore((s) => s.queueSecondsPerHit);
  const queueBeatsPerHit = useStore((s) => s.queueBeatsPerHit);
  // #966 — restarts the hold even when a manual jump lands on the current hit.
  const queueJumpNonce = useStore((s) => s.queueJumpNonce);
  const morphEvolve = useStore((s) => s.morphEvolve);
  // #3085 — BEAT mode reads the frame clock's beat/bar record and live BPM.
  const storeBeatBpm = useStore((s) => s.beatBpm);
  const [clockBpm, setClockBpm] = useState(() => queueClockBpm(getMusicalTime(), storeBeatBpm));

  useEffect(() => {
    const syncBpm = (tick) => setClockBpm(queueClockBpm(tick ?? getMusicalTime(), useStore.getState().beatBpm));
    const offBeat = on(Events.CLOCK_BEAT, syncBpm);
    const offRestart = on(Events.CLOCK_RESTART, syncBpm);
    return () => {
      offBeat();
      offRestart();
    };
  }, []);

  const liveBpm = queueClockBpm(clockBpm, storeBeatBpm);
  const displayBpm = Math.round(liveBpm);
  const queue = visibleQueue(favorites);
  const idx = clampQueueIndex(queueIndex, queue.length);
  const holdMs = queueHoldMs(queueSource, queueSecondsPerHit, queueBeatsPerHit, liveBpm);

  // Same fire path as tapping a tray chip: recall, or morph when the
  // morph-evolve toggle is on (ease vs. hard-cut between hits).
  const fire = useCallback(
    (fav) => {
      if (!fav) return;
      emit(Events.DAVIS_FAVORITE, {
        action: morphEvolve ? 'morph' : 'recall',
        favorite: fav,
      });
    },
    [morphEvolve],
  );

  // Advance on the clock. Keyed on queueIndex so a tap-to-jump restarts the
  // hold from the jumped-to hit without pausing playback.
  useEffect(() => {
    if (!queuePlaying) return;
    const q = visibleQueue(useStore.getState().favorites);
    if (q.length === 0) {
      setQueuePlaying(false);
      return;
    }

    const advanceHit = () => {
      const s = useStore.getState();
      const qq = visibleQueue(s.favorites);
      if (qq.length === 0) {
        setQueuePlaying(false);
        return;
      }
      const now = clampQueueIndex(s.queueIndex, qq.length);
      const next = nextQueueIndex(now, qq.length);
      setQueueIndex(next);
      const fav = qq[next];
      emit(Events.DAVIS_FAVORITE, {
        action: s.morphEvolve ? 'morph' : 'recall',
        favorite: fav,
      });
    };

    if (queueSource === 'beat') {
      // #3085: read the frame clock's beat/bar ticks directly (clockLive.js).
      const tracker = createQueueBeatTracker(queueBeatsPerHit);
      const offBeat = on(Events.CLOCK_BEAT, (tick) => {
        if (tracker.onBeat(tick)) advanceHit();
      });
      const offRestart = on(Events.CLOCK_RESTART, () => tracker.onRestart());
      return () => {
        offBeat();
        offRestart();
      };
    }

    // TIME mode: untouched seconds-per-hit timer.
    const hold = queueHoldMs('time', useStore.getState().queueSecondsPerHit, queueBeatsPerHit);
    const t = setTimeout(advanceHit, hold);
    return () => clearTimeout(t);
    // queueJumpNonce: a manual tap/keyboard jump restarts the hold even when
    // the jumped-to hit is already current (re-firing it must not get cut
    // short by the old timer).
  }, [queuePlaying, queueIndex, queueJumpNonce, queueSource, queueSecondsPerHit, queueBeatsPerHit, favorites]);

  const toggle = () => {
    if (queue.length === 0) return;
    if (!queuePlaying) {
      // Pressing play fires the current hit immediately, then holds.
      setQueueIndex(idx);
      fire(queue[idx]);
    }
    toggleQueuePlaying();
  };

  const empty = queue.length === 0;

  return (
    <div className="queue-transport">
      {/* #1032 — voice 1: the empty setlist, before the first keep. */}
      {empty && <div className="lois-line name">{LOIS_LINES.play}</div>}
      <div className="davis-source-row">
        <span className="davis-label lbl">queue</span>
        <button
          type="button"
          className={`chip-btn queue-play${queuePlaying ? ' active' : ''}`}
          aria-pressed={queuePlaying}
          disabled={empty}
          title={
            empty
              ? 'Press F to save hits first — the queue plays your HITS setlist.'
              : queuePlaying
                ? 'Stop the queue.'
                : 'Play the HITS setlist in order. Loops at the end.'
          }
          onClick={toggle}
        >
          {queuePlaying ? '■ STOP' : '▶ PLAY'}
        </button>
        <span className="davis-readout" title={empty ? 'No hits yet' : `Now playing hit ${idx + 1} of ${queue.length}`}>
          HIT {queuePositionLabel(idx, queue.length)}
        </span>
        {queuePlaying && (
          <span className="queue-note" aria-hidden="true">
            {morphEvolve ? 'morphing between hits' : 'hard-cutting between hits'}
          </span>
        )}
      </div>

      <div className="davis-source-row">
        <span className="davis-label lbl">advance</span>
        <button
          type="button"
          className={`chip-btn${queueSource === 'time' ? ' active' : ''}`}
          aria-pressed={queueSource === 'time'}
          title="Each hit holds for the HOLD seconds below."
          onClick={() => setQueueSource('time')}
        >
          TIME
        </button>
        <button
          type="button"
          className={`chip-btn${queueSource === 'beat' ? ' active' : ''}`}
          aria-pressed={queueSource === 'beat'}
          title="Each hit holds for the BEATS count below, at the frame clock's tempo."
          onClick={() => setQueueSource('beat')}
        >
          BEAT
        </button>
      </div>

      {queueSource === 'time' ? (
        <div className="davis-interval-row">
          <span className="davis-label lbl">hold</span>
          <RangeRow
            layout="bare"
            tone="ink"
            min={QUEUE_SECONDS_MIN}
            max={QUEUE_SECONDS_MAX}
            step={1}
            value={queueSecondsPerHit}
            hint="Seconds each hit holds before advancing."
            onChange={(v) => setQueueSecondsPerHit(v)}
          />
          <span className="davis-readout">{queueSecondsPerHit}s / hit</span>
        </div>
      ) : (
        <>
          <div className="davis-interval-row">
            <span className="davis-label lbl">beats</span>
            <RangeRow
              layout="bare"
              tone="ink"
              min={QUEUE_BEATS_MIN}
              max={QUEUE_BEATS_MAX}
              step={1}
              value={queueBeatsPerHit}
              hint="Beats each hit holds, at the frame clock's tempo."
              onChange={(v) => setQueueBeatsPerHit(v)}
            />
            <span className="davis-readout">
              {queueBeatsPerHit} @ {displayBpm} BPM = {(holdMs / 1000).toFixed(1)}s
            </span>
          </div>
          <div className="queue-note">Tempo from the frame clock ({displayBpm} BPM).</div>
        </>
      )}
    </div>
  );
}
