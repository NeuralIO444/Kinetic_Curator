// PerformanceButton.jsx — #1353 step 4: the footer control for recording a performance.
// Two states, one button: `rec` starts a take; while recording it reads `● stop ↓` and a click ends the take and
// downloads the .kcperf file. The file replays to the same frames (performanceFile.selfcheck); `▶ take` plays one back
// through the instrument (#1461). The frame count in the tooltip is a measurement, read from the recorder.
import { saveTake } from '../platform/saveTake.mjs';
import { useEffect, useRef, useState } from 'react';
import {
  isRecordingPerformance,
  performanceFrames,
  startPerformance,
  stopPerformance,
  startRetroCapture,
  saveRetroPerformance,
} from '../gl/performanceCapture.mjs';
import { packPerformance, unpackPerformance } from '../gl/performanceFile.mjs';
import { summarizeCaptureTake } from '../curator/megamindRecapLive.js'; // #1529: the capture's summary, from its own log
import { startPlayback, stopPlayback, isPlaybackActive, subscribePlayback } from '../gl/playback.mjs';
import { getStressState, setStressTap } from '../curator/stressLive.js';
import { createStressRecorder } from '../curator/stressRecord.js';
import { createFormationRecorder } from '../curator/formation.js';
import { resetFormation, setFormationTap, setShiftTap } from '../curator/formationLive.js';
import { createShiftRecorder } from '../curator/davisShift.js';
import { createClockRecorder } from '../curator/clockRecord.js';
import { createSpectrumRecorder } from '../curator/spectrumRecord.js';
import { setSpectrumTap } from '../gl/spectrumLive.mjs';
import { createMindRecorder } from '../curator/mindRecord.js';
import { setMindTap, getMindSystem } from '../curator/mindLive.js';
import { setConductTap, setHandbackTap } from '../curator/trioLive.js'; // #1483: Davis's route outcomes ride in the take
import { createRouteRecorder } from '../gl/routeRecord.mjs';
import { createGestureRecorder } from '../gl/gestureRecord.mjs';
import { createBirthRecorder, setBirthTap, birthRecordsFromSection } from '../curator/birthRecord.mjs';
import { createGaitRecorder, setGaitTap } from '../curator/gaitRecord.mjs'; // #2329: the take logs every GAIT_ASSIGN
import { createBandRecorder, setBandTap, setBandHeadsTap, BAND_RECORD_VERSION } from '../personas/bandRecord.mjs'; // #2387: the take logs every band turn; #2394: and stamps the heads that steered
import {
  createPersonaActionRecorder,
  setPersonaActionTap,
  setPersonaContextProvider,
} from '../personas/personaActionRecord.mjs'; // #2362 slice 1: the take logs every persona adjustment that executed, attributed
import { bandOn } from '../personas/bandLive.js';
import { wireSection } from '../personas/wireLive.js'; // #2390: the take's `wire` section (declines while the Wire is off)
import { createRhythmRecorder, setRhythmTap } from '../personas/rhythmRecord.mjs'; // #2389: the rhythm section's timing + looks ride band.rhythm
import { createTreatmentRecorder } from '../curator/treatmentRecord.mjs'; // #2010: the take logs its treatment acts
import { on, Events } from '../composition/eventBus.js';
import { useApp } from '../state/AppContext.jsx';
import { useStore } from '../state/store.js';

// #1354 — the take carries its stress signals and band changes: started from the live tracker's state, fed by every
// tracker update, and stored on the performance as `stress`.
const stressSection = (getFrame) => {
  const now = getStressState();
  const rec = createStressRecorder({
    initial: { smoothed: now.band === null ? null : now.smoothed, band: now.band },
    getFrame,
  });
  setStressTap((u) => rec.update(u));
  return {
    stop() {
      setStressTap(null);
      return rec.finish();
    },
  };
};

// #1355 step 3 — the take carries the formation rule's signals and every `hierarchy-form` event, stored as
// `formation`. It starts from fresh formation state, as the take starts from a fresh resolver (`rec` restarts the scene).
const formationSection = (getFrame) => {
  resetFormation();
  const rec = createFormationRecorder({ getFrame });
  setFormationTap((u, events) => rec.update(u, events));
  return {
    stop() {
      setFormationTap(null);
      return rec.finish();
    },
  };
};

// #1356 step 2 — the take carries every `davis-shift` (a moth's traits, made once at birth), stored as `davis`.
const davisSection = (getFrame) => {
  const rec = createShiftRecorder({ getFrame });
  setShiftTap((born) => rec.update(born));
  return {
    stop() {
      setShiftTap(null);
      return rec.finish();
    },
  };
};

