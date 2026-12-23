// countMarks.mjs — COUNT: the stamps whose writing changes with the bars (the asset library plan, step 5; Matt, 2026-12-23:
// "Bars, like a counter").
//
//   read    what is written, one character a place: `0` is a digit of the bar number, `A` a letter that steps through the
//           alphabet from the stamp's own, anything else stays (after a `=`)
//   at      the middle of the writing, in the mark's 100-unit box
//   high    the height of a character, and `step` from one to the next
//   window  half the width and height of the field the writing rolls in: what the drawing holds there is replaced
//   on      the field's ink: 0 nothing, 1 the ink, 2 the accent; `ink` the writing's
export const COUNT_MARKS = Object.freeze({
  stamp_num_01: { read: ['0', '0'], at: [50, 50], high: 34, step: 22, window: [36, 26], on: 0, ink: 1 },
  stamp_num_02: { read: ['0', '0'], at: [50, 50], high: 34, step: 22, window: [38, 28], on: 1, ink: 2 },
  stamp_num_03: { read: ['0'], at: [50, 50], high: 46, step: 32, window: [22, 30], on: 1, ink: 2 },
  stamp_num_04: { read: ['0', '0'], at: [50, 50], high: 54, step: 35, window: [44, 40], on: 0, ink: 1 },
  stamp_num_05: { read: ['0', '0', '0'], at: [50, 53], high: 34, step: 22, window: [40, 28], on: 0, ink: 1 },
  stamp_letter_01: { read: ['A'], from: 'A', at: [50, 50], high: 54, step: 40, window: [34, 34], on: 2, ink: 1 },
  stamp_letter_02: { read: ['A'], from: 'K', at: [50, 50], high: 66, step: 40, window: [42, 44], on: 0, ink: 1 },
  stamp_letter_03: { read: ['A'], from: 'Z', at: [50, 50], high: 46, step: 32, window: [22, 30], on: 1, ink: 2 },
  stamp_label_02: { read: ['=V', '0', '0', '=D'], at: [50, 50], high: 14, step: 13, window: [40, 12], on: 0, ink: 1 },
});

/** The first mark law whose stamps count (gl/markSeed.mjs LIVE_MARK_LAW); older takes keep their picture. */
export const COUNT_LAW = 5;
export const isCountMark = (assetId, law = Infinity) => law >= COUNT_LAW && Object.hasOwn(COUNT_MARKS, assetId);

/** Every character a stamp can show, in the order of their places in the growth texture (gl/countLaw.mjs). */
export const COUNT_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
