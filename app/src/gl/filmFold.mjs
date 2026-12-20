// filmFold.mjs — #2794 FILM: fold a fragment stage's u_film tests to the constants they read at u_film = 0, so a
// FILM-off frame draws without FILM's branch bodies (why: shaders.mjs, above COMPOSITE_FILM_TESTS). Pure string work;
// its own module so shaders.mjs and resolveFs.mjs can both use it without importing each other.
/** `src` with each [test, constant, count] replaced; throws when a test is not found exactly `count` times. */
export function filmFold(src, tests, name = 'stage') {
  let out = src;
  for (const [test, constant, count] of tests) {
    const got = out.split(test).length - 1;
    if (got !== count) throw new Error(`[gl] filmFold(${name}): "${test}" found ${got}x, expected ${count}x`);
    out = out.split(test).join(constant);
  }
  return out;
}