// #1461 step 1 — the take carries its BEAT BPM sequence (the start and every change by frame), stored as `clock`: with
// the loop time of each frame that is enough to rebuild every bar on playback.
const clockSection = (getFrame) => {
  const rec = createClockRecorder({ initialBpm: useStore.getState().beatBpm, getFrame });
  const off = useStore.subscribe((s, prev) => {
    if (s.beatBpm !== prev.beatBpm) rec.set(s.beatBpm);
  });
  return {
    stop() {
      off();
      return rec.finish();
    },
  };
};

// #1534 — the take carries its spectrum (decision 2 of the spectral path): every live spectrum step offers
// its smoothed bins to the recorder, annotated by the take's frame. Stored as `spectrum` — but only when
// the marks were up for at least one frame (any of SCALE / DISPLACE / COLOUR above 0, read from the same
// layout params the loop resolves with). Dials at 0 for the whole take: no section, the file unchanged.
const spectrumSection = (getFrame) => {
  const rec = createSpectrumRecorder({ getFrame });
  const audible = () => {
    const lp = useStore.getState().layoutParams || {};
    return (Number(lp.spectrumScale) || 0) + (Number(lp.spectrumDisplace) || 0) + (Number(lp.spectrumColour) || 0) > 0;
  };
  rec.note(audible());
  setSpectrumTap((state) => rec.sample(state.smooth));
  const off = useStore.subscribe(() => rec.note(audible()));
  return {
    stop() {
      setSpectrumTap(null);
      off();
      return rec.finish();
    },
  };
};

// #1483 follow-up — the take carries its audio route table (the start and every change by frame), stored as `routes`:
// playback hears through the take's routes, so Davis's conducting and the artist's matrix edits replay as they were.
const routesSection = (getFrame) => {
  const rec = createRouteRecorder({ initial: useStore.getState().audioRoutes, getFrame });
  const off = useStore.subscribe((s, prev) => {
    if (s.audioRoutes !== prev.audioRoutes) rec.set(s.audioRoutes);
  });
  return {
    stop() {
      off();
      return rec.finish();
    },
  };
};

// #1802 — the take carries its ACCUM gestures (FREEZE / CLEAR / SWELL off the bus, by frame), stored as
// `gestures`: they act on the loop beside the resolver, so without a section they left no trace in the take
// and playback ran with the live loop's state instead. The starting frozen state is read from the loop
// itself (the one truth — the bus carries changes, not state). Playback re-fires them through the same bus.
const gesturesSection = (getFrame, glLoopRef) => {
  const loop = glLoopRef && glLoopRef.current;
  const rec = createGestureRecorder({
    initial: !!(loop && typeof loop.getAccumFrozen === 'function' && loop.getAccumFrozen()),
    getFrame,
  });
  const off = on(Events.ACCUM_GESTURE, (p, meta) => rec.push(p, meta));
  return {
    stop() {
      off();
      return rec.finish();
    },
  };
};

// #2037 — the take carries its KINETIC births (every resolved roll: the attempt, and the child whole
// when one was born), stored as `births`: keeping the take banks its children through the bank's own
// door, so the section is what makes ruling 5 provable from the take alone.
const birthsSection = (getFrame) => {
  const rec = createBirthRecorder({ getFrame });
  setBirthTap((e) => rec.update(e));
  return {
    stop() {
      setBirthTap(null);
      return rec.finish();
    },
  };
};

// #2010 — the take carries its treatment ACTS (RAY GUN arm / disarm / verdict off the bus, by frame, with their
// cause), stored as `treatments`: the recording listener that makes every treatment flow log-accountable. The
// starting treatment is read from the store (the one truth). Accountability only — the form's own record is what
// replays, so playback never consults this section.
const treatmentsSection = (getFrame) => {
  const rec = createTreatmentRecorder({
    initial: { poem: useStore.getState().layoutParams?.fieldForm?.raygun ?? null },
    getFrame,
  });
  const offs = [
    on(Events.TREATMENT_ARM, (p, meta) => rec.push('arm', p, meta)),
    on(Events.TREATMENT_DISARM, (p, meta) => rec.push('disarm', p, meta)),
    on(Events.TREATMENT_VERDICT, (p, meta) => rec.push('verdict', p, meta)),
  ];
  return {
    stop() {
      for (const off of offs) off();
      return rec.finish();
    },
  };
};

// #1462 — the take carries every persona decision verbatim (backend, seed, invented, the reply, whether it asked the
// stage), stored as `mind`: playback re-publishes these and never asks a backend.
const mindSection = (getFrame) => {
  const rec = createMindRecorder({ getFrame, getSystem: getMindSystem });
  setMindTap((d, requested) => rec.update(d, requested));
  setConductTap((e) => rec.conduct(e));
  setHandbackTap((e) => rec.handback(e)); // #2092 PR 3: the take records the artist's hand-backs
  return {
    stop() {
      setMindTap(null);
      setConductTap(null);
      setHandbackTap(null);
      return rec.finish();
    },
  };
};

