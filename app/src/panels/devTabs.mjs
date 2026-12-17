// devTabs.mjs — the merged DEV panel's tabs (#691).
//
// Dev-only: the three former dev panels (Shader Lab #193, Governor X-ray
// hardening 5/6, Governor tuning #259) re-hosted as tabs of a single DEV
// panel. Each entry is a React.lazy() dynamic import, so each sub-panel
// still loads as its own chunk only when its tab opens — the lazy-chunk
// pattern from PanelRegistry is preserved one level deeper.
//
// Node-safe: lazy() defers the dynamic imports, so the dev panel
// selfcheck can import this module to assert the tab shape without a
// browser. Only reachable through the 'dev' registration, whose gate is
// runtime since #2077 (dev build, or Dev mode on in Settings).
import { lazy } from 'react';

// The pending-tab request: Shell's backtick shortcut (#193) can ask for a
// sub-tab before the DEV panel mounts; DevPanel consumes it on mount.
let pendingTab = null;
export function requestDevTab(id) {
  pendingTab = id;
}
export function consumeDevTabRequest() {
  const id = pendingTab;
  pendingTab = null;
  return id;
}

// The panel request (#2078): the pending-tab mechanism, completed for
// callers outside the Shell. requestDevPanel(tabId) sets the same pending
// tab AND notifies listeners — the Shell selects the DEV panel, and a
// DevPanel already mounted switches to the tab. One channel for "open the
// DEV panel at this tab": the footer backend indicator is its first
// outside caller; the backtick path above is unchanged.
const panelRequestListeners = new Set();
export function requestDevPanel(tabId) {
  pendingTab = tabId;
  for (const f of [...panelRequestListeners]) f(tabId);
}
export function onDevPanelRequest(f) {
  panelRequestListeners.add(f);
  return () => panelRequestListeners.delete(f);
}

// DEV panel chunks — each loaded only when its tab opens.
const GovernorXrayPanel = lazy(() => import('./GovernorXrayPanel.jsx').then((m) => ({ default: m.GovernorXrayPanel })));
const GovernorTunePanel = lazy(() => import('./GovernorTunePanel.jsx').then((m) => ({ default: m.GovernorTunePanel })));
const ShaderLabPanel = lazy(() => import('./ShaderLabPanel.jsx').then((m) => ({ default: m.ShaderLabPanel })));
const BiologyPanel = lazy(() => import('./BiologyPanel.jsx').then((m) => ({ default: m.BiologyPanel })));
const UnitsPanel = lazy(() => import('./UnitsPanel.jsx').then((m) => ({ default: m.UnitsPanel })));
const KernelPanel = lazy(() => import('./KernelPanel.jsx').then((m) => ({ default: m.KernelPanel })));
const MindPanel = lazy(() => import('./MindPanel.jsx').then((m) => ({ default: m.MindPanel })));
const CensusPanel = lazy(() => import('./CensusPanel.jsx').then((m) => ({ default: m.CensusPanel })));
const TasteTreePanel = lazy(() => import('./TasteTreePanel.jsx').then((m) => ({ default: m.TasteTreePanel })));
const ShelfDevPanel = lazy(() => import('./ShelfDevPanel.jsx').then((m) => ({ default: m.ShelfDevPanel })));
const MegaMindPanel = lazy(() => import('./MegaMindPanel.jsx').then((m) => ({ default: m.MegaMindPanel })));
const PersonaTunePanel = lazy(() => import('./PersonaTunePanel.jsx').then((m) => ({ default: m.PersonaTunePanel })));
const PersonaHeadsPanel = lazy(() => import('./PersonaHeadsPanel.jsx').then((m) => ({ default: m.PersonaHeadsPanel })));
const SeasonDevPanel = lazy(() => import('./SeasonDevPanel.jsx').then((m) => ({ default: m.SeasonDevPanel })));

/** Tabs of the merged DEV panel — order per #691: X-Ray / Gov Tune / Shader Lab, then Biology (#793), Units, Kernel (#1233), Mind (#1464), Census (#1507), Taste Trees (XGBoost T3), Shelf (#1590), MegaMind (#1525), Persona Tune (#2382). */
export const DEV_TABS = [
  { id: 'xray', title: 'X-RAY', icon: '◉', component: GovernorXrayPanel },
  { id: 'govtune', title: 'GOV TUNE', icon: '◐', component: GovernorTunePanel },
  { id: 'shaderlab', title: 'SHADER LAB', icon: '◈', component: ShaderLabPanel },
  { id: 'biology', title: 'BIOLOGY', icon: '❋', component: BiologyPanel },
  { id: 'units', title: 'UNITS', icon: '✎', component: UnitsPanel },
  { id: 'kernel', title: 'KERNEL', icon: '▦', component: KernelPanel },
  { id: 'mind', title: 'MIND', icon: '◌', component: MindPanel },
  // #1507: the Look Explorer census readout — E1a/E1b artifacts + run
  // yield by corner, rendered read-only from the artifacts themselves.
  { id: 'census', title: 'CENSUS', icon: '▤', component: CensusPanel },
  // XGBoost T3: "read the model" — the active tree head, printed the
  // way the Studio's inspect prints it (spec §7.5).
  { id: 'taste', title: 'TASTE', icon: '♣', component: TasteTreePanel },
  // #1590: the Keeps fill, backstage — the table in force, every named
  // preferences correction, and the last fill's receipt from the ledger.
  { id: 'shelf', title: 'SHELF', icon: '▥', component: ShelfDevPanel },
  // #1525 MegaMind S1: the local model link — connect to a visitor's own
  // Ollama, run the detection handshake, read the capability registry.
  // Dev panel first (Matt's ruling, 2026-11-10); user Settings is a later move.
  { id: 'megamind', title: 'MEGAMIND', icon: '⌬', component: MegaMindPanel },
  // #2382: the persona tuning table (kc-persona-tuning/1) — every persona
  // number, live-editable for the session; rig, never saved in a project.
  { id: 'personatune', title: 'PERSONA TUNE', icon: '♠', component: PersonaTunePanel },
  // #2397: the persona heads readout — per-head version, labeled turns, held-out vs the 0.3 bar,
  // one-tap rollback, and the launch note as its top line.
  { id: 'heads', title: 'HEADS', icon: '♟', component: PersonaHeadsPanel },
  // teamLab TL7.2 (#2750): the set's phase and leans; the only place the season is shown.
  { id: 'season', title: 'SEASON', icon: '◔', component: SeasonDevPanel },
];

export const devTabById = (id) => DEV_TABS.find((t) => t.id === id) ?? DEV_TABS[0];
