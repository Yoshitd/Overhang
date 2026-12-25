// What the layer is doing right now. Pure: step(state, event) returns the next state, or the same object when the event means nothing now.

/**
 * @typedef {'settings'|'routines'|'ask'} Sheet   ask: the question before a routine's commands run
 * @typedef {{at:'setup'|'hidden'|'glance'|'active', rest:'glance'|'hidden', open:Sheet|null}} Layer
 *   setup: an ordinary window, never screen sized. hidden: no window. glance: seen, clicks pass through. active: takes clicks and keys.
 *   open: the sheet over the command bar. It survives a loss of focus (you went to look something up), except 'ask'.
 *
 * Events: ready | toggle | away (another app is about to come forward) | show(sheet?) | peek (a panel's own keys with nothing on the screen: seen, but no mouse or keyboard) | open(sheet) | shut | escape | outside | blur | fault | hide | rest(rest) | setup
 */

/** @returns {Layer} */
export const first = (rest = 'glance') => ({ at: 'setup', rest, open: null });

const goRest = (s) => ({ ...s, at: s.rest, open: null });
const wake = (s, e) => ({ ...s, at: 'active', open: e.sheet ?? s.open });
const back = (s) => (s.open ? { ...s, open: null } : goRest(s));

const RULES = {
  setup: { ready: goRest },
  hidden: { toggle: wake, show: wake, peek: (s) => ({ ...s, at: 'glance' }) },
  glance: { toggle: wake, show: wake, hide: (s) => ({ ...s, at: 'hidden' }) },
  active: {
    toggle: goRest, away: goRest, escape: back, outside: back, fault: goRest, show: wake,
    blur: (s) => ({ ...s, at: s.rest, open: s.open === 'ask' ? null : s.open }),
    open: (s, e) => ({ ...s, open: e.sheet }), shut: (s) => (s.open ? { ...s, open: null } : s),
    hide: (s) => ({ ...s, at: 'hidden', open: null }),
  },
};
const ALWAYS = {
  rest: (s, e) => ({ ...s, rest: e.rest === 'hidden' ? 'hidden' : 'glance' }),
  setup: (s) => ({ ...s, at: 'setup', open: null }),
};

export const step = (state, event) => (RULES[state.at][event.type] ?? ALWAYS[event.type])?.(state, event) ?? state;

/**
 * What the window must be for a state. cover: screen sized. grab: takes clicks.
 * cover and grab together happen in one state only, the one the person asked for with the shortcut.
 */
export const windowFor = (s) => ({ shown: s.at !== 'hidden', cover: s.at !== 'setup', grab: s.at === 'setup' || s.at === 'active' });