// #2329 — the take carries every GAIT_ASSIGN that landed (the per-phrase picks, the user's picks and locks), stored as
// `gaits`: playback re-publishes them and never picks again.
const gaitsSection = (getFrame) => {
  const rec = createGaitRecorder({ getFrame, initial: useStore.getState().gaitAssignments }); // review of #2402: what already stands
  setGaitTap((e) => rec.update(e));
  return {
    stop() {
      setGaitTap(null);
      return rec.finish();
    },
  };
};

// #2387 — the take carries the band's conversation (who played, who answered, the verdict), stored as `band`: playback
// re-publishes the turns and never asks the band again. The factory DECLINES to start (returns null) while the band is
// off, so a take made with the band off has no section and is byte-identical to before; one on which no turn was played
// leaves the section absent too.
const bandSection = (getFrame) => {
  if (!bandOn()) return null;
  const seed = useStore.getState().seed;
  const rec = createBandRecorder({ getFrame, seed });
  setBandTap((t) => rec.update(t));
  // #2394 — the heads that steer this take stamp themselves into its band section (`heads`): only the
  // ones that actually fired, with their versions; absent when none did, so an unsteered take's
  // section is exactly P7's.
  setBandHeadsTap((hs) => rec.noteHeads(hs));
  // #2389 — the rhythm section's timing leans and looks ride inside the band section as `rhythm` (additive: absent
  // when she leaned on nothing and looked at nothing, so a take with her unruled is exactly P7's)
  const rhythm = createRhythmRecorder({ getFrame });
  setRhythmTap((e) => rhythm.update(e));
  return {
    stop() {
      setBandTap(null);
      setBandHeadsTap(null);
      setRhythmTap(null);
      const band = rec.finish();
      const r = rhythm.finish();
      if (!r) return band;
      return { ...(band || { version: BAND_RECORD_VERSION, seed: seed >>> 0, turns: [] }), rhythm: r };
    },
  };
};

// #2362 slice 1 — the take carries its attributed action record (every LOIS/DAVIS stage adjustment that
// actually executed: persona, parameter, before → after), stored as `actions`: accountability only, like
// treatments — playback never consults it. A take in which no persona adjustment executed has no section
// (the recorder finishes undefined) and is byte-identical to before.
const actionsSection = (getFrame) => {
  const rec = createPersonaActionRecorder({ getFrame });
  setPersonaActionTap((a) => rec.update(a));
  // #2362 slice 3 — the stage context LOIS judged under, read from the store at the moment her act lands: the layout's
  // density, the population it deals (count), and the standing poem's ink share of the dish (the review's m3 — type
  // crowding). Only readings that exist are given; DAVIS's continuous signals (motion continuity, decay, shimmer) have no
  // live scalar to read yet, so his rows carry no context rather than an invented one.
  setPersonaContextProvider((persona) => {
    if (persona !== 'lois') return undefined;
    const st = useStore.getState();
    const lp = st.layoutParams || {};
    const m3 = st.fieldReview && st.fieldReview.measures ? st.fieldReview.measures.m3 : undefined;
    return { density: lp.density, population: lp.count, typeCrowding: m3 };
  });
  return {
    stop() {
      setPersonaContextProvider(null);
      setPersonaActionTap(null);
      return rec.finish();
    },
  };
};

