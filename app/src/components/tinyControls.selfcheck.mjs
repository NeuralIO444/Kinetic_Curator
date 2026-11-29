// node src/components/tinyControls.selfcheck.mjs
//
// #2504 — tiny and unlabelled controls: three filed findings from the
// 2026-11-24 stress session.
//   B9  The bottom bar's Dish-life and Ferrofluid dials read as ~20px
//       white squares on dark (the standard 14×18 thumb on a 3px,
//       near-invisible rail, 72px of travel for a 0–100 range) — hard
//       to target and drag precisely, unlike the large panel sliders.
//       The dial seat gets a longer track, a visible rail, and a bigger
//       grab square; the panel RangeRow standard is untouched.
//   B15 The BUILD exact-editor gesture lived only in the readout's
//       tooltip; the row's one visible square (the lock pip) read as
//       the editor button. The readouts now wear a visible ✎ cue and
//       the pip is a 32px target at the readout's own height.
//   B22 Hit-pill duplicate/delete were 32px icon-only squares, and
//       delete removed the hit immediately with no confirmation while
//       the keep stayed. The actions are 40px targets, and delete
//       confirms first — naming the hit, stating the keep stays (the
//       tray's own CLEAR contract, hitsCopy.mjs).
// #2564 (follow-up) — with DISH LIFE and FERROFLUID both on, the widened
//       seats overflowed the master bar and FERROFLUID's COUPLE dial and
//       MAGNETS button clipped out (the bar's left cluster clipped at
//       overflow: hidden). The fit is solved by wrapping, never by
//       shrinking the seats back: the bar and the cluster wrap, the bar
//       grows past its 38px floor, and the app grid's master row is auto.
//       The browser-side both-on measurement lives in
//       styles/truncationOverflow.selfcheck.mjs (B section).
// These pins are source-shape + the pure copy helper's behaviour, in
// the house style of feedbackVisibility: they fail on the pre-#2504
// tree for exactly the filed reasons.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { confirmRemoveHitMessage } from './hitsCopy.mjs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const flat = (css) => css.replace(/\s+/g, ' ');
let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const layoutCss = flat(read('../styles/layout.css'));
const controlsCss = flat(read('../styles/controls.css'));
const panelsCss = flat(read('../styles/panels.css'));
const uxCss = flat(read('../styles/ux-polish.css'));
const dishLifeChip = read('./DishLifeChip.jsx');
const ferroChip = read('./FerroFluidChip.jsx');
const modeRow = read('../panels/build/te/ModeRow.jsx');
const valueButton = read('../panels/build/te/ValueButton.jsx');
const tray = read('./FavoritesTray.jsx');

// ── B9: the footer dials are sliders you can see and grab ───────────────
ok('B9: the dial seat is 104px wide, not 72px', () => {
  assert.match(
    layoutCss,
    /\.dish-life \.dish-life-dial \{[^}]*flex: 0 0 104px;[^}]*width: 104px;/,
    'the dial track is long enough to drag precisely',
  );
});
ok('B9: the dial rail is 5px and visible, the grab square is 20×26 (both engines)', () => {
  assert.match(
    layoutCss,
    /\.dish-life \.dish-life-dial::-webkit-slider-runnable-track \{[^}]*height: 5px;/,
    'webkit rail',
  );
  assert.match(layoutCss, /\.dish-life \.dish-life-dial::-moz-range-track \{[^}]*height: 5px;/, 'moz rail');
  assert.match(
    layoutCss,
    /\.dish-life \.dish-life-dial::-webkit-slider-thumb \{[^}]*width: 20px;[^}]*height: 26px;/,
    'webkit thumb',
  );
  assert.match(
    layoutCss,
    /\.dish-life \.dish-life-dial::-moz-range-thumb \{[^}]*width: 20px;[^}]*height: 26px;/,
    'moz thumb',
  );
});
ok('B9: both chips still seat three dials each, and the panel slider standard is untouched', () => {
  assert.equal(dishLifeChip.split('className="dish-life-dial"').length - 1, 3, 'DishLifeChip seats three dials');
  assert.equal(ferroChip.split('className="dish-life-dial"').length - 1, 3, 'FerroFluidChip seats three dials');
  assert.match(
    controlsCss,
    /\.single-slider::-webkit-slider-thumb \{[^}]*width: 14px;[^}]*height: 18px;/,
    'the RangeRow thumb standard (14×18) stands — the enlargement is the footer seat’s, not a second slider',
  );
});

