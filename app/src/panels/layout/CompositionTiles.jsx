// Composition tiles — the 15 tile layout modes as a TE button matrix (#1202).
// Arrangement only — MOTION chips change the animation, SHAPES chips swap
// the asset pool. The dice tray lives below; the ROLL button itself moved
// to the panel header (BuildPanel owns the dice state now).
// #2608 — MORE ▸ fills the 16th slot and opens a second matrix of the layout
// modes that have no tile (phyllotaxis, poisson, circle pack, …). It lights
// when the stored mode is one of them, so a Look that sets one is never
// invisible; its modes ride the same MIX road as a tile (MODE_LOAD).
// #2927 — a double-click (or double-tap) on a mode tile re-rolls that mode: a new seed and new values for its own dials.
// A press on the tile that is already lit deals another arrangement of that layout, with the same dials and colours.
// MORE ▸ is exempt: there each press opens or closes it, as before.
import { useState } from 'react';
import { STUB_VOICES } from '../../data/voices.js';
import { TeaMatrix } from '../build/te/TeaMatrix.jsx';
import { DiceTray } from './DiceRoller.jsx';
import { emit, Events } from '../../composition/eventBus.js';
import { useStore } from '../../state/store.js';
import { pendingLayoutId } from '../../state/pendingTiles.mjs';
import { MORE_ID, MORE_MODES, isMoreMode, tileValueFor } from './moreModes.mjs';

export function CompositionTiles({ mode, tray, onCrown, onReroll, onDismiss }) {
  // #2493 slice 2 — while a layout dissolve is in flight, the target tile
  // wears the pending mark; `value` stays the committed mode, so the
  // pressed tile keeps telling the truth until the commit lands.
  const pendingId = useStore((s) => pendingLayoutId(s));
  const [moreOpen, setMoreOpen] = useState(false);
  const press = (id) => (id === mode && !pendingId ? emit(Events.LAYOUT_VARY) : emit(Events.MODE_LOAD, { id }));
  const open = moreOpen || isMoreMode(mode);
  return (
    <>
      <TeaMatrix
        ariaLabel="Layout mode"
        columns={4}
        value={tileValueFor(mode)}
        pendingId={tileValueFor(pendingId)}
        onChange={(id) => (id === MORE_ID ? setMoreOpen((o) => !o) : press(id))}
        onDouble={(id) => (id === MORE_ID ? setMoreOpen((o) => !o) : emit(Events.MODE_REROLL, { id }))}
        options={[
          ...STUB_VOICES.map((m) => ({
            id: m.id,
            label: m.name,
            glyph: m.glyph,
            title: `${m.vibe} · press again for a variation, double-click to re-roll`,
          })),
          {
            id: MORE_ID,
            label: isMoreMode(mode) ? 'in use' : open ? 'less' : 'more',
            glyph: open ? 'MORE ▾' : 'MORE ▸',
            title: `${MORE_MODES.length} more layout modes`,
          },
        ]}
      />
      {open && (
        <TeaMatrix
          ariaLabel="More layout modes"
          columns={4}
          value={isMoreMode(mode) ? mode : null}
          pendingId={isMoreMode(pendingId) ? pendingId : null}
          onChange={press}
          onDouble={(id) => emit(Events.MODE_REROLL, { id })}
          options={MORE_MODES.map((m) => ({ id: m.id, label: m.name, glyph: m.glyph }))}
        />
      )}
      <DiceTray tray={tray} onCrown={onCrown} onReroll={onReroll} onDismiss={onDismiss} />
    </>
  );
}
