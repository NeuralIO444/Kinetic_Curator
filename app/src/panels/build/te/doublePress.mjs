// doublePress.mjs — #2927: is this press the second half of a double-click or a double-tap? Decided from the presses themselves,
// because a double-tap on touch does not reliably fire the browser's dblclick. Pure.
export const DOUBLE_PRESS_MS = 350;

/** `last` and `press` are { id, at } with `at` in ms; `last` is null when there was no earlier press. */
export const isDoublePress = (last, press) => !!last && last.id === press.id && press.at - last.at <= DOUBLE_PRESS_MS;
