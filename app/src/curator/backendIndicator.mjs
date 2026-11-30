// backendIndicator.mjs — #2078: the footer backend indicator, as pure derivation.
//
// The indicator is a rendering of the mind's own published status — the
// `mind:status` payload startMind stamps from the backend chain's info()
// (the same selection logic that actually picks who answers; there is no
// second flag anywhere in this surface). This module turns one status
// payload into the footer's letter + hover text, and decides where a
// click lands. It holds no state and reads nothing.
//
// Glyphs and tooltips are Matt's rulings (2026-11-10, on the issue):
// simple letters, not emoji — O (Ollama answering) · A (Apple Intelligence
// answering) · R (rules) — in the footer's existing micro type, TE per
// KC-1 DS (a discrete signal: a glyph and a label, not a shimmer). The
// tooltip always names the state, the detail, and what the click does;
// when the DEV panel is unavailable (release build, Dev mode off) the
// click routes to the Settings Dev mode toggle instead, and the tooltip
// names that destination. A missing model or tier segment is omitted,
// never rendered as a placeholder — the tooltip claims only what the
// status actually carries.
//
// #2506: the R is also the Rules entry, and the rules stay reachable while
// a model answers — so the footer carries a permanent Rules button (its
// title naming the actual link state) beside the backend letter, instead
// of one letter morphing into the other and taking Rules with it.

/** The backend the indicator names for a status payload: anything that is not a model backend is the rules. */
export function indicatorBackend(status) {
  const b = status && typeof status.backend === 'string' ? status.backend : null;
  return b === 'ollama' || b === 'apple' ? b : 'rules';
}

const GLYPHS = { ollama: 'O', apple: 'A', rules: 'R' };

/** The backend detail the tooltips name: who is answering, with the model/tier segments the status carries. */
function detailFor(status, backend) {
  if (backend === 'ollama') {
    const parts = ['Ollama'];
    if (status && typeof status.model === 'string' && status.model) parts.push(status.model);
    if (status && typeof status.tier === 'string' && status.tier) parts.push(`tier ${status.tier}`);
    return parts.join(' · ');
  }
  if (backend === 'apple') return 'Apple Intelligence';
  return 'Rules — no model linked';
}

const destinationFor = (panelAvailable) => (panelAvailable ? 'the MEGAMIND tab' : 'the Settings Dev mode toggle');

/**
 * @param status         the last mind:status payload ({ available, backend, model?, tier? }) or null
 * @param panelAvailable whether the DEV panel is reachable right now (the #2077 runtime gate)
 * @returns {{ backend: 'ollama'|'apple'|'rules', glyph: 'O'|'A'|'R', title: string }}
 */
export function indicatorFor(status, panelAvailable) {
  const backend = indicatorBackend(status);
  return {
    backend,
    glyph: GLYPHS[backend],
    title: `${detailFor(status, backend)} — click to open ${destinationFor(panelAvailable)}`,
  };
}

/**
 * #2506 — the Rules entry itself. The rules are the standing fallback under every
 * backend, so the R button never leaves the footer: while a model answers it sits
 * beside the backend letter instead of being replaced by it. Its title names the
 * rules AND the actual connection state — who is linked, in the backend detail's
 * own words — so the description can never read "no model linked" over a live link.
 *
 * @param status         the last mind:status payload ({ available, backend, model?, tier? }) or null
 * @param panelAvailable whether the DEV panel is reachable right now (the #2077 runtime gate)
 * @returns {{ backend: 'rules', glyph: 'R', title: string }}
 */
export function rulesIndicatorFor(status, panelAvailable) {
  const backend = indicatorBackend(status);
  const destination = destinationFor(panelAvailable);
  if (backend === 'rules') {
    return { backend: 'rules', glyph: 'R', title: `Rules — no model linked — click to open ${destination}` };
  }
  return {
    backend: 'rules',
    glyph: 'R',
    title: `Rules — ${detailFor(status, backend)} linked — click to open ${destination}`,
  };
}

/**
 * #2506 — the footer's backend cluster as an ordered button list: the Rules
 * button first, always; the answering backend's letter beside it while a model
 * is linked. On the rules alone the single R is both — the boot footer is
 * unchanged, and connecting adds the O / A without taking the R away.
 *
 * @returns {Array<{ kind: 'rules'|'backend', backend: string, glyph: string, title: string }>}
 */
export function footerIndicatorsFor(status, panelAvailable) {
  const backend = indicatorBackend(status);
  const rules = { kind: 'rules', ...rulesIndicatorFor(status, panelAvailable) };
  if (backend === 'rules') return [rules];
  return [rules, { kind: 'backend', ...indicatorFor(status, panelAvailable) }];
}

/** Where a click lands: the MEGAMIND tab when the panel is reachable, else the Settings Dev mode toggle. Never nowhere. */
export function backendRoute(panelAvailable) {
  return panelAvailable ? 'megamind' : 'settings';
}
