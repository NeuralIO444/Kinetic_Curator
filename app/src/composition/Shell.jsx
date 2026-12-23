import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { panelsByZone } from './PanelRegistry.js';
import { devLink, devModeOn, onDevModeChange } from './devMode.mjs';
import { onDevPanelRequest, requestDevPanel } from '../panels/devTabs.mjs';
import { STOP_LOOKING_MS, startupTimer } from '../dev/startupTimer.mjs';
import { ErrorBoundary } from '../components/ErrorBoundary.jsx';
import { DrawerOverlay } from '../components/DrawerOverlay.jsx';
import { useStore } from '../state/store.js';
import { shouldExportOnKey, exportSavedMessage } from '../panels/pipeline/pipelineNotices.mjs';
import { buildExportBundle, downloadJsonFile, exportEnvelopeFilename } from '../panels/pipeline/bundleFile.js';

const TAB_STORAGE_KEY = 'kc:active-panel-tab';
const LINK_LOOK_MS = 250;

/**
 * Composition root — zero business logic.
 * Renders registry entries by zone.
 * The secondary zone is a tab strip: one panel visible at a time, and the
 * tab is the only show/hide control in the app.
 */
export function Shell({ dispatchPipe, containerRef, gridTemplate, dividerProps }) {
  // #2077: the DEV tab's presence is a runtime decision (dev build, or Dev
  // mode on in Settings) — subscribing re-renders the strip the moment the
  // toggle flips, no reload. The value itself is read via panelsByZone.
  useSyncExternalStore(onDevModeChange, devModeOn);
  const primary = panelsByZone('primary');
  const secondary = panelsByZone('secondary');
  // #248 Phase 1 mechanism, kept generic: drawer-zone panels open as an
  // overlay from whichever tab is active, closing back to it, one at a
  // time. No panel claims the zone since #467 moved ASSETS back into the
  // strip — this block renders nothing until one does.
  const drawers = panelsByZone('drawer');
  const [openDrawerId, setOpenDrawerId] = useState(null);
  const openDrawer = drawers.find((p) => p.id === openDrawerId) ?? null;

  const [activeTab, setActiveTab] = useState(() => {
    try {
      const saved = localStorage.getItem(TAB_STORAGE_KEY);
      if (saved && secondary.some((p) => p.id === saved)) return saved;
    } catch {
      /* ignore */
    }
    // #962 (UX-2): the strip order changed (Assets first) but the landing
    // tab stays BUILD — no behavior change, and e2e startup-chaos expects
    // the BUILD panel mounted at boot.
    return secondary.some((p) => p.id === 'build') ? 'build' : (secondary[0]?.id ?? 'build');
  });

  useEffect(() => {
    try {
      localStorage.setItem(TAB_STORAGE_KEY, activeTab);
    } catch {
      /* ignore */
    }
  }, [activeTab]);

  const tabRefs = useRef({});
  const selectTab = useCallback((id) => setActiveTab(id), []);

  // #2078: an outside caller (the footer backend indicator) can ask for the
  // DEV panel at a tab, through the devTabs request channel. The Shell
  // still owns the selection, and honours the request only when the panel
  // is in the strip — the #2077 runtime gate decides that, never the
  // requester. The requested sub-tab rides the pending-tab slot, which
  // DevPanel consumes on mount (or switches to, if already mounted).
  useEffect(
    () =>
      onDevPanelRequest(() => {
        if (panelsByZone('secondary').some((p) => p.id === 'dev')) setActiveTab('dev');
      }),
    [],
  );

  // `?dev=<tab>` opens the DEV panel there once the first picture is up: opening it sooner would add its own download to the launch
  // it reports on. No picture within a minute: leave the player on the tab they are using.
  useEffect(() => {
    const tab = devLink()?.tab;
    if (!tab) return undefined;
    let looks = STOP_LOOKING_MS / LINK_LOOK_MS;
    let timer = 0;
    const look = () => {
      if (startupTimer.report()) requestDevPanel(tab);
      else if (--looks > 0) timer = setTimeout(look, LINK_LOOK_MS);
    };
    look();
    return () => clearTimeout(timer);
  }, []);

  // #2077: activeTab can name a panel that just left the strip (Dev mode
  // switched off while the DEV tab is open). The shown panel is derived,
  // not stored: fall back to the first tab until the user picks another —
  // and if the panel returns (Dev mode back on), the stored tab is valid
  // again and re-selects itself.
  const activePanel = secondary.find((p) => p.id === activeTab) ?? secondary[0];

  // Arrow / Home / End navigation — expected of any role="tablist".
  const onTabKeyDown = useCallback(
    (e) => {
      const ids = secondary.map((p) => p.id);
      const i = ids.indexOf(activePanel?.id);
      let next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = ids[(i + 1) % ids.length];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = ids[(i - 1 + ids.length) % ids.length];
      else if (e.key === 'Home') next = ids[0];
      else if (e.key === 'End') next = ids[ids.length - 1];
      if (!next) return;
      e.preventDefault();
      setActiveTab(next);
      tabRefs.current[next]?.focus();
    },
    [secondary, activePanel],
  );

  // Dev-only (#193 → #691): backtick opens the merged DEV panel on the Shader Lab tab.
  useEffect(() => {
    if (!import.meta.env.DEV) return undefined;
    const onKey = async (e) => {
      if (e.key !== '`' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target;
      const tag = t?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || t?.isContentEditable) return;
      if (!secondary.some((p) => p.id === 'dev')) return;
      e.preventDefault();
      // DEV-gated dynamic import, same lazy pattern as the registry's
      // chunks — the tab module loads only when a DEV tab is requested.
      const { requestDevTab } = await import('../panels/devTabs.mjs');
      requestDevTab('shaderlab');
      setActiveTab('dev');
    };
    const onUnits = async (e) => {
      if (e.key !== 'u' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
      if (!secondary.some((p) => p.id === 'dev')) return;
      e.preventDefault();
      const { requestDevTab } = await import('../panels/devTabs.mjs');
      requestDevTab('units');
      setActiveTab('dev');
    };
    // GARDEN GD7 (#2843, G28): "." is the room's "still" — the garden stands down for the next phrase. DEV only, no UI
    // (G26); the ask rides the resolver input, so a take records it.
    const onStill = async (e) => {
      if (e.key !== '.' || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.target?.isContentEditable) return;
      e.preventDefault();
      const { requestGardenStill } = await import('../engine/gardenStill.mjs');
      requestGardenStill();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keydown', onUnits);
    window.addEventListener('keydown', onStill);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onUnits);
      window.removeEventListener('keydown', onStill);
    };
  }, [secondary]);

  useEffect(() => {
    const onExport = (ev) => {
      if (!shouldExportOnKey(ev)) return;
      ev.preventDefault();
      // #1216 — X exports the one file, same as ↓ EXPORT.
      const s = useStore.getState();
      const bundle = buildExportBundle(s);
      const filename = exportEnvelopeFilename();
      downloadJsonFile(bundle, filename);
      s.setStatus?.(exportSavedMessage(filename));
    };
    window.addEventListener('keydown', onExport);
    return () => window.removeEventListener('keydown', onExport);
  }, []);

  return (
    <div className="grid" ref={containerRef} style={{ gridTemplateColumns: gridTemplate }}>
      <div className="col col-canvas">
        {primary.map((p) => {
          const Comp = p.component;
          return (
            <ErrorBoundary key={p.id} label={`panel:${p.id}`}>
              <Comp dispatch={dispatchPipe} />
            </ErrorBoundary>
          );
        })}
      </div>
      <div className="col-divider" {...dividerProps(0)} />
      <div className="col col-panels">
        <div className="panel-tabs" role="tablist" aria-label="Control panels" onKeyDown={onTabKeyDown}>
          {secondary.map((p) => {
            const selected = p.id === activePanel?.id;
            return (
              <button
                key={p.id}
                ref={(el) => {
                  tabRefs.current[p.id] = el;
                }}
                type="button"
                role="tab"
                id={`kc-tab-${p.id}`}
                aria-controls={`kc-tabpanel-${p.id}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                className={`panel-tab ${selected ? 'active' : ''}`}
                onClick={() => selectTab(p.id)}
                title={p.title}
              >
                <span className="panel-tab-icon" aria-hidden="true">
                  {p.icon}
                </span>
                <span className="panel-tab-label">{p.title}</span>
              </button>
            );
          })}
        </div>
        {drawers.length > 0 && (
          <div className="panel-drawer-triggers">
            {drawers.map((p) => (
              <button
                key={p.id}
                type="button"
                className="panel-drawer-trigger"
                onClick={() => setOpenDrawerId(p.id)}
                title={`Open ${p.title}`}
              >
                <span className="panel-tab-icon" aria-hidden="true">
                  {p.icon}
                </span>
                <span className="panel-tab-label">{p.title}</span>
              </button>
            ))}
          </div>
        )}
        {activePanel && (
          <div
            className="panel-tab-content"
            role="tabpanel"
            id={`kc-tabpanel-${activePanel.id}`}
            aria-labelledby={`kc-tab-${activePanel.id}`}
            tabIndex={0}
          >
            {(() => {
              const Comp = activePanel.component;
              return (
                <ErrorBoundary key={activePanel.id} label={`panel:${activePanel.id}`}>
                  <Suspense fallback={<div style={{ padding: 12, opacity: 0.6 }}>loading panel…</div>}>
                    <Comp dispatch={dispatchPipe} />
                  </Suspense>
                </ErrorBoundary>
              );
            })()}
          </div>
        )}
      </div>
      {openDrawer && (
        <ErrorBoundary label={`panel:${openDrawer.id}`}>
          <Suspense fallback={null}>
            <DrawerOverlay Comp={openDrawer.component} onClose={() => setOpenDrawerId(null)} />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}
