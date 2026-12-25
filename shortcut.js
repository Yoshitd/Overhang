// The shortcut as the desktop API names it ('Alt+Shift+H'), read from a key press. No page access here.
const MODS = [['metaKey', 'Command'], ['ctrlKey', 'Control'], ['altKey', 'Alt'], ['shiftKey', 'Shift']];
const NAMED = { Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };
const keyOf = (code) => { const m = /^(?:Key([A-Z])|Digit(\d)|(F(?:[1-9]|1\d|20)))$/.exec(code); return m ? m[1] ?? m[2] ?? m[3] : NAMED[code] ?? null; };

/** {accel}, {wait:true} while only modifiers are down, or {problem}. Goes by the key's place, so a Bulgarian layout works too. */
export function fromKeys(e) {
  if (/^(Meta|Control|Alt|Shift)/.test(e.code)) return { wait: true };
  const mods = MODS.filter(([flag]) => e[flag]).map(([, name]) => name), key = keyOf(e.code);
  if (!key) return { problem: 'Use a letter, a number, an arrow, Space or an F key.' };
  if (mods.length < 2) return { problem: 'Hold two of Command, Control, Option and Shift with the key.' };
  if (mods.includes('Control') && mods.includes('Alt')) return { problem: 'Control with Option belongs to VoiceOver. Pick another pair.' };
  return { accel: [...mods, key].join('+') };
}
export const label = (accel) => accel.replace('Alt', 'Option');
