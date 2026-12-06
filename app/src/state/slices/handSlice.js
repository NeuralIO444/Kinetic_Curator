import { HAND_MODES } from '../../engine/handTrack.mjs';

// #2153 — the hand input's state, the microphone's sibling (audioSlice):
// a live performance input, session-only — none of these fields is part
// of the project document, and a saved project never re-arms a camera.
export const createHandSlice = (set) => ({
  handEnabled: false,
  // Set true when the browser/WebView refuses camera access, so the UI can
  // say why the hand silently isn't running (the audioDenied pattern, #107 §5).
  handDenied: false,
  // The camera went away mid-performance (unplugged, or the track ended):
  // { name } or null. Separate from handDenied, which is a refused permission.
  handLost: null,
  // What a stroke writes (engine/handTrack HAND_MODES). Default 'marks':
  // the mode whose answer is visible the instant the pen first touches.
  handMode: 'marks',
  // The tracker's read of the room: is a hand in front of the camera now?
  // Written by the hook only when it changes — never per frame.
  handPresent: false,

  // Switching HAND on is the one-tap reconnect, so it clears a lost notice.
  setHandEnabled: (enabled) => set(enabled ? { handEnabled: true, handLost: null } : { handEnabled: false }),
  setHandDenied: (denied) => set({ handDenied: !!denied }),
  setHandLost: (name) => set({ handLost: name == null ? null : { name: String(name) } }),
  setHandMode: (mode) => set({ handMode: HAND_MODES.includes(mode) ? mode : 'marks' }),
  setHandPresent: (present) => set({ handPresent: !!present }),
});
