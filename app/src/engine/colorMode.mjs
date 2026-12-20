// colorMode.mjs — teamLab TL5.2 (#2747): the colour mode (FADE | WASH | INJECT) as a saved, stamped field.
//
// WAVE is WASH (research update 2026-12-09): there is no separate WAVE toggle. The mode already lived in the store
// (layoutSlice `colorMode`, default FADE); TL5.2 makes it a project field and stamps it in the take. FADE is the
// default and is never written: absent / unknown / junk all read as FADE, so a project or take that never chose
// WASH or INJECT is byte-identical to what it was before this field existed.
export const COLOR_MODES = Object.freeze(['FADE', 'WASH', 'INJECT']);

/** A mode the store, a project or a take may carry: 'WASH' and 'INJECT' stand; everything else is FADE. */
export const sanitizeColorMode = (mode) => (mode === 'WASH' || mode === 'INJECT' ? mode : 'FADE');

/** The stamp a writer spreads in: `{}` for FADE, `{ colorMode }` for WASH / INJECT. */
export const colorModeStamp = (mode) => {
  const m = sanitizeColorMode(mode);
  return m === 'FADE' ? {} : { colorMode: m };
};

/** The take door (fail-closed, like checkMotionLawStamp): absent reads as FADE; a present stamp must be WASH or INJECT. */
export function checkColorModeStamp(colorMode) {
  if (colorMode === undefined) return 'FADE';
  if (colorMode !== 'WASH' && colorMode !== 'INJECT')
    throw new Error(
      `colorMode ${JSON.stringify(colorMode)} is not a stamped colour mode (WASH | INJECT; FADE is never written)`,
    );
  return colorMode;
}
