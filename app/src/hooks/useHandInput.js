// useHandInput — #2153: the performer's hand, tracked on-device.
// The microphone's sibling (hooks/useAudioInput.js): a live performance
// input with the same lifecycle law — the graph is built only while
// enabled, a refusal flips the input back off and says why, a device that
// goes away says so instead of freezing, and silence (no hand) is an
// honest zero, never a stale fingertip.
//
// The tracker is MediaPipe's hand landmarker, running ENTIRELY on this
// machine: the WASM and the model ship inside the app (public/mediapipe/),
// the camera frames never leave the video element, and nothing in the
// loop touches the network — the issue's acceptance, and the standing
// "local is not cloud" law. The package itself is a dynamic import, so
// HAND off costs the running instrument nothing at all.
//
// Per video frame the hook reads the one hand's landmarks through the
// pure geometry (engine/handTrack.mjs) and publishes the smoothed sample
// to the hand bus (engine/handBus.mjs); the live loop consumes it once
// per frame and stamps the recorded input from it. Presence changes (and
// only changes) also reach the store, for the panel's readout.

import { useRef, useEffect } from 'react';
import { readHand, createHandSmoother } from '../engine/handTrack.mjs';
import { publishHandSample, clearHandSample } from '../engine/handBus.mjs';

const assetBase = () => {
  const b = import.meta.env && import.meta.env.BASE_URL ? import.meta.env.BASE_URL : '/';
  return b.endsWith('/') ? b : `${b}/`;
};

export function useHandInput({ enabled, onDenied, onLost, onPresent }) {
  const cbRef = useRef({ onDenied, onLost, onPresent });
  useEffect(() => {
    cbRef.current = { onDenied, onLost, onPresent };
  });
  // Set in the denial path, cleared on a successful start. Guards the
  // early-return clear below: the denial handler itself flips `enabled`
  // back to false (SET_HAND_ENABLED false), which would otherwise re-run
  // this effect and immediately clear the notice it just raised (the
  // audio hook's deniedRef law, #107 §5).
  const deniedRef = useRef(false);

  // The test seam: window.__KC_HAND__(sample) publishes a synthetic sample
  // through the same bus the camera publishes through, so an e2e spec or a
  // screenshot can put a hand in the room without a camera — presence
  // changes ride to the store exactly as the tracker's do. Inert unless
  // called; the camera, when live, publishes over it every video frame.
  const seamPresentRef = useRef(false);
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    window.__KC_HAND__ = (sample) => {
      publishHandSample(sample);
      const p = !!(sample && sample.present);
      if (p !== seamPresentRef.current) {
        seamPresentRef.current = p;
        cbRef.current.onPresent?.(p);
      }
    };
    return () => {
      if (window.__KC_HAND__) delete window.__KC_HAND__;
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      if (!deniedRef.current) cbRef.current.onDenied?.(false);
      return undefined;
    }
    let cancelled = false;
    let raf = 0;
    let stream = null;
    let landmarker = null;
    let video = null;
    let present = false;
    const smoother = createHandSmoother();

    const setPresent = (p) => {
      if (p === present) return;
      present = p;
      cbRef.current.onPresent?.(p);
    };
    const fail = (err) => {
      if (cancelled) return;
      const name = err && err.name ? String(err.name) : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        deniedRef.current = true;
        cbRef.current.onDenied?.(true);
      } else {
        cbRef.current.onLost?.('camera');
      }
    };

    const start = async () => {
      try {
        const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : null;
        if (!md || typeof md.getUserMedia !== 'function') {
          throw Object.assign(new Error('no mediaDevices'), { name: 'NotFoundError' });
        }
        stream = await md.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          audio: false,
        });
        if (cancelled) return;
        const track = stream.getVideoTracks()[0];
        if (track) {
          track.addEventListener('ended', () => {
            if (cancelled) return;
            publishHandSample(null);
            setPresent(false);
            cbRef.current.onLost?.(track.label || 'camera');
          });
        }
        video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;

        const vision = await import('@mediapipe/tasks-vision');
        if (cancelled) return;
        const fileset = await vision.FilesetResolver.forVisionTasks(`${assetBase()}mediapipe/wasm`);
        if (cancelled) return;
        const options = (delegate) => ({
          baseOptions: { modelAssetPath: `${assetBase()}mediapipe/hand_landmarker.task`, delegate },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        try {
          landmarker = await vision.HandLandmarker.createFromOptions(fileset, options('GPU'));
        } catch {
          // A WebView without a usable GPU delegate still gets its hand:
          // the CPU delegate is slower, never different in kind.
          if (cancelled) return;
          landmarker = await vision.HandLandmarker.createFromOptions(fileset, options('CPU'));
        }
        if (cancelled) return;
        deniedRef.current = false;

        let lastVideoTime = -1;
        let lastTs = 0;
        const tick = () => {
          if (cancelled) return;
          raf = requestAnimationFrame(tick);
          if (!video || !landmarker || video.readyState < 2) return;
          if (video.currentTime === lastVideoTime) return; // no new frame yet
          lastVideoTime = video.currentTime;
          const now = performance.now();
          const dt = lastTs > 0 ? Math.min(0.1, Math.max(1 / 240, (now - lastTs) / 1000)) : 1 / 60;
          lastTs = now;
          // A bad frame is a missed frame, never a crash in the room.
          const detect = () => {
            try {
              const result = landmarker.detectForVideo(video, now);
              const landmarks = result && result.landmarks && result.landmarks[0];
              return landmarks ? readHand(landmarks) : null;
            } catch {
              return null;
            }
          };
          const read = detect();
          const sample = smoother.push(read, dt);
          publishHandSample(sample);
          setPresent(sample.present);
        };
        raf = requestAnimationFrame(tick);
      } catch (err) {
        fail(err);
      }
    };
    start();

    return () => {
      cancelled = true;
      if (raf) cancelAnimationFrame(raf);
      if (landmarker) {
        try {
          landmarker.close();
        } catch {
          /* already closed */
        }
      }
      if (stream) {
        for (const t of stream.getTracks()) {
          try {
            t.stop();
          } catch {
            /* already stopped */
          }
        }
      }
      if (video) {
        video.srcObject = null;
        video = null;
      }
      publishHandSample(null);
      clearHandSample();
      setPresent(false);
    };
  }, [enabled]);
}
