// personas/escher.mjs — the `kc-persona/1` record for INTERLOCK, the third director (spec:
// docs/design/escher-interlock-persona-spec-2026-12-22.md §2–§5, #3023). Pure data; the registry
// (registry.mjs) validates and freezes it.
//
// At work he is curator/escherFit.mjs: small steps on FIT, ARRANGE and LITERAL after another director's move. His seat in the
// band is there and answers nothing yet (band.mjs), and he has no `taste` slot until the measures he judges by exist, because a taste here would put him
// in the voices a stage is scored against.

export const record = {
  schema: 'kc-persona/1',
  id: 'escher',
  kind: 'director',
  identity: {
    name: 'M.C. Escher',
    born: '1898-06-17',
    died: '1972-03-27',
    provenance:
      'docs/characters/escher.md — real-person details checked against public sources 2026-12-23 (the dates, his teacher, the Alhambra visits, the dated prints).',
    callsign: 'INTERLOCK',
  },
  lens: [
    'Do the neighbours fit, or are they strangers?',
    'Does one family become another, step by step?',
    'Is the empty part a shape too?',
    'A pattern needs a surprise inside it',
  ],
  principle: 'interlock — every shape is both figure and ground',
  lexicon: { source: 'docs/characters/escher.md (no lines yet: Matt signs every one before it is spoken)' },
  states: [
    { id: 'FITTING', signal: 'Neighbours are closing towards each other' },
    { id: 'MORPHING', signal: 'One family of marks is giving way to another across the stage' },
    { id: 'TENDING', signal: 'He is moving a TOTEM shape in or out of the field' },
    { id: 'LAID OUT', signal: 'He declined to build under the big form' },
  ],
  power: {
    summary:
      'The secondary hand: small moves after the big form, never before it. Half the step of the other directors, one eased move a phrase. He answers and never solos; he cannot re-deal, cut or change the head. If he dislikes the big form he lays out.',
  },
  head: {
    summary: 'Fit: do these neighbours belong together? Same arrangement and same gate as the other directors. Not trained yet.',
  },
  relations: [
    {
      to: 'lois',
      note: 'The standing argument. Both care for the empty part of the frame: LOIS wants it to stay empty, he wants it to become something.',
    },
    { to: 'davis', note: 'Davis improvises, he fits. Wild moves give him raw material; his fits give them a second read.' },
    { to: 'queen', note: 'Timing only, as with everyone. He never knows she exists.' },
  ],
};
