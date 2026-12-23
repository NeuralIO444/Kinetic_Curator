// devMode — the Dev mode preference (#2077, Matt's ruling 2026-11-10).
//
// One boolean, per machine, OFF by default, persisted in localStorage with
// the app's other small preferences (the tasteGate pattern) — the Settings
// surface's standing rule is "no second prefs store", so this is a key in
// the same store, not a new system, and it is never part of a saved project.
//
// What it gates: the merged DEV panel's registration. PanelRegistry reads
// devModeOn() to decide whether a RELEASE build shows the panel (dev builds
// always do). Listeners let the Shell re-render the tab strip the moment the
// Settings toggle flips — no reload. When storage refuses the write, the
// value still holds for the session and noteSessionOnly() says so (#1641),
// exactly like the experimental taste switch.
import { noteSessionOnly } from '../state/sessionOnly.mjs';

export const DEV_MODE_KEY = 'kc:dev-mode:v1';

function read() {
  try {
    return localStorage.getItem(DEV_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

let on = read();
const listeners = new Set();

export function devModeOn() {
  return on;
}

export function setDevMode(value) {
  on = !!value;
  try {
    if (on) localStorage.setItem(DEV_MODE_KEY, '1');
    else localStorage.removeItem(DEV_MODE_KEY);
  } catch {
    // #1641: the switch still holds for this session — and says it will revert at reload.
    noteSessionOnly();
  }
  for (const f of [...listeners]) f();
  return on;
}

/**
 * What the page address asks of Dev mode. `?dev=1` turns it on, `?dev=0` (or `off`) turns it off, and `?dev=<tab>` turns it on and opens the
 * DEV panel at that tab (`startup` is X-RAY, where the launch times are). Null when the address says nothing. A tablet has no
 * keyboard, and its footer, where the Settings button sits, can be off screen.
 */
export function devLink(search = globalThis.location?.search ?? '') {
  const ask = new URLSearchParams(search).get('dev');
  if (!ask) return null;
  if (['0', 'off', 'false'].includes(ask)) return { on: false, tab: null };
  return { on: true, tab: ask === '1' ? null : ask === 'startup' ? 'xray' : ask };
}

const asked = devLink();
if (asked) setDevMode(asked.on); // before the first render, so the tab strip opens with the DEV tab in it

/** Subscribe to Dev mode flips (the Shell's tab strip re-renders on change). */
export function onDevModeChange(f) {
  listeners.add(f);
  return () => listeners.delete(f);
}
