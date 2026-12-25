// Text that is about to be allowed, with everything in it that the eye would miss. No DOM.

const NAMES = { '\n': '↵\n', '\t': '⇥\t' };
/** Characters that show nothing, look like a plain space, or turn the reading direction. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}\u034F\u115F\u1160\u17B4\u17B5\u2800\u3164\uFFA0\uFE00-\uFE0F\u{E0100}-\u{E01EF}]|(?! )\p{Zs}/u;
const LOOKALIKE = /(?=[\p{L}\p{M}]*[A-Za-z])(?=[\p{L}\p{M}]*[\p{Script=Cyrillic}\p{Script=Greek}])[\p{L}\p{M}]+/gu;
const code = (c) => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;

/**
 * [{text, kind}] kind: '' as it is | 'mark' stands for a character that cannot be seen | 'alike' a Cyrillic or Greek letter inside a Latin word.
 * Two or more spaces in a row become dots, so that nothing can be pushed out of sight unnoticed.
 */
export function reveal(s) {
  const foreign = new Set(); for (const m of s.matchAll(LOOKALIKE)) for (let i = 0; i < m[0].length; i++) if (/[^\p{Script=Latin}\p{M}]/u.test(m[0][i])) foreign.add(m.index + i);
  const out = [], put = (text, kind) => { const last = out.at(-1); if (last?.kind === kind) last.text += text; else out.push({ text, kind }); };
  let i = 0;
  for (const c of s) {
    if (c === ' ' && (s[i - 1] === ' ' || s[i + 1] === ' ')) put('·', 'mark'); else if (Object.hasOwn(NAMES, c)) put(NAMES[c], 'mark'); else if (HIDDEN.test(c)) put(`[${code(c)}]`, 'mark'); else put(c, foreign.has(i) ? 'alike' : '');
    i += c.length;
  }
  return out;
}
export const lineCount = (s) => s.split(/\r\n|[\n\r\u2028\u2029]/).length;