// ── #2564: both dish groups fit whole — wrap, never clip, never shrink ──
ok('#2564: the master bar and its left cluster wrap; the bar grows past a 38px floor', () => {
  assert.match(
    layoutCss,
    /\.master-bar \{[^}]*flex-wrap: wrap;[^}]*min-height: 38px;/,
    'the bar wraps at a 38px floor',
  );
  assert.match(
    layoutCss,
    /\.master-left \{[^}]*overflow: visible;[^}]*flex-wrap: wrap;/,
    'the cluster wraps instead of clipping at overflow: hidden',
  );
  assert.match(
    layoutCss,
    /grid-template-rows: 38px 26px 1fr auto auto 20px;/,
    'the app grid gives the master row auto height so the grown bar has a row to live in',
  );
});
ok('#2564: the dish groups stay flex-none wholes, so wrapping moves a group entire', () => {
  assert.match(layoutCss, /\.dish-life \{[^}]*flex: none; \}/, 'a dish group never shrinks or splits');
  assert.match(layoutCss, /\.ferro \.ferro-arm \{[^}]*flex: none;/, 'MAGNETS never shrinks');
});

// ── B15: the exact-editor gesture is visible on the row ─────────────────
ok('B15: every BUILD readout wears the edit cue (ModeRow both seats, ValueButton)', () => {
  assert.equal(modeRow.split('className="te-edit-cue"').length - 1, 2, 'ModeRow: shelf readout + block readout');
  assert.equal(valueButton.split('className="te-edit-cue"').length - 1, 1, 'ValueButton readout');
  assert.match(
    modeRow,
    /className="te-edit-cue" aria-hidden="true"/,
    'the cue is decorative; the button keeps its aria-label',
  );
});
ok('B15: the cue is styled dim (never the value’s amber) and the lock pip is a 32px target', () => {
  assert.match(panelsCss, /\.te-edit-cue \{[^}]*color: var\(--dim\);/, 'the cue reads as an affordance, not a value');
  assert.match(panelsCss, /\.te-lock \{[^}]*width: 32px;[^}]*min-height: 30px;/, 'the pip meets the readout’s height');
});

// ── B22: hit actions are real targets, and delete answers first ─────────
ok('B22: the remove confirm names the hit and states the keep stays', () => {
  assert.equal(confirmRemoveHitMessage('GORSE'), 'Remove GORSE from the setlist? The keep stays.');
  assert.equal(confirmRemoveHitMessage(''), 'Remove this hit from the setlist? The keep stays.');
  assert.equal(confirmRemoveHitMessage(null), 'Remove this hit from the setlist? The keep stays.');
  assert.equal(confirmRemoveHitMessage('  '), 'Remove this hit from the setlist? The keep stays.');
});
ok('B22: the tray confirms before it emits the remove', () => {
  assert.match(
    tray,
    /window\.confirm\(confirmRemoveHitMessage\(nm\.short\)\)/,
    'the delete press asks, with the hit’s name',
  );
  // Ordered within the delete button itself (not the import line): the
  // confirm call sits between the button's seat and the remove emit.
  const delSeat = tray.indexOf('hit-pill-act del');
  assert.ok(delSeat > -1, 'the delete button is seated in the tray');
  const confirmAt = tray.indexOf('confirmRemoveHitMessage', delSeat);
  const emitAt = tray.indexOf('DAVIS_FAVORITE_REMOVE', delSeat);
  assert.ok(confirmAt > delSeat && emitAt > confirmAt, 'inside the delete handler, the confirm stands before the emit');
});
ok('B22: the pill actions are 40px targets', () => {
  assert.match(uxCss, /\.hit-pill-act \{[^}]*width: 40px;[^}]*height: 40px;/, 'duplicate and delete both grow');
});

console.log(`tinyControls.selfcheck: OK (${n} groups)`);
