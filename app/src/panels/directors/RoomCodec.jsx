// RoomCodec.jsx — #1560 S1 → #3077 (phase P4 of #3023): THE ROOM 4-seat re-grid.
// (Spec: docs/design/escher-interlock-persona-spec-2026-12-22.md §8 & §10.)
//
// Layout:
//   Row 1 (.room-directors): four compact letterbox seats — COVER · OVERLAP · INTERLOCK · SEAT OPEN.
//     Each card carries a 56×13 dot-grid glyph field (RoomGlyphStrip, no faces) with name + state
//     on one compact line underneath. SEAT OPEN ships as a dashed, dim rendered vacancy.
//   Row 2 (.codec-transcript): full-width kc-voice/1 bus log across the entire area; INTERLOCK's
//     moves render as stage notes (not speeches).
//   Row 3 (.room-horns): compact full-width horn strip (BLAST · HYBRID · SWISS GRIT).
//   Row 4 (.codec-footer): full-width verdict strip.
//
// Readout only: nothing in THE ROOM is a button, nothing here acts, rewards, or steers.
// Callsign law (R6): only lowercase callsigns render on screen; QUEEN has no window or lines.
import { useEffect, useState } from 'react';
import { useStore } from '../../state/store.js';
import { loisActivity } from '../../curator/loisActivity.js';
import { resolveLoisFace, LOIS_FACES } from '../../curator/loisFace.js';
import { resolveDavisState, DAVIS_STATES } from '../../curator/davisState.js';
import { roomFor } from '../../curator/directorsMatrix.js';
import { loisLook, davisLook } from '../../curator/mindFace.js';
import { getTaste } from '../../curator/tasteStore.js';
import { tasteBlocks, ROOM_FEED_MAX } from '../../curator/roomFeed.js';
import { useMindFaces } from '../../hooks/useMindFaces.js';
import { useRoomFeed } from '../../hooks/useRoomFeed.js';
import { RoomGlyphStrip } from './RoomGlyphStrip.jsx';
import { HornStrip } from './HornStrip.jsx';
import { resolveHorns, bandRead, HORN_IDS, hornLabel } from '../../curator/hornFaces.js';
import { hybridSignals } from '../../curator/hybrid.mjs'; // #2385 P5: HYBRID's measured moves
import { layoutSignals } from '../../curator/doctrineLayout.mjs'; // #2386 P6: a doctrine's measured layout moves
import { shownHeat, heatStep } from '../layout/kineticHeat.mjs';
import { getBandView, subscribeBand } from '../../personas/bandLive.js';

const POLL_MS = 500;
const VISIBLE_LINES = 6;
const TASTE_SLOTS = 10;

/** The persona a transcript line is from, as its tile names it (callsigns only, R6). */
const whoLabel = (persona) =>
  persona === 'lois'
    ? 'cover'
    : persona === 'davis'
      ? 'overlap'
      : persona === 'escher'
        ? 'interlock'
        : hornLabel(persona);
/** The class the line's name takes: lois/davis/interlock or a horn's own key (blast / hybrid / grit). */
const whoClass = (persona) =>
  persona === 'lois' || persona === 'davis'
    ? persona
    : persona === 'escher'
      ? 'interlock'
      : { carson: 'blast', greiman: 'hybrid', ashworth: 'grit' }[persona];

/** The band's view as React state (null while the band is off, the default). Subscribes; no timer. */
function useBandView() {
  const [view, setView] = useState(getBandView);
  useEffect(() => subscribeBand(() => setView(getBandView())), []);
  return view;
}

