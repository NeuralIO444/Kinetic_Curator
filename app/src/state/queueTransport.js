// HITS queue transport (#966, #3085) — pure helpers, no React, no store.
// The queue is the FavoritesTray's visible setlist window: performance order
// is favorites array order (oldest → newest), last N visible.
// #3085 (CHOREO fold-in sweep §2.6): BEAT mode reads the frame clock's beat/bar
// record instead of a hard-coded 120 BPM fallback; TIME mode is untouched.
import { BEAT_DEFAULT_BPM } from '../gl/beatClock.mjs';
import { BEATS_PER_BAR } from '../gl/musicalClock.mjs';

/** Tray window size — matches FavoritesTray's MAX_VISIBLE. */
export const QUEUE_MAX_VISIBLE = 12;

export const QUEUE_SECONDS_MIN = 2;
export const QUEUE_SECONDS_MAX = 60;
export const QUEUE_SECONDS_DEFAULT = 8;
export const QUEUE_BEATS_MIN = 1;
export const QUEUE_BEATS_MAX = 32;
export const QUEUE_BEATS_DEFAULT = 4;

/** The setlist the transport walks: same window the tray shows. */
export function visibleQueue(favorites) {
  const list = Array.isArray(favorites) ? favorites : [];
  const start = Math.max(0, list.length - QUEUE_MAX_VISIBLE);
  return list.slice(start);
}

/** End of queue loops back to the head. */
export function nextQueueIndex(idx, len) {
  if (!len) return 0;
  return (idx + 1) % len;
}

/** Clamp an index into a queue of len (used when favorites are removed mid-play). */
export function clampQueueIndex(idx, len) {
  if (!len) return 0;
  const i = Math.floor(Number(idx) || 0);
  return Math.max(0, Math.min(len - 1, i));
}

export function sanitizeQueueSeconds(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return QUEUE_SECONDS_DEFAULT;
  return Math.max(QUEUE_SECONDS_MIN, Math.min(QUEUE_SECONDS_MAX, n));
}

export function sanitizeQueueBeats(v) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return QUEUE_BEATS_DEFAULT;
  return Math.max(QUEUE_BEATS_MIN, Math.min(QUEUE_BEATS_MAX, n));
}

export function sanitizeQueueSource(v) {
  return v === 'beat' ? 'beat' : 'time';
}

/**
 * Effective tempo in BPM from the frame clock's musical record (or a numeric BPM
 * override when no frame clock record is present), falling back to the shared
 * BEAT_DEFAULT_BPM — never a separate queue-only tempo constant (#3085).
 */
export function queueClockBpm(clockOrBpm, fallbackBpm) {
  const fromClock = clockOrBpm && typeof clockOrBpm === 'object' ? Number(clockOrBpm.bpm) : Number(clockOrBpm);
  if (Number.isFinite(fromClock) && fromClock > 0) return fromClock;
  const fb = Number(fallbackBpm);
  if (Number.isFinite(fb) && fb > 0) return fb;
  return BEAT_DEFAULT_BPM;
}

/** Whole-beat index of a frame clock beat/bar record, or null if malformed. */
export function queueBeatIndex(tick, beatsPerBar = BEATS_PER_BAR) {
  if (!tick || typeof tick !== 'object') return null;
  if (Number.isInteger(tick.bar) && Number.isInteger(tick.beat)) {
    return tick.bar * beatsPerBar + tick.beat;
  }
  if (Number.isFinite(tick.pos)) return Math.floor(tick.pos);
  return null;
}

/**
 * Pure beat counter driven by the frame clock's beat/bar record (#3085).
 * Counts whole beats elapsed since the current hit began; returns true on the
 * beat that reaches beatsPerHit (and resets for the next hit). Duplicate beat
 * indices are ignored; clock restarts re-anchor cleanly without firing early.
 */
export function createQueueBeatTracker(beatsPerHit, { beatsPerBar = BEATS_PER_BAR } = {}) {
  let target = sanitizeQueueBeats(beatsPerHit);
  let elapsed = 0;
  let lastIdx = null;
  return {
    onBeat(tick) {
      const idx = queueBeatIndex(tick, beatsPerBar);
      if (idx === null) return false;
      if (lastIdx !== null) {
        if (idx === lastIdx) return false;
        if (idx < lastIdx) {
          lastIdx = idx;
          elapsed = 0;
          return false;
        }
        elapsed += idx - lastIdx;
      } else {
        elapsed += 1;
      }
      lastIdx = idx;
      if (elapsed >= target) {
        elapsed = 0;
        return true;
      }
      return false;
    },
    onRestart() {
      elapsed = 0;
      lastIdx = null;
    },
    reset(nextBeatsPerHit) {
      if (nextBeatsPerHit !== undefined) target = sanitizeQueueBeats(nextBeatsPerHit);
      elapsed = 0;
      lastIdx = null;
    },
    elapsed: () => elapsed,
  };
}

/**
 * Milliseconds a hit holds before the transport advances (display estimate in
 * BEAT mode, exact hold duration in TIME mode).
 * TIME: seconds per hit. BEAT: beats per hit at the frame clock's tempo.
 */
export function queueHoldMs(source, secondsPerHit, beatsPerHit, clockOrBpm) {
  if (sanitizeQueueSource(source) === 'beat') {
    const beats = sanitizeQueueBeats(beatsPerHit);
    const bpm = queueClockBpm(clockOrBpm);
    return Math.round((beats * 60000) / bpm);
  }
  return Math.round(sanitizeQueueSeconds(secondsPerHit) * 1000);
}

/** "3/5" style advance indicator. Empty queue → '—'. */
export function queuePositionLabel(idx, len) {
  if (!len) return '—';
  return `${clampQueueIndex(idx, len) + 1}/${len}`;
}
