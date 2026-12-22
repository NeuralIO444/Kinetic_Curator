// CanvasPanel (P01) — live WebGL canvas (#224, PERFORM leg).
//
// One instrument: the visible canvas renders through the same WebGL2
// pipeline as the exported stills (gl/liveLoop.mjs). Layer resolution
// reuses the app's real placement + swarm logic (gl/liveResolve.mjs); the
// viewport zoom/pan and breath transforms are baked into the scene contract
// so what plays is what renders.
import { useState, useEffect, useRef } from 'react';
import { useApp } from '../state/AppContext.jsx';
import { useStore } from '../state/store.js';
import { PanelHeader } from '../components/PanelHeader.jsx';
import { SkeletonOverlay } from './SkeletonOverlay.jsx'; // Phase 2 S1: ?debug=skeleton only
import { isSkeletonDebug } from './skeletonDebug.js';
import { useCanvasViewport, CANVAS_W, CANVAS_H } from '../hooks/useCanvasViewport.js';
import { on, emit, Events } from '../composition/eventBus.js';
import { overlayScene } from '../gl/playback.mjs';
import { createLiveLoop } from '../gl/liveLoop.mjs';
import { startupTimer, watchFirstPicture } from '../dev/startupTimer.mjs'; // #2941
import { getPreset } from '../data/presets.js';
import { peekHandSample } from '../engine/handBus.mjs'; // #2153
import { runRenderStill } from '../hooks/renderStill.mjs'; // #2674