// #1938 — saving a take is platform-specific (the desktop webview swallows the browser's <a download>): platform/saveTake.mjs
export function PerformanceButton() {
  const { glLoopRef } = useApp();
  // #1802 — the gestures section factory also needs the loop ref; it is bound here so the
  // sections registry below registers it by name, like every other section (that registry's
  // shape is pinned by the take selfchecks — no inline lambdas in it).
  const gesturesSectionForTake = (getFrame) => gesturesSection(getFrame, glLoopRef);
  const [recording, setRecording] = useState(isRecordingPerformance());
  const [frames, setFrames] = useState(0);
  // #1461 step 2 — playing a take back (the scrub strip is step 3)
  const [playing, setPlaying] = useState(isPlaybackActive());
  const [playNote, setPlayNote] = useState('');
  const fileRef = useRef(null);
  useEffect(() => subscribePlayback(() => setPlaying(isPlaybackActive())), []);
  // #1367 — retroactive capture is always on: the ring starts with the footer and keeps the
  // last minutes, so a moment can be saved after it happens. A deliberate take suspends it
  // (performanceCapture restarts it on the take's fresh scene).
  const [retroNote, setRetroNote] = useState('');
  const [saveNote, setSaveNote] = useState(''); // #1938 — where the take went (desktop), or why it could not be saved
  useEffect(() => {
    // #2104 step 3 — the ring samples the standing world at its boundaries, so a retro take is
    // stamped with the world it was dealt under, like a deliberate one.
    startRetroCapture({
      worldProvider: () => useStore.getState().world,
      filmProvider: () => useStore.getState().film === true, // #2794 — retro takes stamp the render law too
      ditherProvider: () => useStore.getState().dither, // #2795 — retro takes stamp the dither too
    });
  }, []);
  const onRetro = async () => {
    const take = await saveRetroPerformance(3);
    if (take) {
      // #1529 — the capture carries its own "what just happened" summary (#1367's follow-on):
      // built from the capture's log alone (its frames are the window), attached as a section
      // before the file is packed, so the summary travels with the take and reads back under the
      // scrub strip. The rules floor always lands; a linked model only re-voices it.
      const summary = await summarizeCaptureTake(take.perf);
      if (summary) {
        take.perf.summary = summary;
        take.bytes = await packPerformance(take.perf);
      }
      setRetroNote(await saveTake(take.bytes, take.filename));
    } else setRetroNote('Nothing to save yet: give the ring a few seconds of playing first.');
  };
  const onFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const perf = await unpackPerformance(new Uint8Array(await file.arrayBuffer()));
      setPlayNote(startPlayback(perf) ? '' : 'that file is not a take this build can play');
    } catch {
      setPlayNote('that file is not a take (.kcperf)');
    }
  };
  // The recorder is a module singleton with no subscription API: while a take runs, poll its frame count.
  useEffect(() => {
    if (!recording) return undefined;
    const id = setInterval(() => setFrames(performanceFrames()), 500);
    return () => clearInterval(id);
  }, [recording]);

  const onClick = async () => {
    if (!recording) {
      if (
        startPerformance({
          // #2104 step 3 — the take is stamped with the world standing at its start.
          world: useStore.getState().world,
          film: useStore.getState().film === true, // #2794 — the take stamps its render law
          dither: useStore.getState().dither === 'stbn' ? 'stbn' : 'bayer', // #2795 — the take stamps its dither
          // teamLab TL5.2 (#2747) — and with the colour mode standing at its start (WAVE is WASH); FADE stamps nothing.
          colorMode: useStore.getState().colorMode,
          sections: {
            stress: stressSection,
            formation: formationSection,
            davis: davisSection,
            clock: clockSection,
            mind: mindSection,
            spectrum: spectrumSection,
            routes: routesSection,
            gestures: gesturesSectionForTake,
            births: birthsSection,
            treatments: treatmentsSection,
            gaits: gaitsSection,
            band: bandSection,
            wire: wireSection,
            actions: actionsSection,
          },
        })
      ) {
        setFrames(0);
        setRecording(true);
      }
      return;
    }
    setRecording(false);
    const take = await stopPerformance();
    if (take) {
      // #2037 ruling 5 — stopping is the keep: the take is saved, so the children born in it bank
      // through the bank's own door (bankStageBirths). A take with no births banks nothing.
      const born = birthRecordsFromSection(take.perf && take.perf.births);
      if (born.length) useStore.getState().bankStageBirths(born);
      setSaveNote(await saveTake(take.bytes, take.filename));
    }
  };

  return (
    <>
      <button
        type="button"
        className={`perf-btn rec${recording ? ' on' : ''}`}
        aria-pressed={recording}
        disabled={playing}
        title={
          playing
            ? 'Playing a take: stop playback to record.'
            : recording
              ? `Recording a performance: ${frames} frames. Click to stop and download it.`
              : saveNote || 'Record a performance: your session as a small file that replays to the same frames.'
        }
        onClick={onClick}
      >
        <span className="perf-dot" aria-hidden="true">
          ●
        </span>
        {recording ? ' stop ↓' : ' rec'}
      </button>
      <button
        type="button"
        className={`perf-btn take${playing ? ' on' : ''}`}
        aria-pressed={playing}
        disabled={recording}
        title={
          playing
            ? 'Playing a take back. Click to return to the live instrument.'
            : playNote || 'Play a take (.kcperf) back through the instrument.'
        }
        onClick={() => {
          if (playing) {
            stopPlayback();
            setPlayNote('');
          } else if (fileRef.current) fileRef.current.click();
        }}
      >
        {playing ? '■ take' : '▶ take'}
      </button>
      <button
        type="button"
        className="perf-btn retro"
        disabled={recording || playing}
        title={
          retroNote ||
          'Save the last 3 minutes as a take: it begins from a snapshot inside the session and replays to the same frames.'
        }
        onClick={onRetro}
      >
        ↺ last 3m
      </button>
      <input
        ref={fileRef}
        type="file"
        accept=".kcperf,application/gzip"
        onChange={onFile}
        style={{ display: 'none' }}
        aria-label="Load a take"
      />
    </>
  );
}
