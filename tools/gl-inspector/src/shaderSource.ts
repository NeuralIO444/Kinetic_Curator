// shaderSource.ts — small pure helpers over GLSL source text, shared by
// the compile/link explainer and the static warnings. No GL, no DOM.

/** The source with every comment replaced by spaces — same length, same
 *  newlines — so offsets and line numbers still point into the original. */
export function stripComments(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') {
        out += ' ';
        i++;
      }
    } else if (c === '/' && n === '*') {
      out += '  ';
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        out += src[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < src.length) {
        out += '  ';
        i += 2;
      }
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** 1-based line number of a character offset. */
export function lineOf(src: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < src.length; i++) if (src.charCodeAt(i) === 10) line++;
  return line;
}

/** The text of a 1-based line, trimmed; '' past the end. */
export function lineText(src: string, line: number): string {
  const lines = src.split('\n');
  return line >= 1 && line <= lines.length ? lines[line - 1].trim() : '';
}

/** A name the source gives itself: `#define SHADER_NAME foo` (the three.js
 *  convention) or a `// @name foo` comment. Null when it gives none. */
export function nameFromSource(src: string): string | null {
  const def = src.match(/^[ \t]*#[ \t]*define[ \t]+SHADER_NAME[ \t]+(\S.*?)[ \t]*$/m);
  if (def) return def[1];
  const tag = src.match(/\/\/[ \t]*@name[ \t]+(\S.*?)[ \t]*$/m);
  return tag ? tag[1] : null;
}