// #2153 — the fingertip ring: a DOM marker over the stage while the hand
// input is live and a hand is in the room, so the performer can see their
// own hand the way they see a cursor. It reads the hand bus on its own
// rAF (a peek — the loop keeps the consuming read) and does the canvas's
// object-fit: contain letterbox math plus the viewport transform, the
// same transform the loop applies to the scene. Pen down fills the ring.
// Freshness is judged here, with this component's own clock: every
// publish builds a fresh sample object, so a sample whose identity has
// not changed for a beat is a hand the tracker stopped reporting — the
// ring goes dark rather than freezing on a stale fingertip.
const HAND_RING_FRESH_MS = 300;
function HandRing({ wrapRef, zoom, pan, canvasW, canvasH }) {
  const ringRef = useRef(null);
  const handEnabled = useStore((s) => s.handEnabled);
  useEffect(() => {
    if (!handEnabled) return undefined;
    let raf = 0;
    let lastSample = null;
    let lastChangeAt = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const el = ringRef.current;
      const wrap = wrapRef.current;
      if (!el || !wrap) return;
      const s = peekHandSample();
      if (s !== lastSample) {
        lastSample = s;
        lastChangeAt = performance.now();
      }
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (!s || !s.present || performance.now() - lastChangeAt > HAND_RING_FRESH_MS || !(w > 0) || !(h > 0)) {
        el.style.display = 'none';
        return;
      }
      const cx = canvasW / 2;
      const cy = canvasH / 2;
      const vx = pan.x + cx + (s.nx * canvasW - cx) * zoom;
      const vy = pan.y + cy + (s.ny * canvasH - cy) * zoom;
      const scale = Math.min(w / canvasW, h / canvasH);
      el.style.display = 'block';
      el.style.left = `${(w - canvasW * scale) / 2 + vx * scale}px`;
      el.style.top = `${(h - canvasH * scale) / 2 + vy * scale}px`;
      el.classList.toggle('pen-down', !!s.penDown);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [handEnabled, wrapRef, zoom, pan, canvasW, canvasH]);
  if (!handEnabled) return null;
  return <div ref={ringRef} className="hand-ring" style={{ display: 'none' }} aria-hidden="true" />;
}

export function CanvasPanel() {
  const { palette: activePalette, canvasRef, glCanvasRef, glLoopRef } = useApp();
  const layoutParams = useStore((s) => s.layoutParams);
  const layers = useStore((s) => s.layers);
  const evolveMode = useStore((s) => s.evolveMode);
  const nodeCount = useStore((s) => s.nodeCount);
  const canvasBg = useStore((s) => s.canvasBg);
  const canvasW = useStore((s) => s.canvasW) || CANVAS_W;
  const canvasH = useStore((s) => s.canvasH) || CANVAS_H;
  const stageBlackout = useStore((s) => s.stageBlackout);
  // #2674 — the header camera button fires the panel's render-still action
  // at the current export settings, so it reads the same store fields the
  // Pipeline panel reads and watches the same shared in-flight flag.
  const seed = useStore((s) => s.seed);
  const exportResolution = useStore((s) => s.exportResolution);
  const rendering = useStore((s) => s.isRendering);
  const accumOn = !!layoutParams.accumulation;
  // #268: the pill must read the EFFECTIVE state — the loop computes
  // accumulation as setting AND not-shed (liveLoop buildFrame). Under LOAD
  // SHED the setting stays on while the buffer is actually off.
  const perfTier1 = useStore((s) => s.perfTier1);
  const accumEffective = accumOn && !perfTier1;

  const viewport = useCanvasViewport(canvasW, canvasH);
  // Fresh-per-frame view of the viewport for the loop (the loop reads these
  // per render tick, so they live in a ref rather than a re-subscription).
  const viewRef = useRef({ zoom: 1, pan: { x: 0, y: 0 }, attractor: null });
  useEffect(() => {
    viewRef.current.zoom = viewport.zoom;
    viewRef.current.pan = viewport.pan;
    viewRef.current.attractor = viewport.attractorRef;
    viewRef.current.press = viewport.pressRef; // TL3.3 (#2741): the pointer's press point, read per frame by the loop
    if (glLoopRef.current?.isWorker) {
      glLoopRef.current.updateView({
        zoom: viewport.zoom,
        pan: viewport.pan,
        attractor: viewport.attractorRef?.current || null,
      });
    }
  });

  // State sync to background worker when worker mode is active
  useEffect(() => {
    const loop = glLoopRef.current;
    if (!loop?.isWorker) return;
    const unsub = useStore.subscribe((state) => {
      loop.updateState(state);
    });
    return unsub;
  }, [glLoopRef]);

  const [glError, setGlError] = useState(null);

  // #2674 — a failed header render surfaces here for a beat, mirroring the
  // panel's failure line (#570: fail loudly, never silently).
  const [renderError, setRenderError] = useState(null);
  const renderErrTimer = useRef(null);
  const runHeaderRender = () =>
    runRenderStill({
      glLoopRef,
      palette: activePalette,
      seed,
      layoutParams,
      exportResolution,
      accumOn,
      isRendering: rendering,
      onError: (message) => {
        setRenderError(message);
        if (renderErrTimer.current) clearTimeout(renderErrTimer.current);
        renderErrTimer.current = setTimeout(() => setRenderError(null), 6000);
      },
    });

  // Create the loop once, in-thread (the opt-in OffscreenCanvas worker path was retired, 2026-10-13).
  useEffect(() => {
    const canvas = glCanvasRef.current;
    const wrap = canvasRef.current;
    if (!canvas) return;

    let loop;
    startupTimer.mark('stage');
    try {
      loop = createLiveLoop(canvas, {
        getState: () => overlayScene(useStore.getState()), // #1461: a take being played lays its scene over the view
        viewRef,
        wrapEl: wrap,
        wantSkeletons: isSkeletonDebug(), // Phase 2 S1 — bones are built only when the skeleton overlay is mounted to read them
      });
    } catch (e) {
      // One-shot init failure (e.g. no WebGL2) — show the message once.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setGlError(e.message || String(e));
      return;
    }
    loop.setBgMode(canvasBg);
    glLoopRef.current = loop;
    startupTimer.mark('stageReady');
    loop.start();
    const stopWatching = watchFirstPicture(() => useStore.getState().nodeCount);

    return () => {
      stopWatching();
      loop.dispose();
      if (glLoopRef.current === loop) glLoopRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // #310: BG cycle moved to PIPELINE; the state lives in the store and this
  // effect keeps the live loop in sync.
  useEffect(() => {
    if (glLoopRef.current) glLoopRef.current.setBgMode(canvasBg);
  }, [canvasBg, glLoopRef]);

  // Phase A gestures (Davis panel PERFORM): FREEZE / CLEAR / SWELL act on
  // the live GL loop's ACCUM session. #268: SWELL was emitted but nothing
  // listened — it now breathes the trail length out and back over ~2s.
  useEffect(
    () =>
      on(Events.ACCUM_GESTURE, (p) => {
        if (!p || typeof p !== 'object') return;
        const loop = glLoopRef.current;
        if (!loop) return;
        if (p.action === 'clear') loop.clearAccum();
        else if (p.action === 'freeze') loop.setAccumFrozen(p.value);
        else if (p.action === 'swell') loop.swellAccum();
      }),
    [glLoopRef],
  );

  const preset = getPreset(layoutParams.composition);
  let bgStyle = { background: activePalette.bg };
  if (canvasBg === 'white') bgStyle.background = '#ffffff';
  else if (canvasBg === 'transparent') bgStyle.background = 'transparent';

  return (
    <div className={`panel panel-canvas ${evolveMode ? 'evolve-active' : ''}`}>
      <PanelHeader
        tag="P01"
        title="CANVAS"
        subtitle={`${layoutParams.mode} · GL LIVE · ${layers.length} layer${layers.length > 1 ? 's' : ''}`}
      >
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {/* #310: BG cycle moved to PIPELINE. CLEAR ACCUM removed — GHOST
              STATION's gesture row is canonical. */}
          {/* BG cycle lives beside RESET VIEW (canvas belongs with canvas). */}
          <button className="chip-btn act" onClick={viewport.resetView} title="Reset View">
            reset view
          </button>
          <button className="chip-btn" onClick={() => emit(Events.CANVAS_BG_CYCLE)} title="Toggle canvas background">
            BG: {canvasBg.toUpperCase()}
          </button>
          {/* #2674 — render a still from the stage chrome: the SAME action
              as Pipeline ▸ RENDER STILL (hooks/renderStill.mjs), at the
              current export settings. Disabled while any render is in
              flight, exactly like the panel button. */}
          <button
            className="chip-btn"
            onClick={runHeaderRender}
            disabled={rendering}
            title="Render a still — same action as Pipeline ▸ RENDER STILL, at the current export settings"
            aria-label="Render still"
            style={{ display: 'inline-flex', alignItems: 'center', opacity: rendering ? 0.45 : 1 }}
          >
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
          </button>
          {renderError && (
            <span className="meter-pill" title={renderError} style={{ color: 'var(--kc-warn)' }}>
              render failed
            </span>
          )}
          <span className="meter-pill" title="Authored canvas. The element is this size.">
            {canvasW}×{canvasH}
          </span>
          {accumEffective && (
            <span
              className="meter-pill lbl"
              title="GPU accumulation buffer is live — trails and glow render in the canvas."
              style={{ color: 'var(--accent)' }}
            >
              accum
            </span>
          )}
          {accumOn && !accumEffective && (
            <span
              className="meter-pill lbl"
              title="Accumulation is switched on, but the governor has shed it to protect frame rate — it returns automatically on recovery."
              style={{ color: '#ffb454' }}
            >
              accum held
            </span>
          )}
          <span className="meter-pill" title="Instances drawn this frame">
            {nodeCount} NODES
          </span>
        </div>
      </PanelHeader>
      <div
        className={`canvas-wrap ${canvasBg === 'transparent' ? 'checkerboard' : ''}`}
        ref={canvasRef}
        style={{ position: 'relative' }}
      >
        <div className="canvas-bg" style={bgStyle} />
        <div className="canvas-rulers" />
        {glError ? (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 3,
              padding: 24,
              textAlign: 'center',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>LIVE CANVAS UNAVAILABLE</div>
              <div style={{ opacity: 0.7, fontSize: 12 }}>{glError}</div>
            </div>
          </div>
        ) : (
          <canvas
            ref={glCanvasRef}
            className="canvas-gl"
            width={canvasW}
            height={canvasH}
            style={{ zIndex: 1 }}
            onWheel={viewport.onWheel}
            onPointerDown={viewport.onPointerDown}
            onPointerMove={viewport.onPointerMoveCombined}
            onPointerUp={viewport.onPointerUpCombined}
            onPointerCancel={viewport.onPointerUpCombined}
            onPointerLeave={viewport.clearAttractor}
          />
        )}
        {isSkeletonDebug() && (
          <SkeletonOverlay zoom={viewport.zoom} pan={viewport.pan} canvasW={canvasW} canvasH={canvasH} />
        )}
        {stageBlackout && (
          <div style={{ position: 'absolute', inset: 0, background: '#000', zIndex: 4 }} aria-label="Stage blackout" />
        )}
        <HandRing wrapRef={canvasRef} zoom={viewport.zoom} pan={viewport.pan} canvasW={canvasW} canvasH={canvasH} />
        <span className="canvas-corner tl">0,0</span>
        <span className="canvas-corner tr">
          {layoutParams.mode}
          {accumEffective ? ' · ACCUM' : accumOn ? ' · ACCUM HELD' : ''}
        </span>
        <span className="canvas-corner bl">{preset.name}</span>
        <span className="canvas-corner br">
          {CANVAS_W}×{CANVAS_H}
        </span>
      </div>
    </div>
  );
}