export function RoomCodec() {
  const seed = useStore((s) => s.seed);
  // The honest feed moves on keeps and rolls, not on the bus — the room polls it, change-gated, as the duel did.
  const [faces, setFaces] = useState(() => {
    const feed = loisActivity.snapshot();
    return { lois: resolveLoisFace(feed), davis: resolveDavisState(feed) };
  });
  const [heat, setHeat] = useState(() => heatStep(shownHeat()));
  useEffect(() => {
    const read = () => {
      setHeat(heatStep(shownHeat())); // #2388: the KIN heat step, change-gated (a step, never the raw decaying value)
      const feed = loisActivity.snapshot();
      const lois = resolveLoisFace(feed);
      const davis = resolveDavisState(feed);
      setFaces((cur) =>
        cur.lois.code === lois.code && (cur.davis?.code ?? null) === (davis?.code ?? null) ? cur : { lois, davis },
      );
    };
    const timer = setInterval(read, POLL_MS);
    read();
    return () => clearInterval(timer);
  }, []);
  const { lois, davis } = faces;
  // #2388 — the horns read measured state only: the standing treatment and doctrine (the store), the KIN heat step
  // (read by the same change-gated poll as the faces above), and this phrase's band turns (the band's own view).
  const standing = useStore((s) => s.poemDoctrine ?? null);
  const stageMode = useStore((s) => s.layoutParams?.fieldForm?.raygun?.mode ?? null);
  const stageSeed = useStore((s) => s.layoutParams?.fieldForm?.raygun?.seed ?? null);
  // #2385 (P5) — HYBRID's three measured moves, read off the standing record as primitives (stable selectors).
  const stageBitmap = useStore((s) => s.layoutParams?.fieldForm?.raygun?.bitmap === 1);
  const stagePlanes = useStore((s) => s.layoutParams?.fieldForm?.raygun?.planes === 1);
  const stageSpectrum = useStore((s) => s.layoutParams?.fieldForm?.raygun?.spectrum === 1);
  // #2386 (P6) — the doctrine layout axes standing on the stage, as primitives (stable selectors).
  const stageDoctrine = useStore((s) => s.layoutParams?.fieldForm?.raygun?.doctrine ?? null);
  const stageTypeset = useStore((s) => s.layoutParams?.fieldForm?.raygun?.typeset === 1);
  const stagePage = useStore((s) => s.layoutParams?.fieldForm?.raygun?.page === 1);
  const layoutMode = useStore((s) => s.layoutParams?.mode ?? null);
  const bandView = useBandView();
  const horns = resolveHorns({
    stageMode,
    stageSeed,
    standing,
    heat,
    hybrid: hybridSignals({
      mode: stageMode,
      bitmap: stageBitmap ? 1 : 0,
      planes: stagePlanes ? 1 : 0,
      spectrum: stageSpectrum ? 1 : 0,
    }),
    layout: layoutSignals({
      mode: stageMode,
      seed: stageSeed,
      doctrine: stageDoctrine,
      typeset: stageTypeset ? 1 : 0,
      page: stagePage ? 1 : 0,
    }),
    bands: Object.fromEntries(HORN_IDS.map((id) => [id, bandRead(id, bandView)])),
  });
  // #1462 — a mind request blends a state over the honest face, holds it for its decay, then eases back
  const mind = useMindFaces();
  const lLook = mind.lois?.id ? loisLook(mind.lois.id) : null;
  const dLook = mind.davis?.id ? davisLook(mind.davis.id) : null;
  const lOn = lLook && mind.lois.weight >= 0.5;
  const dOn = dLook && mind.davis.weight >= 0.5;
  // Davis's glyph turns at the tempo of a requested CANONICAL state; an invented one keeps his honest tempo
  const dCode = dOn && DAVIS_STATES[dLook.code] ? dLook.code : davis?.code;
  // the room exists only when BOTH have a state; the footer names it (the matrix's words, verbatim)
  const talk = roomFor(lois.code, davis ? davis.code : null);
  const loisWord = lOn ? lLook.code : lois.code;
  // His glyph moves at a CANONICAL state's tempo; an invented mind word keeps his honest one (as Davis's does).
  const coverMotion = lOn && LOIS_FACES[lLook.code] ? lLook.code : lois.code;
  const davisWord = dOn ? (dLook.name ?? dLook.code) : davis ? (davis.name ?? davis.code) : '—';
  // INTERLOCK (#3023 / #3077): TENDING when TOTEM is on stage, else LAID OUT until his live answers fire.
  const interlockCode = layoutMode === 'totem' ? 'TENDING' : 'LAID OUT';
  const records = useRoomFeed();
  const blocks = tasteBlocks(getTaste(), TASTE_SLOTS);
  const shown = records.slice(-VISIBLE_LINES);

  return (
    <div className="room-codec" role="group" aria-label="The Room">
      <div className="room-directors" role="group" aria-label="Director seats">
        <div className="codec-window codec-lois" data-code={lois.code} data-mind={lLook ? lLook.code : undefined}>
          <div className="codec-face-slot">
            <RoomGlyphStrip seat="cover" stateCode={coverMotion} seed={seed} className="codec-face lois-dither" />
          </div>
          <div className="codec-dressing">
            <span className="codec-name">cover</span>
            <span className="codec-state act">{loisWord}</span>
          </div>
        </div>

        <div
          className="codec-window codec-davis"
          data-code={davis ? davis.code : 'none'}
          data-mind={dLook ? dLook.code : undefined}
        >
          <div className="codec-face-slot">
            <RoomGlyphStrip
              seat="overlap"
              stateCode={dCode ?? 'none'}
              seed={seed}
              className="codec-face davis-dither"
            />
          </div>
          <div className="codec-dressing">
            <span className="codec-name">overlap</span>
            <span className="codec-state act">{davisWord}</span>
          </div>
        </div>

        <div className="codec-window codec-interlock" data-code={interlockCode}>
          <div className="codec-face-slot">
            <RoomGlyphStrip
              seat="interlock"
              stateCode={interlockCode}
              seed={seed}
              className="codec-face interlock-dither"
            />
          </div>
          <div className="codec-dressing">
            <span className="codec-name">interlock</span>
            <span className="codec-state act">{interlockCode}</span>
          </div>
        </div>

        <div className="codec-window codec-seat-open is-vacant" data-code="OPEN">
          <div className="codec-face-slot">
            <RoomGlyphStrip seat="seat-open" stateCode="OPEN" seed={seed} className="codec-face seat-open-dither" />
          </div>
          <div className="codec-dressing">
            <span className="codec-name">seat open</span>
            <span className="codec-state act">OPEN</span>
          </div>
        </div>
      </div>

      <div className="codec-transcript">
        <div className="codec-head">
          <span className="codec-ch">CH kc-voice/1</span>
          <span className="codec-taste" title="TASTE — the taste context, as the head reads it">
            <i>TASTE</i>
            {Array.from({ length: TASTE_SLOTS }, (_, i) => (
              <span key={i} className={`codec-taste-block${i < blocks ? ' on' : ''}`} />
            ))}
          </span>
          <span className="codec-bus" title={`BUS — the bus window: the last ${ROOM_FEED_MAX} records`}>
            BUS {records.length}
          </span>
        </div>
        <div className="codec-lines">
          {shown.map((r) =>
            r.kind === 'persona' && r.persona === 'escher' ? (
              <div className="codec-line room stage-note" key={r.seq}>
                {r.bar != null && <span className="codec-bar">bar {r.bar} </span>}
                <span className="codec-text">{r.text}</span>
              </div>
            ) : r.kind === 'persona' ? (
              <div className="codec-line persona" key={r.seq}>
                {r.bar != null && <span className="codec-bar">bar {r.bar} </span>}
                <span className={`codec-who ${whoClass(r.persona)}`}>{whoLabel(r.persona)}</span>{' '}
                <span className="codec-text">{r.text}</span>
              </div>
            ) : (
              <div className="codec-line room" key={r.seq}>
                {r.text}
              </div>
            ),
          )}
        </div>
      </div>

      <HornStrip horns={horns} />

      <div className="codec-footer" {...(talk ? { 'data-verdict': talk.verdict } : {})}>
        <span className="codec-verdict act">{talk ? talk.verdict : 'THE ROOM'}</span>
        {talk && <span className="codec-verdict-line">{talk.verdictLine}</span>}
      </div>
    </div>
  );
}
